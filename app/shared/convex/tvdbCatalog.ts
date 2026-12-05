import { Effect } from 'effect';
import { internal } from './_generated/api';
import { internalQuery, type ActionCtx, type QueryCtx } from './_generated/server';
import { v } from 'convex/values';
import { animeEpisodeValidator } from './providerValidators';
import { MAX_SEASON_EPISODES } from './seasonStorage';
import { runActionEffect } from './actionEffects';
import { isTruncatedSnapshot, putNonFatal, SNAPSHOT_TTL_MS } from './providerSnapshots';
import type { AnimeEpisode } from './tvdbParsing';

type Ctx = Pick<ActionCtx, 'runQuery' | 'runMutation'>;
const keyFor = (id: number, order: string, tmdbId?: number) =>
  tmdbId === undefined
    ? `tvdb:catalog:v2:${id}:${order}:eng`
    : `tvdb:catalog:v2:${id}:${order}:${tmdbId}:eng`;
type Catalog = { episodes: AnimeEpisode[]; pendingSpecials: number };
const CHUNK_SIZE = 120;
const MAX_CHUNKS = 500;
const CHUNK_CONCURRENCY = 8;

// One query can safely read at most 16 snapshots of <=700 KiB each. Larger
// catalogs retain the paged action path rather than exceeding a transaction's read limit.
const SEASON_QUERY_MAX_CHUNKS = 16;

export const readFreshSeason = internalQuery({
  args: { id: v.number(), order: v.string(), season: v.number(), tmdbId: v.optional(v.number()) },
  returns: v.union(v.null(), v.array(animeEpisodeValidator)),
  handler: readFreshCatalogSnapshot,
});

/** Read one immutable, bounded generation within the caller's database snapshot. */
export async function readFreshCatalogSnapshot(
  ctx: Pick<QueryCtx, 'db'>,
  { id, order, season, tmdbId }: { id: number; order: string; season?: number; tmdbId?: number },
): Promise<AnimeEpisode[] | null> {
  const stored = await ctx.db
    .query('providerSnapshots')
    .withIndex('by_key', (q) => q.eq('key', keyFor(id, order, tmdbId)))
    .unique();
  if (
    !stored ||
    stored.entry.kind !== 'tvdbCatalog' ||
    stored.refreshedAt <= Date.now() - SNAPSHOT_TTL_MS
  )
    return null;
  const manifest = stored.entry.value;
  if (manifest.pendingSpecials && (season === undefined || season === 0)) return null;
  if (manifest.chunks > SEASON_QUERY_MAX_CHUNKS || manifest.count > manifest.chunks * CHUNK_SIZE)
    return null;
  const chunks = await Promise.all(
    Array.from({ length: manifest.chunks }, (_, index) =>
      ctx.db
        .query('providerSnapshots')
        .withIndex('by_key', (q) =>
          q.eq('key', `tvdb:season:catalog:${manifest.generation}:${index}`),
        )
        .unique(),
    ),
  );
  const selected: AnimeEpisode[] = [];
  let count = 0;
  for (const chunk of chunks) {
    if (!chunk || chunk.entry.kind !== 'episodes') return null;
    for (const episode of chunk.entry.value) {
      if (!('id' in episode)) return null;
      count += 1;
      if (season === undefined || episode.season === season) selected.push(episode);
    }
  }
  if (count !== manifest.count) return null;
  if (selected.length > MAX_SEASON_EPISODES)
    throw new Error('TVDB season exceeded the safety limit');
  return selected;
}

/** A manifest is published only after every immutable generation chunk is durable. */
export async function reusableCatalog(
  ctx: Ctx,
  id: number,
  order: string,
  load: () => Promise<Catalog>,
  force = false,
  requireSpecials = false,
  tmdbId?: number,
): Promise<Catalog> {
  const key = keyFor(id, order, tmdbId);
  const startedAt = Date.now();
  const prior = force ? await ctx.runQuery(internal.providerSnapshots.get, { key }) : null;
  const priorGeneration = prior?.kind === 'tvdbCatalog' ? prior.value.generation : undefined;
  const read = async () => {
    const stored = await ctx.runQuery(internal.providerSnapshots.get, { key });
    if (
      !stored ||
      stored.kind !== 'tvdbCatalog' ||
      stored.refreshedAt <= startedAt - SNAPSHOT_TTL_MS ||
      (force && (stored.refreshedAt < startedAt || stored.value.generation === priorGeneration))
    )
      return null;
    const manifest = stored.value;
    if (requireSpecials && manifest.pendingSpecials) return null;
    if (manifest.chunks > MAX_CHUNKS) return null;
    const episodes: AnimeEpisode[] = [];
    for (let start = 0; start < manifest.chunks; start += CHUNK_CONCURRENCY) {
      const chunks = await Promise.all(
        Array.from({ length: Math.min(CHUNK_CONCURRENCY, manifest.chunks - start) }, (_, offset) =>
          ctx.runQuery(internal.providerSnapshots.get, {
            key: `tvdb:season:catalog:${manifest.generation}:${start + offset}`,
          }),
        ),
      );
      for (const chunk of chunks) {
        if (!chunk || chunk.kind !== 'episodes' || isTruncatedSnapshot(chunk.value)) return null;
        episodes.push(...(chunk.value as AnimeEpisode[]));
      }
    }
    return episodes.length === manifest.count
      ? { episodes, pendingSpecials: manifest.pendingSpecials ?? 0 }
      : null;
  };
  const fresh = await read();
  if (fresh) return fresh;
  const token = crypto.randomUUID();
  const deadline = Date.now() + 65_000;
  while (
    !(await ctx.runMutation(internal.resolvedMetadata.requests.claimRefresh, {
      key,
      token,
      leaseMs: 60_000,
    }))
  ) {
    if (Date.now() >= deadline) throw new Error('TVDB catalog refresh in progress');
    await runActionEffect(Effect.sleep(100));
    const completed = await read();
    if (completed) return completed;
  }
  try {
    // Another holder may have published between our read and lease claim.
    const completed = await read();
    if (completed) return completed;
    const catalog = await load();
    const { episodes, pendingSpecials } = catalog;
    const chunks = Math.ceil(episodes.length / CHUNK_SIZE);
    if (chunks > MAX_CHUNKS) throw new Error('TVDB catalog exceeded the storage limit');
    for (let start = 0; start < chunks; start += CHUNK_CONCURRENCY) {
      const saved = await Promise.all(
        Array.from({ length: Math.min(CHUNK_CONCURRENCY, chunks - start) }, (_, offset) => {
          const index = start + offset;
          return putNonFatal(ctx, {
            key: `tvdb:season:catalog:${token}:${index}`,
            value: episodes.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE),
            metricKey: 'tvdb-catalog-chunk',
          });
        }),
      );
      if (saved.some((value) => !value)) throw new Error('TVDB catalog chunk was not persisted');
    }
    const published = await ctx.runMutation(internal.providerSnapshots.publishCatalog, {
      key,
      token,
      value: { generation: token, chunks, count: episodes.length, pendingSpecials },
    });
    if (!published) throw new Error('TVDB catalog refresh superseded');
    return catalog;
  } finally {
    await ctx.runMutation(internal.resolvedMetadata.requests.releaseRefresh, { key, token });
  }
}

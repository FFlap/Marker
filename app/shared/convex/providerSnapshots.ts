import { type Infer, v } from 'convex/values';
import { internalMutation, internalQuery } from './_generated/server';
import { internal } from './_generated/api';
import { providerSnapshotEntryValidator, catalogManifestValidator } from './providerValidators';

export const SNAPSHOT_TTL_MS = 15 * 60 * 1000;
export const MAX_SNAPSHOT_BYTES = 700 * 1024;

type TruncatedSnapshot = {
  __truncatedProviderSnapshot: true;
  originalBytes: number;
};

const serializedBytes = (value: unknown) =>
  new TextEncoder().encode(JSON.stringify(value) ?? 'null').byteLength;

export const isTruncatedSnapshot = (value: unknown): value is TruncatedSnapshot =>
  typeof value === 'object' &&
  value !== null &&
  (value as { __truncatedProviderSnapshot?: unknown }).__truncatedProviderSnapshot === true;

const boundedSnapshotValue = (value: unknown) => {
  const originalBytes = serializedBytes(value);
  return originalBytes > MAX_SNAPSHOT_BYTES
    ? {
        __truncatedProviderSnapshot: true as const,
        originalBytes,
      }
    : value;
};

type SnapshotKind = Infer<typeof providerSnapshotEntryValidator>['kind'];

const kindForKey = (key: string): Exclude<SnapshotKind, 'truncated'> => {
  if (key.startsWith('tvdb:specials:')) return 'tvdbSpecials';
  if (key.startsWith('tvdb:miss:')) return 'tvdbMiss';
  if (key.startsWith('tmdb:movie:')) return 'tmdbMovie';
  if (key.startsWith('tmdb:tv:')) return 'tmdbTv';
  if (key.startsWith('tmdb:season:') || key.startsWith('tvdb:season:')) return 'episodes';
  if (/^tvdb:anime:v\d+:lookup:/.test(key)) return 'tvdbLookup';
  if (key.startsWith('tvdb:anime:')) return 'tvdbGuide';
  if (key.startsWith('calendar:movie:')) return 'calendarMovie';
  if (key.startsWith('calendar:tv:v2:')) return 'calendarTvSchedule';
  if (key.startsWith('calendar:season:')) return 'calendarSeason';
  if (key.startsWith('episode-cast:')) return 'episodeCast';
  throw new Error('Unknown provider snapshot key');
};

type SnapshotActionCtx = { runMutation: Function };

export async function putNonFatal(
  ctx: SnapshotActionCtx,
  args: { key: string; value: unknown; metricKey: string },
) {
  try {
    const kind = kindForKey(args.key);
    const value = boundedSnapshotValue(args.value);
    await ctx.runMutation(internal.providerSnapshots.put, {
      key: args.key,
      entry: {
        kind: isTruncatedSnapshot(value) ? 'truncated' : kind,
        value,
      },
    });
    return !isTruncatedSnapshot(value);
  } catch (error) {
    console.warn('[provider-snapshot-write-skipped]', args.metricKey, error);
    return false;
  }
}

export const CALENDAR_SNAPSHOT_WRITE_BATCH_SIZE = 8;

export async function putBatchNonFatal(
  ctx: SnapshotActionCtx,
  items: { key: string; value: unknown; refreshedAt?: number }[],
  metricKey: string,
) {
  if (!items.length) return;
  const deduped = new Map<string, { value: unknown; refreshedAt?: number }>();
  for (const item of items) {
    const previous = deduped.get(item.key);
    if (
      !previous ||
      (item.refreshedAt ?? Number.POSITIVE_INFINITY) >=
        (previous.refreshedAt ?? Number.NEGATIVE_INFINITY)
    ) {
      deduped.set(item.key, { value: item.value, refreshedAt: item.refreshedAt });
    }
  }
  const prepared: {
    key: string;
    entry: { kind: SnapshotKind; value: unknown };
    refreshedAt?: number;
    bytes: number;
  }[] = [];
  for (const [key, { value: rawValue, refreshedAt }] of deduped) {
    try {
      const kind = kindForKey(key);
      const value = boundedSnapshotValue(rawValue);
      const bytes = isTruncatedSnapshot(value) ? 128 : serializedBytes(value);
      prepared.push({
        key,
        entry: { kind: isTruncatedSnapshot(value) ? 'truncated' : kind, value },
        ...(refreshedAt !== undefined && { refreshedAt }),
        bytes,
      });
    } catch (error) {
      console.warn('[provider-snapshot-write-skipped]', metricKey, error);
    }
  }
  type BatchEntry = {
    key: string;
    entry: { kind: SnapshotKind; value: unknown };
    refreshedAt?: number;
  };
  const batches: BatchEntry[][] = [];
  let current: BatchEntry[] = [];
  let currentBytes = 0;
  for (const item of prepared) {
    if (
      current.length >= CALENDAR_SNAPSHOT_WRITE_BATCH_SIZE ||
      (current.length > 0 && currentBytes + item.bytes > 2 * 1024 * 1024)
    ) {
      batches.push(current);
      current = [];
      currentBytes = 0;
    }
    current.push({
      key: item.key,
      entry: item.entry,
      ...(item.refreshedAt !== undefined && { refreshedAt: item.refreshedAt }),
    });
    currentBytes += item.bytes;
  }
  if (current.length) batches.push(current);
  for (let offset = 0; offset < batches.length; offset += 4) {
    await Promise.all(
      batches.slice(offset, offset + 4).map(async (entries) => {
        try {
          await ctx.runMutation(internal.providerSnapshots.putBatch, { entries });
        } catch (error) {
          console.warn('[provider-snapshot-write-skipped]', metricKey, error);
        }
      }),
    );
  }
}

export const get = internalQuery({
  args: { key: v.string() },
  returns: v.union(
    v.null(),
    ...providerSnapshotEntryValidator.members.map((entry) =>
      v.object({
        ...entry.fields,
        refreshedAt: v.number(),
      }),
    ),
  ),
  handler: async (ctx, { key }) => {
    const stored = await ctx.db
      .query('providerSnapshots')
      .withIndex('by_key', (query) => query.eq('key', key))
      .unique();
    return stored ? { ...stored.entry, refreshedAt: stored.refreshedAt } : null;
  },
});

/** Check a TMDB append request's season cache without returning episode payloads. */
export const getFreshTmdbSeasonSnapshots = internalQuery({
  args: { keys: v.array(v.string()) },
  returns: v.array(v.boolean()),
  handler: async (ctx, { keys }) => {
    if (keys.length > 20 || keys.some((key) => !/^tmdb:season:\d+:\d+$/.test(key)))
      throw new Error('Invalid TMDB season snapshot keys');
    return Promise.all(
      keys.map(async (key) => {
        const stored = await ctx.db
          .query('providerSnapshots')
          .withIndex('by_key', (q) => q.eq('key', key))
          .unique();
        return (
          !!stored &&
          stored.entry.kind === 'episodes' &&
          stored.refreshedAt > Date.now() - SNAPSHOT_TTL_MS
        );
      }),
    );
  },
});

export const CALENDAR_SNAPSHOT_BATCH_SIZE = 20;

export const getCalendarSnapshots = internalQuery({
  args: { keys: v.array(v.string()) },
  returns: v.array(
    v.union(
      v.null(),
      v.object({
        entry: providerSnapshotEntryValidator,
        refreshedAt: v.number(),
      }),
    ),
  ),
  handler: async (ctx, { keys }) => {
    if (
      keys.length > CALENDAR_SNAPSHOT_BATCH_SIZE ||
      keys.some((key) => !/^calendar:(movie|tv|season):/.test(key))
    )
      throw new Error('Invalid calendar snapshot keys');
    return Promise.all(
      keys.map(async (key) => {
        const stored = await ctx.db
          .query('providerSnapshots')
          .withIndex('by_key', (q) => q.eq('key', key))
          .unique();
        return stored ? { entry: stored.entry, refreshedAt: stored.refreshedAt } : null;
      }),
    );
  },
});

export const put = internalMutation({
  args: { key: v.string(), entry: providerSnapshotEntryValidator },
  returns: v.null(),
  handler: async (ctx, { key, entry }) => {
    if (!key || key.length > 500) throw new Error('Invalid provider snapshot key');
    const existing = await ctx.db
      .query('providerSnapshots')
      .withIndex('by_key', (query) => query.eq('key', key))
      .unique();
    const next = { entry, refreshedAt: Date.now() };
    if (existing) await ctx.db.patch(existing._id, next);
    else await ctx.db.insert('providerSnapshots', { key, ...next });
    return null;
  },
});

export const putBatch = internalMutation({
  args: {
    entries: v.array(
      v.object({
        key: v.string(),
        entry: providerSnapshotEntryValidator,
        refreshedAt: v.optional(v.number()),
      }),
    ),
  },
  returns: v.null(),
  handler: async (ctx, { entries }) => {
    if (entries.length > CALENDAR_SNAPSHOT_WRITE_BATCH_SIZE)
      throw new Error('Snapshot batch exceeds storage limit');
    const now = Date.now();
    const deduped = new Map<
      string,
      { entry: Infer<typeof providerSnapshotEntryValidator>; refreshedAt: number }
    >();
    for (const { key, entry, refreshedAt } of entries) {
      if (!key || key.length > 500) throw new Error('Invalid provider snapshot key');
      const timestamp = refreshedAt ?? now;
      const previous = deduped.get(key);
      if (!previous || timestamp >= previous.refreshedAt) {
        deduped.set(key, { entry, refreshedAt: timestamp });
      }
    }
    const items = [...deduped.entries()];
    const existing = await Promise.all(
      items.map(([key]) =>
        ctx.db
          .query('providerSnapshots')
          .withIndex('by_key', (query) => query.eq('key', key))
          .unique(),
      ),
    );
    await Promise.all(
      items.map(([key, { entry, refreshedAt }], index) => {
        const row = existing[index];
        if (row && row.refreshedAt > refreshedAt) return Promise.resolve();
        return row
          ? ctx.db.patch(row._id, { entry, refreshedAt })
          : ctx.db.insert('providerSnapshots', { key, entry, refreshedAt });
      }),
    );
    return null;
  },
});

export const prune = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({ deleted: v.number(), isDone: v.boolean() }),
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db
      .query('providerSnapshots')
      .withIndex('by_refreshed_at', (query) =>
        query.lt('refreshedAt', Date.now() - 24 * 60 * 60 * 1000),
      )
      .paginate({ cursor: cursor ?? null, numItems: 200 });
    for (const snapshot of page.page) await ctx.db.delete(snapshot._id);
    if (!page.isDone)
      await ctx.scheduler.runAfter(0, internal.providerSnapshots.prune, {
        cursor: page.continueCursor,
      });
    return { deleted: page.page.length, isDone: page.isDone };
  },
});

export const publishCatalog = internalMutation({
  args: { key: v.string(), token: v.string(), value: catalogManifestValidator },
  handler: async (ctx, { key, token, value }) => {
    const lease = await ctx.db
      .query('metadataRefreshLeases')
      .withIndex('by_key', (q) => q.eq('key', key))
      .unique();
    if (!lease || lease.token !== token || lease.expiresAt <= Date.now()) return false;
    const existing = await ctx.db
      .query('providerSnapshots')
      .withIndex('by_key', (q) => q.eq('key', key))
      .unique();
    const next = { key, entry: { kind: 'tvdbCatalog' as const, value }, refreshedAt: Date.now() };
    if (existing) await ctx.db.replace(existing._id, next);
    else await ctx.db.insert('providerSnapshots', next);
    return true;
  },
});

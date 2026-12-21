import { discoveryState } from './lifecycles';
import { type Infer, v } from 'convex/values';
import { internalMutation, internalQuery, type QueryCtx } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { internal } from './_generated/api';
import {
  CALENDAR_TTL_MS,
  catalogRegion,
  eventValidator,
  inRange,
  libraryTitleValidator,
  scheduleKey,
} from './calendarTypes';

const monthArgs = { month: v.string(), region: v.string() };
const catalogValidator = v.object({ version: v.string(), refreshedAt: v.number() });
const metadataValidator = v.object({
  ...catalogValidator.fields,
  error: v.optional(v.string()),
  retryAt: v.optional(v.number()),
});
const savedValidator = v.object({
  refreshedAt: v.number(),
  publishedAt: v.optional(v.number()),
});
const DIRECT_LIBRARY_LIMIT = 20;
const COLD_DIRECT_LIMIT = 60;
const FAST_LIBRARY_LIMIT = 400;
const PAGE_PROBE_LIBRARY_LIMIT = 500;
const FAST_EVENT_LIMIT = 500;
const CHUNK_SIZE = 250;

function toLibraryTitle(item: Doc<'items'>): Infer<typeof libraryTitleValidator> | null {
  if (item.deletingAt !== undefined || item.status === 'dropped') return null;
  return {
    mediaType: item.mediaType,
    tmdbId: item.tmdbId,
    title: item.title,
    status: item.status,
    ...(item.posterPath && { posterPath: item.posterPath }),
    ...(item.releaseDate && { releaseDate: item.releaseDate }),
  };
}

async function savedTitle(ctx: QueryCtx, item: Doc<'items'>, month: string, region: string) {
  const title = toLibraryTitle(item);
  if (!title) return null;
  const saved = await ctx.db
    .query('calendarSchedules')
    .withIndex('by_key', (q) => q.eq('key', scheduleKey(month, region, title)))
    .unique();
  return {
    item: title,
    saved: saved?.version
      ? { refreshedAt: saved.refreshedAt, publishedAt: saved.publishedAt ?? saved.refreshedAt }
      : null,
  };
}

type FastMediaSnapshot = {
  count: number;
  direct: boolean;
  needsCatalog: boolean;
  hasCatalog: boolean;
  catalogVersion: string | null;
  catalogRefreshedAt: number | null;
  titles: {
    item: Infer<typeof libraryTitleValidator>;
    saved: { refreshedAt: number; publishedAt?: number } | null;
  }[];
};

export type MonthSnapshotResult =
  | { mode: 'paginated'; hasCachedData: boolean }
  | {
      mode: 'direct';
      events: Infer<typeof eventValidator>[];
      oldestRefreshedAt: number | null;
      tv: FastMediaSnapshot;
      movie: FastMediaSnapshot;
    };

export async function readMonthSnapshot(
  ctx: QueryCtx,
  args: {
    userId: Id<'users'>;
    month: string;
    startDate: string;
    endDate: string;
    region: string;
  },
): Promise<MonthSnapshotResult> {
  const { userId, month, startDate, endDate, region } = args;
  const [rawTv, rawMovie, tvCatalog, movieCatalog] = await Promise.all([
    ctx.db
      .query('items')
      .withIndex('by_user_tmdb_active', (q) =>
        q.eq('userId', userId).eq('mediaType', 'tv').eq('deletingAt', undefined),
      )
      .filter((q) => q.neq(q.field('status'), 'dropped'))
      .take(FAST_LIBRARY_LIMIT + 1),
    ctx.db
      .query('items')
      .withIndex('by_user_tmdb_active', (q) =>
        q.eq('userId', userId).eq('mediaType', 'movie').eq('deletingAt', undefined),
      )
      .filter((q) => q.neq(q.field('status'), 'dropped'))
      .take(FAST_LIBRARY_LIMIT + 1),
    ctx.db
      .query('calendarMonths')
      .withIndex('by_region_month', (q) =>
        q.eq('region', catalogRegion(region, 'tv')).eq('month', month),
      )
      .unique(),
    ctx.db
      .query('calendarMonths')
      .withIndex('by_region_month', (q) =>
        q.eq('region', catalogRegion(region, 'movie')).eq('month', month),
      )
      .unique(),
  ]);
  if (rawTv.length > FAST_LIBRARY_LIMIT || rawMovie.length > FAST_LIBRARY_LIMIT) {
    const tvCold = rawTv.length === 0 || (rawTv.length > COLD_DIRECT_LIMIT && !tvCatalog?.version);
    const movieCold =
      rawMovie.length === 0 || (rawMovie.length > COLD_DIRECT_LIMIT && !movieCatalog?.version);
    return { mode: 'paginated', hasCachedData: !(tvCold && movieCold) };
  }

  const resolveMedia = async (
    rawItems: Doc<'items'>[],
    mediaType: 'tv' | 'movie',
    catalog: Doc<'calendarMonths'> | null,
  ) => {
    const active = rawItems
      .map(toLibraryTitle)
      .filter((item): item is NonNullable<typeof item> => item !== null);
    if (active.length === 0) {
      return {
        count: 0,
        direct: true,
        needsCatalog: false,
        hasCatalog: false,
        catalogVersion: null as string | null,
        catalogRefreshedAt: null as number | null,
        items: [] as Infer<typeof libraryTitleValidator>[],
      };
    }
    if (active.length <= DIRECT_LIBRARY_LIMIT) {
      return {
        count: active.length,
        direct: true,
        needsCatalog: false,
        hasCatalog: false,
        catalogVersion: null as string | null,
        catalogRefreshedAt: null as number | null,
        items: active,
      };
    }
    if (catalog?.version) {
      if (catalog.candidateCount <= 1_000 && catalog.candidateCount <= active.length * 8) {
        const candidates =
          catalog.candidateCount > 0
            ? await ctx.db
                .query('calendarCandidates')
                .withIndex('by_catalog_ordinal', (q) =>
                  q.eq('region', catalog.region).eq('month', month).eq('version', catalog.version),
                )
                .take(catalog.candidateCount)
            : [];
        const candidateIds = new Set(candidates.map((candidate) => candidate.tmdbId));
        return {
          count: active.length,
          direct: false,
          needsCatalog: true,
          hasCatalog: true,
          catalogVersion: catalog.version,
          catalogRefreshedAt: catalog.refreshedAt,
          items: active.filter((item) => candidateIds.has(item.tmdbId)),
        };
      }
      const probes = await Promise.all(
        active.map(async (item) => {
          const candidate = await ctx.db
            .query('calendarCandidates')
            .withIndex('by_catalog_title', (q) =>
              q
                .eq('region', catalog.region)
                .eq('month', month)
                .eq('version', catalog.version)
                .eq('mediaType', mediaType)
                .eq('tmdbId', item.tmdbId),
            )
            .unique();
          return candidate ? item : null;
        }),
      );
      return {
        count: active.length,
        direct: false,
        needsCatalog: true,
        hasCatalog: true,
        catalogVersion: catalog.version,
        catalogRefreshedAt: catalog.refreshedAt,
        items: probes.filter((item): item is NonNullable<typeof item> => item !== null),
      };
    }
    const hasPendingOrFailedDiscovery = Boolean(
      catalog?.discoveryError || (catalog?.leaseToken && catalog?.stagingVersion),
    );
    if (active.length <= COLD_DIRECT_LIMIT && !hasPendingOrFailedDiscovery) {
      return {
        count: active.length,
        direct: true,
        needsCatalog: false,
        hasCatalog: false,
        catalogVersion: null as string | null,
        catalogRefreshedAt: null as number | null,
        items: active,
      };
    }
    return {
      count: active.length,
      direct: false,
      needsCatalog: true,
      hasCatalog: false,
      catalogVersion: null as string | null,
      catalogRefreshedAt: 0,
      items: [] as Infer<typeof libraryTitleValidator>[],
    };
  };

  const [tvResolved, movieResolved] = await Promise.all([
    resolveMedia(rawTv, 'tv', tvCatalog),
    resolveMedia(rawMovie, 'movie', movieCatalog),
  ]);

  const allItems = [...tvResolved.items, ...movieResolved.items];
  const allKeys = allItems.map((item) => scheduleKey(month, region, item));
  const scheduleRows = await Promise.all(
    allKeys.map((key) =>
      ctx.db
        .query('calendarSchedules')
        .withIndex('by_key', (q) => q.eq('key', key))
        .unique(),
    ),
  );

  let totalEvents = 0;
  for (const row of scheduleRows) {
    if (row?.version) totalEvents += row.eventCount;
  }
  if (totalEvents > FAST_EVENT_LIMIT) return { mode: 'paginated', hasCachedData: true };

  const chunkReads = await Promise.all(
    scheduleRows.map(async (row, index) => {
      if (!row?.version || row.eventCount <= 0) return [];
      const key = allKeys[index]!;
      const item = allItems[index]!;
      const chunks = await ctx.db
        .query('calendarReleaseChunks')
        .withIndex('by_key_version_chunk', (q) => q.eq('key', key).eq('version', row.version!))
        .take(Math.ceil(row.eventCount / CHUNK_SIZE) + 1);
      return chunks.flatMap((chunk) =>
        chunk.events
          .filter((event) => inRange(event.date, startDate, endDate))
          .map((event) => ({ ...item, ...event })),
      );
    }),
  );

  const events = chunkReads
    .flat()
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));

  const tvCount = tvResolved.items.length;
  const tvTitles = tvResolved.items.map((item, index) => {
    const row = scheduleRows[index];
    return {
      item,
      saved: row?.version
        ? { refreshedAt: row.refreshedAt, publishedAt: row.publishedAt ?? row.refreshedAt }
        : null,
    };
  });
  const movieTitles = movieResolved.items.map((item, index) => {
    const row = scheduleRows[tvCount + index];
    return {
      item,
      saved: row?.version
        ? { refreshedAt: row.refreshedAt, publishedAt: row.publishedAt ?? row.refreshedAt }
        : null,
    };
  });

  let oldestRefreshedAt: number | null = null;
  const recordFreshness = (value: number) => {
    oldestRefreshedAt = oldestRefreshedAt === null ? value : Math.min(oldestRefreshedAt, value);
  };
  if (tvResolved.needsCatalog) {
    recordFreshness(tvResolved.hasCatalog ? (tvResolved.catalogRefreshedAt ?? 0) : 0);
  }
  if (movieResolved.needsCatalog) {
    recordFreshness(movieResolved.hasCatalog ? (movieResolved.catalogRefreshedAt ?? 0) : 0);
  }
  for (const entry of [...tvTitles, ...movieTitles]) {
    recordFreshness(entry.saved ? entry.saved.refreshedAt : 0);
  }

  return {
    mode: 'direct',
    events,
    oldestRefreshedAt,
    tv: {
      count: tvResolved.count,
      direct: tvResolved.direct,
      needsCatalog: tvResolved.needsCatalog,
      hasCatalog: tvResolved.hasCatalog,
      catalogVersion: tvResolved.catalogVersion,
      catalogRefreshedAt: tvResolved.catalogRefreshedAt,
      titles: tvTitles,
    },
    movie: {
      count: movieResolved.count,
      direct: movieResolved.direct,
      needsCatalog: movieResolved.needsCatalog,
      hasCatalog: movieResolved.hasCatalog,
      catalogVersion: movieResolved.catalogVersion,
      catalogRefreshedAt: movieResolved.catalogRefreshedAt,
      titles: movieTitles,
    },
  };
}

const fastMediaValidator = v.object({
  count: v.number(),
  direct: v.boolean(),
  needsCatalog: v.boolean(),
  hasCatalog: v.boolean(),
  catalogVersion: v.union(v.string(), v.null()),
  catalogRefreshedAt: v.union(v.number(), v.null()),
  titles: v.array(
    v.object({ item: libraryTitleValidator, saved: v.union(v.null(), savedValidator) }),
  ),
});

export const monthSnapshotForIdentity = internalQuery({
  args: {
    subject: v.string(),
    month: v.string(),
    startDate: v.string(),
    endDate: v.string(),
    region: v.string(),
  },
  returns: v.union(
    v.object({ mode: v.literal('unauthenticated') }),
    v.object({ mode: v.literal('paginated'), userId: v.id('users') }),
    v.object({
      mode: v.literal('direct'),
      userId: v.id('users'),
      events: v.array(eventValidator),
      oldestRefreshedAt: v.union(v.number(), v.null()),
      tv: fastMediaValidator,
      movie: fastMediaValidator,
    }),
  ),
  handler: async (ctx, { subject, month, startDate, endDate, region }) => {
    const user = await ctx.db
      .query('users')
      .withIndex('by_clerk_id', (q) => q.eq('clerkId', subject))
      .unique();
    if (!user) return { mode: 'unauthenticated' as const };
    const snapshot = await readMonthSnapshot(ctx, {
      userId: user._id,
      month,
      startDate,
      endDate,
      region,
    });
    if (snapshot.mode === 'paginated') return { mode: 'paginated' as const, userId: user._id };
    return { ...snapshot, userId: user._id };
  },
});

export const metadata = internalQuery({
  args: monthArgs,
  returns: v.union(v.null(), metadataValidator),
  handler: async (ctx, { month, region }) => {
    const row = await ctx.db
      .query('calendarMonths')
      .withIndex('by_region_month', (q) => q.eq('region', region).eq('month', month))
      .unique();
    return row
      ? {
          version: row.version,
          refreshedAt: row.refreshedAt,
          ...(row.discoveryError && { error: row.discoveryError }),
          ...(row.discoveryRetryAt && { retryAt: row.discoveryRetryAt }),
        }
      : null;
  },
});

export const claim = internalMutation({
  args: { ...monthArgs, token: v.string(), schedule: v.optional(v.boolean()) },
  returns: v.boolean(),
  handler: async (ctx, { month, region, token, schedule = true }) => {
    const row = await ctx.db
      .query('calendarMonths')
      .withIndex('by_region_month', (q) => q.eq('region', region).eq('month', month))
      .unique();
    const discovery = discoveryState(row, Date.now(), CALENDAR_TTL_MS);
    if (
      discovery.state === 'fresh' ||
      discovery.state === 'discovering' ||
      discovery.state === 'cooldown'
    )
      return false;
    const lease = {
      leaseToken: token,
      leaseExpiresAt: Date.now() + 120_000,
      stagingVersion: row?.stagingVersion ?? token,
      discoveryFeed: row?.discoveryFeed ?? 0,
      discoveryPage: row?.discoveryPage ?? 1,
      stagingCount: row?.stagingCount ?? 0,
      discoveryFailures: 0,
      discoveryError: undefined,
      discoveryRetryAt: undefined,
    };
    if (row) await ctx.db.patch(row._id, lease);
    else
      await ctx.db.insert('calendarMonths', {
        month,
        region,
        candidateCount: 0,
        version: '',
        refreshedAt: 0,
        ...lease,
      });
    if (schedule)
      await ctx.scheduler.runAfter(0, internal.calendarDiscovery.continueDiscovery, {
        month,
        region,
        token,
      });
    await ctx.scheduler.runAfter(120_000, internal.calendarRefresh.recover, {
      month,
      region,
      token,
    });
    return true;
  },
});

export const page = internalQuery({
  args: {
    ...monthArgs,
    userId: v.id('users'),
    mediaType: v.union(v.literal('movie'), v.literal('tv')),
    offset: v.number(),
    version: v.optional(v.string()),
  },
  returns: v.object({
    catalog: v.union(v.null(), catalogValidator),
    direct: v.boolean(),
    version: v.string(),
    emptyLibrary: v.boolean(),
    nextMediaType: v.union(v.literal('movie'), v.null()),
    nextMediaCatalog: v.optional(v.object({ needsCatalog: v.boolean(), refreshedAt: v.number() })),
    nextOffset: v.union(v.null(), v.number()),
    titles: v.array(
      v.object({ item: libraryTitleValidator, saved: v.union(v.null(), savedValidator) }),
    ),
  }),
  handler: async (ctx, { month, region, mediaType, userId, offset, version }) => {
    if (!Number.isInteger(offset) || offset < 0) throw new Error('Invalid calendar cursor');
    const checkNextMediaCatalog = mediaType === 'tv' && offset === 0 && !version;
    const [library, movieSample] = await Promise.all([
      ctx.db
        .query('items')
        .withIndex('by_user_tmdb_active', (q) =>
          q.eq('userId', userId).eq('mediaType', mediaType).eq('deletingAt', undefined),
        )
        .filter((q) => q.neq(q.field('status'), 'dropped'))
        .take(COLD_DIRECT_LIMIT + 1),
      mediaType === 'tv'
        ? ctx.db
            .query('items')
            .withIndex('by_user_tmdb_active', (q) =>
              q.eq('userId', userId).eq('mediaType', 'movie').eq('deletingAt', undefined),
            )
            .filter((q) => q.neq(q.field('status'), 'dropped'))
            .take(checkNextMediaCatalog ? COLD_DIRECT_LIMIT + 1 : 1)
        : Promise.resolve([]),
    ]);
    const nextMediaType = movieSample.length > 0 ? ('movie' as const) : null;
    let nextMediaCatalog: { needsCatalog: boolean; refreshedAt: number } | undefined;
    if (checkNextMediaCatalog && movieSample.length > DIRECT_LIBRARY_LIMIT) {
      const movieCatalog = await ctx.db
        .query('calendarMonths')
        .withIndex('by_region_month', (q) =>
          q.eq('region', catalogRegion(region, 'movie')).eq('month', month),
        )
        .unique();
      if (movieCatalog?.version) {
        nextMediaCatalog = { needsCatalog: true, refreshedAt: movieCatalog.refreshedAt };
      } else {
        const movieHasPendingOrFailed = Boolean(
          movieCatalog?.discoveryError ||
          (movieCatalog?.leaseToken && movieCatalog?.stagingVersion),
        );
        if (movieSample.length > COLD_DIRECT_LIMIT || movieHasPendingOrFailed) {
          nextMediaCatalog = { needsCatalog: true, refreshedAt: 0 };
        }
      }
    }
    const directPage = async () => {
      const titles = (
        await Promise.all(library.map((item) => savedTitle(ctx, item, month, region)))
      ).filter((entry): entry is NonNullable<typeof entry> => entry !== null);
      const currentVersion = `library:${JSON.stringify(titles.map(({ item }) => item.tmdbId))}`;
      if (offset !== 0 || (version && version !== currentVersion))
        throw new Error('Release dates changed. Please retry the calendar.');
      return {
        catalog: null,
        direct: true,
        version: currentVersion,
        nextOffset: null,
        titles,
        emptyLibrary: titles.length === 0,
        nextMediaType,
        ...(nextMediaCatalog && { nextMediaCatalog }),
      };
    };
    if (library.length <= DIRECT_LIBRARY_LIMIT) return directPage();
    if (version?.startsWith('library:') && library.length <= COLD_DIRECT_LIMIT) return directPage();
    const catalog = await ctx.db
      .query('calendarMonths')
      .withIndex('by_region_month', (q) =>
        q.eq('region', catalogRegion(region, mediaType)).eq('month', month),
      )
      .unique();
    if (!catalog?.version) {
      const hasPendingOrFailedDiscovery = Boolean(
        catalog?.discoveryError || (catalog?.leaseToken && catalog?.stagingVersion),
      );
      if (library.length <= COLD_DIRECT_LIMIT && !hasPendingOrFailedDiscovery) return directPage();
      return {
        catalog: null,
        direct: false,
        version: '',
        nextOffset: null,
        titles: [],
        emptyLibrary: false,
        nextMediaType,
        ...(nextMediaCatalog && { nextMediaCatalog }),
      };
    }
    if (version && version !== catalog.version)
      throw new Error('Release dates changed. Please retry the calendar.');
    const candidateCount = catalog.candidateCount;
    if (offset > candidateCount) throw new Error('Invalid calendar cursor');
    const matches = [];
    let consumed = 0;
    const scanLimit = Math.min(1500, candidateCount - offset);
    // For a bounded library, intersect candidates in memory (via one range scan when the
    // candidate window is compact, or via per-title index probes when the catalog is much
    // larger than the library). Preserve ordinal cursors and the 100-match page cap.
    if (scanLimit > 0) {
      const tail = await ctx.db
        .query('items')
        .withIndex('by_user_tmdb_active', (q) =>
          q
            .eq('userId', userId)
            .eq('mediaType', mediaType)
            .eq('deletingAt', undefined)
            .gt('tmdbId', library[library.length - 1]!.tmdbId),
        )
        .filter((q) => q.neq(q.field('status'), 'dropped'))
        .take(PAGE_PROBE_LIBRARY_LIMIT + 1 - library.length);
      const boundedLibrary = [...library, ...tail];
      if (boundedLibrary.length <= PAGE_PROBE_LIBRARY_LIMIT) {
        if (scanLimit <= boundedLibrary.length * 4) {
          const libraryByTmdbId = new Map(boundedLibrary.map((item) => [item.tmdbId, item]));
          const batch = await ctx.db
            .query('calendarCandidates')
            .withIndex('by_catalog_ordinal', (q) =>
              q
                .eq('region', catalog.region)
                .eq('month', month)
                .eq('version', catalog.version)
                .gte('ordinal', offset),
            )
            .take(scanLimit);
          if (!batch.length) throw new Error('Release catalog is incomplete. Please retry.');
          const matchedItems: Doc<'items'>[] = [];
          let batchConsumed = 0;
          for (const candidate of batch) {
            batchConsumed += 1;
            const item = libraryByTmdbId.get(candidate.tmdbId);
            if (item) {
              matchedItems.push(item);
              if (matchedItems.length >= 100) break;
            }
          }
          const titles = (
            await Promise.all(matchedItems.map((item) => savedTitle(ctx, item, month, region)))
          ).filter((entry): entry is NonNullable<typeof entry> => entry !== null);
          const next = offset + batchConsumed;
          return {
            emptyLibrary: false,
            direct: false,
            version: catalog.version,
            nextMediaType,
            ...(nextMediaCatalog && { nextMediaCatalog }),
            catalog: { version: catalog.version, refreshedAt: catalog.refreshedAt },
            nextOffset: next < candidateCount ? next : null,
            titles,
          };
        }
        const candidates = await Promise.all(
          boundedLibrary.map(async (item) => {
            const candidate = await ctx.db
              .query('calendarCandidates')
              .withIndex('by_catalog_title', (q) =>
                q
                  .eq('region', catalog.region)
                  .eq('month', month)
                  .eq('version', catalog.version)
                  .eq('mediaType', mediaType)
                  .eq('tmdbId', item.tmdbId),
              )
              .unique();
            return candidate &&
              candidate.ordinal >= offset &&
              candidate.ordinal < offset + scanLimit
              ? { item, ordinal: candidate.ordinal }
              : null;
          }),
        );
        const ordered = candidates
          .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
          .sort((a, b) => a.ordinal - b.ordinal);
        const pageSlice = ordered.slice(0, 100);
        const titles = (
          await Promise.all(pageSlice.map(({ item }) => savedTitle(ctx, item, month, region)))
        ).filter((entry): entry is NonNullable<typeof entry> => entry !== null);
        const next = ordered.length > 100 ? pageSlice[99]!.ordinal + 1 : offset + scanLimit;
        return {
          emptyLibrary: false,
          direct: false,
          version: catalog.version,
          nextMediaType,
          ...(nextMediaCatalog && { nextMediaCatalog }),
          catalog: { version: catalog.version, refreshedAt: catalog.refreshedAt },
          nextOffset: next < candidateCount ? next : null,
          titles,
        };
      }
    }
    while (consumed < scanLimit && matches.length < 100) {
      const size = Math.min(100 - matches.length, scanLimit - consumed);
      const batch = await ctx.db
        .query('calendarCandidates')
        .withIndex('by_catalog_ordinal', (q) =>
          q
            .eq('region', catalog.region)
            .eq('month', month)
            .eq('version', catalog.version)
            .gte('ordinal', offset + consumed),
        )
        .take(size);
      if (!batch.length) throw new Error('Release catalog is incomplete. Please retry.');
      const found = await Promise.all(
        batch.map(async (candidate) => {
          const item = await ctx.db
            .query('items')
            .withIndex('by_user_tmdb_active', (q) =>
              q
                .eq('userId', userId)
                .eq('mediaType', candidate.mediaType)
                .eq('deletingAt', undefined)
                .eq('tmdbId', candidate.tmdbId),
            )
            .unique();
          return item ? savedTitle(ctx, item, month, region) : null;
        }),
      );
      matches.push(...found.filter((match): match is NonNullable<typeof match> => match !== null));
      consumed += batch.length;
    }
    const next = offset + consumed;
    return {
      emptyLibrary: false,
      direct: false,
      version: catalog.version,
      nextMediaType,
      ...(nextMediaCatalog && { nextMediaCatalog }),
      catalog: { version: catalog.version, refreshedAt: catalog.refreshedAt },
      nextOffset: next < candidateCount ? next : null,
      titles: matches,
    };
  },
});

export const prune = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    // Retain the previous UTC month for devices that have not crossed the month boundary yet.
    const now = new Date(Date.now());
    const cutoff = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
      .toISOString()
      .slice(0, 7);
    const months = await ctx.db
      .query('calendarMonths')
      .withIndex('by_month', (q) => q.lt('month', cutoff))
      .take(5);
    const schedules = await ctx.db
      .query('calendarSchedules')
      .withIndex('by_month', (q) => q.lt('month', cutoff))
      .take(5);
    const candidates = await ctx.db
      .query('calendarCandidates')
      .withIndex('by_month', (q) => q.lt('month', cutoff))
      .take(100);
    const chunks = await ctx.db
      .query('calendarReleaseChunks')
      .withIndex('by_month', (q) => q.lt('month', cutoff))
      .take(100);
    for (const row of [...months, ...schedules, ...candidates, ...chunks])
      await ctx.db.delete(row._id);
    if (
      months.length === 5 ||
      schedules.length === 5 ||
      candidates.length === 100 ||
      chunks.length === 100
    )
      await ctx.scheduler.runAfter(0, internal.calendarCatalog.prune, {});
    return null;
  },
});

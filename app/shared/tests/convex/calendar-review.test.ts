import { seedCalendarCatalog, seedCalendarSchedule } from './calendar-fixtures';
import { convexTest } from 'convex-test';
import { getFunctionName } from 'convex/server';
import { Effect } from 'effect';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, internal } from '../../convex/_generated/api';
import type { ActionCtx } from '../../convex/_generated/server';
import { loadTitleSchedulesEffect } from '../../convex/calendarProviders';
import { putBatchNonFatal } from '../../convex/providerSnapshots';
import { loadCalendarPages } from '../../lib/calendar';
import { CalendarCache } from '../../lib/calendarCache';
import schema from '../../convex/schema';

const modules = import.meta.glob('../../convex/**/*.ts');
const now = Date.UTC(2026, 9, 15);
const range = { startDate: '2026-10-01', endDate: '2026-10-31', region: 'CA' };
const episode = {
  id: 'episode:42:1:1:2026-10-20',
  date: '2026-10-20',
  kind: 'episode' as const,
  season: 1,
  episode: 1,
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubEnv('TMDB_API_READ_ACCESS_TOKEN', 'token');
  vi.spyOn(console, 'info').mockImplementation(() => {});
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function setup(mediaType: 'tv' | 'movie' = 'tv', saved = false) {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', { clerkId: 'review' });
    await ctx.db.insert('items', {
      userId,
      mediaType,
      tmdbId: 42,
      title: 'Library title',
      normalizedTitle: 'library title',
      status: 'watchlist',
      isAnime: false,
      timesWatched: 0,
      tags: [],
      rank: 0,
      releaseDate: '2026-10-20',
      createdAt: now,
      updatedAt: now,
    });
    if (saved)
      await seedCalendarSchedule(ctx, {
        key: `CA:2026-10:${mediaType}:42:${mediaType === 'movie' ? '2026-10-20' : ''}`,
        month: '2026-10',
        refreshedAt: now - 7 * 60 * 60_000,
        events:
          mediaType === 'tv'
            ? [episode]
            : [{ id: 'movie:42:2026-10-20', date: '2026-10-20', kind: 'movie' }],
      });
  });
  return { t, viewer: t.withIdentity({ subject: 'review' }) };
}

describe('calendar review regressions', () => {
  it('loads a cold small library without discovery, including episode zero', async () => {
    const episodeNumber = 0;
    const { t, viewer } = await setup();
    const fetch = vi.fn(
      async (input: string) =>
        new Response(
          JSON.stringify(
            input.endsWith('/season/1')
              ? {
                  episodes: [
                    { air_date: episode.date, season_number: 1, episode_number: episodeNumber },
                  ],
                }
              : { seasons: [{ season_number: 1, air_date: '2026-10-01' }] },
          ),
        ),
    );
    vi.stubGlobal('fetch', fetch);
    const saved = await viewer.action(api.calendar.upcoming, { ...range, cachedOnly: true });
    expect(saved).toMatchObject({ events: [], needsRefresh: true });
    expect(fetch).not.toHaveBeenCalled();
    const result = await viewer.action(api.calendar.upcoming, range);
    expect(result.events).toMatchObject([
      { ...episode, episode: episodeNumber, id: `episode:42:1:${episodeNumber}:${episode.date}` },
    ]);
    expect(result.nextCursor).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls.every(([url]) => !url.includes('/discover/'))).toBe(true);
    expect(await t.run((ctx) => ctx.db.query('calendarMonths').collect())).toEqual([]);
    await viewer.action(api.calendar.upcoming, range);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each(['title', 'season'])(
    'keeps saved releases when the %s response is malformed',
    async (part) => {
      const { viewer } = await setup('tv', true);
      vi.stubGlobal(
        'fetch',
        vi.fn(
          async (input: string) =>
            new Response(
              JSON.stringify(
                part === 'title' || input.endsWith('/season/1')
                  ? {}
                  : { seasons: [{ season_number: 1 }] },
              ),
            ),
        ),
      );
      const result = await viewer.action(api.calendar.upcoming, range);
      expect(result.events).toMatchObject([episode]);
      expect(result.failedTitles.count).toBe(1);
      expect(
        await viewer.action(api.calendar.upcoming, { ...range, cachedOnly: true }),
      ).toMatchObject({
        events: [episode],
        needsRefresh: true,
      });
    },
  );

  it('removes moved episodes even when a different season fails and the replacement is empty', async () => {
    const { viewer } = await setup('tv', true);
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async (input: string) =>
          new Response(
            JSON.stringify(
              new URL(input).searchParams.has('append_to_response')
                ? {
                    'season/1': {
                      episodes: [{ air_date: '2026-11-01', season_number: 1, episode_number: 1 }],
                    },
                  }
                : { seasons: [{ season_number: 0 }, { season_number: 1 }] },
            ),
          ),
      ),
    );
    const result = await viewer.action(api.calendar.upcoming, range);
    expect(result.events).toEqual([]);
    expect(result.failedTitles.count).toBe(1);
    expect(
      await viewer.action(api.calendar.upcoming, { ...range, cachedOnly: true }),
    ).toMatchObject({
      events: [],
      needsRefresh: true,
    });
  });

  it('uses a known regional movie date instead of falling back to a different month worldwide', async () => {
    const { t, viewer } = await setup('movie');
    const fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            results: [
              {
                iso_3166_1: 'CA',
                release_dates: [{ type: 3, release_date: '2026-11-01T00:00:00.000Z' }],
              },
            ],
          }),
        ),
    );
    vi.stubGlobal('fetch', fetch);
    expect((await viewer.action(api.calendar.upcoming, range)).events).toEqual([]);
    expect(
      (
        await viewer.action(api.calendar.upcoming, {
          ...range,
          startDate: '2026-11-01',
          endDate: '2026-11-30',
        })
      ).events,
    ).toMatchObject([{ date: '2026-11-01', kind: 'movie' }]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await t.run((ctx) => ctx.db.query('requestThrottle').first())).toMatchObject({
      count: 1,
    });
  });

  it('does not cache malformed movie releases as an authoritative empty schedule', async () => {
    const { viewer } = await setup('movie', true);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ results: {} }))),
    );
    const result = await viewer.action(api.calendar.upcoming, range);
    expect(result.events).toMatchObject([{ kind: 'movie', date: '2026-10-20' }]);
    expect(result.failedTitles.count).toBe(1);
  });

  it('keeps snapshot batch reads and writes within Convex 16 MiB transaction limits', async () => {
    const t = convexTest({ schema, modules, transactionLimits: true });
    // Each payload is ~550 KiB (well below 700 KiB MAX_SNAPSHOT_BYTES, large enough to
    // exceed 16 MiB if batches are too wide).
    const largeValue = Array.from({ length: 1800 }, (_, i) => ({
      date: '2026-10-10',
      season: 1,
      episode: i + 1,
      name: 'x'.repeat(240),
    }));
    const keys = Array.from({ length: 20 }, (_, i) => `calendar:season:${i + 1}:1`);
    await putBatchNonFatal(
      { runMutation: t.mutation },
      keys.map((key) => ({ key, value: largeValue })),
      'calendar',
    );
    // Reading 20 large snapshots in one batch and replacing 20 existing large snapshots
    // with empty arrays both stay under Convex 16 MiB transaction limits and persist.
    const read = await t.query(internal.providerSnapshots.getCalendarSnapshots, { keys });
    expect(read).toHaveLength(20);
    expect(read.every((row) => row?.entry.kind === 'calendarSeason')).toBe(true);
    await putBatchNonFatal(
      { runMutation: t.mutation },
      keys.map((key) => ({ key, value: [] })),
      'calendar',
    );
    const replaced = await t.query(internal.providerSnapshots.getCalendarSnapshots, { keys });
    expect(
      replaced.every((row) => row?.entry.kind === 'calendarSeason' && row.entry.value.length === 0),
    ).toBe(true);
  });

  it('drains a sibling discovery worker when the other media catalog is already pending', async () => {
    const t = convexTest({ schema, modules, transactionLimits: true });
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { clerkId: 'parallel-drain' });
      for (let id = 1; id <= 61; id++) {
        await ctx.db.insert('items', {
          userId,
          mediaType: 'tv',
          tmdbId: id,
          title: `Show ${id}`,
          normalizedTitle: `show ${id}`,
          status: 'watching',
          isAnime: false,
          timesWatched: 0,
          tags: [],
          rank: id,
          createdAt: now,
          updatedAt: now,
        });
        await ctx.db.insert('items', {
          userId,
          mediaType: 'movie',
          tmdbId: 500 + id,
          title: `Movie ${id}`,
          normalizedTitle: `movie ${id}`,
          status: 'watchlist',
          isAnime: false,
          timesWatched: 0,
          tags: [],
          rank: 100 + id,
          createdAt: now,
          updatedAt: now,
        });
      }
    });
    // Pre-claim TV so TV discovery returns pending while Movie claims a new inline lease.
    await t.mutation(internal.calendarCatalog.claim, {
      month: '2026-10',
      region: 'tv',
      token: 'other-worker',
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const url = new URL(input);
        if (url.pathname.endsWith('/discover/movie')) {
          return new Response(JSON.stringify({ total_pages: 1, results: [{ id: 501 }] }));
        }
        return new Response(
          JSON.stringify({
            results: [
              {
                iso_3166_1: 'CA',
                release_dates: [{ type: 3, release_date: '2026-10-18T00:00:00Z' }],
              },
            ],
          }),
        );
      }),
    );
    const result = await t
      .withIdentity({ subject: 'parallel-drain' })
      .action(api.calendar.upcoming, range);
    // Movie worker must have finished publishing and its release must be returned.
    const movieCatalog = await t.query(internal.calendarCatalog.metadata, {
      month: '2026-10',
      region: 'movie:CA',
    });
    expect(movieCatalog?.version).toBeTruthy();
    expect(result.events).toMatchObject([{ tmdbId: 501, date: '2026-10-18' }]);
    expect(result.refreshPending).toBe(true);
    expect(result.retryAfterMs).toBe(250);
    expect(result.needsRefresh).toBe(true);
    expect(result.failedTitles.count).toBe(0);
    expect(result.nextCursor).toEqual({
      month: '2026-10',
      offset: 0,
      version: '',
      resolvedMedia: 'movie',
    });
  });

  it('rereads authoritative published releases when a competing writer wins the schedule fence', async () => {
    const { t, viewer } = await setup('tv', false);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        if (input.endsWith('/season/1')) {
          // Competing writer publishes a newer release while this action is fetching.
          await t.mutation(internal.calendarScheduleStore.saveBatch, {
            schedules: [
              {
                key: 'CA:2026-10:tv:42:',
                month: '2026-10',
                token: 'newer-writer',
                refreshedAt: now + 5_000,
                events: [
                  {
                    id: 'episode:42:1:2:2026-10-22',
                    date: '2026-10-22',
                    kind: 'episode',
                    season: 1,
                    episode: 2,
                  },
                ],
              },
            ],
          });
          return new Response(
            JSON.stringify({
              episodes: [{ air_date: '2026-10-01', season_number: 1, episode_number: 1 }],
            }),
          );
        }
        return new Response(
          JSON.stringify({ seasons: [{ season_number: 1, air_date: '2026-10-01' }] }),
        );
      }),
    );
    const result = await viewer.action(api.calendar.upcoming, range);
    expect(result.events).toMatchObject([{ date: '2026-10-22', episode: 2 }]);
    expect(result.needsRefresh).toBeUndefined();
  });

  it('retains valid TV schedules when movie discovery fails permanently', async () => {
    const t = convexTest({ schema, modules, transactionLimits: true });
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { clerkId: 'partial-catalog' });
      await ctx.db.insert('items', {
        userId,
        mediaType: 'tv',
        tmdbId: 42,
        title: 'Valid show',
        normalizedTitle: 'valid show',
        status: 'watching',
        isAnime: false,
        timesWatched: 0,
        tags: [],
        rank: 0,
        createdAt: now,
        updatedAt: now,
      });
      for (let id = 1; id <= 61; id++) {
        await ctx.db.insert('items', {
          userId,
          mediaType: 'movie',
          tmdbId: 1000 + id,
          title: `Movie ${id}`,
          normalizedTitle: `movie ${id}`,
          status: 'watchlist',
          isAnime: false,
          timesWatched: 0,
          tags: [],
          rank: id,
          createdAt: now,
          updatedAt: now,
        });
      }
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const url = new URL(input);
        if (url.pathname.endsWith('/discover/movie')) {
          return new Response(JSON.stringify({ total_pages: 501, results: [] }));
        }
        if (url.pathname.endsWith('/season/1')) {
          return new Response(
            JSON.stringify({
              episodes: [{ air_date: '2026-10-20', season_number: 1, episode_number: 1 }],
            }),
          );
        }
        return new Response(
          JSON.stringify({ seasons: [{ season_number: 1, air_date: '2026-10-01' }] }),
        );
      }),
    );
    const result = await t
      .withIdentity({ subject: 'partial-catalog' })
      .action(api.calendar.upcoming, range);
    expect(result.events).toMatchObject([{ title: 'Valid show', date: '2026-10-20' }]);
    expect(result.needsRefresh).toBe(true);
    expect(result.failedTitles.count).toBe(1);
  });

  it('expires prepaid provider reservations when crossing the distributed rate-limit window', async () => {
    const t = convexTest({ schema, modules, transactionLimits: true });
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { clerkId: 'window-expiry' });
      for (let id = 1; id <= 5; id++) {
        await ctx.db.insert('items', {
          userId,
          mediaType: 'tv',
          tmdbId: id,
          title: `Show ${id}`,
          normalizedTitle: `show ${id}`,
          status: 'watching',
          isAnime: false,
          timesWatched: 0,
          tags: [],
          rank: id,
          createdAt: now,
          updatedAt: now,
        });
      }
    });
    let advanced = false;
    const seasonFetches: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const url = new URL(input);
        if (url.pathname.includes('/season/')) {
          seasonFetches.push(url.pathname);
          return new Response(JSON.stringify({ episodes: [] }));
        }
        if (!advanced) {
          advanced = true;
          // Cross the 60s window and exhaust the new window completely before stage 3 seasons run.
          vi.setSystemTime(now + 60_001);
          await t.run(async (ctx) => {
            const row = await ctx.db
              .query('requestThrottle')
              .withIndex('by_key', (q) => q.eq('key', 'tmdb-global'))
              .unique();
            await ctx.db.patch(row!._id, { windowStart: now + 60_001, count: 300 });
          });
        }
        return new Response(
          JSON.stringify({ seasons: [{ season_number: 1, air_date: '2026-10-01' }] }),
        );
      }),
    );
    const result = await t
      .withIdentity({ subject: 'window-expiry' })
      .action(api.calendar.upcoming, range);
    expect(seasonFetches).toEqual([]);
    expect(result.retryAfterMs).toBe(60_000);
    expect(result.failedTitles.count).toBe(5);
  });

  it('handles both shrinking and growing discovery page totals cleanly', async () => {
    const t = convexTest({ schema, modules, transactionLimits: true });
    const job = { month: '2026-10', region: 'tv', token: 'shrink' };
    await t.mutation(internal.calendarCatalog.claim, job);
    await t.mutation(internal.calendarRefresh.checkpoint, {
      ...job,
      feed: 0,
      page: 1,
      totalPages: 3,
      candidates: [{ tmdbId: 1, mediaType: 'tv' }],
    });
    // Resuming page 2 after total_pages shrank to 1 must publish cleanly.
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ total_pages: 1, results: [] }))),
    );
    await t.action(internal.calendarDiscovery.continueDiscovery, job);
    expect(
      await t.query(internal.calendarCatalog.metadata, { month: '2026-10', region: 'tv' }),
    ).toMatchObject({ version: 'shrink' });

    // Dual-feed movie discovery must not publish early when page 2 expands total_pages to 3.
    const movieJob = { month: '2026-10', region: 'movie:CA', token: 'grow' };
    await t.mutation(internal.calendarCatalog.claim, movieJob);
    const requestedPages: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const url = new URL(input);
        const feed = url.searchParams.has('region') ? 'regional' : 'primary';
        const page = Number(url.searchParams.get('page'));
        requestedPages.push(`${feed}:${page}`);
        const totalPages = feed === 'regional' && page >= 2 ? 3 : 2;
        return new Response(
          JSON.stringify({
            total_pages: totalPages,
            results: [{ id: (feed === 'regional' ? 100 : 200) + page }],
          }),
        );
      }),
    );
    await t.action(internal.calendarDiscovery.continueDiscovery, movieJob);
    expect(requestedPages).toContain('regional:3');
    const candidates = await t.run((ctx) =>
      ctx.db
        .query('calendarCandidates')
        .withIndex('by_catalog_ordinal', (q) =>
          q.eq('region', 'movie:CA').eq('month', '2026-10').eq('version', 'grow'),
        )
        .collect(),
    );
    expect(candidates.map((c) => c.tmdbId)).toContain(103);
  });

  it('isolates rejected stage-2 season snapshot queries to the affected TV show only', async () => {
    let queryCalls = 0;
    const context = {
      runQuery: async (ref: unknown, args: { keys?: string[] }) => {
        queryCalls += 1;
        if (
          getFunctionName(ref as Parameters<typeof getFunctionName>[0]) ===
            'providerSnapshots:getCalendarSnapshots' &&
          args.keys?.some((key) => key.startsWith('calendar:season:'))
        ) {
          throw new Error('Transient snapshot query error');
        }
        return (args.keys ?? []).map(() => null);
      },
      runMutation: async () => ({ amount: 5, expiresAt: now + 60_000 }),
    } as unknown as ActionCtx;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        if (input.includes('/movie/10/release_dates')) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  iso_3166_1: 'CA',
                  release_dates: [{ type: 3, release_date: '2026-10-15T00:00:00Z' }],
                },
              ],
            }),
          );
        }
        return new Response(
          JSON.stringify({ seasons: [{ season_number: 1, air_date: '2026-10-01' }] }),
        );
      }),
    );
    const loaded = await Effect.runPromise(
      loadTitleSchedulesEffect(
        context,
        [
          {
            item: { tmdbId: 10, title: 'Working movie', mediaType: 'movie', status: 'watchlist' },
            hasSavedSchedule: false,
          },
          {
            item: { tmdbId: 20, title: 'Snapshot-error show', mediaType: 'tv', status: 'watching' },
            hasSavedSchedule: false,
          },
        ],
        '2026-10-01',
        '2026-10-31',
        'CA',
        false,
      ),
    );
    expect(queryCalls).toBeGreaterThanOrEqual(2);
    expect(loaded.results[0]).toMatchObject({
      failed: false,
      events: [{ tmdbId: 10, date: '2026-10-15' }],
    });
    expect(loaded.results[1]).toMatchObject({
      failed: true,
      missingSeasons: [1],
      events: [],
    });
  });

  it('does not refetch or double-count failed titles when falling back to pagination over 500 events', async () => {
    const t = convexTest({ schema, modules, transactionLimits: true });
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { clerkId: 'overflow-fallback' });
      for (const [tmdbId, title] of [
        [1, 'Mega show'],
        [2, 'Broken show'],
      ] as const) {
        await ctx.db.insert('items', {
          userId,
          mediaType: 'tv',
          tmdbId,
          title,
          normalizedTitle: title.toLocaleLowerCase(),
          status: 'watching',
          isAnime: false,
          timesWatched: 0,
          tags: [],
          rank: tmdbId,
          createdAt: now,
          updatedAt: now,
        });
      }
    });
    let brokenFetches = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        if (input.includes('/tv/2')) {
          brokenFetches += 1;
          return new Response('{}', { status: 404 });
        }
        if (input.includes('/season/1')) {
          return new Response(
            JSON.stringify({
              episodes: Array.from({ length: 501 }, (_, i) => ({
                air_date: '2026-10-10',
                season_number: 1,
                episode_number: i + 1,
              })),
            }),
          );
        }
        return new Response(
          JSON.stringify({ seasons: [{ season_number: 1, air_date: '2026-10-01' }] }),
        );
      }),
    );
    const firstPage = await t
      .withIdentity({ subject: 'overflow-fallback' })
      .action(api.calendar.upcoming, range);
    expect(brokenFetches).toBe(1);
    expect(firstPage.events).toHaveLength(500);
    expect(firstPage.nextCursor).not.toBeNull();
    expect(firstPage.failedTitles).toEqual({ count: 1, names: ['Broken show'] });
  });

  it('does not let an earlier deferred snapshot write overwrite a newer provider snapshot', async () => {
    const t = convexTest({ schema, modules, transactionLimits: true });
    await t.mutation(internal.providerSnapshots.putBatch, {
      entries: [
        {
          key: 'calendar:season:42:1',
          entry: {
            kind: 'calendarSeason',
            value: [{ date: '2026-10-22', season: 1, episode: 2, name: 'Newer' }],
          },
          refreshedAt: now + 1_000,
        },
      ],
    });
    await t.mutation(internal.providerSnapshots.putBatch, {
      entries: [
        {
          key: 'calendar:season:42:1',
          entry: {
            kind: 'calendarSeason',
            value: [{ date: '2026-10-01', season: 1, episode: 1, name: 'Older' }],
          },
          refreshedAt: now,
        },
      ],
    });
    const stored = await t.query(internal.providerSnapshots.get, { key: 'calendar:season:42:1' });
    expect(stored).toMatchObject({
      kind: 'calendarSeason',
      refreshedAt: now + 1_000,
      value: [{ date: '2026-10-22', episode: 2, name: 'Newer' }],
    });
  });

  it('prevents an older schedule refresh from overwriting a newer publication sharing the same TV snapshot', async () => {
    const t = convexTest({ schema, modules, transactionLimits: true });
    const key = 'CA:2026-10:tv:42:';
    // Both refreshes share a TV snapshot from `now - 60_000`, so both have equal refreshedAt,
    // but the newer refresh has a newer publishedAt.
    const sharedRefreshedAt = now - 60_000;
    const newerSaved = await t.mutation(internal.calendarScheduleStore.saveBatch, {
      schedules: [
        {
          key,
          month: '2026-10',
          token: 'newer',
          refreshedAt: sharedRefreshedAt,
          publishedAt: now + 2_000,
          events: [{ id: 'ep:2', date: '2026-10-22', kind: 'episode', season: 1, episode: 2 }],
        },
      ],
    });
    expect(newerSaved).toEqual([true]);
    const olderSaved = await t.mutation(internal.calendarScheduleStore.saveBatch, {
      schedules: [
        {
          key,
          month: '2026-10',
          token: 'older',
          refreshedAt: sharedRefreshedAt,
          publishedAt: now + 1_000,
          events: [{ id: 'ep:1', date: '2026-10-01', kind: 'episode', season: 1, episode: 1 }],
        },
      ],
    });
    expect(olderSaved).toEqual([false]);
    expect(
      await t.mutation(internal.calendarScheduleStore.begin, {
        key,
        month: '2026-10',
        token: 'older-chunked',
        refreshedAt: sharedRefreshedAt,
        publishedAt: now + 1_000,
      }),
    ).toBe(false);
    const page = await t.query(internal.calendarScheduleStore.readPage, { key, offset: 0 });
    expect(page.events).toMatchObject([{ id: 'ep:2', date: '2026-10-22' }]);
  });

  it('stamps all 11 appended seasons with the shared HTTP request start time', async () => {
    const t = convexTest({ schema, modules, transactionLimits: true });
    await t.mutation(internal.providerSnapshots.put, {
      key: 'calendar:tv:v2:42',
      entry: {
        kind: 'calendarTvSchedule',
        value: Array.from({ length: 11 }, (_, i) => ({ season: i + 1, airDate: '2026-10-01' })),
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        // A newer season-11 snapshot lands while the older 11-season HTTP request is in flight.
        vi.setSystemTime(now + 1_000);
        await t.mutation(internal.providerSnapshots.put, {
          key: 'calendar:season:42:11',
          entry: {
            kind: 'calendarSeason',
            value: [{ date: '2026-10-25', season: 11, episode: 1, name: 'Newer S11' }],
          },
        });
        return new Response(
          JSON.stringify(
            Object.fromEntries(
              Array.from({ length: 11 }, (_, i) => [
                `season/${i + 1}`,
                {
                  episodes: [
                    {
                      air_date: '2026-10-05',
                      season_number: i + 1,
                      episode_number: 1,
                      name: `Older S${i + 1}`,
                    },
                  ],
                },
              ]),
            ),
          ),
        );
      }),
    );
    const ctx = { runQuery: t.query, runMutation: t.mutation } as unknown as ActionCtx;
    await Effect.runPromise(
      loadTitleSchedulesEffect(
        ctx,
        [
          {
            item: { tmdbId: 42, mediaType: 'tv', title: '11-season show', status: 'watching' },
            hasSavedSchedule: false,
          },
        ],
        '2026-10-01',
        '2026-10-31',
        'CA',
        false,
      ),
    );
    const s11 = await t.query(internal.providerSnapshots.get, { key: 'calendar:season:42:11' });
    expect(s11).toMatchObject({
      refreshedAt: now + 1_000,
      value: [{ date: '2026-10-25', name: 'Newer S11' }],
    });
  });

  it('handles fluctuating discovery totals (3, 4, 3) and failing tail pages without stranding leases', async () => {
    const t = convexTest({ schema, modules, transactionLimits: true });
    // Case 1: concurrent batch reports totals 3, 4, 3 -> must fetch page 4 before publishing.
    const fluctuateJob = { month: '2026-10', region: 'movie:CA', token: 'fluctuate' };
    await t.mutation(internal.calendarCatalog.claim, fluctuateJob);
    const seenPages: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const url = new URL(input);
        const feed = url.searchParams.has('region') ? 'regional' : 'primary';
        const page = Number(url.searchParams.get('page'));
        seenPages.push(`${feed}:${page}`);
        const totalPages = feed === 'regional' ? (page === 2 ? 4 : 3) : 1;
        return new Response(
          JSON.stringify({
            total_pages: totalPages,
            results: [{ id: (feed === 'regional' ? 100 : 200) + page }],
          }),
        );
      }),
    );
    await t.action(internal.calendarDiscovery.continueDiscovery, fluctuateJob);
    expect(seenPages).toContain('regional:4');
    expect(
      await t.query(internal.calendarCatalog.metadata, { month: '2026-10', region: 'movie:CA' }),
    ).toMatchObject({ version: 'fluctuate' });

    // Case 2: regional page 1 reports 3, page 2 reports 2, page 3 fails -> must record failure
    // on regional page 3 and schedule a retry instead of stranding the lease.
    const t2 = convexTest({ schema, modules, transactionLimits: true });
    const strandJob = { month: '2026-10', region: 'movie:CA', token: 'strand' };
    await t2.mutation(internal.calendarCatalog.claim, { ...strandJob, schedule: false });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const url = new URL(input);
        const feed = url.searchParams.has('region') ? 'regional' : 'primary';
        const page = Number(url.searchParams.get('page'));
        if (feed === 'regional' && page === 3) return new Response('{}', { status: 503 });
        const totalPages = feed === 'regional' ? (page === 1 ? 3 : 2) : 1;
        return new Response(
          JSON.stringify({
            total_pages: totalPages,
            results: [{ id: (feed === 'regional' ? 300 : 400) + page }],
          }),
        );
      }),
    );
    const run = t2.action(internal.calendarDiscovery.continueDiscovery, strandJob);
    await vi.advanceTimersByTimeAsync(2_000);
    await run;
    expect(await t2.query(internal.calendarRefresh.progress, strandJob)).toEqual({
      feed: 0,
      page: 3,
    });
    const row = await t2.run((ctx) => ctx.db.query('calendarMonths').unique());
    expect(row?.discoveryFailures).toBe(1);
    const scheduled = await t2.run((ctx) => ctx.db.system.query('_scheduled_functions').collect());
    expect(scheduled.map((fn) => fn.name)).toContain('calendarDiscovery:continueDiscovery');
  });

  it('preserves cold direct-library selection and avoids double-counting failures across overflow pagination', async () => {
    const t = convexTest({ schema, modules, transactionLimits: true });
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { clerkId: 'overflow-direct' });
      // 21 cold TV shows (above 20, below 60) producing 504 releases + 1 failing movie.
      for (let id = 1; id <= 21; id++) {
        await ctx.db.insert('items', {
          userId,
          mediaType: 'tv',
          tmdbId: id,
          title: `Show ${id}`,
          normalizedTitle: `show ${id}`,
          status: 'watching',
          isAnime: false,
          timesWatched: 0,
          tags: [],
          rank: id,
          createdAt: now,
          updatedAt: now,
        });
      }
      await ctx.db.insert('items', {
        userId,
        mediaType: 'movie',
        tmdbId: 9001,
        title: 'Broken movie',
        normalizedTitle: 'broken movie',
        status: 'watchlist',
        isAnime: false,
        timesWatched: 0,
        tags: [],
        rank: 99,
        createdAt: now,
        updatedAt: now,
      });
    });
    let movieCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        if (input.includes('/movie/9001')) {
          movieCalls += 1;
          return new Response('{}', { status: 404 });
        }
        if (input.includes('/season/1')) {
          return new Response(
            JSON.stringify({
              episodes: Array.from({ length: 24 }, (_, i) => ({
                air_date: '2026-10-10',
                season_number: 1,
                episode_number: i + 1,
              })),
            }),
          );
        }
        return new Response(
          JSON.stringify({ seasons: [{ season_number: 1, air_date: '2026-10-01' }] }),
        );
      }),
    );
    const asUser = t.withIdentity({ subject: 'overflow-direct' });
    const full = await loadCalendarPages(
      (args) => asUser.action(api.calendar.upcoming, args),
      range,
      () => {},
    );
    expect(full.events).toHaveLength(21 * 24);
    expect(movieCalls).toBe(1);
    expect(full.failedTitles).toEqual({ count: 1, names: ['Broken movie'] });
  });

  it('preserves direct-library overflow with dropped titles and mid-refresh catalog publication', async () => {
    const t = convexTest({ schema, modules, transactionLimits: true });
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { clerkId: 'overflow-dropped' });
      // 21 active + 40 dropped = 61 raw rows (above COLD_DIRECT_LIMIT=60 raw, <= 60 active).
      for (let id = 1; id <= 21; id++) {
        await ctx.db.insert('items', {
          userId,
          mediaType: 'tv',
          tmdbId: id,
          title: `Active ${id}`,
          normalizedTitle: `active ${id}`,
          status: 'watching',
          isAnime: false,
          timesWatched: 0,
          tags: [],
          rank: id,
          createdAt: now,
          updatedAt: now,
        });
      }
      for (let id = 1001; id <= 1040; id++) {
        await ctx.db.insert('items', {
          userId,
          mediaType: 'tv',
          tmdbId: id,
          title: `Dropped ${id}`,
          normalizedTitle: `dropped ${id}`,
          status: 'dropped',
          isAnime: false,
          timesWatched: 0,
          tags: [],
          rank: id,
          createdAt: now,
          updatedAt: now,
        });
      }
    });
    let catalogPublished = false;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        if (input.includes('/season/1')) {
          if (!catalogPublished) {
            catalogPublished = true;
            // Competing worker publishes an empty TV catalog mid-refresh.
            await t.run((ctx) =>
              seedCalendarCatalog(ctx, {
                month: '2026-10',
                region: 'tv',
                version: 'concurrent-empty',
                refreshedAt: now,
                candidates: [],
              }),
            );
          }
          return new Response(
            JSON.stringify({
              episodes: Array.from({ length: 24 }, (_, i) => ({
                air_date: '2026-10-12',
                season_number: 1,
                episode_number: i + 1,
              })),
            }),
          );
        }
        return new Response(
          JSON.stringify({ seasons: [{ season_number: 1, air_date: '2026-10-01' }] }),
        );
      }),
    );
    const asUser = t.withIdentity({ subject: 'overflow-dropped' });
    const full = await loadCalendarPages(
      (args) => asUser.action(api.calendar.upcoming, args),
      range,
      () => {},
    );
    expect(full.events).toHaveLength(21 * 24);
  });

  it('does not allow a later failed refresh to fence out an earlier successful refresh', async () => {
    vi.useRealTimers();
    let clock = now;
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    const { t, viewer } = await setup('movie', false);
    const staleAt = now - 7 * 60 * 60_000;
    await t.run((ctx) =>
      seedCalendarSchedule(ctx, {
        key: 'CA:2026-10:movie:42:2026-10-20',
        month: '2026-10',
        refreshedAt: staleAt,
        events: [{ id: 'movie:42:2026-10-02', date: '2026-10-02', kind: 'movie' }],
      }),
    );
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let call = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        call += 1;
        if (call === 1) {
          await firstGate;
          return new Response(
            JSON.stringify({
              results: [
                {
                  iso_3166_1: 'CA',
                  release_dates: [{ type: 3, release_date: '2026-10-25T00:00:00Z' }],
                },
              ],
            }),
          );
        }
        return new Response('{}', { status: 503 });
      }),
    );
    // Start request 1 (will succeed with Oct 25), then advance clock and run request 2 (fails).
    const first = viewer.action(api.calendar.upcoming, range);
    await new Promise((resolve) => setTimeout(resolve, 25));
    clock = now + 5_000;
    const second = await viewer.action(api.calendar.upcoming, range);
    expect(second.failedTitles.count).toBe(1);
    expect(second.events).toMatchObject([{ date: '2026-10-02' }]);
    releaseFirst();
    const firstResult = await first;
    expect(firstResult.failedTitles.count).toBe(0);
    expect(firstResult.events).toMatchObject([{ date: '2026-10-25' }]);
    const cached = await viewer.query(api.calendar.cachedMonth, range);
    expect(cached.events).toMatchObject([{ date: '2026-10-25' }]);
  });

  it('preserves discovery coverage when tail responses report higher totals across gaps or movie prefetch', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    // Case 1: 35 TV pages (crosses 30-page batch), page 31 reports 31, page 32 fails,
    // pages 33-35 report 35 -> must NOT publish at 31 and must keep cursor at page 32.
    const t1 = convexTest({ schema, modules, transactionLimits: true });
    const tvJob = { month: '2026-10', region: 'tv', token: 'tv-tail-gap' };
    await t1.mutation(internal.calendarCatalog.claim, { ...tvJob, schedule: false });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const page = Number(new URL(input).searchParams.get('page'));
        if (page === 32) return new Response('{}', { status: 503 });
        return new Response(
          JSON.stringify({
            total_pages: page === 31 ? 31 : 35,
            results: [{ id: 1000 + page }],
          }),
        );
      }),
    );
    const run1 = t1.action(internal.calendarDiscovery.continueDiscovery, tvJob);
    await vi.advanceTimersByTimeAsync(2_000);
    await run1;
    expect(
      await t1.query(internal.calendarCatalog.metadata, { month: '2026-10', region: 'tv' }),
    ).toMatchObject({ version: '' });
    expect(await t1.query(internal.calendarRefresh.progress, tvJob)).toEqual({
      feed: 0,
      page: 32,
    });

    // Case 2: movie prefetch where page 26 shrinks to 26 while prefetched pages 27-30 report 30.
    const t2 = convexTest({ schema, modules, transactionLimits: true });
    const movieJob = { month: '2026-10', region: 'movie:CA', token: 'movie-prefetch-tail' };
    await t2.mutation(internal.calendarCatalog.claim, { ...movieJob, schedule: false });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const url = new URL(input);
        const isRegional = url.searchParams.has('region');
        const page = Number(url.searchParams.get('page'));
        if (!isRegional) {
          return new Response(JSON.stringify({ total_pages: 1, results: [{ id: 9001 }] }));
        }
        // Return 40 items on page 1 so total candidates exceed 1000 and fall into the sequential loop
        // with prefetched pages 2..30 in memory.
        return new Response(
          JSON.stringify({
            total_pages: page === 26 ? 26 : 30,
            results:
              page === 1
                ? Array.from({ length: 40 }, (_, i) => ({ id: 5000 + i }))
                : Array.from({ length: 35 }, (_, i) => ({ id: page * 100 + i })),
          }),
        );
      }),
    );
    await t2.action(internal.calendarDiscovery.continueDiscovery, movieJob);
    const meta = await t2.query(internal.calendarCatalog.metadata, {
      month: '2026-10',
      region: 'movie:CA',
    });
    expect(meta?.version).toBe('movie-prefetch-tail');
    const candidates = await t2.run((ctx) => ctx.db.query('calendarCandidates').collect());
    expect(candidates.some((c) => c.tmdbId === 3000)).toBe(true);
  });

  it('does not put losing client into failed state on a legitimate staggered write race', async () => {
    vi.useRealTimers();
    let clock = now;
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    const { viewer } = await setup('movie', false);
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let call = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        call += 1;
        if (call === 1) await firstGate;
        return new Response(
          JSON.stringify({
            results: [
              {
                iso_3166_1: 'CA',
                release_dates: [{ type: 3, release_date: '2026-10-18T00:00:00Z' }],
              },
            ],
          }),
        );
      }),
    );
    const cacheA = new CalendarCache();
    const cacheB = new CalendarCache();
    const loadA = cacheA.load(
      '2026-10',
      'CA',
      (args) => viewer.action(api.calendar.upcoming, args),
      false,
      (args) => viewer.query(api.calendar.cachedMonth, args),
    );
    await new Promise((resolve) => setTimeout(resolve, 25));
    clock = now + 2_000;
    await cacheB.load(
      '2026-10',
      'CA',
      (args) => viewer.action(api.calendar.upcoming, args),
      false,
      (args) => viewer.query(api.calendar.cachedMonth, args),
    );
    releaseFirst();
    await loadA;
    expect(cacheA.get('2026-10', 'CA')).toMatchObject({
      state: 'ready',
      error: false,
      result: { events: [{ date: '2026-10-18' }], failedTitles: { count: 0 } },
    });
    expect(cacheB.get('2026-10', 'CA')).toMatchObject({
      state: 'ready',
      error: false,
      result: { events: [{ date: '2026-10-18' }], failedTitles: { count: 0 } },
    });
  });

  it('does not repeatedly fetch failed sibling movies while polling pending TV discovery', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const t = convexTest({ schema, modules, transactionLimits: true });
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { clerkId: 'pending-sibling' });
      for (let id = 1; id <= 61; id++) {
        await ctx.db.insert('items', {
          userId,
          mediaType: 'tv',
          tmdbId: id,
          title: `Show ${id}`,
          normalizedTitle: `show ${id}`,
          status: 'watching',
          isAnime: false,
          timesWatched: 0,
          tags: [],
          rank: id,
          createdAt: now,
          updatedAt: now,
        });
      }
      for (let id = 5001; id <= 5060; id++) {
        await ctx.db.insert('items', {
          userId,
          mediaType: 'movie',
          tmdbId: id,
          title: `Broken Movie ${id}`,
          normalizedTitle: `broken movie ${id}`,
          status: 'watchlist',
          isAnime: false,
          timesWatched: 0,
          tags: [],
          rank: id,
          createdAt: now,
          updatedAt: now,
        });
      }
    });
    // Hold an active TV discovery lease so polls 1-3 see TV pending.
    await t.mutation(internal.calendarCatalog.claim, {
      month: '2026-10',
      region: 'tv',
      token: 'held-tv-lease',
      schedule: false,
    });
    let movieHttpCalls = 0;
    let actionPolls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        if (input.includes('/movie/')) {
          movieHttpCalls += 1;
          return new Response('{}', { status: 404 });
        }
        if (input.includes('/season/1')) {
          return new Response(
            JSON.stringify({
              episodes: [{ air_date: '2026-10-20', season_number: 1, episode_number: 1 }],
            }),
          );
        }
        return new Response(
          JSON.stringify({ seasons: [{ season_number: 1, air_date: '2026-10-01' }] }),
        );
      }),
    );
    const asUser = t.withIdentity({ subject: 'pending-sibling' });
    const loadPromise = loadCalendarPages(
      async (args) => {
        actionPolls += 1;
        if (actionPolls === 4) {
          await t.mutation(internal.calendarRefresh.checkpoint, {
            month: '2026-10',
            region: 'tv',
            token: 'held-tv-lease',
            feed: 0,
            page: 1,
            totalPages: 1,
            candidates: [{ mediaType: 'tv', tmdbId: 1 }],
            scheduleNext: false,
          });
        }
        return asUser.action(api.calendar.upcoming, args);
      },
      range,
      () => {},
    );
    await vi.advanceTimersByTimeAsync(5_000);
    const result = await loadPromise;
    expect(actionPolls).toBe(4);
    expect(movieHttpCalls).toBe(60);
    expect(result.events).toMatchObject([{ tmdbId: 1, date: '2026-10-20' }]);
    expect(result.failedTitles.count).toBe(60);
  });

  it('does not commit stale pending-catalog TV events as resolved progress before TV discovery replaces them', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const t = convexTest({ schema, modules, transactionLimits: true });
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { clerkId: 'stale-pending-tv' });
      for (let id = 1; id <= 61; id++) {
        await ctx.db.insert('items', {
          userId,
          mediaType: 'tv',
          tmdbId: id,
          title: `Show ${id}`,
          normalizedTitle: `show ${id}`,
          status: 'watching',
          isAnime: false,
          timesWatched: 0,
          tags: [],
          rank: id,
          createdAt: now,
          updatedAt: now,
        });
      }
      await ctx.db.insert('items', {
        userId,
        mediaType: 'movie',
        tmdbId: 8001,
        title: 'Fresh Movie',
        normalizedTitle: 'fresh movie',
        status: 'watchlist',
        isAnime: false,
        timesWatched: 0,
        tags: [],
        rank: 99,
        createdAt: now,
        updatedAt: now,
      });
      // Seed a STALE TV catalog containing Show 1 with a fresh saved schedule, plus a fresh movie schedule.
      await seedCalendarCatalog(ctx, {
        month: '2026-10',
        region: 'tv',
        version: 'stale-tv-v1',
        refreshedAt: now - 7 * 60 * 60_000,
        candidates: [{ mediaType: 'tv', tmdbId: 1 }],
      });
      await seedCalendarSchedule(ctx, {
        key: 'CA:2026-10:tv:1:',
        month: '2026-10',
        refreshedAt: now,
        events: [{ id: 'episode:1:1:1:2026-10-05', date: '2026-10-05', kind: 'episode' }],
      });
      await seedCalendarSchedule(ctx, {
        key: 'CA:2026-10:movie:8001:',
        month: '2026-10',
        refreshedAt: now,
        events: [{ id: 'movie:8001:2026-10-19', date: '2026-10-19', kind: 'movie' }],
      });
    });
    // Hold an active TV discovery lease so poll 1 sees TV pending.
    await t.mutation(internal.calendarCatalog.claim, {
      month: '2026-10',
      region: 'tv',
      token: 'tv-refresh-lease',
      schedule: false,
    });
    let polls = 0;
    const asUser = t.withIdentity({ subject: 'stale-pending-tv' });
    const loadPromise = loadCalendarPages(
      async (args) => {
        polls += 1;
        if (polls === 2) {
          // New TV catalog drops Show 1 completely.
          await t.mutation(internal.calendarRefresh.checkpoint, {
            month: '2026-10',
            region: 'tv',
            token: 'tv-refresh-lease',
            feed: 0,
            page: 1,
            totalPages: 1,
            candidates: [],
            scheduleNext: false,
          });
        }
        return asUser.action(api.calendar.upcoming, args);
      },
      range,
      () => {},
    );
    await vi.advanceTimersByTimeAsync(1_000);
    const completed = await loadPromise;
    expect(polls).toBe(2);
    expect(completed.events).toMatchObject([{ tmdbId: 8001, date: '2026-10-19' }]);
    expect(completed.events.some((e) => e.tmdbId === 1)).toBe(false);
  });

  it('scopes skipRefresh to loaded media types when TV overflows 500 events while movie discovery is pending', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    const t = convexTest({ schema, modules, transactionLimits: true });
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', { clerkId: 'overflow-pending-movie' });
      for (let id = 1; id <= 21; id++) {
        await ctx.db.insert('items', {
          userId,
          mediaType: 'tv',
          tmdbId: id,
          title: `Show ${id}`,
          normalizedTitle: `show ${id}`,
          status: 'watching',
          isAnime: false,
          timesWatched: 0,
          tags: [],
          rank: id,
          createdAt: now,
          updatedAt: now,
        });
      }
      for (let id = 5001; id <= 5061; id++) {
        await ctx.db.insert('items', {
          userId,
          mediaType: 'movie',
          tmdbId: id,
          title: `Movie ${id}`,
          normalizedTitle: `movie ${id}`,
          status: 'watchlist',
          isAnime: false,
          timesWatched: 0,
          tags: [],
          rank: 100 + id,
          createdAt: now,
          updatedAt: now,
        });
      }
    });
    // Hold movie discovery lease during the initial TV overflow call.
    await t.mutation(internal.calendarCatalog.claim, {
      month: '2026-10',
      region: 'movie:CA',
      token: 'movie-overflow-lease',
      schedule: false,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        if (input.includes('/movie/5001')) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  iso_3166_1: 'CA',
                  release_dates: [{ type: 3, release_date: '2026-10-21T00:00:00Z' }],
                },
              ],
            }),
          );
        }
        if (input.includes('/season/1')) {
          return new Response(
            JSON.stringify({
              episodes: Array.from({ length: 24 }, (_, i) => ({
                air_date: '2026-10-12',
                season_number: 1,
                episode_number: i + 1,
              })),
            }),
          );
        }
        return new Response(
          JSON.stringify({ seasons: [{ season_number: 1, air_date: '2026-10-01' }] }),
        );
      }),
    );
    const asUser = t.withIdentity({ subject: 'overflow-pending-movie' });
    let callCount = 0;
    const completed = await loadCalendarPages(
      async (args) => {
        callCount += 1;
        if (callCount === 2) {
          // Movie discovery completes before the movie continuation page runs.
          await t.mutation(internal.calendarRefresh.checkpoint, {
            month: '2026-10',
            region: 'movie:CA',
            token: 'movie-overflow-lease',
            feed: 0,
            endFeed: 1,
            page: 1,
            endPage: 1,
            totalPages: 1,
            candidates: [{ mediaType: 'movie', tmdbId: 5001 }],
            scheduleNext: false,
          });
        }
        return asUser.action(api.calendar.upcoming, args);
      },
      range,
      () => {},
    );
    expect(completed.events).toHaveLength(21 * 24 + 1);
    expect(completed.events.some((e) => e.tmdbId === 5001 && e.date === '2026-10-21')).toBe(true);
  });
});

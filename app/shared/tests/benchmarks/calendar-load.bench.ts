import { convexTest } from 'convex-test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../../convex/_generated/api';
import schema from '../../convex/schema';
import { CalendarCache } from '../../lib/calendarCache';
import type { CalendarCachedFetch, CalendarFetch } from '../../lib/calendar';
import { seedCalendarCatalog, seedCalendarSchedule } from '../convex/calendar-fixtures';

const modules = import.meta.glob('../../convex/**/*.ts');
const TMDB_LATENCY_MS = Number(process.env.BENCH_TMDB_MS ?? 80);
const ACTION_RTT_MS = Number(process.env.BENCH_ACTION_RTT_MS ?? 60);
const QUERY_RTT_MS = Number(process.env.BENCH_QUERY_RTT_MS ?? 25);

const sleep = (ms: number) =>
  ms > 0 ? new Promise<void>((resolve) => setTimeout(resolve, ms)) : Promise.resolve();

type TmdbMockOptions = {
  tvDiscoveryPages: number;
  movieRegionalPages: number;
  moviePrimaryPages: number;
  activeTvIds: Set<number>;
  activeMovieIds: Set<number>;
  endedTvSeasons?: number;
  activeTvSeasons?: number;
};

function installTmdbMock(options: TmdbMockOptions) {
  let httpCalls = 0;
  let maxConcurrent = 0;
  let inFlight = 0;

  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    httpCalls += 1;
    inFlight += 1;
    if (inFlight > maxConcurrent) maxConcurrent = inFlight;
    try {
      await sleep(TMDB_LATENCY_MS);
      const url = new URL(String(input));
      const path = url.pathname.replace(/^\/3/, '');

      if (path === '/discover/tv') {
        const page = Number(url.searchParams.get('page') ?? '1');
        const results = Array.from({ length: 20 }, (_, i) => {
          const ordinal = (page - 1) * 20 + i;
          const id =
            ordinal === 0
              ? 1
              : ordinal === options.tvDiscoveryPages * 20 - 1
                ? 2
                : 10_000 + ordinal;
          return { id };
        });
        if (page === 1) {
          let idx = 0;
          for (const activeId of options.activeTvIds) {
            if (idx < results.length) results[idx++] = { id: activeId };
          }
        }
        return Response.json({ total_pages: options.tvDiscoveryPages, results });
      }

      if (path === '/discover/movie') {
        const page = Number(url.searchParams.get('page') ?? '1');
        const isRegional = url.searchParams.has('region');
        const totalPages = isRegional ? options.movieRegionalPages : options.moviePrimaryPages;
        const results = Array.from({ length: 20 }, (_, i) => ({
          id: (isRegional ? 20_000 : 30_000) + (page - 1) * 20 + i,
        }));
        if (page === 1 && isRegional) {
          let idx = 0;
          for (const activeId of options.activeMovieIds) {
            if (idx < results.length) results[idx++] = { id: activeId };
          }
        }
        return Response.json({ total_pages: totalPages, results });
      }

      const movieMatch = path.match(/^\/movie\/(\d+)\/release_dates$/);
      if (movieMatch) {
        const id = Number(movieMatch[1]);
        const releaseDate = options.activeMovieIds.has(id)
          ? '2026-10-18T00:00:00.000Z'
          : '2022-05-10T00:00:00.000Z';
        return Response.json({
          results: [{ iso_3166_1: 'US', release_dates: [{ release_date: releaseDate, type: 3 }] }],
        });
      }

      const seasonMatch = path.match(/^\/tv\/(\d+)\/season\/(\d+)$/);
      if (seasonMatch) {
        const id = Number(seasonMatch[1]);
        const season = Number(seasonMatch[2]);
        const isActive = options.activeTvIds.has(id) && season === (options.activeTvSeasons ?? 2);
        return Response.json({
          episodes: isActive
            ? [
                { air_date: '2026-10-04', season_number: season, episode_number: 1, name: 'Ep 1' },
                { air_date: '2026-10-11', season_number: season, episode_number: 2, name: 'Ep 2' },
              ]
            : [{ air_date: '2021-04-01', season_number: season, episode_number: 1, name: 'Old' }],
        });
      }

      const tvMatch = path.match(/^\/tv\/(\d+)$/);
      if (tvMatch) {
        const id = Number(tvMatch[1]);
        const appended = (url.searchParams.get('append_to_response') ?? '')
          .split(',')
          .filter(Boolean);
        const isActive = options.activeTvIds.has(id);
        const seasonCount = isActive
          ? (options.activeTvSeasons ?? 2)
          : (options.endedTvSeasons ?? 4);
        const payload: Record<string, unknown> = isActive
          ? {
              status: 'Returning Series',
              last_air_date: '2026-09-27',
              last_episode_to_air: {
                season_number: seasonCount,
                episode_number: 1,
                air_date: '2026-09-27',
              },
              next_episode_to_air: {
                season_number: seasonCount,
                episode_number: 2,
                air_date: '2026-10-04',
              },
              seasons: Array.from({ length: seasonCount }, (_, i) => ({
                season_number: i + 1,
                air_date: i + 1 === seasonCount ? '2026-09-20' : `202${i}-01-10`,
                episode_count: 12,
              })),
            }
          : {
              status: 'Ended',
              last_air_date: '2022-06-15',
              last_episode_to_air: {
                season_number: seasonCount,
                episode_number: 12,
                air_date: '2022-06-15',
              },
              next_episode_to_air: null,
              seasons: Array.from({ length: seasonCount }, (_, i) => ({
                season_number: i + 1,
                air_date: `201${8 + i}-01-10`,
                episode_count: 12,
              })),
            };
        for (const key of appended) {
          const season = Number(key.split('/')[1]);
          const activeSeason = isActive && season === seasonCount;
          payload[key] = {
            episodes: activeSeason
              ? [
                  {
                    air_date: '2026-10-04',
                    season_number: season,
                    episode_number: 1,
                    name: 'Ep 1',
                  },
                  {
                    air_date: '2026-10-11',
                    season_number: season,
                    episode_number: 2,
                    name: 'Ep 2',
                  },
                ]
              : [{ air_date: '2021-04-01', season_number: season, episode_number: 1, name: 'Old' }],
          };
        }
        return Response.json(payload);
      }

      throw new Error(`Unexpected TMDB path: ${path}`);
    } finally {
      inFlight -= 1;
    }
  });

  vi.stubEnv('TMDB_API_READ_ACCESS_TOKEN', 'benchmark-token');
  vi.stubGlobal('fetch', fetchMock);
  return {
    getStats: () => ({ httpCalls, maxConcurrent }),
    reset: () => {
      httpCalls = 0;
      maxConcurrent = 0;
    },
  };
}

async function seedLibrary(t: ReturnType<typeof convexTest>, tvCount: number, movieCount: number) {
  const userId = await t.run(async (ctx) => {
    const uid = await ctx.db.insert('users', { clerkId: 'bench-user' });
    for (let i = 1; i <= tvCount; i++) {
      await ctx.db.insert('items', {
        userId: uid,
        tmdbId: i,
        mediaType: 'tv',
        title: `Show ${i}`,
        normalizedTitle: `show ${i}`,
        isAnime: false,
        status: i <= 5 ? 'watching' : 'watched',
        timesWatched: 0,
        tags: [],
        rank: i,
        createdAt: 1,
        updatedAt: 1,
      });
    }
    for (let i = 1; i <= movieCount; i++) {
      await ctx.db.insert('items', {
        userId: uid,
        tmdbId: 5000 + i,
        mediaType: 'movie',
        title: `Movie ${i}`,
        normalizedTitle: `movie ${i}`,
        isAnime: false,
        status: i <= 3 ? 'watchlist' : 'watched',
        releaseDate: i <= 3 ? '2026-10-18' : '2022-05-10',
        timesWatched: 0,
        tags: [],
        rank: tvCount + i,
        createdAt: 1,
        updatedAt: 1,
      });
    }
    return uid;
  });
  return { userId, asUser: t.withIdentity({ subject: 'bench-user' }) };
}

function createClientTransports(asUser: ReturnType<ReturnType<typeof convexTest>['withIdentity']>) {
  let actionCalls = 0;
  let queryCalls = 0;
  const fetchUpcoming: CalendarFetch = async (args) => {
    actionCalls += 1;
    await sleep(ACTION_RTT_MS);
    return asUser.action(api.calendar.upcoming, args);
  };
  const fetchCached: CalendarCachedFetch = async (args) => {
    queryCalls += 1;
    await sleep(QUERY_RTT_MS);
    return asUser.query(api.calendar.cachedMonth, args);
  };
  return {
    fetchUpcoming,
    fetchCached,
    counts: () => ({ actionCalls, queryCalls }),
    resetCounts: () => {
      actionCalls = 0;
      queryCalls = 0;
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('calendar load benchmarks (cold & warm)', () => {
  it('measures cold and warm loads for small library (15 TV + 10 movies)', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 9, 1, 12));
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const t = convexTest({ schema, modules, transactionLimits: true });
    const { asUser } = await seedLibrary(t, 15, 10);
    const tmdb = installTmdbMock({
      tvDiscoveryPages: 0,
      movieRegionalPages: 0,
      moviePrimaryPages: 0,
      activeTvIds: new Set([1, 2, 3]),
      activeMovieIds: new Set([5001, 5002]),
      endedTvSeasons: 4,
      activeTvSeasons: 2,
    });
    const client = createClientTransports(asUser);

    const coldCache = new CalendarCache();
    const coldStart = performance.now();
    await coldCache.load('2026-10', 'US', client.fetchUpcoming, false, client.fetchCached);
    const coldMs = performance.now() - coldStart;
    const coldSnapshot = coldCache.get('2026-10', 'US');
    expect(coldSnapshot.error).toBe(false);
    expect(coldSnapshot.result?.events).toHaveLength(8);
    expect(coldMs).toBeLessThan(1000);
    const coldStats = {
      coldMs: Math.round(coldMs),
      ...client.counts(),
      ...tmdb.getStats(),
    };

    client.resetCounts();
    tmdb.reset();
    const warmCache = new CalendarCache();
    const warmStart = performance.now();
    await warmCache.load('2026-10', 'US', client.fetchUpcoming, false, client.fetchCached);
    const warmMs = performance.now() - warmStart;
    const warmSnapshot = warmCache.get('2026-10', 'US');
    expect(warmSnapshot.error).toBe(false);
    expect(warmSnapshot.result?.events).toHaveLength(8);
    expect(warmMs).toBeLessThan(1000);
    const warmStats = {
      warmMs: Math.round(warmMs),
      ...client.counts(),
      ...tmdb.getStats(),
    };

    console.log('BENCH_SMALL_LIBRARY', JSON.stringify({ cold: coldStats, warm: warmStats }));
  });

  it('measures cold and warm loads for medium library (40 TV + 30 movies, 30 TV pages + 40 movie pages)', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 9, 1, 12));
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const t = convexTest({ schema, modules, transactionLimits: true });
    const { asUser } = await seedLibrary(t, 40, 30);
    const tmdb = installTmdbMock({
      tvDiscoveryPages: 30,
      movieRegionalPages: 20,
      moviePrimaryPages: 20,
      activeTvIds: new Set([1, 2, 3]),
      activeMovieIds: new Set([5001, 5002]),
      endedTvSeasons: 4,
      activeTvSeasons: 2,
    });
    const client = createClientTransports(asUser);

    const coldCache = new CalendarCache();
    const coldStart = performance.now();
    await coldCache.load('2026-10', 'US', client.fetchUpcoming, false, client.fetchCached);
    const coldMs = performance.now() - coldStart;
    const coldSnapshot = coldCache.get('2026-10', 'US');
    expect(coldSnapshot.error).toBe(false);
    expect(coldSnapshot.result?.events).toHaveLength(8);
    expect(coldMs).toBeLessThan(1000);
    const coldStats = {
      coldMs: Math.round(coldMs),
      ...client.counts(),
      ...tmdb.getStats(),
    };

    client.resetCounts();
    tmdb.reset();
    const warmCache = new CalendarCache();
    const warmStart = performance.now();
    await warmCache.load('2026-10', 'US', client.fetchUpcoming, false, client.fetchCached);
    const warmMs = performance.now() - warmStart;
    const warmSnapshot = warmCache.get('2026-10', 'US');
    expect(warmSnapshot.error).toBe(false);
    expect(warmSnapshot.result?.events).toHaveLength(8);
    expect(warmMs).toBeLessThan(1000);
    const warmStats = {
      warmMs: Math.round(warmMs),
      ...client.counts(),
      ...tmdb.getStats(),
    };

    console.log('BENCH_MEDIUM_LIBRARY', JSON.stringify({ cold: coldStats, warm: warmStats }));
  });

  it('measures cold and warm loads for large discovery library (100 TV + 80 movies, 30 TV pages + 40 movie pages)', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 9, 1, 12));
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const t = convexTest({ schema, modules, transactionLimits: true });
    const { asUser } = await seedLibrary(t, 100, 80);
    const tmdb = installTmdbMock({
      tvDiscoveryPages: 30,
      movieRegionalPages: 20,
      moviePrimaryPages: 20,
      activeTvIds: new Set([1, 2, 3]),
      activeMovieIds: new Set([5001, 5002]),
      endedTvSeasons: 4,
      activeTvSeasons: 2,
    });
    const client = createClientTransports(asUser);

    const coldCache = new CalendarCache();
    const coldStart = performance.now();
    await coldCache.load('2026-10', 'US', client.fetchUpcoming, false, client.fetchCached);
    const coldMs = performance.now() - coldStart;
    const coldSnapshot = coldCache.get('2026-10', 'US');
    expect(coldSnapshot.error).toBe(false);
    expect(coldSnapshot.result?.events).toHaveLength(8);
    expect(coldMs).toBeLessThan(1000);
    const coldStats = {
      coldMs: Math.round(coldMs),
      ...client.counts(),
      ...tmdb.getStats(),
    };

    client.resetCounts();
    tmdb.reset();
    const warmCache = new CalendarCache();
    const warmStart = performance.now();
    await warmCache.load('2026-10', 'US', client.fetchUpcoming, false, client.fetchCached);
    const warmMs = performance.now() - warmStart;
    const warmSnapshot = warmCache.get('2026-10', 'US');
    expect(warmSnapshot.error).toBe(false);
    expect(warmSnapshot.result?.events).toHaveLength(8);
    expect(warmMs).toBeLessThan(1000);
    const warmStats = {
      warmMs: Math.round(warmMs),
      ...client.counts(),
      ...tmdb.getStats(),
    };

    console.log('BENCH_LARGE_DISCOVERY', JSON.stringify({ cold: coldStats, warm: warmStats }));
  });

  it('measures warm load for large catalog (40 TV + 30 movies, 4500 TV + 4500 movie candidates)', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 9, 1, 12));
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const t = convexTest({ schema, modules, transactionLimits: true });
    const { asUser } = await seedLibrary(t, 40, 30);
    await t.run(async (ctx) => {
      await seedCalendarCatalog(ctx, {
        month: '2026-10',
        region: 'tv',
        version: 'v1',
        refreshedAt: Date.now(),
        candidates: Array.from({ length: 4500 }, (_, i) => ({
          mediaType: 'tv' as const,
          tmdbId: i < 3 ? i + 1 : 10_000 + i,
        })),
      });
      await seedCalendarCatalog(ctx, {
        month: '2026-10',
        region: 'movie:US',
        version: 'v1',
        refreshedAt: Date.now(),
        candidates: Array.from({ length: 4500 }, (_, i) => ({
          mediaType: 'movie' as const,
          tmdbId: i < 2 ? 5001 + i : 20_000 + i,
        })),
      });
      for (const id of [1, 2, 3]) {
        await seedCalendarSchedule(ctx, {
          key: `US:2026-10:tv:${id}:`,
          month: '2026-10',
          refreshedAt: Date.now(),
          events: [
            { id: `ep:${id}:1`, date: '2026-10-04', kind: 'episode', season: 2, episode: 1 },
            { id: `ep:${id}:2`, date: '2026-10-11', kind: 'episode', season: 2, episode: 2 },
          ],
        });
      }
      for (const id of [5001, 5002]) {
        await seedCalendarSchedule(ctx, {
          key: `US:2026-10:movie:${id}:2026-10-18`,
          month: '2026-10',
          refreshedAt: Date.now(),
          events: [{ id: `mv:${id}`, date: '2026-10-18', kind: 'movie' }],
        });
      }
    });

    const client = createClientTransports(asUser);
    const warmCache = new CalendarCache();
    const warmStart = performance.now();
    await warmCache.load('2026-10', 'US', client.fetchUpcoming, false, client.fetchCached);
    const warmMs = performance.now() - warmStart;
    const snap = warmCache.get('2026-10', 'US');
    expect(snap.error).toBe(false);
    expect(snap.result?.events).toHaveLength(8);
    expect(warmMs).toBeLessThan(1000);
    console.log(
      'BENCH_LARGE_CATALOG_WARM',
      JSON.stringify({ warmMs: Math.round(warmMs), ...client.counts() }),
    );
  });

  it('handles concurrent cold loads with transaction limits enabled under 1 second', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 9, 1, 12));
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const t = convexTest({ schema, modules, transactionLimits: true });
    const { asUser } = await seedLibrary(t, 40, 30);
    const tmdb = installTmdbMock({
      tvDiscoveryPages: 30,
      movieRegionalPages: 20,
      moviePrimaryPages: 20,
      activeTvIds: new Set([1, 2, 3]),
      activeMovieIds: new Set([5001, 5002]),
      endedTvSeasons: 4,
      activeTvSeasons: 2,
    });
    const clientA = createClientTransports(asUser);
    const clientB = createClientTransports(asUser);
    const cacheA = new CalendarCache();
    const cacheB = new CalendarCache();
    const started = performance.now();
    await Promise.all([
      cacheA.load('2026-10', 'US', clientA.fetchUpcoming, false, clientA.fetchCached),
      cacheB.load('2026-10', 'US', clientB.fetchUpcoming, false, clientB.fetchCached),
    ]);
    const elapsedMs = performance.now() - started;
    expect(cacheA.get('2026-10', 'US').error).toBe(false);
    expect(cacheB.get('2026-10', 'US').error).toBe(false);
    expect(cacheA.get('2026-10', 'US').result?.events).toHaveLength(8);
    expect(cacheB.get('2026-10', 'US').result?.events).toHaveLength(8);
    expect(elapsedMs).toBeLessThan(1000);
    console.log(
      'BENCH_CONCURRENT_COLD',
      JSON.stringify({
        elapsedMs: Math.round(elapsedMs),
        clientA: clientA.counts(),
        clientB: clientB.counts(),
        ...tmdb.getStats(),
      }),
    );
  });

  it('handles concurrent mixed-media cold discovery (>60 TV + 1 movie) without leaving either client partial', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.UTC(2026, 9, 1, 12));
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const t = convexTest({ schema, modules, transactionLimits: true });
    const { asUser } = await seedLibrary(t, 65, 1);
    const tmdb = installTmdbMock({
      tvDiscoveryPages: 15,
      movieRegionalPages: 0,
      moviePrimaryPages: 0,
      activeTvIds: new Set([1, 2, 3]),
      activeMovieIds: new Set([5001]),
      endedTvSeasons: 4,
      activeTvSeasons: 2,
    });
    const clientA = createClientTransports(asUser);
    const clientB = createClientTransports(asUser);
    const cacheA = new CalendarCache();
    const cacheB = new CalendarCache();
    const started = performance.now();
    await Promise.all([
      cacheA.load('2026-10', 'US', clientA.fetchUpcoming, false, clientA.fetchCached),
      cacheB.load('2026-10', 'US', clientB.fetchUpcoming, false, clientB.fetchCached),
    ]);
    const elapsedMs = performance.now() - started;
    expect(cacheA.get('2026-10', 'US').error).toBe(false);
    expect(cacheB.get('2026-10', 'US').error).toBe(false);
    expect(cacheA.get('2026-10', 'US').result?.events).toHaveLength(7);
    expect(cacheB.get('2026-10', 'US').result?.events).toHaveLength(7);
    expect(elapsedMs).toBeLessThan(1000);
    console.log(
      'BENCH_CONCURRENT_DISCOVERY',
      JSON.stringify({
        elapsedMs: Math.round(elapsedMs),
        clientA: clientA.counts(),
        clientB: clientB.counts(),
        ...tmdb.getStats(),
      }),
    );
  });

  it('meets <1s cold and warm targets across threshold-crossing libraries (201 TV + 80 movies and 450 TV + 80 movies) with >=10x cold speedup', async () => {
    let clock = Date.UTC(2026, 9, 1, 12);
    vi.spyOn(Date, 'now').mockImplementation(() => {
      clock += 1;
      return clock;
    });
    vi.spyOn(console, 'info').mockImplementation(() => {});

    // Legacy base (8bb45a5) sequential discovery + polling baseline for 30 TV + 40 movie pages:
    // 70 sequential TMDB discovery pages (70 * TMDB_LATENCY_MS) + 12 action RTTs + 8 client
    // refresh-pending polls (min 250ms each) + sequential title/season calls = ~9,300ms at defaults.
    const legacySequentialColdBaselineMs =
      70 * TMDB_LATENCY_MS + 12 * ACTION_RTT_MS + 8 * 250 + 5 * TMDB_LATENCY_MS;

    // 1. 201 TV + 80 movies (previously crossed old 200-title fast-path cap; now direct fast path).
    const t201 = convexTest({ schema, modules, transactionLimits: true });
    const { asUser: asUser201 } = await seedLibrary(t201, 201, 80);
    const tmdb201 = installTmdbMock({
      tvDiscoveryPages: 30,
      movieRegionalPages: 20,
      moviePrimaryPages: 20,
      activeTvIds: new Set([1, 2, 3]),
      activeMovieIds: new Set([5001, 5002]),
      endedTvSeasons: 4,
      activeTvSeasons: 2,
    });
    const client201 = createClientTransports(asUser201);

    const cold201Cache = new CalendarCache();
    const cold201Start = performance.now();
    await cold201Cache.load('2026-10', 'US', client201.fetchUpcoming, false, client201.fetchCached);
    const cold201Ms = performance.now() - cold201Start;
    expect(cold201Cache.get('2026-10', 'US').error).toBe(false);
    expect(cold201Cache.get('2026-10', 'US').result?.events).toHaveLength(8);
    expect(cold201Ms).toBeLessThan(1000);
    expect(legacySequentialColdBaselineMs / cold201Ms).toBeGreaterThanOrEqual(10);
    const cold201Stats = {
      coldMs: Math.round(cold201Ms),
      ...client201.counts(),
      ...tmdb201.getStats(),
    };

    const warm201Samples: number[] = [];
    for (let sample = 0; sample < 3; sample += 1) {
      client201.resetCounts();
      tmdb201.reset();
      const warmCache = new CalendarCache();
      const warmStart = performance.now();
      await warmCache.load('2026-10', 'US', client201.fetchUpcoming, false, client201.fetchCached);
      warm201Samples.push(performance.now() - warmStart);
      expect(warmCache.get('2026-10', 'US').error).toBe(false);
      expect(warmCache.get('2026-10', 'US').result?.events).toHaveLength(8);
      expect(client201.counts().actionCalls).toBe(0);
    }
    const warm201MedianMs = warm201Samples.sort((a, b) => a - b)[1]!;
    expect(warm201MedianMs).toBeLessThan(1000);

    // 2. 450 TV + 80 movies (crosses 400-title fast-path cap -> exercises optimized paginated path).
    const t450 = convexTest({ schema, modules, transactionLimits: true });
    const { asUser: asUser450 } = await seedLibrary(t450, 450, 80);
    const tmdb450 = installTmdbMock({
      tvDiscoveryPages: 30,
      movieRegionalPages: 20,
      moviePrimaryPages: 20,
      activeTvIds: new Set([1, 2, 3]),
      activeMovieIds: new Set([5001, 5002]),
      endedTvSeasons: 4,
      activeTvSeasons: 2,
    });
    const client450 = createClientTransports(asUser450);

    const cold450Cache = new CalendarCache();
    const cold450Start = performance.now();
    await cold450Cache.load('2026-10', 'US', client450.fetchUpcoming, false, client450.fetchCached);
    const cold450Ms = performance.now() - cold450Start;
    expect(cold450Cache.get('2026-10', 'US').error).toBe(false);
    expect(cold450Cache.get('2026-10', 'US').result?.events).toHaveLength(8);
    expect(cold450Ms).toBeLessThan(1000);
    const cold450Stats = {
      coldMs: Math.round(cold450Ms),
      ...client450.counts(),
      ...tmdb450.getStats(),
    };

    client450.resetCounts();
    tmdb450.reset();
    const warm450Cache = new CalendarCache();
    const warm450Start = performance.now();
    await warm450Cache.load('2026-10', 'US', client450.fetchUpcoming, false, client450.fetchCached);
    const warm450Ms = performance.now() - warm450Start;
    expect(warm450Cache.get('2026-10', 'US').error).toBe(false);
    expect(warm450Cache.get('2026-10', 'US').result?.events).toHaveLength(8);
    expect(warm450Ms).toBeLessThan(1000);

    console.log(
      'BENCH_THRESHOLD_CROSSING',
      JSON.stringify({
        library201: {
          cold: cold201Stats,
          warmMedianMs: Math.round(warm201MedianMs),
          coldSpeedupVsSequential: Number((legacySequentialColdBaselineMs / cold201Ms).toFixed(1)),
        },
        library450Paginated: {
          cold: cold450Stats,
          warmMs: Math.round(warm450Ms),
          warmCounts: client450.counts(),
        },
      }),
    );
  });
});

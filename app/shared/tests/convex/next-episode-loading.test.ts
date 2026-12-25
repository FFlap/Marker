import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, internal } from '../../convex/_generated/api';
import schema from '../../convex/schema';

const modules = import.meta.glob('../../convex/**/*.ts');
const today = '2026-10-01';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('TMDB_API_READ_ACCESS_TOKEN', 'test-only');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function setup() {
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) => ctx.db.insert('users', { clerkId: 'watcher' }));
  const asUser = t.withIdentity({ subject: 'watcher' });
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const path = new URL(String(input)).pathname;
    const season = path.match(/\/season\/(\d+)$/u)?.[1];
    return Response.json(
      season
        ? {
            season_number: Number(season),
            episodes: [
              {
                id: Number(season) * 100,
                episode_number: 1,
                name: `Premiere ${season}`,
                air_date: '2026-09-01',
                runtime: 24,
              },
            ],
          }
        : {
            id: 88,
            name: 'Two seasons',
            genres: [],
            seasons: [1, 2].map((number) => ({
              season_number: number,
              name: `Season ${number}`,
              episode_count: 1,
            })),
          },
    );
  });
  vi.stubGlobal('fetch', fetchMock);
  const settle = () => t.finishAllScheduledFunctions(() => vi.runAllTimers());
  const overview = () => asUser.query(api.episodeHub.overview, { today });
  return { t, asUser, userId, fetchMock, settle, overview };
}

describe('watching entries own their episode loading', () => {
  it.each(['add', 'status change'] as const)(
    'loads a cold show after %s without opening details',
    async (entry) => {
      const { asUser, settle, overview, fetchMock } = await setup();
      const itemId = await asUser.mutation(api.library.items.addItem, {
        tmdbId: 88,
        mediaType: 'tv',
        title: 'Two seasons',
        status: entry === 'add' ? 'watching' : 'watchlist',
      });
      if (entry === 'status change') {
        await settle();
        expect(fetchMock).not.toHaveBeenCalled();
        await asUser.mutation(api.library.items.updateItem, { itemId, status: 'watching' });
      }
      await settle();
      expect((await overview()).watching).toMatchObject([
        { itemId, season: 1, episode: 1, name: 'Premiere 1' },
      ]);
      expect(fetchMock.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
        '/3/tv/88',
        '/3/tv/88/season/1',
      ]);
    },
  );

  it('rechecks a completed Specials season when a watched mini is replaced at the same count', async () => {
    vi.setSystemTime(new Date('2026-10-01T10:00:00Z'));
    const { asUser, settle, overview, fetchMock } = await setup();
    let special = { id: 75, episode_number: 75, name: 'Mini', runtime: 3 };
    fetchMock.mockImplementation(async (input) =>
      new URL(String(input)).pathname.endsWith('/season/0')
        ? Response.json({ season_number: 0, episodes: [{ ...special, air_date: today }] })
        : Response.json({
            id: 88,
            name: 'Specials',
            genres: [],
            seasons: [{ season_number: 0, name: 'Specials', episode_count: 1 }],
          }),
    );
    const itemId = await asUser.mutation(api.library.items.addItem, {
      tmdbId: 88,
      mediaType: 'tv',
      title: 'Specials',
      status: 'watching',
    });
    await settle();
    await asUser.mutation(api.library.episodes.setEpisodeState, {
      itemId,
      season: 0,
      episode: 75,
      watched: true,
    });
    await settle();
    expect((await overview()).watching).toEqual([]);
    special = { id: 76, episode_number: 76, name: 'New OVA', runtime: 24 };
    vi.advanceTimersByTime(7 * 60 * 60 * 1000);
    await asUser.mutation(api.episodeHub.refreshWatching, {});
    await settle();
    expect((await overview()).watching).toMatchObject([{ season: 0, episode: 76 }]);
  });

  it('shows a new full-length special after the regular finale and skips minis', async () => {
    const { asUser, t, settle, overview, fetchMock } = await setup();
    const provider = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith('/tv/88'))
        return Response.json({
          id: 88,
          name: 'With specials',
          genres: [],
          seasons: [
            { season_number: 0, name: 'Specials', episode_count: 2 },
            { season_number: 1, name: 'Season 1', episode_count: 1 },
          ],
        });
      if (path.endsWith('/season/0'))
        return Response.json({
          season_number: 0,
          episodes: [
            { id: 75, episode_number: 75, name: 'Mini', runtime: 3, air_date: '2026-09-15' },
            { id: 76, episode_number: 76, name: 'New OVA', runtime: 24, air_date: today },
          ],
        });
      return provider(input);
    });
    const itemId = await asUser.mutation(api.library.items.addItem, {
      tmdbId: 88,
      mediaType: 'tv',
      title: 'With specials',
      status: 'watching',
    });
    await settle();
    expect((await overview()).watching).toMatchObject([{ season: 1, episode: 1 }]);
    await t.run((ctx) => ctx.db.patch(itemId, { isAnime: true, runtime: 24 }));
    await asUser.mutation(api.library.episodes.setEpisodeState, {
      itemId,
      season: 1,
      episode: 1,
      watched: true,
    });
    await settle();
    expect((await asUser.query(api.episodeHub.overview, { today: '2026-09-30' })).watching).toEqual(
      [],
    );
    expect((await overview()).watching).toMatchObject([
      { season: 0, episode: 76, name: 'New OVA' },
    ]);
    await asUser.mutation(api.library.episodes.setEpisodeState, {
      itemId,
      season: 0,
      episode: 76,
      watched: true,
    });
    await settle();
    expect((await overview()).watching).toEqual([]);
  });

  it('checks cached dates and details while keeping real short-form anime', async () => {
    const { asUser, t, overview } = await setup();
    const itemId = await asUser.mutation(api.library.items.addItem, {
      tmdbId: 88,
      mediaType: 'tv',
      title: 'Short series',
      status: 'watching',
    });
    const next = {
      season: 1,
      episode: 2,
      chunkIndex: 0,
      name: 'Episode 2',
      airDate: today,
      runtime: 3,
    };
    await t.run((ctx) => ctx.db.patch(itemId, { isAnime: true, runtime: 4, nextEpisode: next }));
    expect((await overview()).watching).toEqual([]);
    await t.run((ctx) => ctx.db.patch(itemId, { nextEpisode: { ...next, name: undefined } }));
    expect((await overview()).watching).toEqual([]);
    const released = { ...next, overview: 'The race begins.' };
    await t.run((ctx) => ctx.db.patch(itemId, { nextEpisode: released }));
    expect((await overview()).watching).toMatchObject([{ episode: 2 }]);
    await t.run((ctx) =>
      ctx.db.patch(itemId, { nextEpisode: { ...released, airDate: '2026-10-02' } }),
    );
    expect((await overview()).watching).toEqual([]);
  });

  it('holds a past-dated empty slot until an expired season gains release details', async () => {
    vi.setSystemTime(new Date('2026-10-01T10:00:00Z'));
    const { asUser, settle, overview, fetchMock } = await setup();
    const provider = fetchMock.getMockImplementation()!;
    let name = 'Episode 02';
    fetchMock.mockImplementation(async (input) =>
      String(input).endsWith('/season/1')
        ? Response.json({
            season_number: 1,
            episodes: [
              { id: 102, episode_number: 2, name, air_date: '2026-09-15' },
              { id: 103, episode_number: 3, name: 'Later', air_date: today },
            ],
          })
        : provider(input),
    );
    await asUser.mutation(api.library.items.addItem, {
      tmdbId: 88,
      mediaType: 'tv',
      title: 'Though I Am an Inept Villainess',
      status: 'watching',
    });
    await settle();
    expect((await overview()).watching).toEqual([]);
    name = 'The second chapter';
    vi.advanceTimersByTime(7 * 60 * 60 * 1000);
    await asUser.mutation(api.episodeHub.refreshWatching, {});
    await settle();
    expect((await overview()).watching).toMatchObject([{ episode: 2, name }]);
  });

  it('filters a cached anime mini and advances to a full episode without marking the mini watched', async () => {
    const { asUser, t, settle, overview, fetchMock } = await setup();
    const provider = fetchMock.getMockImplementation()!;
    const mini = { name: 'Starting Break Time from Zero #75', runtime: 3 };
    fetchMock.mockImplementation(async (input) =>
      String(input).endsWith('/season/1')
        ? Response.json({
            season_number: 1,
            episodes: [
              { id: 175, episode_number: 75, ...mini, air_date: today },
              { id: 176, episode_number: 76, name: 'Return', runtime: 24, air_date: today },
            ],
          })
        : provider(input),
    );
    const itemId = await asUser.mutation(api.library.items.addItem, {
      tmdbId: 88,
      mediaType: 'tv',
      title: 'Re:ZERO',
      status: 'watching',
    });
    await settle();
    await t.run((ctx) =>
      ctx.db.patch(itemId, {
        isAnime: true,
        runtime: 24,
        nextEpisode: { season: 1, episode: 75, chunkIndex: 0, ...mini, airDate: today },
      }),
    );
    expect((await overview()).watching).toEqual([]);
    // The season itself still provides a baseline if the series average is missing.
    await t.run((ctx) => ctx.db.patch(itemId, { runtime: undefined }));
    await asUser.mutation(api.episodeHub.refreshWatching, {});
    await settle();
    expect((await overview()).watching).toMatchObject([{ episode: 76 }]);
    expect(await t.run((ctx) => ctx.db.query('episodes').collect())).toEqual([]);
  });

  it.each([
    ['Episode 13', undefined],
    ['', 'Early synopsis'],
  ] as const)(
    'replaces an expired placeholder (%j) on tab refresh without an episode count change',
    async (name, synopsis) => {
      vi.setSystemTime(new Date('2026-10-01T10:00:00Z'));
      const { asUser, settle, overview, fetchMock } = await setup();
      const season = (name: string, overview?: string) =>
        Response.json({
          season_number: 1,
          episodes: [{ id: 113, episode_number: 13, name, overview, air_date: today }],
        });
      let details = season(name, synopsis);
      const fetchProvider = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementation(async (input) =>
        String(input).endsWith('/season/1') ? details : fetchProvider(input),
      );
      await asUser.mutation(api.library.items.addItem, {
        tmdbId: 88,
        mediaType: 'tv',
        title: 'Two seasons',
        status: 'watching',
      });
      await settle();
      if (synopsis)
        expect((await overview()).watching).toMatchObject([{ episode: 13, name: 'Episode 13' }]);
      else expect((await overview()).watching).toEqual([]);

      details = season('Finale', 'The journey ends.');
      vi.advanceTimersByTime(7 * 60 * 60 * 1000);
      await asUser.mutation(api.episodeHub.refreshWatching, {});
      await settle();
      expect((await overview()).watching).toMatchObject([
        { episode: 13, name: 'Finale', overview: 'The journey ends.' },
      ]);
    },
  );

  it('retries an expired next episode even when an earlier season count stays mismatched', async () => {
    vi.setSystemTime(new Date('2026-10-01T10:00:00Z'));
    const { asUser, t, settle, overview, fetchMock } = await setup();
    const itemId = await asUser.mutation(api.library.items.addItem, {
      tmdbId: 88,
      mediaType: 'tv',
      title: 'Two seasons',
      status: 'watching',
    });
    await settle();
    expect(await t.run((ctx) => ctx.db.query('resolvedSeasons').collect())).toHaveLength(1);
    await asUser.mutation(api.library.episodes.setEpisodeState, {
      itemId,
      season: 1,
      episode: 1,
      watched: true,
    });
    await settle();
    expect((await overview()).watching).toMatchObject([{ itemId, season: 2, episode: 1 }]);

    vi.advanceTimersByTime(60 * 60 * 1000);
    await t.run(async (ctx) => {
      const title = (await ctx.db.query('resolvedTitles').unique())!;
      await ctx.db.patch(title._id, {
        refreshedAt: Date.now(),
        refreshAfter: Date.now() + 3600000,
        seasons: title.seasons.map((entry) =>
          entry.season === 1 ? { ...entry, episodeCount: 2 } : entry,
        ),
      });
      for (const season of await ctx.db.query('resolvedSeasons').collect())
        await ctx.db.patch(season._id, {
          refreshAfter: Date.now() + (season.season === 1 ? 3600000 : -1),
        });
    });
    fetchMock.mockClear();
    await asUser.mutation(api.episodeHub.refreshWatching, {});
    await settle();
    expect(fetchMock.mock.calls.map(([url]) => new URL(String(url)).pathname)).toContain(
      '/3/tv/88/season/2',
    );
  });

  it('advances into an unloaded season and keeps detail watch state in sync both ways', async () => {
    const { asUser, t, settle, overview } = await setup();
    const itemId = await asUser.mutation(api.library.items.addItem, {
      tmdbId: 88,
      mediaType: 'tv',
      title: 'Two seasons',
      status: 'watching',
    });
    await settle();
    expect(await t.run((ctx) => ctx.db.query('resolvedSeasons').collect())).toHaveLength(1);
    await asUser.mutation(api.library.episodes.setEpisodeState, {
      itemId,
      season: 1,
      episode: 1,
      watched: true,
    });
    await settle();
    expect((await overview()).watching).toMatchObject([{ itemId, season: 2, episode: 1 }]);
    expect(
      await asUser.query(api.library.episodes.listEpisodes, { itemId, season: 1 }),
    ).toMatchObject([{ episode: 1, watched: true }]);
    await asUser.mutation(api.library.episodes.setEpisodeState, {
      itemId,
      season: 2,
      episode: 1,
      watched: true,
    });
    await settle();
    expect((await overview()).watching).toEqual([]);
    await asUser.mutation(api.library.episodes.setEpisodeState, {
      itemId,
      season: 1,
      episode: 1,
      watched: false,
    });
    expect((await overview()).watching).toMatchObject([{ itemId, season: 1, episode: 1 }]);
    await settle();
  });

  it('repairs existing watching rows on tab refresh, scoped to the signed-in user and debounced', async () => {
    const { t, asUser, userId, settle, overview } = await setup();
    const otherId = await t.run((ctx) => ctx.db.insert('users', { clerkId: 'other-watcher' }));
    await t.run(async (ctx) => {
      for (const owner of [userId, otherId]) {
        await ctx.db.insert('items', {
          userId: owner,
          tmdbId: owner === userId ? 88 : 99,
          title: 'Existing',
          normalizedTitle: 'existing',
          mediaType: 'tv',
          status: 'watching',
          timesWatched: 0,
          tags: [],
          isAnime: false,
          rank: 0,
          createdAt: 1,
          updatedAt: 1,
        });
      }
      for (let rank = 1; rank <= 10; rank += 1) {
        await ctx.db.insert('items', {
          userId,
          tmdbId: 100 + rank,
          title: 'Movie',
          normalizedTitle: 'movie',
          mediaType: 'movie',
          status: 'watching',
          timesWatched: 0,
          tags: [],
          isAnime: false,
          rank,
          createdAt: 1,
          updatedAt: 1,
        });
      }
      await ctx.db.insert('items', {
        userId,
        tmdbId: 89,
        title: 'Last series',
        normalizedTitle: 'last series',
        mediaType: 'tv',
        status: 'watching',
        timesWatched: 0,
        tags: [],
        isAnime: false,
        rank: 11,
        createdAt: 1,
        updatedAt: 1,
      });
    });
    await expect(t.mutation(api.episodeHub.refreshWatching, {})).rejects.toThrow(
      'Authentication required',
    );
    await asUser.mutation(api.episodeHub.refreshWatching, {});
    await asUser.mutation(api.episodeHub.refreshWatching, {});
    const pending = await t.run((ctx) => ctx.db.system.query('_scheduled_functions').collect());
    expect(pending.filter((job) => job.name.includes('startNextEpisodeRefresh'))).toHaveLength(1);
    await settle();
    expect((await overview()).watching).toHaveLength(2);
    const otherItem = await t.run((ctx) =>
      ctx.db
        .query('items')
        .withIndex('by_user', (q) => q.eq('userId', otherId))
        .unique(),
    );
    expect(otherItem?.nextEpisode).toBeUndefined();
    expect(await t.run((ctx) => ctx.db.query('resolvedTitles').collect())).toHaveLength(2);
  });

  it.each(['season', 'episode'] as const)(
    'discovers a new %s after a watching show exhausts its cached episodes',
    async (change) => {
      const { t, asUser, settle, overview, fetchMock } = await setup();
      const itemId = await asUser.mutation(api.library.items.addItem, {
        tmdbId: 88,
        mediaType: 'tv',
        title: 'Two seasons',
        status: 'watching',
      });
      await settle();
      for (const season of [1, 2]) {
        await asUser.mutation(api.library.episodes.setEpisodeState, {
          itemId,
          season,
          episode: 1,
          watched: true,
        });
        await settle();
      }
      expect((await overview()).watching).toEqual([]);
      fetchMock.mockClear();
      await asUser.mutation(api.episodeHub.refreshWatching, {});
      await settle();
      expect(fetchMock).not.toHaveBeenCalled();

      vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
      const fetchOriginal = fetchMock.getMockImplementation()!;
      fetchMock.mockImplementation(async (input) => {
        if (change !== 'episode' || !String(input).endsWith('/season/2'))
          return fetchOriginal(input);
        return Response.json({
          season_number: 2,
          episodes: [1, 2].map((episode) => ({
            id: 199 + episode,
            episode_number: episode,
            name: 'Returning episode',
            air_date: '2026-09-01',
          })),
        });
      });
      fetchMock.mockResolvedValueOnce(
        Response.json({
          id: 88,
          name: 'Three seasons',
          genres: [],
          seasons: (change === 'season' ? [1, 2, 3] : [1, 2]).map((number) => ({
            season_number: number,
            name: `Season ${number}`,
            episode_count: change === 'episode' && number === 2 ? 2 : 1,
          })),
        }),
      );
      await asUser.mutation(api.episodeHub.refreshWatching, {});
      await settle();
      expect((await overview()).watching).toMatchObject([
        { itemId, season: change === 'season' ? 3 : 2, episode: change === 'season' ? 1 : 2 },
      ]);
      expect(await t.run((ctx) => ctx.db.get(itemId))).toMatchObject({ status: 'watching' });
      expect(
        await asUser.query(api.library.episodes.listEpisodes, { itemId, season: 2 }),
      ).toMatchObject([{ episode: 1, watched: true }]);
    },
  );

  it('brings a caught-up watched show into Up next when its next episode is published', async () => {
    const { t, asUser, settle, overview, fetchMock } = await setup();
    await asUser.mutation(api.library.items.addItem, {
      tmdbId: 7,
      mediaType: 'movie',
      title: 'Ranked first',
      status: 'watched',
    });
    const itemId = await asUser.mutation(api.library.items.addItem, {
      tmdbId: 88,
      mediaType: 'tv',
      title: 'Two seasons',
      status: 'watching',
    });
    await settle();
    for (const season of [1, 2]) {
      await asUser.mutation(api.library.episodes.setEpisodeState, {
        itemId,
        season,
        episode: 1,
        watched: true,
      });
      await settle();
    }
    await asUser.mutation(api.library.items.updateItem, { itemId, status: 'watched' });
    await settle();
    const caughtUp = await t.run((ctx) => ctx.db.get(itemId));
    expect(caughtUp).toMatchObject({ status: 'watched' });
    expect((await overview()).watching).toEqual([]);

    // The provider publishes a new episode a day later.
    vi.setSystemTime(Date.now() + 24 * 60 * 60 * 1000);
    const fetchOriginal = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation(async (input) => {
      if (!String(input).endsWith('/season/2')) return fetchOriginal(input);
      return Response.json({
        season_number: 2,
        episodes: [1, 2].map((episode) => ({
          id: 199 + episode,
          episode_number: episode,
          name: 'Weekly episode',
          air_date: '2026-09-01',
        })),
      });
    });
    fetchMock.mockResolvedValueOnce(
      Response.json({
        id: 88,
        name: 'Two seasons',
        genres: [],
        seasons: [1, 2].map((number) => ({
          season_number: number,
          name: `Season ${number}`,
          episode_count: number === 2 ? 2 : 1,
        })),
      }),
    );
    await asUser.mutation(api.episodeHub.refreshWatching, {});
    await settle();
    expect((await overview()).watching).toMatchObject([{ itemId, season: 2, episode: 2 }]);

    // Checking it off leaves the show where it was in Watched.
    await asUser.mutation(api.library.episodes.setEpisodeState, {
      itemId,
      season: 2,
      episode: 2,
      watched: true,
    });
    await settle();
    expect((await overview()).watching).toEqual([]);
    expect(await t.run((ctx) => ctx.db.get(itemId))).toMatchObject({
      status: 'watched',
      rank: caughtUp!.rank,
    });
  });

  it('keeps a saved watch when provider admission is rate limited', async () => {
    const { t, asUser, userId, settle } = await setup();
    const itemId = await asUser.mutation(api.library.items.addItem, {
      tmdbId: 88,
      mediaType: 'tv',
      title: 'Two seasons',
      status: 'watching',
    });
    await settle();
    await t.run(async (ctx) => {
      const budget = await ctx.db
        .query('requestThrottle')
        .withIndex('by_key', (q) => q.eq('key', `metadata-touch:${userId}`))
        .unique();
      await ctx.db.patch(budget!._id, { count: 60, windowStart: Date.now() });
    });
    await asUser.mutation(api.library.episodes.setEpisodeState, {
      itemId,
      season: 1,
      episode: 1,
      watched: true,
    });
    await expect(
      t.mutation(internal.nextEpisode.requestMissingMetadata, { itemId, season: 2 }),
    ).rejects.toThrow();
    expect(
      await asUser.query(api.library.episodes.listEpisodes, { itemId, season: 1 }),
    ).toMatchObject([{ watched: true }]);
    await settle();
  });

  it('does not load queued metadata after a show leaves watching', async () => {
    const { asUser, settle, fetchMock, overview } = await setup();
    const itemId = await asUser.mutation(api.library.items.addItem, {
      tmdbId: 88,
      mediaType: 'tv',
      title: 'Two seasons',
      status: 'watching',
    });
    await asUser.mutation(api.library.items.updateItem, { itemId, status: 'watchlist' });
    await settle();
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await overview()).watching).toEqual([]);
  });
});

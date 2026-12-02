import { convexTest } from 'convex-test';
import { afterEach, expect, it, vi } from 'vitest';
import { internal } from '../../convex/_generated/api';
import schema from '../../convex/schema';

const modules = import.meta.glob('../../convex/**/*.ts');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('loads counts for unselected seasons in the chosen order and caches title identity', async () => {
  const t = convexTest({ schema, modules });
  vi.stubEnv('TVDB_API_KEY', 'test-key');
  const json = (data: unknown) => new Response(JSON.stringify({ data }));
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.endsWith('/login')) return json({ token: 'test-token' });
    if (url.includes('/series/222/extended'))
      return json({
        name: 'Test anime',
        genres: [{ name: 'Anime' }],
        seasons: [
          { id: 10, number: 0, type: { type: 'dvd' } },
          { id: 11, number: 1, type: { type: 'dvd' } },
          { id: 12, number: 2, type: { type: 'dvd' } },
          { id: 13, number: 3, episodeCount: 24, type: { type: 'dvd' } },
          { id: 14, number: 4, type: { type: 'dvd' } },
          { id: 99, number: 2, type: { type: 'official' } },
        ],
      });
    if (url.includes('/series/222/episodes/dvd/eng'))
      return json({
        episodes: [
          { id: 101, seasonNumber: 1, number: 1, name: 'Pilot' },
          { id: 201, seasonNumber: 2, number: 1, name: 'First' },
          { id: 202, seasonNumber: 2, number: 2, name: 'Second' },
        ],
      });
    if (url.endsWith('/seasons/10/extended')) return json({ id: 10, episodes: [] });
    if (url.endsWith('/seasons/12/extended'))
      return json({
        id: 12,
        episodes: [
          { id: 201, seasonNumber: 1, number: 1, name: 'First', aired: '2020-01-01' },
          { id: 202, seasonNumber: 1, number: 2, name: 'Second', aired: '2020-01-02' },
          { id: 202, seasonNumber: 1, number: 2, name: 'Second', aired: '2020-01-02' },
        ],
      });
    if (url.endsWith('/seasons/13/extended'))
      return json({
        id: 13,
        episodes: [
          { id: 301, seasonNumber: 3, number: 1, name: 'Upcoming', aired: '2999-01-01' },
          { id: 302, seasonNumber: 3, number: 2, name: 'Episode 2' },
        ],
      });
    return new Response('{}', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  const args = { tmdbId: 88, tvdbId: 222, title: 'Test anime', order: 'dvd' };
  const guide = await t.action(internal.tvdb.refreshTitleExtras, args).then(
    async ({ anime }) =>
      anime && {
        ...anime,
        seasons: await t.action(internal.tvdb.loadSeasonSummaries, {
          tmdbId: 88,
          tvdbId: anime.tvdbId,
          order: anime.order,
          title: anime.title,
          seasons: anime.seasons,
        }),
      },
  );
  expect(guide?.seasons).toMatchObject([
    { season: 0, episodeCount: 0 },
    { season: 1, episodeCount: 1 },
    { season: 2, episodeCount: 2 },
    { season: 3, episodeCount: 0, episodeCountVerified: true },
    { season: 4, episodeCount: 0, episodeCountVerified: true },
  ]);
  for (const id of [11, 99]) {
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).endsWith(`/seasons/${id}/extended`)),
    ).toBe(false);
  }
  const requests = fetchMock.mock.calls.length;
  const cached = await t.action(internal.tvdb.refreshTitleExtras, args);
  expect(cached.anime?.tvdbId).toBe(222);
  expect(fetchMock).toHaveBeenCalledTimes(requests);
});

it('bounds season translation requests while preserving the full season list', async () => {
  const t = convexTest({ schema, modules });
  vi.stubEnv('TVDB_API_KEY', 'test-key');
  const json = (data: unknown) => new Response(JSON.stringify({ data }));
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.endsWith('/login')) return json({ token: 'test-token' });
    if (url.includes('/series/333/extended'))
      return json({
        name: 'Long anime',
        genres: [{ name: 'Anime' }],
        seasons: Array.from({ length: 80 }, (_, number) => ({
          id: number + 1,
          number,
          type: { type: 'dvd' },
        })),
      });
    if (url.includes('/series/333/episodes/')) return json({ episodes: [] });
    const seasonId = url.match(/\/seasons\/(\d+)\/extended$/)?.[1];
    if (seasonId) return json({ id: Number(seasonId), episodes: [{ id: 1000 }] });
    return new Response('{}', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  const guide = await t
    .action(internal.tvdb.refreshTitleExtras, {
      tmdbId: 89,
      tvdbId: 333,
      title: 'Long anime',
      order: 'dvd',
    })
    .then(
      async ({ anime }) =>
        anime && {
          ...anime,
          seasons: await t.action(internal.tvdb.loadSeasonSummaries, {
            tmdbId: 89,
            tvdbId: anime.tvdbId,
            order: anime.order,
            title: anime.title,
            seasons: anime.seasons,
          }),
        },
    );
  expect(guide?.seasons).toHaveLength(80);
  expect(
    fetchMock.mock.calls.filter(([url]) => /\/seasons\/\d+\/extended$/.test(String(url))),
  ).toHaveLength(0);
  expect(guide?.seasons[79]).toMatchObject({
    season: 79,
    episodeCount: 0,
    episodeCountVerified: true,
  });
});

it('builds a complete default aired-order guide from one translated catalog, including future and empty seasons', async () => {
  const t = convexTest({ schema, modules });
  vi.stubEnv('TVDB_API_KEY', 'test-key');
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.endsWith('/login')) return Response.json({ data: { token: 'token' } });
    if (url.includes('/series/555/extended'))
      return Response.json({
        data: {
          name: 'Catalog anime',
          defaultSeasonType: 1,
          genres: [{ name: 'Anime' }],
          seasons: [0, 1, 2, 3].map((number) => ({
            id: 50 + number,
            number,
            type: { id: 1, type: 'official' },
          })),
        },
      });
    if (url.includes('/episodes/official/eng?page=0'))
      return Response.json({
        data: {
          episodes: [
            { id: 1, seasonNumber: 1, number: 1, name: 'English pilot', aired: '2020-01-01' },
          ],
        },
        links: { total_items: 3, page_size: 1, next: 'page=1' },
      });
    if (url.includes('/episodes/official/eng?page=1'))
      return Response.json({
        data: {
          episodes: [
            { id: 2, seasonNumber: 2, number: 1, name: 'English second', aired: '2020-01-02' },
          ],
        },
        links: { next: 'page=2' },
      });
    if (url.includes('/episodes/official/eng?page=2'))
      return Response.json({
        data: {
          episodes: [{ id: 3, seasonNumber: 2, number: 2, name: 'Future', aired: '2999-01-01' }],
        },
        links: { next: null },
      });
    if (url.includes('/translations/eng'))
      return Response.json({ data: { name: 'Translated arc' } });
    throw new Error(`Unexpected request ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  const guide = await t
    .action(internal.tvdb.refreshTitleExtras, {
      tmdbId: 91,
      tvdbId: 555,
      title: 'Catalog anime',
      order: 'official',
      force: true,
    })
    .then(
      async ({ anime }) =>
        anime && {
          ...anime,
          seasons: await t.action(internal.tvdb.loadSeasonSummaries, {
            tmdbId: 91,
            tvdbId: anime.tvdbId,
            order: anime.order,
            title: anime.title,
            seasons: anime.seasons,
          }),
        },
    );
  expect(guide?.seasons).toMatchObject([
    { season: 0, episodeCount: 0, episodeCountVerified: true },
    { season: 1, episodeCount: 1, episodeCountVerified: true },
    { season: 2, episodeCount: 1, episodeCountVerified: true },
    { season: 3, episodeCount: 0, episodeCountVerified: true },
  ]);
  expect(
    (await t.action(internal.tvdb.refreshSeason, { tvdbId: 555, order: 'official', season: 1 }))[0]
      .name,
  ).toBe('English pilot');
  expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/episodes/'))).toHaveLength(
    3,
  );
  expect(fetchMock.mock.calls.some(([url]) => /\/seasons\/\d+\/extended/.test(String(url)))).toBe(
    false,
  );
});

it('rejects an incomplete translated catalog instead of publishing incorrect verified totals', async () => {
  const t = convexTest({ schema, modules });
  vi.stubEnv('TVDB_API_KEY', 'test-key');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/login')) return Response.json({ data: { token: 'token' } });
      if (url.includes('/series/556/extended'))
        return Response.json({
          data: {
            name: 'Incomplete anime',
            defaultSeasonType: 1,
            genres: [{ name: 'Anime' }],
            seasons: [{ id: 51, number: 1, type: { id: 1, type: 'official' } }],
          },
        });
      if (url.includes('/translations/eng')) return Response.json({ data: { name: 'Arc' } });
      if (url.includes('page=0'))
        return Response.json({
          data: { episodes: [{ id: 1, seasonNumber: 1, number: 1, name: 'Pilot' }] },
          links: { total_items: 2, page_size: 1, next: 'page=1' },
        });
      return Response.json({ data: { episodes: [] }, links: { next: null } });
    }),
  );
  await expect(
    t
      .action(internal.tvdb.refreshTitleExtras, {
        tmdbId: 92,
        tvdbId: 556,
        title: 'Incomplete anime',
        order: 'official',
        force: true,
      })
      .then(
        async ({ anime }) =>
          anime && {
            ...anime,
            seasons: await t.action(internal.tvdb.loadSeasonSummaries, {
              tmdbId: 92,
              tvdbId: anime.tvdbId,
              order: anime.order,
              title: anime.title,
              seasons: anime.seasons,
            }),
          },
      ),
  ).rejects.toThrow('incomplete catalog');
});

it('publishes confirmed identity and basic names without loading the season catalog', async () => {
  const t = convexTest({ schema, modules });
  vi.stubEnv('TVDB_API_KEY', 'test-key');
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.endsWith('/login')) return Response.json({ data: { token: 'token' } });
    if (url.includes('/series/557/extended'))
      return Response.json({
        data: {
          id: 557,
          name: 'Metadata anime',
          defaultSeasonType: 1,
          genres: [{ name: 'Anime' }],
          characters: [{ name: 'Hero', image: '/hero.jpg' }],
          seasons: [1, 2, 3].map((number) => ({
            id: 50 + number,
            number,
            type: { id: 1, type: 'official' },
          })),
          episodes: [
            { id: 1, seasonNumber: 1, number: 1, name: 'Original language', aired: '2020-01-01' },
            { id: 2, seasonNumber: 2, number: 1, name: 'Future', aired: '2999-01-01' },
          ],
        },
      });
    const seasonId = url.match(/\/seasons\/(5[123])\/extended/)?.[1];
    if (seasonId)
      return Response.json({
        data: {
          id: Number(seasonId),
          translations: { nameTranslations: [{ language: 'eng', name: 'English arc' }] },
          episodes:
            seasonId === '51'
              ? [{ id: 1, seasonNumber: 1, number: 1, name: 'Original', aired: '2020-01-01' }]
              : seasonId === '52'
                ? [{ id: 2, seasonNumber: 2, number: 1, name: 'Future', aired: '2999-01-01' }]
                : [],
        },
      });
    if (url.includes('/translations/eng')) return Response.json({ data: { name: 'English arc' } });
    throw new Error(`Unexpected request ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  const result = await t.action(internal.tvdb.refreshTitleExtras, {
    tmdbId: 93,
    tvdbId: 557,
    title: 'Metadata anime',
    force: true,
  });
  expect(result.anime?.seasons).toMatchObject([
    { name: 'Season 1', episodeCount: 0, episodeCountVerified: false },
    { name: 'Season 2', episodeCount: 0, episodeCountVerified: false },
    { name: 'Season 3', episodeCount: 0, episodeCountVerified: false },
  ]);
  expect(result.characters?.[0]).toMatchObject({
    name: 'Hero',
    imageUrl: 'https://artworks.thetvdb.com/banners/hero.jpg',
  });
  expect(result.anime?.selectedEpisodes).toBeUndefined();
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/episodes/official/eng'))).toBe(
    false,
  );
  // Metadata-only cache entries cannot masquerade as fully hydrated episode guides.
  await expect(
    t.query(internal.providerSnapshots.get, { key: 'tvdb:season:557:official:1' }),
  ).resolves.toBeNull();
});

it('validates a TMDB TVDB-ID hint and falls back when TVDB contradicts the identity', async () => {
  const t = convexTest({ schema, modules });
  vi.stubEnv('TVDB_API_KEY', 'test-key');
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.endsWith('/login')) return Response.json({ data: { token: 'token' } });
    if (url.includes('/series/558/extended'))
      return Response.json({
        data: {
          id: 558,
          name: 'Wrong series',
          remoteIds: [{ sourceName: 'TheMovieDB.com', id: '999' }],
          characters: [{ name: 'Wrong character', image: '/wrong.jpg' }],
        },
      });
    if (url.includes('/search/remoteid/94'))
      return Response.json({
        data: [{ sourceName: 'TMDB', series: { id: 559, name: 'Right anime' } }],
      });
    if (url.includes('/series/559/extended'))
      return Response.json({
        data: {
          id: 559,
          name: 'Right anime',
          defaultSeasonType: 1,
          genres: [{ name: 'Anime' }],
          seasons: [{ id: 51, number: 1, type: { id: 1, type: 'official' } }],
          episodes: [{ id: 1, seasonNumber: 1, number: 1, name: 'Pilot', aired: '2020-01-01' }],
          characters: [{ name: 'Right character', image: '/right.jpg' }],
        },
      });
    if (url.includes('/seasons/51/extended'))
      return Response.json({
        data: {
          id: 51,
          translations: { nameTranslations: [{ language: 'eng', name: 'English arc' }] },
          episodes: [{ id: 1, seasonNumber: 1, number: 1, name: 'Pilot', aired: '2020-01-01' }],
        },
      });
    if (url.includes('/translations/eng')) return Response.json({ data: { name: 'English arc' } });
    throw new Error(`Unexpected request ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  const result = await t.action(internal.tvdb.refreshTitleExtras, {
    tmdbId: 94,
    tvdbIdHint: 558,
    title: 'Right anime',
    force: true,
  });
  expect(result.anime).toMatchObject({
    tvdbId: 559,
    seasons: [{ episodeCount: 0, episodeCountVerified: false }],
  });
  expect(result.characters?.map((character) => character.name)).toEqual(['Right character']);
});

it('uses a verified external ID without a redundant TVDB search', async () => {
  const t = convexTest({ schema, modules });
  vi.stubEnv('TVDB_API_KEY', 'test-key');
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    const url = String(input);
    if (url.endsWith('/login')) return Response.json({ data: { token: 'token' } });
    if (url.includes('/series/560/extended'))
      return Response.json({
        data: {
          id: 560,
          name: 'Verified anime',
          defaultSeasonType: 1,
          genres: [{ name: 'Anime' }],
          remoteIds: [{ sourceName: 'TheMovieDB.com', id: '95' }],
          seasons: [{ id: 51, number: 1, type: { id: 1, type: 'official' } }],
          episodes: [{ id: 1, seasonNumber: 1, number: 1, name: 'Pilot', aired: '2020-01-01' }],
        },
      });
    if (url.includes('/seasons/51/extended'))
      return Response.json({
        data: {
          id: 51,
          translations: { nameTranslations: [{ language: 'eng', name: 'English arc' }] },
          episodes: [{ id: 1, seasonNumber: 1, number: 1, name: 'Pilot', aired: '2020-01-01' }],
        },
      });
    if (url.includes('/translations/eng')) return Response.json({ data: { name: 'English arc' } });
    throw new Error(`Unexpected request ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  const result = await t.action(internal.tvdb.refreshTitleExtras, {
    tmdbId: 95,
    tvdbIdHint: 560,
    title: 'Verified anime',
    force: true,
  });
  expect(result.anime?.tvdbId).toBe(560);
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/search'))).toBe(false);
});

it('does no speculative season work when the provider changes season identity', async () => {
  const t = convexTest({ schema, modules });
  vi.stubEnv('TVDB_API_KEY', 'identity-test');
  let seasonId = 51;
  const fetchMock = vi.fn(async (input: string | URL | Request) => {
    if (String(input).endsWith('/login')) return Response.json({ data: { token: 'token' } });
    expect(String(input)).toContain('/series/561/extended');
    return Response.json({
      data: {
        id: 561,
        name: 'Anime',
        genres: [{ name: 'Anime' }],
        seasons: [{ id: seasonId, number: 1, type: { type: 'official' } }],
      },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  const args = { tmdbId: 96, tvdbId: 561, title: 'Anime', force: true };
  await t.action(internal.tvdb.refreshTitleExtras, args);
  seasonId = 52;
  const result = await t.action(internal.tvdb.refreshTitleExtras, args);
  expect(result.anime?.seasons).toMatchObject([{ season: 1, episodeCountVerified: false }]);
  expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/seasons/'))).toBe(false);
});

it.each([true, false])(
  'rejects catalog overflow without publishing a partial season (totals: %s)',
  async (withTotals) => {
    const t = convexTest({ schema, modules });
    vi.stubEnv('TVDB_API_KEY', 'catalog-overflow-test');
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/login')) return Response.json({ data: { token: 'catalog-overflow' } });
      const page = Number(new URL(url).searchParams.get('page'));
      return Response.json({
        data: { episodes: [{ id: page + 1, seasonNumber: 1, number: page + 1, name: 'Episode' }] },
        links: { ...(withTotals && { total_items: 101, page_size: 1 }), next: `page=${page + 1}` },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      t.action(internal.tvdb.refreshSeason, {
        tvdbId: 555,
        order: 'official',
        season: 1,
        force: true,
      }),
    ).rejects.toThrow('safety limit');
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/episodes/'))).toHaveLength(
      100,
    );
    expect(
      await t.query(internal.providerSnapshots.get, { key: 'tvdb:season:555:official:1' }),
    ).toBeNull();
  },
);

it.each([
  { title: 'Honey Lemon Soda', count: 12, reportedTotal: 13, pageSize: 500 },
  { title: 'Spice and Wolf', count: 52, reportedTotal: 53, pageSize: 500 },
  { title: 'Multiple pages', count: 3, reportedTotal: 4, pageSize: 2 },
  { title: 'Overstated page count', count: 4, reportedTotal: 5, pageSize: 2 },
  { title: 'Understated page count', count: 5, reportedTotal: 4, pageSize: 2 },
  { title: 'Understated single page', count: 3, reportedTotal: 1, pageSize: 2 },
])(
  'loads $title when TVDB misstates the translated total',
  async ({ count, reportedTotal, pageSize }) => {
    const t = convexTest({ schema, modules });
    vi.stubEnv('TVDB_API_KEY', 'translated-total-test');
    const episodes = Array.from({ length: count }, (_, index) => ({
      id: index + 1,
      seasonNumber: 1,
      number: index + 1,
      name: `Title ${index + 1}`,
    }));
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/login')) return Response.json({ data: { token: 'token' } });
      const page = Number(new URL(url).searchParams.get('page'));
      return Response.json({
        data: { episodes: episodes.slice(page * pageSize, (page + 1) * pageSize) },
        links: {
          total_items: reportedTotal,
          page_size: pageSize,
          next: (page + 1) * pageSize < count ? `page=${page + 1}` : null,
        },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = await t.action(internal.tvdb.refreshSeason, {
      tvdbId: 111,
      order: 'official',
      season: 1,
    });
    expect(result.map((episode) => episode.id)).toEqual(episodes.map((episode) => episode.id));
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/episodes/'))).toHaveLength(
      Math.ceil(count / pageSize),
    );
    const requests = fetchMock.mock.calls.length;
    expect(
      await t.action(internal.tvdb.refreshSeason, { tvdbId: 111, order: 'official', season: 1 }),
    ).toEqual(result);
    expect(fetchMock).toHaveBeenCalledTimes(requests);
  },
);

it('uses the same filtered TVDB catalog for specials and their count', async () => {
  const t = convexTest({ schema, modules });
  vi.stubEnv('TVDB_API_KEY', 'test-key');
  vi.stubEnv('TMDB_API_READ_ACCESS_TOKEN', 'test-key');
  let detailAvailable = false;
  const episodes = [
    { id: 10, seasonNumber: 0, number: 1, name: 'A feature-length adventure' },
    {
      id: 11,
      seasonNumber: 0,
      number: 2,
      name: 'A summer vacation',
      overview: 'A look back at the season through the eyes of the protagonist.',
    },
    { id: 12, seasonNumber: 0, number: 3, name: 'Studio reunion' },
    { id: 13, seasonNumber: 0, number: 4, name: null },
    { id: 14, seasonNumber: 0, number: 5, name: null, aired: '2022-04-01', image: 'still.jpg' },
    { id: 15, seasonNumber: 0, number: 6, name: 'Feature', isMovie: 1 },
    { id: 16, seasonNumber: 0, number: 7, name: 'Feature', linkedMovie: 123 },
    { id: 17, seasonNumber: 1, number: 1, name: 'The Movie', isMovie: 1 },
    { id: 19, seasonNumber: 0, number: 9, name: 'English Bloopers' },
    { id: 20, seasonNumber: 0, number: 10, name: 'Episode 10', aired: '2020-01-01' },
    { id: 18, seasonNumber: 0, number: 8, name: null, aired: '2020-01-01' },
  ];
  const categories: Record<number, string> = {
    10: 'Movies',
    11: 'OVAs',
    12: 'Cast Interviews',
    19: 'OVAs',
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/login')) return Response.json({ data: { token: 'test' } });
      if (url.includes('/find/')) return Response.json({ tv_episode_results: [] });
      if (url.includes('/series/')) return Response.json({ data: { episodes } });
      const id = Number(url.match(/\/episodes\/(\d+)\/extended$/)?.[1]);
      if (id === 19 && !detailAvailable) return new Response(null, { status: 404 });
      if (!id) throw new Error('Unexpected request ' + url);
      return Response.json({
        data: {
          id,
          name:
            ({ 13: 'English Bloopers', 18: '日本語', 20: 'episode 010' } as Record<number, string>)[
              id
            ] ?? null,
          tagOptions: categories[id] ? [{ tagName: 'Special Category', name: categories[id] }] : [],
        },
      });
    }),
  );
  const args = { tvdbId: 42, order: 'official' };
  const specials = await t.action(internal.tvdb.refreshSeason, { ...args, season: 0 });
  expect(specials.map((e) => [e.providerEpisodeId, e.episode])).toEqual([
    [11, 2],
    [18, 8],
  ]);
  const counts = await t.action(internal.tvdb.loadSeasonSummaries, {
    ...args,
    tmdbId: 1,
    title: 'Test',
    seasons: [0, 1].map((season) => ({
      season,
      name: 'Season',
      episodeCount: 0,
      episodeCountVerified: false,
    })),
  });
  expect(counts.map((entry) => entry.episodeCount)).toEqual([2, 1]);
  detailAvailable = true;
  const refreshed = await t.action(internal.tvdb.refreshSeason, {
    ...args,
    season: 0,
    force: true,
  });
  expect(refreshed.map((e) => e.id)).toEqual([11, 19, 18]);
});

it('continues classifying long special seasons across catalog refreshes', async () => {
  const t = convexTest({ schema, modules });
  vi.stubEnv('TVDB_API_KEY', 'test-key');
  const episodes = Array.from({ length: 26 }, (_, i) => ({
    id: i + 1,
    seasonNumber: 0,
    number: i + 1,
    name: 'Translated special',
  }));
  const lookups: number[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/login')) return Response.json({ data: { token: 'test' } });
      if (url.includes('/series/')) return Response.json({ data: { episodes } });
      const id = Number(url.match(/\/episodes\/(\d+)\/extended$/)?.[1]);
      lookups.push(id);
      return Response.json({
        data: {
          id,
          name: 'Original title',
          tagOptions: [{ tagName: 'Special Category', name: id === 26 ? 'Movies' : 'OVAs' }],
        },
      });
    }),
  );
  const args = { tvdbId: 99, order: 'official', season: 0, force: true };
  await t.action(internal.tvdb.refreshSeason, args);
  expect(lookups).toHaveLength(24);
  const next = await t.action(internal.tvdb.refreshSeason, args);
  expect(lookups.slice(24).sort((a, b) => a - b)).toEqual([25, 26]);
  expect(next).toHaveLength(25);
  expect(next.some((e) => e.id === 26)).toBe(false);
});

it('cross-references unclassified specials by TVDB episode ID and preserves TVDB numbering', async () => {
  const t = convexTest({ schema, modules });
  vi.stubEnv('TVDB_API_KEY', 'test');
  vi.stubEnv('TMDB_API_READ_ACCESS_TOKEN', 'test');
  let detailsMissing = false;
  let tmdbUnavailable = true;
  const episodes = [
    { id: 301, seasonNumber: 0, number: 1, name: null },
    { id: 302, seasonNumber: 0, number: 2, name: 'Studio special' },
    { id: 303, seasonNumber: 0, number: 3, name: 'Original side story' },
    { id: 305, seasonNumber: 0, number: 5, name: 'A reunion' },
    { id: 304, seasonNumber: 0, number: 4, name: 'Another side story' },
  ];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | Request | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/login')) return Response.json({ data: { token: 'test' } });
      if (url.pathname.includes('/series/')) return Response.json({ data: { episodes } });
      if (url.pathname.endsWith('/extended')) {
        const id = Number(url.pathname.split('/').at(-2));
        if (detailsMissing) return new Response(null, { status: 404 });
        return Response.json({
          data: {
            id,
            name: episodes.find((e) => e.id === id)?.name,
            tagOptions:
              id === 305
                ? [{ tagName: 'Special Category', name: 'Cast Interviews' }]
                : id === 302
                  ? [{ tagName: 'Special Category', name: 'Uncategorized' }]
                  : [],
          },
        });
      }
      if (
        url.hostname === 'api.themoviedb.org' &&
        url.searchParams.get('external_source') === 'tvdb_id'
      ) {
        const id = Number(url.pathname.split('/').at(-1));
        if (id === 301 && tmdbUnavailable) return new Response(null, { status: 403 });
        const matches: Record<number, unknown[]> = {
          301: [{ id: 100, season_number: 0, episode_number: 8, name: 'The field trip' }],
          302: [{ id: 101, name: 'English Bloopers' }],
          304: [
            { id: 102, name: 'English Bloopers' },
            { id: 103, name: 'Another story' },
          ],
          305: [{ id: 104, name: 'A reunion' }],
        };
        return Response.json({
          tv_episode_results: matches[id] ?? [],
          movie_results: [{ id: 999, title: 'Unrelated film' }],
        });
      }
      throw new Error('Unexpected request ' + url);
    }),
  );
  const args = { tvdbId: 88, order: 'official', season: 0 };
  const initial = await t.action(internal.tvdb.refreshSeason, args);
  expect(initial.find((e) => e.id === 301)?.name).toBe('Episode 1');
  tmdbUnavailable = false;
  for (const force of [true, false]) {
    const result = await t.action(internal.tvdb.refreshSeason, { ...args, force });
    expect(result.map((e) => [e.providerEpisodeId, e.episode, e.name])).toEqual([
      [301, 1, 'The field trip'],
      [303, 3, 'Original side story'],
      [304, 4, 'Another side story'],
    ]);
  }
  await t.run(async (ctx) => {
    const row = await ctx.db
      .query('providerSnapshots')
      .withIndex('by_key', (q) => q.eq('key', 'tvdb:specials:v1:88:official'))
      .unique();
    if (row?.entry.kind !== 'tvdbSpecials') throw new Error('Missing classifications');
    await ctx.db.patch(row._id, {
      entry: {
        kind: 'tvdbSpecials',
        value: row.entry.value.map((entry) => ({ ...entry, checkedAt: 1 })),
      },
    });
  });
  detailsMissing = true;
  const refreshed = await t.action(internal.tvdb.refreshSeason, { ...args, force: true });
  expect(refreshed.some((e) => e.id === 305)).toBe(false);
});

it('filters bonus features when loading an existing TMDB specials snapshot', async () => {
  const t = convexTest({ schema, modules });
  const ova = { season: 0, episode: 2, name: 'A summer vacation' };
  await t.run((ctx) =>
    ctx.db.insert('providerSnapshots', {
      key: 'tmdb:season:42:0',
      refreshedAt: Date.now(),
      entry: {
        kind: 'episodes',
        value: [{ season: 0, episode: 1, name: 'English Bloopers' }, ova],
      },
    }),
  );
  expect(await t.action(internal.tmdb.refreshSeasonDetails, { tmdbId: 42, season: 0 })).toEqual([
    ova,
  ]);
});

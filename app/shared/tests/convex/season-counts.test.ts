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
    (
      await t.action(internal.tvdb.refreshSeason, {
        tvdbId: 555,
        tmdbId: 91,
        order: 'official',
        season: 1,
      })
    )[0].name,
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
  let detailAvailable = false;
  const episodes = [
    { id: 21, seasonNumber: 0, linkedMovie: 123, number: 11, name: 'Bundled OVA' },
    { id: 10, seasonNumber: 0, number: 1, name: 'A feature-length adventure' },
    { id: 11, seasonNumber: 0, number: 2, name: 'Side story' },
    { id: 12, seasonNumber: 0, number: 3, name: 'Studio reunion' },
    { id: 13, seasonNumber: 0, number: 4, name: null },
    { id: 15, seasonNumber: 0, number: 6, name: 'Feature', isMovie: 1 },
    { id: 16, seasonNumber: 0, number: 7, name: 'Feature', linkedMovie: 123 },
    { id: 17, seasonNumber: 1, number: 1, name: 'The Movie', isMovie: 1 },
    { id: 19, seasonNumber: 0, number: 9, name: 'English Bloopers' },
    { id: 18, seasonNumber: 0, number: 8, name: null, aired: '2020-01-01' },
  ];
  const categories: Record<number, string[]> = {
    10: ['Movies', 'OVAs'],
    11: ['Episodic Special'],
    12: ['Cast Interviews', 'Season Recaps'],
    15: ['Season Recaps'],
    16: ['Episodic Special'],
    18: ['Season Recaps'],
    19: ['OVAs'],
    21: ['OVAs'],
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/login')) return Response.json({ data: { token: 'test' } });
      if (url.includes('/series/')) return Response.json({ data: { episodes } });
      const id = Number(url.match(/\/episodes\/(\d+)\/extended$/)?.[1]);
      if (id === 19 && !detailAvailable) return new Response(null, { status: 404 });
      if (!id) throw new Error('Unexpected request ' + url);
      return Response.json({
        data: {
          id,
          tagOptions: (categories[id] ?? []).map((name) => ({ tagName: 'Special Category', name })),
        },
      });
    }),
  );
  const args = { tvdbId: 42, tmdbId: 1, order: 'official' };
  const specials = await t.action(internal.tvdb.refreshSeason, { ...args, season: 0 });
  expect(specials.map((e) => [e.providerEpisodeId, e.episode])).toEqual([
    [21, 11],
    [11, 2],
    [18, 8],
  ]);
  const counts = await t.action(internal.tvdb.loadSeasonSummaries, {
    ...args,
    title: 'Test',
    seasons: [0, 1].map((season) => ({
      season,
      name: 'Season',
      episodeCount: 0,
      episodeCountVerified: false,
    })),
  });
  expect(counts.map((entry) => entry.episodeCount)).toEqual([3, 1]);
  detailAvailable = true;
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 86_400_001);
  const refreshed = await t.action(internal.tvdb.refreshSeason, {
    ...args,
    season: 0,
    force: true,
  });
  expect(refreshed.map((e) => e.id)).toEqual([21, 11, 19, 18]);
});

it('fetches each series page once per request while completing multiple detail batches', async () => {
  const t = convexTest({ schema, modules });
  vi.stubEnv('TVDB_API_KEY', 'test-key');
  const episodes = Array.from({ length: 70 }, (_, i) => ({
    id: i + 1,
    seasonNumber: 0,
    number: i + 1,
    name: 'Translated special',
  }));
  const lookups: number[] = [];
  const pages: number[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/login')) return Response.json({ data: { token: 'test' } });
      if (url.includes('/series/')) {
        const page = Number(new URL(url).searchParams.get('page'));
        pages.push(page);
        return Response.json({
          data: { episodes: episodes.slice(page * 35, (page + 1) * 35) },
          links: { next: page === 0 ? 'page=1' : null },
        });
      }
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
  const args = { tvdbId: 99, tmdbId: 1, order: 'official', season: 0 };
  const summaries = await t.action(internal.tvdb.loadSeasonSummaries, {
    tvdbId: 99,
    order: 'official',
    tmdbId: 1,
    title: 'Test',
    seasons: [{ season: 0, name: 'Specials', episodeCount: 0, episodeCountVerified: false }],
  });
  expect(summaries[0]).toMatchObject({ episodeCount: 24, episodeCountVerified: false });
  expect(lookups).toHaveLength(24);
  expect(pages).toEqual([0, 1]);
  pages.length = 0;
  const next = await t.action(internal.tvdb.refreshSeason, args);
  expect(lookups.slice(24).sort((a, b) => a - b)).toEqual(episodes.slice(24).map((e) => e.id));
  expect(pages).toEqual([0, 1]);
  expect(next).toHaveLength(69);
  expect(next.some((e) => e.id === 26)).toBe(false);
});

it('keeps real OVAs but rejects minis with copied runtimes even on cached TVDB lookups', async () => {
  const t = convexTest({ schema, modules });
  vi.stubEnv('TVDB_API_KEY', 'test-key');
  vi.stubEnv('TMDB_API_READ_ACCESS_TOKEN', 'tmdb-token');
  const episodes = [
    { id: 1, seasonNumber: 1, number: 1, name: 'Premiere', runtime: 24 },
    { id: 75, seasonNumber: 0, number: 75, name: 'Break Time #75', runtime: 24 },
    { id: 76, seasonNumber: 0, number: 76, name: 'Holiday OVA', runtime: 24 },
    { id: 77, seasonNumber: 0, number: 77, name: 'Bonus short', runtime: 24 },
  ];
  let lookups = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/login')) return Response.json({ data: { token: 'test' } });
      if (url.includes('/series/')) return Response.json({ data: { episodes } });
      if (url.includes('/tv/777/season/0'))
        return Response.json({ season_number: 0, episodes: [] });
      const id = Number(url.match(/\/episodes\/(\d+)\/extended$/)?.[1]);
      lookups++;
      return Response.json({
        data: {
          id,
          runtime: id === 75 ? 3 : id === 76 ? 50 : 24,
          tagOptions: [
            { tagName: 'Special Category', name: id === 77 ? 'Webisodes and Shorts' : 'OVAs' },
          ],
        },
      });
    }),
  );
  for (const order of ['official', 'absolute'] as const) {
    const specials = await t.action(internal.tvdb.refreshSeason, {
      tvdbId: 777,
      tmdbId: 777,
      order,
      season: 0,
    });
    expect(specials).toMatchObject([{ id: 76, runtime: 50 }]);
  }
  expect(lookups).toBe(3);
});

it('skips micro-shorts before extended lookups and cross-checks untagged and movie-cut specials with TMDB', async () => {
  const t = convexTest({ schema, modules });
  vi.stubEnv('TVDB_API_KEY', 'test-key');
  vi.stubEnv('TMDB_API_READ_ACCESS_TOKEN', 'tmdb-token');
  const episodes = [
    { id: 1, seasonNumber: 1, number: 1, name: 'Ep 1', runtime: 24, aired: '2020-01-01' },
    // Pre-filtered: empty unannounced slot and micro-shorts must never trigger /extended calls.
    { id: 10, seasonNumber: 0, number: 1, name: null },
    { id: 11, seasonNumber: 0, number: 2, name: 'Chibi Short', runtime: 3, aired: '2020-02-01' },
    { id: 12, seasonNumber: 0, number: 3, name: 'Promo OVA', runtime: 4, aired: '2020-02-08' },
    // Tagged Movies entry on TVDB enables movie-recut detection for Episodic Special.
    {
      id: 13,
      seasonNumber: 0,
      number: 4,
      name: 'Theatrical Movie',
      runtime: 96,
      aired: '2022-12-17',
      isMovie: 1,
      linkedMovie: 500,
    },
    // Movie-cut Episodic Special omitted from TMDB Season 0 -> excluded.
    {
      id: 14,
      seasonNumber: 0,
      number: 5,
      name: 'Movie TV Cut Part 1',
      runtime: 24,
      aired: '2023-04-05',
    },
    // Genuine Episodic Special present on TMDB Season 0 -> kept.
    {
      id: 15,
      seasonNumber: 0,
      number: 6,
      name: 'Holiday Special',
      runtime: 26,
      aired: '2025-12-31',
    },
    // Full-length OVA mis-tagged as Webisodes and Shorts, confirmed on TMDB Season 0 -> kept.
    {
      id: 16,
      seasonNumber: 0,
      number: 7,
      name: 'Full-length Misfiled OVA',
      runtime: 30,
      aired: '2021-09-30',
    },
    // Short Webisodes and Shorts (13m < fullRuntime 18m) -> excluded.
    {
      id: 17,
      seasonNumber: 0,
      number: 8,
      name: 'Mini Webisode',
      runtime: 13,
      aired: '2021-10-01',
    },
    // Untagged OVA present on TMDB Season 0 -> kept.
    {
      id: 18,
      seasonNumber: 0,
      number: 9,
      name: 'Untagged OVA',
      runtime: 25,
      aired: '2021-05-19',
    },
    // Untagged theatrical movie absent from TMDB Season 0 -> excluded.
    {
      id: 19,
      seasonNumber: 0,
      number: 10,
      name: 'Untagged Movie',
      runtime: 95,
      aired: '2021-08-20',
    },
    // Untagged Picture Drama where TVDB copies 25m default but TMDB reports 4m -> excluded.
    {
      id: 20,
      seasonNumber: 0,
      number: 11,
      name: 'Picture Drama',
      runtime: 25,
      aired: '2020-09-25',
    },
    // Untagged OVA missing TVDB runtime, confirmed full-length (24m) on TMDB -> kept.
    {
      id: 21,
      seasonNumber: 0,
      number: 12,
      name: 'Runtime-less OVA',
      aired: '2021-11-11',
    },
  ];
  const categories: Record<number, string[]> = {
    14: ['Episodic Special'],
    15: ['Episodic Special'],
    16: ['Webisodes and Shorts'],
    17: ['Webisodes and Shorts'],
    18: [],
    19: [],
    20: [],
    21: [],
  };
  const tmdbSeason0 = [
    {
      id: 901,
      season_number: 0,
      episode_number: 1,
      name: 'Picture Drama',
      runtime: 4,
      air_date: '2020-09-25',
    },
    {
      id: 902,
      season_number: 0,
      episode_number: 2,
      name: 'Untagged OVA',
      runtime: 25,
      air_date: '2021-05-19',
    },
    {
      id: 903,
      season_number: 0,
      episode_number: 3,
      name: 'Full-length Misfiled OVA',
      runtime: 30,
      air_date: '2021-09-30',
    },
    {
      id: 904,
      season_number: 0,
      episode_number: 4,
      name: 'Holiday Special (Combined)',
      runtime: 53,
      air_date: '2025-12-31',
    },
    {
      id: 905,
      season_number: 0,
      episode_number: 5,
      name: 'Runtime-less OVA',
      runtime: 24,
      air_date: '2021-11-11',
    },
  ];
  const extendedLookups: number[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/login')) return Response.json({ data: { token: 'test' } });
      if (url.includes('/series/')) return Response.json({ data: { episodes } });
      if (url.includes('/tv/777/season/0'))
        return Response.json({ season_number: 0, episodes: tmdbSeason0 });
      const id = Number(url.match(/\/episodes\/(\d+)\/extended$/)?.[1]);
      if (!id) throw new Error('Unexpected request ' + url);
      extendedLookups.push(id);
      return Response.json({
        data: {
          id,
          tagOptions: (categories[id] ?? []).map((name) => ({ tagName: 'Special Category', name })),
        },
      });
    }),
  );
  const specials = await t.action(internal.tvdb.refreshSeason, {
    tvdbId: 777,
    tmdbId: 777,
    order: 'official',
    season: 0,
  });
  expect(extendedLookups.sort((a, b) => a - b)).toEqual([14, 15, 16, 17, 18, 19, 20, 21]);
  expect(specials.map((e) => e.id)).toEqual([15, 16, 18, 21]);
});

it('keeps TMDB-dependent specials unverified during a TMDB outage and bounds long special batches', async () => {
  const t = convexTest({ schema, modules });
  vi.stubEnv('TVDB_API_KEY', 'test-key');
  vi.stubEnv('TMDB_API_READ_ACCESS_TOKEN', 'tmdb-token');
  const episodes = [
    { id: 1, seasonNumber: 1, number: 1, name: 'Ep 1', runtime: 24, aired: '2020-01-01' },
    { id: 2, seasonNumber: 0, number: 1, name: 'Tagged OVA', runtime: 24, aired: '2020-02-01' },
    {
      id: 3,
      seasonNumber: 0,
      number: 2,
      name: 'Untagged Special',
      runtime: 24,
      aired: '2020-03-01',
    },
  ];
  let tmdbUp = false;
  let extendedCalls = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/login')) return Response.json({ data: { token: 'test' } });
      if (url.includes('/series/')) return Response.json({ data: { episodes } });
      if (url.includes('/tv/888/season/0')) {
        if (!tmdbUp) return new Response(null, { status: 503 });
        return Response.json({
          season_number: 0,
          episodes: [
            {
              id: 1,
              season_number: 0,
              episode_number: 1,
              name: 'Untagged Special',
              runtime: 24,
              air_date: '2020-03-01',
            },
          ],
        });
      }
      const id = Number(url.match(/\/episodes\/(\d+)\/extended$/)?.[1]);
      extendedCalls++;
      return Response.json({
        data: {
          id,
          tagOptions: id === 2 ? [{ tagName: 'Special Category', name: 'OVAs' }] : [],
        },
      });
    }),
  );
  const summaryArgs = {
    tvdbId: 888,
    tmdbId: 888,
    order: 'official',
    title: 'Outage Show',
    seasons: [{ season: 0, name: 'Specials', episodeCount: 0, episodeCountVerified: false }],
  };
  const duringOutage = await t.action(internal.tvdb.loadSeasonSummaries, summaryArgs);
  expect(duringOutage[0]).toMatchObject({ episodeCount: 1, episodeCountVerified: false });
  expect(extendedCalls).toBe(2);

  // Once TMDB recovers, the next summary refresh immediately advances and verifies
  // without re-fetching unchanged TVDB extended episode records.
  tmdbUp = true;
  const recovered = await t.action(internal.tvdb.loadSeasonSummaries, summaryArgs);
  expect(recovered[0]).toMatchObject({ episodeCount: 2, episodeCountVerified: true });
  expect(extendedCalls).toBe(2);

  // Even after 24h, already-categorized specials with unchanged lastUpdated are not re-fetched.
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 86_400_001);
  await t.action(internal.tvdb.refreshSeason, {
    tvdbId: 888,
    tmdbId: 888,
    order: 'official',
    season: 0,
    force: true,
  });
  expect(extendedCalls).toBe(2);
});

it('caps special classification batches per request for very large Specials seasons', async () => {
  const t = convexTest({ schema, modules });
  vi.stubEnv('TVDB_API_KEY', 'test-key');
  const episodes = Array.from({ length: 100 }, (_, i) => ({
    id: i + 1,
    seasonNumber: 0,
    number: i + 1,
    name: `Special ${i + 1}`,
    runtime: 24,
    aired: '2020-01-01',
  }));
  let lookups = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/login')) return Response.json({ data: { token: 'test' } });
      if (url.includes('/series/')) return Response.json({ data: { episodes } });
      const id = Number(url.match(/\/episodes\/(\d+)\/extended$/)?.[1]);
      lookups++;
      return Response.json({
        data: { id, tagOptions: [{ tagName: 'Special Category', name: 'OVAs' }] },
      });
    }),
  );
  await expect(
    t.action(internal.tvdb.refreshSeason, {
      tvdbId: 999,
      order: 'official',
      season: 0,
    }),
  ).rejects.toThrow('TVDB special episode details are still loading');
  expect(lookups).toBe(72);

  // Persisted progress lets the next request finish the remaining 28 specials without repeating lookups.
  const complete = await t.action(internal.tvdb.refreshSeason, {
    tvdbId: 999,
    order: 'official',
    season: 0,
  });
  expect(lookups).toBe(100);
  expect(complete).toHaveLength(100);
});

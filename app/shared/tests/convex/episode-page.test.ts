import { convexTest } from 'convex-test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import schema from '../../convex/schema';
import { api } from '../../convex/_generated/api';
import { mapEpisodeCredits, MAX_EPISODE_CAST } from '../../convex/tmdb';
import { mapEpisodeCharacters } from '../../convex/tvdb';

const modules = import.meta.glob('../../convex/**/*.ts');

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

type Provider = 'tmdb' | 'tvdb';

/** A library show whose first season is stored in two chunks: episodes 1–2, then 3–4. */
async function setup(provider: Provider = 'tmdb') {
  const t = convexTest(schema, modules);
  const clerkId = 'user_episode_page';
  await t.run((ctx) => ctx.db.insert('users', { clerkId }));
  const asUser = t.withIdentity({ subject: clerkId });
  const now = Date.now();
  await t.run(async (ctx) => {
    await ctx.db.insert('titleMappings', {
      tmdbId: 7,
      mediaType: 'tv',
      source: 'auto',
      orderEpoch: 0,
      updatedAt: now,
    });
    await ctx.db.insert('resolvedTitles', {
      tmdbId: 7,
      mediaType: 'tv',
      title: 'Spy Show',
      episodeRunTime: [24],
      genres: ['Animation'],
      cast: [
        {
          name: 'Takuya Eguchi',
          character: 'Loid Forger',
          characterImageUrl: 'https://artworks.thetvdb.com/loid.jpg',
        },
      ],
      seasons: [{ season: 1, name: 'Season 1', episodeCount: 4, episodeCountVerified: true }],
      metadataProvider: provider,
      refreshedAt: now,
      refreshAfter: now + 60_000,
      orderEpoch: 0,
    });
    await ctx.db.insert('resolvedSeasons', {
      tmdbId: 7,
      season: 1,
      metadataProvider: provider,
      episodeCount: 4,
      chunkCount: 2,
      chunksComplete: true,
      seasonVersion: 'v1',
      refreshedAt: now,
      refreshAfter: now + 60_000,
      orderEpoch: 0,
    });
    for (const [chunkIndex, numbers] of [
      [0, [1, 2]],
      [1, [3, 4]],
    ] as const)
      await ctx.db.insert('resolvedSeasonChunks', {
        tmdbId: 7,
        season: 1,
        orderEpoch: 0,
        seasonVersion: 'v1',
        chunkIndex,
        episodes: numbers.map((episode) => ({
          season: 1,
          episode,
          name: `Episode ${episode} name`,
          airDate: `2022-04-${String(episode * 7).padStart(2, '0')}`,
          providerEpisodeId: 1000 + episode,
        })),
        refreshedAt: now,
      });
  });
  const itemId = await asUser.mutation(api.library.items.addItem, {
    title: 'Spy Show',
    tmdbId: 7,
    mediaType: 'tv',
    status: 'watching',
    timesWatched: 0,
  });
  return { t, asUser, itemId };
}

describe('episode page', () => {
  it('finds an episode in whichever chunk of its season holds it', async () => {
    const { asUser, itemId } = await setup();
    expect(
      await asUser.query(api.resolvedMetadata.reads.getEpisodeView, {
        itemId,
        season: 1,
        episode: 3,
      }),
    ).toMatchObject({
      tmdbId: 7,
      metadataProvider: 'tmdb',
      chunkIndex: 1,
      episode: { season: 1, episode: 3, name: 'Episode 3 name' },
    });
    for (const [season, episode] of [
      [1, 9],
      [2, 1],
      [1, -1],
      [1, 1.5],
    ])
      expect(
        await asUser.query(api.resolvedMetadata.reads.getEpisodeView, { itemId, season, episode }),
      ).toBeNull();
  });

  it('shows no episode of another person’s item or of a stale season', async () => {
    const { t, asUser, itemId } = await setup();
    const other = t.withIdentity({ subject: 'user_other' });
    await t.run((ctx) => ctx.db.insert('users', { clerkId: 'user_other' }));
    expect(
      await other.query(api.resolvedMetadata.reads.getEpisodeView, {
        itemId,
        season: 1,
        episode: 1,
      }),
    ).toBeNull();
    // A remapped show (new episode order) no longer matches the stored season.
    await t.run(async (ctx) => {
      const mapping = await ctx.db.query('titleMappings').first();
      await ctx.db.patch(mapping!._id, { orderEpoch: 1 });
    });
    expect(
      await asUser.query(api.resolvedMetadata.reads.getEpisodeView, {
        itemId,
        season: 1,
        episode: 1,
      }),
    ).toBeNull();
  });

  it('lists an episode’s regulars then its guests, each person and role once', () => {
    expect(
      mapEpisodeCredits({
        cast: [
          { name: ' Takuya Eguchi ', character: 'Loid Forger', profile_path: '/loid.jpg' },
          { name: '', character: 'Nameless' },
        ],
        guest_stars: [
          { name: 'Takuya Eguchi', character: 'loid forger' },
          { name: 'Kenichirou Matsuda', character: 'Bond Forger' },
        ],
      }),
    ).toEqual([
      { name: 'Takuya Eguchi', character: 'Loid Forger', profilePath: '/loid.jpg' },
      { name: 'Kenichirou Matsuda', character: 'Bond Forger' },
    ]);
    const many = Array.from({ length: MAX_EPISODE_CAST + 5 }, (_, index) => ({
      name: `Person ${index}`,
    }));
    expect(mapEpisodeCredits({ cast: many })).toHaveLength(MAX_EPISODE_CAST);
  });

  it('takes actors and guest stars from TVDB’s episode credits, with character artwork', () => {
    expect(
      mapEpisodeCharacters({
        characters: [
          {
            name: 'Anya Forger',
            personName: 'Atsumi Tanezaki',
            peopleType: 'Actor',
            image: 'https://artworks.thetvdb.com/anya.jpg',
          },
          { name: 'Yuri Briar', personName: 'Kensho Ono', peopleType: 'Guest Star' },
          { name: '', personName: 'Tatsuya Endo', peopleType: 'Writer' },
          { name: 'Unknown', peopleType: 'Actor' },
        ],
      }),
    ).toEqual([
      {
        name: 'Atsumi Tanezaki',
        character: 'Anya Forger',
        characterImageUrl: 'https://artworks.thetvdb.com/anya.jpg',
      },
      { name: 'Kensho Ono', character: 'Yuri Briar' },
    ]);
  });

  it('matches TMDB’s cast by air date for a TVDB episode with no TVDB id', async () => {
    const { t, asUser, itemId } = await setup('tvdb');
    await t.run(async (ctx) => {
      const chunk = await ctx.db.query('resolvedSeasonChunks').first();
      await ctx.db.patch(chunk!._id, {
        episodes: chunk!.episodes.map(({ providerEpisodeId: _id, ...episode }) =>
          episode.episode === 1 ? { ...episode, airDate: undefined } : episode,
        ),
      });
    });
    vi.stubEnv('TMDB_API_READ_ACCESS_TOKEN', 'test-token');
    const fetchMock = vi.fn(
      async () =>
        // TMDB's episode 2 aired weeks from the stored date: another episode.
        new Response(
          JSON.stringify({
            air_date: '2022-06-01',
            credits: { cast: [{ name: 'Someone Else', character: 'Other' }] },
          }),
        ),
    );
    vi.stubGlobal('fetch', fetchMock);
    expect(
      await asUser.action(api.episodeCast.getEpisodeCast, { itemId, season: 1, episode: 2 }),
    ).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // Undated, nothing can confirm it, so nothing is asked of TMDB.
    fetchMock.mockClear();
    expect(
      await asUser.action(api.episodeCast.getEpisodeCast, { itemId, season: 1, episode: 1 }),
    ).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('falls back to TMDB’s credits for the same aired episode, keeps series artwork, and caches', async () => {
    const { asUser, itemId } = await setup('tvdb');
    vi.stubEnv('TVDB_API_KEY', 'test-key');
    vi.stubEnv('TMDB_API_READ_ACCESS_TOKEN', 'test-token');
    let tmdbAirDate = '2022-04-21';
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/login')) return new Response(JSON.stringify({ data: { token: 't' } }));
      // TVDB credits no one on this episode, as it often doesn't for anime.
      if (url.endsWith('/episodes/1003/extended'))
        return new Response(JSON.stringify({ data: { characters: [] } }));
      if (url.includes('/tv/7/season/1/episode/3'))
        return new Response(
          JSON.stringify({
            air_date: tmdbAirDate,
            credits: {
              cast: [{ name: 'Takuya Eguchi', character: 'Loid Forger' }],
              guest_stars: [{ name: 'Kensho Ono', character: 'Yuri Briar' }],
            },
          }),
        );
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    expect(
      await asUser.action(api.episodeCast.getEpisodeCast, { itemId, season: 1, episode: 3 }),
    ).toEqual([
      {
        name: 'Takuya Eguchi',
        character: 'Loid Forger',
        characterImageUrl: 'https://artworks.thetvdb.com/loid.jpg',
      },
      { name: 'Kensho Ono', character: 'Yuri Briar' },
    ]);
    const calls = fetchMock.mock.calls.length;
    await asUser.action(api.episodeCast.getEpisodeCast, { itemId, season: 1, episode: 3 });
    expect(fetchMock.mock.calls).toHaveLength(calls);

    // TMDB numbering another episode here: its guests are not this episode's.
    tmdbAirDate = '2022-06-01';
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/episodes/1004/extended'))
        return new Response(JSON.stringify({ data: { characters: [] } }));
      if (url.includes('/tv/7/season/1/episode/4'))
        return new Response(
          JSON.stringify({
            air_date: tmdbAirDate,
            credits: { cast: [{ name: 'Someone Else', character: 'Other' }] },
          }),
        );
      return new Response(JSON.stringify({ data: { token: 't' } }));
    });
    expect(
      await asUser.action(api.episodeCast.getEpisodeCast, { itemId, season: 1, episode: 4 }),
    ).toEqual([]);
  });
});

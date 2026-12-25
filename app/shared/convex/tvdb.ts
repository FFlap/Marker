import { credentialState } from './lifecycles';
import { Clock, Effect, Schema } from 'effect';
import { batchedProviderBudget } from './providerBudget';
import { attempt, providerOutcome, type ActionCallFailure } from './actionEffects';
import { v } from 'convex/values';
import { internal } from './_generated/api';
import { internalAction, type ActionCtx } from './_generated/server';
import {
  providerFetchEffect,
  decodeProviderObject,
  runProviderEffect,
  ProviderIntegrationFailure,
  providerRecords,
  type ProviderTransportFailure,
} from './providerHttp';
import {
  animeEpisodeValidator,
  animeGuideValidator,
  characterArtworkValidator,
} from './providerValidators';
import { mapCharacterArtwork, type CharacterArtwork } from './characterArtwork';
import { validateTmdbId } from './providerValidation';
import { mediaTypeValidator, resolvedSeasonValidator } from './publicValidators';
import { findSeriesEffect } from './tvdbSeriesLookup';
import { isAnime } from './mergePolicy';
import { releasedEpisodes } from './episodeAvailability';
import { isTruncatedSnapshot, putNonFatal, SNAPSHOT_TTL_MS } from './providerSnapshots';
import { reusableCatalog } from './tvdbCatalog';
import {
  classifySpecial,
  needsTmdbSpecials,
  runtimeThresholds,
  shouldSkipSpecialLookup,
  typicalSeriesRuntime,
  type SpecialCandidate,
  type TmdbSpecialSummary,
} from './specialEpisodes';
import { MAX_SEASON_EPISODES } from './seasonStorage';
import {
  authoritativeNames,
  boundedAnimeEpisode,
  episodesForSeason,
  integer,
  knownAnimeSeasonName,
  mapEpisode,
  mapSeason,
  normalizedNames,
  record,
  records,
  seasonDisplayName,
  seasonTranslationLimit,
  selectSeasonOrder,
  selectTitleMatch,
  verifiedTmdbRemoteMovie,
  seriesId,
  text,
  validateOrder,
  validOrders,
  type AnimeDetails,
  type AnimeEpisode,
  type Json,
  type SeasonOrder,
  type SeasonRecord,
} from './tvdbParsing';

export {
  episodesForSeason,
  knownAnimeSeasonName,
  mapEpisode,
  seasonDisplayName,
  seasonTranslationLimit,
  selectSeasonOrder,
} from './tvdbParsing';
export type { AnimeDetails, AnimeEpisode, SeasonRecord } from './tvdbParsing';

const TVDB_ANIME_GUIDE_VERSION = 'v16';
type TvdbRequestCtx = Pick<ActionCtx, 'runMutation' | 'runQuery'> & {
  reserveRequest?: () => Promise<boolean>;
};

const tvdbAnimeGuideKey = (tmdbId: number, tvdbId: number, order: string) =>
  `tvdb:anime:${TVDB_ANIME_GUIDE_VERSION}:${tmdbId}:${tvdbId}:${order}`;
const tvdbAnimeLookupKey = (tmdbId: number) =>
  `tvdb:anime:${TVDB_ANIME_GUIDE_VERSION}:lookup:${tmdbId}`;

const API_ROOT = 'https://api4.thetvdb.com/v4';
const GUIDE_SNAPSHOT_MS = SNAPSHOT_TTL_MS;
// This endpoint returns the whole series, not a single season. Allow long-running
// catalogs while retaining a hard request bound and the traversal deadline.
const MAX_EPISODE_CATALOG_PAGES = 100;
const EPISODE_FETCH_DEADLINE_MS = 20_000;

let credentials: { token: string; expiresAt: number; keyHash: string } | undefined;
let credentialApiKey: string | undefined;

/** Fetch TV or movie character artwork independently of anime season ordering. */
export const getCharacterArtwork = internalAction({
  args: {
    tmdbId: v.number(),
    mediaType: mediaTypeValidator,
    title: v.string(),
    originalTitle: v.optional(v.string()),
    tvdbId: v.optional(v.number()),
  },
  returns: v.array(characterArtworkValidator),
  handler: (ctx, args) =>
    runTvdbEffect(
      Effect.gen(function* () {
        validateTmdbId(args.tmdbId);
        const titles = authoritativeNames(args.title, args.originalTitle);
        let id = args.tvdbId;
        if (!id && args.mediaType === 'tv') {
          id = yield* findSeriesEffect(
            (path) => requestEffect(ctx, path, true),
            args.tmdbId,
            titles,
            new Set(),
          );
        } else if (!id) {
          const remote = yield* providerOutcome(
            requestEffect(ctx, `/search/remoteid/${encodeURIComponent(String(args.tmdbId))}`, true),
          );
          if (remote.ok) {
            const ids = new Set(
              records(remote.value.data)
                .map((entry) => verifiedTmdbRemoteMovie(entry, titles))
                .filter(
                  (candidate): candidate is number => candidate !== undefined && candidate > 0,
                ),
            );
            if (ids.size > 1) return [];
            id = ids.values().next().value;
          }
          for (const title of titles) {
            if (id) break;
            const search = yield* requestEffect(
              ctx,
              `/search?query=${encodeURIComponent(title)}&type=movie&limit=20`,
              true,
            );
            id = seriesId(
              selectTitleMatch(records(search.data), args.tmdbId, titles, 'movie') ?? {},
            );
            if (id) break;
          }
        }
        if (!id) return [];
        const payload = yield* requestEffect(
          ctx,
          `/${args.mediaType === 'tv' ? 'series' : 'movies'}/${id}/extended`,
        );
        return mapCharacterArtwork(record(payload.data));
      }),
    ),
});

/** TVDB's credited people for one episode, as cast; character artwork kept where listed. */
export function mapEpisodeCharacters(data: Json) {
  return records(data.characters)
    .filter((person) => /^(actor|guest star)$/i.test(text(person.peopleType) ?? ''))
    .flatMap((person) => {
      const character = text(person.name)?.trim() ?? '';
      const name = text(person.personName)?.trim();
      if (!name) return [];
      const artwork = mapCharacterArtwork({ characters: [person] })[0];
      return [{ name, character, ...(artwork && { characterImageUrl: artwork.imageUrl }) }];
    });
}

/** The cast TVDB lists for one episode, by its TVDB episode id. */
export const loadTvdbEpisodeCast = (ctx: TvdbRequestCtx, episodeId: number) =>
  runTvdbEffect(
    requestEffect(ctx, `/episodes/${episodeId}/extended`, true).pipe(
      Effect.map((payload) => mapEpisodeCharacters(record(payload.data))),
    ),
  );

class TvdbNotFoundError extends Schema.TaggedError<TvdbNotFoundError>()('TvdbNotFoundError', {
  message: Schema.String,
}) {}

const runTvdbEffect = <A, E>(effect: Effect.Effect<A, E>) =>
  runProviderEffect(
    effect.pipe(
      Effect.mapError((error) =>
        error instanceof TvdbNotFoundError
          ? new ProviderIntegrationFailure({ provider: 'tvdb', message: error.message })
          : error,
      ),
    ),
  );

const loginPayload = Schema.Struct({ data: Schema.Struct({ token: Schema.String }) });

const loginEffect = Effect.fnUntraced(function* (ctx: TvdbRequestCtx) {
  const apikey = process.env.TVDB_API_KEY;
  if (!apikey)
    return yield* Effect.fail(
      new ProviderIntegrationFailure({
        provider: 'tvdb',
        message: 'TVDB_API_KEY is not configured',
      }),
    );
  if (
    credentials &&
    credentialApiKey === apikey &&
    credentialState(credentials, yield* Clock.currentTimeMillis).state === 'usable'
  )
    return credentials.token;
  const keyHash = yield* Effect.promise(async () => {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(apikey));
    return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
  });
  if (
    credentials?.keyHash === keyHash &&
    credentialState(credentials, yield* Clock.currentTimeMillis).state === 'usable'
  )
    return credentials.token;
  const cached = yield* attempt(() => ctx.runQuery(internal.providerCredentials.get, { keyHash }));
  if (cached) {
    credentials = { ...cached, keyHash };
    credentialApiKey = apikey;
    return cached.token;
  }
  const response = yield* providerFetchEffect(
    `${API_ROOT}/login`,
    {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ apikey }),
    },
    {
      provider: 'tvdb',
      operation: '/login',
      beforeRequest: () =>
        ctx.runMutation(internal.providerRateLimits.consumeGlobalProviderLimiter, {
          provider: 'tvdb',
        }),
    },
  );
  if (!response.ok)
    return yield* Effect.fail(
      new ProviderIntegrationFailure({
        provider: 'tvdb',
        message: `TVDB login failed (${response.status})`,
      }),
    );
  const payload = yield* decodeProviderObject(response, 'tvdb').pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(loginPayload)),
    Effect.mapError(
      () =>
        new ProviderIntegrationFailure({
          provider: 'tvdb',
          message: 'TVDB login returned malformed data',
        }),
    ),
  );
  const token = payload.data.token.trim();
  if (!token)
    return yield* Effect.fail(
      new ProviderIntegrationFailure({
        provider: 'tvdb',
        message: 'TVDB login returned malformed data',
      }),
    );
  credentials = {
    token,
    keyHash,
    expiresAt: (yield* Clock.currentTimeMillis) + 29 * 24 * 60 * 60 * 1000,
  };
  credentialApiKey = apikey;
  yield* attempt(() => ctx.runMutation(internal.providerCredentials.put, credentials!));
  return token;
});

const requestEffect = Effect.fnUntraced(function* (
  ctx: TvdbRequestCtx,
  path: string,
  emptyOnNotFound = false,
): Effect.fn.Return<
  Json,
  ProviderTransportFailure | ProviderIntegrationFailure | TvdbNotFoundError | ActionCallFailure
> {
  // Authentication gets one refresh, independently of idempotent transport retries.
  for (const authAttempt of ['initial', 'refreshed'] as const) {
    const token = yield* loginEffect(ctx);
    const response = yield* providerFetchEffect(
      `${API_ROOT}${path}`,
      {
        headers: { Authorization: `Bearer ${token}`, accept: 'application/json' },
      },
      {
        provider: 'tvdb',
        operation: path.split('?')[0],
        beforeRequest:
          ctx.reserveRequest ??
          (() =>
            ctx.runMutation(internal.providerRateLimits.consumeGlobalProviderLimiter, {
              provider: 'tvdb',
            })),
      },
    );
    if (response.status === 401 && authAttempt === 'initial') {
      if (credentials)
        yield* attempt(() =>
          ctx.runMutation(internal.providerCredentials.invalidate, {
            keyHash: credentials!.keyHash,
            token,
          }),
        );
      credentials = undefined;
      continue;
    }
    if (response.status === 404 && emptyOnNotFound) return {};
    if (response.status === 404)
      return yield* Effect.fail(new TvdbNotFoundError({ message: 'TVDB record not found' }));
    if (!response.ok)
      return yield* Effect.fail(
        new ProviderIntegrationFailure({
          provider: 'tvdb',
          message: `TVDB request failed (${response.status})`,
        }),
      );
    return yield* decodeProviderObject(response, 'tvdb');
  }
  return yield* Effect.fail(
    new ProviderIntegrationFailure({ provider: 'tvdb', message: 'TVDB authentication failed' }),
  );
});

// Special Category is available on extended episode records only. Bound optional
// enrichment so a series with hundreds of specials cannot exhaust the provider budget.
const MAX_SPECIAL_LOOKUPS = 24;
const MAX_SPECIAL_BATCHES = 3;

function isMovieRecord(raw: Json) {
  return raw.isMovie === 1 || (integer(raw.linkedMovie) ?? 0) > 0;
}

type RawSpecial = {
  id: number;
  updated: string;
  movie: boolean;
  hasName: boolean;
  airDate?: string;
  runtime?: number;
};

type EpisodeList = {
  episodes: AnimeEpisode[];
  specials: RawSpecial[];
};

const downloadEpisodeListEffect = Effect.fnUntraced(function* (
  ctx: TvdbRequestCtx,
  tvdbId: number,
  order: SeasonOrder,
  deadline: number,
) {
  const loadPage = Effect.fnUntraced(function* (page: number) {
    if ((yield* Clock.currentTimeMillis) >= deadline)
      return yield* Effect.fail(
        new ProviderIntegrationFailure({
          provider: 'tvdb',
          message: 'TVDB episode pagination exceeded its deadline',
        }),
      );
    // The translated endpoint has no season filter; fetch its catalog once.
    const payload = yield* requestEffect(
      ctx,
      `/series/${tvdbId}/episodes/${order}/eng?page=${page}`,
    );
    const entries = yield* Schema.decodeUnknownEffect(providerRecords)(
      record(payload.data).episodes,
    ).pipe(
      Effect.mapError(
        () =>
          new ProviderIntegrationFailure({
            provider: 'tvdb',
            message: 'TVDB returned malformed data',
          }),
      ),
    );
    return { entries, links: record(payload.links) };
  });
  const first = yield* loadPage(0);
  const pages = [first];
  const hasNext = (page: typeof first) =>
    page.links.next !== null && page.links.next !== undefined && page.links.next !== '';
  // Translated totals can overstate or understate even the number of pages.
  // Follow the advertised chain instead of speculating from total_items.
  while (hasNext(pages[pages.length - 1])) {
    if (pages.length >= MAX_EPISODE_CATALOG_PAGES)
      return yield* Effect.fail(
        new ProviderIntegrationFailure({
          provider: 'tvdb',
          message: 'TVDB episode pagination exceeded the safety limit',
        }),
      );
    if (pages[pages.length - 1].entries.length === 0)
      return yield* Effect.fail(
        new ProviderIntegrationFailure({
          provider: 'tvdb',
          message: 'TVDB episode pagination returned an incomplete catalog',
        }),
      );
    const next = yield* loadPage(pages.length);
    if (next.entries.length === 0)
      return yield* Effect.fail(
        new ProviderIntegrationFailure({
          provider: 'tvdb',
          message: 'TVDB episode pagination returned an incomplete catalog',
        }),
      );
    pages.push(next);
  }
  const episodes: AnimeEpisode[] = [];
  const seen = new Set<number>();
  const specials: EpisodeList['specials'] = [];
  for (const page of pages)
    for (const raw of page.entries) {
      const episode = mapEpisode(raw);
      if (!episode)
        return yield* Effect.fail(
          new ProviderIntegrationFailure({
            provider: 'tvdb',
            message: 'TVDB returned malformed episode coordinates',
          }),
        );
      if (seen.has(episode.id)) continue;
      seen.add(episode.id);
      if (episode.season === 0)
        specials.push({
          id: episode.id,
          updated: text(raw.lastUpdated),
          movie: isMovieRecord(raw),
          hasName: text(raw.name).length > 0,
          ...(episode.airDate && { airDate: episode.airDate }),
          ...(episode.runtime !== undefined && { runtime: episode.runtime }),
        });
      episodes.push(boundedAnimeEpisode(episode));
    }
  return { episodes, specials };
});

type SpecialsActionCtx = TvdbRequestCtx & { runAction?: ActionCtx['runAction'] };

type CachedSpecialRecord = {
  id: number;
  updated: string;
  checkedAt: number;
  categories?: string[];
  runtime?: number;
  movie?: boolean;
  notFound?: boolean;
};

const isResolvedSpecial = (row: CachedSpecialRecord) =>
  row.categories !== undefined || row.notFound === true;

const classifySpecialsEffect = Effect.fnUntraced(function* (
  ctx: SpecialsActionCtx,
  tvdbId: number,
  { episodes, specials }: EpisodeList,
  deadline: number,
  tmdbId?: number,
) {
  if (!specials.length) return { episodes, pendingSpecials: 0 };
  const { minRuntime, fullRuntime } = runtimeThresholds(typicalSeriesRuntime(episodes));
  const eligible = specials.filter((ep) => !shouldSkipSpecialLookup(ep, minRuntime));
  if (!eligible.length)
    return { episodes: episodes.filter((episode) => episode.season !== 0), pendingSpecials: 0 };

  const key = `tvdb:specials:v2:${tvdbId}`;
  const stored = yield* attempt(() => ctx.runQuery(internal.providerSnapshots.get, { key }));
  const prior = new Map(
    (stored?.kind === 'tvdbSpecials' ? stored.value : []).map((row) => [row.id, row]),
  );
  const now = yield* Clock.currentTimeMillis;
  // Start with unseen records, then retry stale 404s. Changed episodes already miss
  // the cache via `updated`, so already-categorized records need no daily re-fetch.
  const checks = eligible.map((ep) => {
    const last = prior.get(ep.id);
    const reusable = last?.updated === ep.updated;
    const result: CachedSpecialRecord = {
      id: ep.id,
      updated: ep.updated,
      checkedAt: reusable ? last.checkedAt : 0,
      ...(reusable && last.categories !== undefined && { categories: last.categories }),
      ...(reusable && last.runtime !== undefined && { runtime: last.runtime }),
      ...(reusable && last.movie !== undefined && { movie: last.movie }),
      ...(reusable && last.notFound && { notFound: true }),
    };
    return { ep, result };
  });
  const pending = checks
    .filter(
      ({ result }) =>
        !isResolvedSpecial(result) ||
        (result.notFound === true && now - result.checkedAt >= 86_400_000),
    )
    .sort(
      (a, b) =>
        Number(isResolvedSpecial(a.result)) - Number(isResolvedSpecial(b.result)) ||
        a.result.checkedAt - b.result.checkedAt,
    )
    .slice(0, MAX_SPECIAL_LOOKUPS);
  yield* Effect.forEach(
    pending,
    ({ ep, result }) => {
      result.checkedAt = now;
      return Effect.gen(function* () {
        const lookup = yield* Effect.result(requestEffect(ctx, `/episodes/${result.id}/extended`));
        if (lookup._tag === 'Failure') {
          if (lookup.failure instanceof TvdbNotFoundError && result.categories === undefined)
            result.notFound = true;
          return;
        }
        const detail = record(lookup.success.data);
        if (detail.id !== result.id) return;
        result.categories = records(detail.tagOptions)
          .filter((tag) => text(tag.tagName) === 'Special Category')
          .map((tag) => text(tag.name));
        const runtime = integer(detail.runtime);
        if (runtime !== undefined && runtime > 0) result.runtime = runtime;
        result.movie = ep.movie || isMovieRecord(detail);
        delete result.notFound;
      });
    },
    { concurrency: 4, discard: true },
  ).pipe(Effect.timeoutOption(Math.max(0, deadline - (yield* Clock.currentTimeMillis))));
  if (pending.length)
    yield* attempt(() =>
      putNonFatal(ctx, {
        key,
        value: checks.map(({ result }) => result),
        metricKey: 'tvdb-specials',
      }),
    );

  const candidates = new Map<number, SpecialCandidate>();
  for (const { ep, result } of checks) {
    if (result.categories === undefined || result.notFound) continue;
    candidates.set(ep.id, {
      ...ep,
      runtime: result.runtime ?? ep.runtime,
      movie: result.movie ?? ep.movie,
      categories: result.categories,
    });
  }
  const resolvedList = [...candidates.values()];
  const hasTvdbMovie =
    specials.some((ep) => ep.movie) ||
    resolvedList.some((ep) => ep.movie || ep.categories.includes('Movies'));

  let tmdbSpecials: TmdbSpecialSummary[] = [];
  let tmdbState: 'loaded' | 'unavailable' = 'loaded';
  if (
    tmdbId !== undefined &&
    ctx.runAction &&
    process.env.TMDB_API_READ_ACCESS_TOKEN &&
    needsTmdbSpecials(resolvedList, fullRuntime, hasTvdbMovie)
  ) {
    const tmdbLookup = yield* Effect.result(
      attempt(
        () =>
          ctx.runAction!(internal.tmdb.refreshSeasonDetails, {
            tmdbId,
            season: 0,
          }) as Promise<TmdbSpecialSummary[]>,
      ),
    );
    if (tmdbLookup._tag === 'Success') tmdbSpecials = tmdbLookup.success;
    else tmdbState = 'unavailable';
  }

  const classificationCtx = { minRuntime, fullRuntime, hasTvdbMovie, tmdbSpecials, tmdbState };
  let pendingFromTmdb = 0;
  const includedIds = new Set<number>();
  for (const [id, candidate] of candidates) {
    const verdict = classifySpecial(classificationCtx, candidate);
    if (verdict === 'include') includedIds.add(id);
    else if (verdict === 'pending') pendingFromTmdb++;
  }

  return {
    episodes: episodes.flatMap((episode) => {
      if (episode.season !== 0) return [episode];
      if (!includedIds.has(episode.id)) return [];
      const runtime = candidates.get(episode.id)?.runtime;
      return [runtime === undefined ? episode : { ...episode, runtime }];
    }),
    pendingSpecials:
      checks.filter(({ result }) => !isResolvedSpecial(result)).length + pendingFromTmdb,
  };
});

function translatedSeasonNameEffect(ctx: TvdbRequestCtx, season: SeasonRecord, titles: string[]) {
  const localName = seasonDisplayName(season.number, season.name, season.translatedName);
  const knownName = knownAnimeSeasonName(titles, season.number);
  if (season.number === 0) return Effect.succeed('Specials');
  if (season.translatedName && !/^season\s+\d+$/i.test(season.translatedName))
    return Effect.succeed(localName);
  if (knownName && (!season.translatedName || /^season\s+\d+$/i.test(season.translatedName)))
    return Effect.succeed(knownName);
  return requestEffect(ctx, `/seasons/${season.id}/translations/eng`, true).pipe(
    Effect.map((payload) => {
      const translated = seasonDisplayName(
        season.number,
        season.name,
        text(record(payload.data).name),
      );
      return knownName && /^season\s+\d+$/i.test(translated) ? knownName : translated;
    }),
    Effect.catch(() =>
      Effect.succeed(knownName && /^season\s+\d+$/i.test(localName) ? knownName : localName),
    ),
  );
}

function translateSeasonNamesEffect(
  ctx: TvdbRequestCtx,
  seasons: SeasonRecord[],
  titles: string[],
) {
  let translationsRequested = 0;
  const translationLimit = seasonTranslationLimit(seasons.length);
  const work = seasons.map((season) => {
    const translate = season.number > 0 && translationsRequested < translationLimit;
    if (translate) translationsRequested++;
    return { season, translate };
  });
  return Effect.forEach(
    work,
    ({ season, translate }) =>
      (translate
        ? translatedSeasonNameEffect(ctx, season, titles)
        : Effect.succeed(
            seasonDisplayName(
              season.number,
              season.name,
              season.translatedName ?? knownAnimeSeasonName(titles, season.number),
            ),
          )
      ).pipe(Effect.map((name) => [season.number, name] as const)),
    { concurrency: 24 },
  ).pipe(Effect.map((entries) => new Map(entries)));
}

const resolveAnimeEffect = Effect.fnUntraced(function* (
  ctx: TvdbRequestCtx,
  tmdbId: number,
  titles: string[],
  pinned?: { tvdbId?: number; order?: SeasonOrder; hintId?: number },
  captureCharacters?: (characters: CharacterArtwork[]) => void,
) {
  const lookup = (excluded: Set<number> = new Set()) =>
    findSeriesEffect((path) => requestEffect(ctx, path, true), tmdbId, titles, excluded);
  let tvdbId = pinned?.tvdbId ?? pinned?.hintId ?? (yield* lookup());
  if (!tvdbId) return null;
  const extendedPath = (id: number) => `/series/${id}/extended`;
  const seriesRequest = requestEffect(ctx, extendedPath(tvdbId)).pipe(
    Effect.catch((error) =>
      Effect.gen(function* () {
        if (!(error instanceof TvdbNotFoundError) || pinned?.order)
          return yield* Effect.fail(error);
        const replacement = yield* lookup(new Set([tvdbId!]));
        if (!replacement)
          return yield* Effect.fail(
            new ProviderIntegrationFailure({
              provider: 'tvdb',
              message: 'No unambiguous replacement TVDB series found',
            }),
          );
        tvdbId = replacement;
        return yield* requestEffect(ctx, extendedPath(tvdbId));
      }),
    ),
  );
  let payload = yield* seriesRequest;
  if (!pinned?.tvdbId && pinned?.hintId === tvdbId) {
    const candidate = record(payload.data);
    // An external ID is a hint, never a manually pinned mapping. Validate TVDB's
    // identity and reject contradictory remote IDs before using the response.
    const match = selectTitleMatch(
      [{ ...candidate, id: String(candidate.id), type: 'series', remote_ids: candidate.remoteIds }],
      tmdbId,
      titles,
      'series',
    );
    if (integer(candidate.id) !== tvdbId || !match) {
      tvdbId = yield* lookup(new Set([tvdbId]));
      if (!tvdbId) return null;
      payload = yield* requestEffect(ctx, extendedPath(tvdbId));
    }
  }
  const data = record(payload.data);
  captureCharacters?.(mapCharacterArtwork(data));
  const genreNames = records(data.genres).flatMap((genre) => {
    const name = text(genre.name);
    return name ? [name] : [];
  });
  // A previously matched anime can lose its Anime tag when TVDB recreates it.
  if (!isAnime(genreNames) && !(pinned?.tvdbId && genreNames.includes('Animation'))) return null;
  const rawSeasons = yield* Schema.decodeUnknownEffect(providerRecords)(data.seasons).pipe(
    Effect.mapError(
      () =>
        new ProviderIntegrationFailure({
          provider: 'tvdb',
          message: 'TVDB returned malformed data',
        }),
    ),
  );
  const seasonRecords = rawSeasons.flatMap((entry) => {
    const season = mapSeason(entry);
    return season ? [season] : [];
  });
  const order = pinned?.order ?? selectSeasonOrder(seasonRecords, integer(data.defaultSeasonType));
  const selectedSeasons = seasonRecords
    .filter((season) => season.type === order)
    .sort((left, right) => left.number - right.number);
  const selectedSeason = selectedSeasons.find((season) => season.number > 0)?.number;
  const details: AnimeDetails = {
    seasonRecords: selectedSeasons.map(({ id, number, name, translatedName }) => ({
      id,
      number,
      name,
      ...(translatedName && { translatedName }),
    })),
    characters: mapCharacterArtwork(data),
    tvdbId,
    title: text(data.name) || titles[0] || `TVDB ${tvdbId}`,
    ...(text(data.firstAired) && { firstAirDate: text(data.firstAired) }),
    episodeRunTime:
      integer(data.averageRuntime) === undefined ? [] : [integer(data.averageRuntime)!],
    genres: genreNames,
    order,
    seasons: selectedSeasons.map((season) => ({
      season: season.number,
      name: seasonDisplayName(
        season.number,
        season.name,
        season.translatedName ?? knownAnimeSeasonName(titles, season.number),
      ),
      episodeCount: 0,
      episodeCountVerified: false,
    })),
    ...(selectedSeason !== undefined && { selectedSeason }),
  };
  return details;
});

type SnapshotActionCtx = TvdbRequestCtx;
type StoredSnapshot = { value: unknown; refreshedAt: number } | null;
const guideSnapshotKey = tvdbAnimeGuideKey;
const guideLookupKey = tvdbAnimeLookupKey;
async function refreshAnimeSnapshot(
  ctx: SnapshotActionCtx,
  tmdbId: number,
  titles: string[],
  pinned?: { tvdbId?: number; order?: SeasonOrder; hintId?: number },
  captureCharacters?: (characters: CharacterArtwork[]) => void,
): Promise<AnimeDetails | null> {
  const details: AnimeDetails | null = await runTvdbEffect(
    resolveAnimeEffect(ctx, tmdbId, titles, pinned, captureCharacters),
  );
  if (details) {
    await runProviderEffect(
      Effect.all(
        [
          attempt(() =>
            putNonFatal(ctx, {
              key: guideSnapshotKey(tmdbId, details.tvdbId, details.order),
              value: details,
              metricKey: 'tvdb-guide',
            }),
          ),
          ...(!pinned?.order
            ? [
                attempt(() =>
                  putNonFatal(ctx, {
                    key: guideLookupKey(tmdbId),
                    value: {
                      tvdbId: details.tvdbId,
                      order: details.order,
                      authoritativeNames: normalizedNames(titles),
                    },
                    metricKey: 'tvdb-guide-lookup',
                  }),
                ),
              ]
            : []),
        ],
        { concurrency: 2 },
      ),
    );
  } else if (pinned?.tvdbId && pinned.order)
    await putNonFatal(ctx, {
      key: guideSnapshotKey(tmdbId, pinned.tvdbId, pinned.order),
      value: null,
      metricKey: 'tvdb-guide',
    });
  return details;
}

async function animeSnapshot(
  ctx: SnapshotActionCtx,
  tmdbId: number,
  titles: string[],
  pinned?: { tvdbId?: number; order?: SeasonOrder; hintId?: number },
  captureCharacters?: (characters: CharacterArtwork[]) => void,
): Promise<AnimeDetails | null> {
  if (pinned?.tvdbId && pinned.order) {
    const key = guideSnapshotKey(tmdbId, pinned.tvdbId, pinned.order);
    const stored: StoredSnapshot = await ctx.runQuery(internal.providerSnapshots.get, { key });
    if (stored && stored.refreshedAt > Date.now() - GUIDE_SNAPSHOT_MS) {
      const value = (
        isTruncatedSnapshot(stored.value) ? null : stored.value
      ) as AnimeDetails | null;
      if (stored.value === null) return null;
      if (value?.tvdbId === pinned.tvdbId && value.order === pinned.order) return value;
    }
  } else if (!pinned?.order) {
    const lookup: StoredSnapshot = await ctx.runQuery(internal.providerSnapshots.get, {
      key: guideLookupKey(tmdbId),
    });
    const identity = lookup?.value as
      { tvdbId?: unknown; order?: unknown; authoritativeNames?: unknown } | undefined;
    const currentNames = new Set(normalizedNames(titles));
    const cachedNames = Array.isArray(identity?.authoritativeNames)
      ? identity.authoritativeNames.filter((value): value is string => typeof value === 'string')
      : [];
    if (
      lookup &&
      lookup.refreshedAt > Date.now() - GUIDE_SNAPSHOT_MS &&
      typeof identity?.tvdbId === 'number' &&
      (pinned?.tvdbId === undefined || pinned.tvdbId === identity.tvdbId) &&
      typeof identity.order === 'string' &&
      validOrders.has(identity.order as SeasonOrder) &&
      cachedNames.some((value) => currentNames.has(value))
    ) {
      const stored: StoredSnapshot = await ctx.runQuery(internal.providerSnapshots.get, {
        key: guideSnapshotKey(tmdbId, identity.tvdbId, identity.order as SeasonOrder),
      });
      if (stored && stored.refreshedAt > Date.now() - GUIDE_SNAPSHOT_MS) {
        const value = (
          isTruncatedSnapshot(stored.value) ? null : stored.value
        ) as AnimeDetails | null;
        if (value?.tvdbId === identity.tvdbId && value.order === identity.order) return value;
      }
    }
  }
  return refreshAnimeSnapshot(ctx, tmdbId, titles, pinned, captureCharacters);
}

// Keep the parsed list for this request. Each leased batch still reads the latest
// classification decisions, including work completed by concurrent requests.
function episodeCatalogLoader(
  ctx: SpecialsActionCtx,
  tvdbId: number,
  order: SeasonOrder,
  tmdbId?: number,
) {
  let listing: EpisodeList | undefined;
  return async () => {
    const deadline = Date.now() + EPISODE_FETCH_DEADLINE_MS;
    listing ??= await runTvdbEffect(downloadEpisodeListEffect(ctx, tvdbId, order, deadline));
    return runTvdbEffect(classifySpecialsEffect(ctx, tvdbId, listing, deadline, tmdbId));
  };
}

async function loadSeasonCatalog(
  ctx: SpecialsActionCtx,
  tvdbId: number,
  order: SeasonOrder,
  season: number,
  force = false,
  tmdbId?: number,
): Promise<AnimeEpisode[]> {
  if (!force) {
    const cached = await ctx.runQuery(internal.tvdbCatalog.readFreshSeason, {
      id: tvdbId,
      order,
      season,
      ...(tmdbId !== undefined && { tmdbId }),
    });
    if (cached !== null) return cached;
  }
  const load = episodeCatalogLoader(ctx, tvdbId, order, tmdbId);
  let catalog = await reusableCatalog(ctx, tvdbId, order, load, force, season === 0, tmdbId);
  // A request for Specials advances bounded batches. A stalled batch signals
  // provider unavailability and lets the resolver retain its previous season.
  for (
    let batch = 1;
    season === 0 && catalog.pendingSpecials > 0 && batch < MAX_SPECIAL_BATCHES;
    batch++
  ) {
    const previousPending = catalog.pendingSpecials;
    catalog = await reusableCatalog(ctx, tvdbId, order, load, false, true, tmdbId);
    if (catalog.pendingSpecials >= previousPending)
      throw new Error('TVDB special episode details are unavailable');
  }
  if (season === 0 && catalog.pendingSpecials > 0)
    throw new Error('TVDB special episode details are still loading');
  const episodes = episodesForSeason(catalog.episodes, season);
  if (episodes.length > MAX_SEASON_EPISODES)
    throw new Error('TVDB season exceeded the safety limit');
  return episodes;
}

/** Return artwork from the same series response even when the show is not anime. */
export const refreshTitleExtras = internalAction({
  args: {
    tvdbIdHint: v.optional(v.number()),
    tmdbId: v.number(),
    title: v.string(),
    originalTitle: v.optional(v.string()),
    tvdbId: v.optional(v.number()),
    order: v.optional(v.string()),
    force: v.optional(v.boolean()),
  },
  returns: v.object({
    anime: v.union(v.null(), animeGuideValidator),
    characters: v.optional(v.array(characterArtworkValidator)),
  }),
  handler: async (ctx, args) => {
    let characters: CharacterArtwork[] | undefined;
    const pinned =
      args.tvdbId === undefined && args.tvdbIdHint === undefined
        ? undefined
        : {
            tvdbId: args.tvdbId,
            hintId: args.tvdbIdHint,
            ...(args.order && { order: validateOrder(args.order) }),
          };
    const titles = authoritativeNames(args.title, args.originalTitle);
    // A definitive guide miss says nothing about character artwork availability.
    const missKey = `tvdb:miss:guide:v1:${args.tmdbId}:${args.tvdbId ?? args.tvdbIdHint ?? 0}:${args.order ?? 'auto'}`;
    if (!args.force) {
      const miss = await ctx.runQuery(internal.providerSnapshots.get, { key: missKey });
      if (
        miss?.kind === 'tvdbMiss' &&
        miss.refreshedAt > Date.now() - SNAPSHOT_TTL_MS &&
        miss.value.some((name) => normalizedNames(titles).includes(name))
      )
        return { anime: null };
    }
    const load = args.force ? refreshAnimeSnapshot : animeSnapshot;
    const anime = await load(
      {
        runQuery: ctx.runQuery,
        runMutation: ctx.runMutation,
      },
      args.tmdbId,
      titles,
      pinned,
      (value) => {
        characters = value;
      },
    );
    if (!anime)
      await putNonFatal(ctx, {
        key: missKey,
        value: normalizedNames(titles),
        metricKey: 'tvdb-guide-miss',
      });
    return {
      anime,
      ...(characters !== undefined || anime?.characters !== undefined
        ? { characters: characters ?? anime?.characters }
        : {}),
    };
  },
});

export const refreshSeason = internalAction({
  args: {
    tvdbId: v.number(),
    order: v.string(),
    season: v.number(),
    tmdbId: v.optional(v.number()),
    force: v.optional(v.boolean()),
  },
  returns: v.array(animeEpisodeValidator),
  handler: async (ctx, args): Promise<AnimeEpisode[]> =>
    loadSeasonCatalog(
      ctx,
      args.tvdbId,
      validateOrder(args.order),
      args.season,
      args.force ?? false,
      args.tmdbId,
    ),
});

/** Reuse title identity and the catalog loaded by episode requests; never re-resolve the title. */
export const loadSeasonSummaries = internalAction({
  args: {
    tmdbId: v.number(),
    tvdbId: v.number(),
    order: v.string(),
    title: v.string(),
    seasons: v.array(resolvedSeasonValidator),
    forceCatalog: v.optional(v.boolean()),
  },
  returns: v.array(resolvedSeasonValidator),
  handler: async (ctx, args): Promise<AnimeDetails['seasons']> => {
    const order = validateOrder(args.order);
    const [catalog, stored] = await Promise.all([
      reusableCatalog(
        ctx,
        args.tvdbId,
        order,
        episodeCatalogLoader(ctx, args.tvdbId, order, args.tmdbId),
        args.forceCatalog ?? false,
        true,
        args.tmdbId,
      ),
      ctx.runQuery(internal.providerSnapshots.get, {
        key: guideSnapshotKey(args.tmdbId, args.tvdbId, order),
      }),
    ]);
    const guide = stored?.kind === 'tvdbGuide' ? stored.value : null;
    const seasons = new Set(args.seasons.map((season) => season.season));
    // The initial series response provides IDs and names, including for manual mappings.
    // If its optional cache write failed, keep the already-published names.
    const records = (guide?.seasonRecords ?? [])
      .filter((season) => seasons.has(season.number))
      .map((season) => ({ ...season, type: order }));
    const names = await runTvdbEffect(
      translateSeasonNamesEffect(
        {
          runQuery: ctx.runQuery,
          runMutation: ctx.runMutation,
          reserveRequest: batchedProviderBudget(() =>
            ctx.runMutation(internal.providerRateLimits.reserveProviderBudget, {
              provider: 'tvdb',
            }),
          ),
        },
        records,
        [args.title],
      ),
    );
    const counts = new Map<number, number>();
    for (const episode of releasedEpisodes(catalog.episodes))
      counts.set(episode.season, (counts.get(episode.season) ?? 0) + 1);
    return args.seasons.map((season) => ({
      ...season,
      name: names.get(season.season) ?? season.name,
      episodeCount: counts.get(season.season) ?? 0,
      episodeCountVerified: season.season !== 0 || !catalog.pendingSpecials,
    }));
  },
});

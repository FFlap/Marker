import { Clock, Effect, Option, Schema, flow } from 'effect';
import { ActionCallFailure, actionFailureCause, attempt, providerOutcome } from './actionEffects';
import { ConvexError, type Infer } from 'convex/values';
import type { ActionCtx } from './_generated/server';
import { internal } from './_generated/api';
import { batchedProviderBudget } from './providerBudget';
import {
  providerFetchEffect,
  decodeProviderObject,
  runProviderEffect,
  providerBoundaryFailure,
  ProviderIntegrationFailure,
  providerObject,
  providerRecords,
} from './providerHttp';
import {
  CALENDAR_SNAPSHOT_BATCH_SIZE,
  isTruncatedSnapshot,
  putBatchNonFatal,
} from './providerSnapshots';
import type { providerSnapshotEntryValidator } from './providerValidators';
import {
  CALENDAR_TTL_MS,
  isDate,
  inRange,
  type LibraryTitle,
  type CalendarEvent,
} from './calendarTypes';

type Snapshot = Infer<typeof providerSnapshotEntryValidator> & { refreshedAt: number };
type SnapshotMap = Map<string, Snapshot | null>;
type CacheRead = {
  cachedOnly: boolean;
  hasSavedSchedule: boolean;
  needsRefresh: boolean;
  refreshedAt: number;
  publishedAt: number;
};
type PendingSnapshotWrite = { key: string; value: unknown; refreshedAt: number };

const TITLE_CONCURRENCY = 25;
const SEASON_APPEND_BATCH_SIZE = 20;
const SEASON_CONCURRENCY = 10;

class MissingSchedule extends Schema.TaggedError<MissingSchedule>()('MissingSchedule', {}) {}
type Json = Record<string, unknown>;
const string = flow(Schema.decodeUnknownOption(Schema.String), Option.getOrUndefined);
const number = flow(Schema.decodeUnknownOption(Schema.Finite), Option.getOrUndefined);
const coordinate = flow(
  Schema.decodeUnknownOption(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  Option.getOrUndefined,
);
const array = flow(Schema.decodeUnknownOption(Schema.Array(Schema.Unknown)), Option.getOrUndefined);
const object = flow(Schema.decodeUnknownOption(providerObject), Option.getOrUndefined);
const records = (value: unknown): Json[] =>
  (array(value) ?? []).flatMap((entry) => {
    const value = object(entry);
    return value ? [value] : [];
  });
const requiredRecords = (value: unknown, label: string) =>
  Option.getOrElse(Schema.decodeUnknownOption(providerRecords)(value), () => {
    throw new ProviderIntegrationFailure({
      provider: 'tmdb',
      message: `Invalid TMDB ${label} response`,
    });
  });

export function createRequestEffect(ctx: ActionCtx, reservationSize = 20) {
  const amount = Math.min(30, Math.max(1, Math.floor(reservationSize)));
  const beforeRequest = batchedProviderBudget(() =>
    ctx.runMutation(internal.providerRateLimits.reserveProviderBudget, {
      provider: 'tmdb',
      amount,
    }),
  );
  return Effect.fnUntraced(function* (path: string) {
    const token = process.env.TMDB_API_READ_ACCESS_TOKEN;
    if (!token)
      return yield* Effect.fail(
        new ProviderIntegrationFailure({
          provider: 'tmdb',
          message: 'TMDB_API_READ_ACCESS_TOKEN is not configured',
        }),
      );
    const response = yield* providerFetchEffect(
      `https://api.themoviedb.org/3${path}`,
      { headers: { Authorization: `Bearer ${token}`, accept: 'application/json' } },
      { provider: 'tmdb', operation: path.split('?')[0], beforeRequest },
    );
    if (!response.ok)
      return yield* Effect.fail(
        new ProviderIntegrationFailure({
          provider: 'tmdb',
          message: `TMDB calendar request failed (${response.status})`,
        }),
      );
    return yield* decodeProviderObject(response, 'tmdb');
  });
}

const cached = Effect.fnUntraced(function* <T, E>(
  ctx: ActionCtx,
  key: string,
  load: () => Effect.Effect<{ value: T; startedAt?: number }, E>,
  onFailure: (error: unknown) => void,
  snapshots: SnapshotMap,
  read: CacheRead,
  pendingWrites: PendingSnapshotWrite[],
): Effect.fn.Return<T, E | ActionCallFailure | MissingSchedule> {
  const stored: Snapshot | null | undefined = snapshots.has(key)
    ? snapshots.get(key)
    : yield* attempt(() => ctx.runQuery(internal.providerSnapshots.get, { key }));
  if (
    stored &&
    !isTruncatedSnapshot(stored.value) &&
    stored.refreshedAt > (yield* Clock.currentTimeMillis) - CALENDAR_TTL_MS
  ) {
    read.refreshedAt = Math.min(read.refreshedAt, stored.refreshedAt);
    return stored.value as T;
  }
  if (read.cachedOnly) {
    read.needsRefresh = true;
    if (stored && !isTruncatedSnapshot(stored.value)) {
      read.refreshedAt = Math.min(read.refreshedAt, stored.refreshedAt);
      return stored.value as T;
    }
    return yield* Effect.fail(new MissingSchedule());
  }
  return yield* Effect.gen(function* () {
    const fallbackStartedAt = yield* Clock.currentTimeMillis;
    const loaded = yield* load();
    const fetchedAt = loaded.startedAt ?? fallbackStartedAt;
    read.publishedAt = Math.min(read.publishedAt, fetchedAt);
    pendingWrites.push({ key, value: loaded.value, refreshedAt: fetchedAt });
    return loaded.value;
  }).pipe(
    Effect.catch((error) => {
      if (read.hasSavedSchedule || !stored || isTruncatedSnapshot(stored.value))
        return Effect.fail(error);
      onFailure(error);
      read.refreshedAt = Math.min(read.refreshedAt, stored.refreshedAt);
      return Effect.succeed(stored.value as T);
    }),
  );
});

function loadSnapshots(
  ctx: ActionCtx,
  keys: string[],
  snapshots: SnapshotMap,
): Effect.Effect<void, ActionCallFailure> {
  if (!keys.length) return Effect.void;
  return Effect.forEach(
    Array.from({ length: Math.ceil(keys.length / CALENDAR_SNAPSHOT_BATCH_SIZE) }, (_, i) =>
      keys.slice(i * CALENDAR_SNAPSHOT_BATCH_SIZE, (i + 1) * CALENDAR_SNAPSHOT_BATCH_SIZE),
    ),
    (batch) =>
      attempt(() =>
        ctx.runQuery(internal.providerSnapshots.getCalendarSnapshots, { keys: batch }),
      ).pipe(
        Effect.map((stored) =>
          batch.forEach((key, index) => {
            const snapshot = stored[index];
            snapshots.set(
              key,
              snapshot ? { ...snapshot.entry, refreshedAt: snapshot.refreshedAt } : null,
            );
          }),
        ),
      ),
    { concurrency: 4, discard: true },
  );
}

function loadSnapshotsPartial(
  ctx: ActionCtx,
  keys: string[],
  snapshots: SnapshotMap,
): Effect.Effect<Map<string, unknown>> {
  if (!keys.length) return Effect.succeed(new Map());
  const batches = Array.from(
    { length: Math.ceil(keys.length / CALENDAR_SNAPSHOT_BATCH_SIZE) },
    (_, i) => keys.slice(i * CALENDAR_SNAPSHOT_BATCH_SIZE, (i + 1) * CALENDAR_SNAPSHOT_BATCH_SIZE),
  );
  return Effect.forEach(
    batches,
    (batch) =>
      providerOutcome(
        attempt(() =>
          ctx.runQuery(internal.providerSnapshots.getCalendarSnapshots, { keys: batch }),
        ),
      ).pipe(
        Effect.map((outcome) => {
          if (outcome.ok) {
            batch.forEach((key, index) => {
              const snapshot = outcome.value[index];
              snapshots.set(
                key,
                snapshot ? { ...snapshot.entry, refreshedAt: snapshot.refreshedAt } : null,
              );
            });
            return null;
          }
          return { batch, error: outcome.error };
        }),
      ),
    { concurrency: 4 },
  ).pipe(
    Effect.map((outcomes) => {
      const failedKeys = new Map<string, unknown>();
      for (const failure of outcomes) {
        if (!failure) continue;
        for (const key of failure.batch) failedKeys.set(key, failure.error);
      }
      return failedKeys;
    }),
  );
}

/** Only explicit provider-validation failures enter the optional fallback channel. */
const parseCalendar = <A>(parse: () => A) =>
  Effect.try({ try: parse, catch: (error) => error }).pipe(
    Effect.catch((error) =>
      error instanceof ProviderIntegrationFailure ? Effect.fail(error) : Effect.die(error),
    ),
  );

function movieDate(
  candidates: { date: string; priority: number }[],
  startDate: string,
  endDate: string,
  fallback?: string,
) {
  const inWindow = candidates
    .filter(({ date }) => inRange(date, startDate, endDate))
    .sort((left, right) => left.priority - right.priority || left.date.localeCompare(right.date));
  return (
    inWindow[0]?.date ??
    (!candidates.length && fallback && isDate(fallback) && inRange(fallback, startDate, endDate)
      ? fallback
      : undefined)
  );
}

const normalizedMovieReleases = (payload: Json, region: string) => {
  const regional = requiredRecords(payload.results, 'movie release dates').find(
    (result) => string(result.iso_3166_1)?.toUpperCase() === region,
  );
  return (
    regional ? requiredRecords(regional.release_dates, 'regional release dates') : []
  ).flatMap((release) => {
    const date = string(release.release_date)?.slice(0, 10);
    const type = number(release.type);
    return date && isDate(date)
      ? [{ date, priority: type === 3 ? 0 : type === 2 ? 1 : type === 4 ? 2 : 3 }]
      : [];
  });
};

const normalizedTvSchedule = (payload: Json) => {
  const seasons = new Map<number, { season: number; airDate?: string; lastAirDate?: string }>();
  const last = records([payload.last_episode_to_air])[0];
  const status = string(payload.status);
  const ended =
    (status === 'Ended' || status === 'Canceled') &&
    records([payload.next_episode_to_air]).length === 0;
  const seriesLastDate = string(payload.last_air_date) ?? string(last?.air_date);
  const validSeriesLastDate = seriesLastDate && isDate(seriesLastDate) ? seriesLastDate : undefined;

  for (const entry of requiredRecords(payload.seasons, 'TV seasons')) {
    const season = coordinate(entry.season_number);
    if (season === undefined)
      throw new ProviderIntegrationFailure({
        provider: 'tmdb',
        message: 'Invalid TMDB season number',
      });
    const date = string(entry.air_date);
    const validAirDate = date && isDate(date) ? date : undefined;
    const lastDate = string(last?.air_date);
    const completed =
      season !== 0 &&
      season === number(last?.season_number) &&
      number(entry.episode_count) === number(last?.episode_number) &&
      number(entry.episode_count) !== undefined &&
      lastDate &&
      isDate(lastDate);
    const endedLastAirDate =
      ended && validSeriesLastDate && (!validAirDate || validAirDate <= validSeriesLastDate)
        ? validSeriesLastDate
        : undefined;
    const resolvedLastAirDate = completed ? lastDate : endedLastAirDate;
    seasons.set(season, {
      season,
      ...(validAirDate ? { airDate: validAirDate } : {}),
      ...(resolvedLastAirDate ? { lastAirDate: resolvedLastAirDate } : {}),
    });
  }
  for (const entry of records([payload.last_episode_to_air, payload.next_episode_to_air])) {
    const season = coordinate(entry.season_number);
    if (season !== undefined && !seasons.has(season)) seasons.set(season, { season });
  }
  return [...seasons.values()].sort((a, b) => a.season - b.season);
};

const relevantSeasons = (
  seasons: ReturnType<typeof normalizedTvSchedule>,
  startDate: string,
  endDate: string,
) =>
  seasons.filter((season) => {
    if (season.airDate && season.airDate > endDate) return false;
    if (season.lastAirDate && season.lastAirDate < startDate) return false;
    // A later season's premiere is not an end date for this season. Episodes
    // can air out of order or overlap; only an observed final air date excludes it.
    return true;
  });

const normalizedSeasonEpisodes = (payload: Json, fallbackSeason: number) =>
  requiredRecords(payload.episodes, 'season episodes').flatMap((episode) => {
    const date = string(episode.air_date);
    const episodeNumber = coordinate(episode.episode_number);
    const rawSeason = number(episode.season_number);
    const season = rawSeason === undefined ? fallbackSeason : coordinate(rawSeason);
    if (!date || !isDate(date)) return [];
    if (episodeNumber === undefined || season === undefined)
      throw new ProviderIntegrationFailure({
        provider: 'tmdb',
        message: 'Invalid TMDB episode number',
      });
    return [
      {
        date,
        season,
        episode: episodeNumber,
        ...(string(episode.name) && { name: string(episode.name) }),
      },
    ];
  });

const seasonLoader = Effect.fnUntraced(function* (
  tmdbId: number,
  missing: number[],
  request: ReturnType<typeof createRequestEffect>,
) {
  const batches = new Map<number, number[]>();
  // Share successes and expected failures, with cancellation tied to the callers,
  // and preserve the shared HTTP request start timestamp for every appended season.
  const completed = new Map<
    number,
    Effect.Effect<
      { startedAt: number; payload: Json },
      Effect.Error<ReturnType<ReturnType<typeof createRequestEffect>>>
    >
  >();
  for (let offset = 0; offset < missing.length; offset += SEASON_APPEND_BATCH_SIZE) {
    const batch = missing.slice(offset, offset + SEASON_APPEND_BATCH_SIZE);
    for (const season of batch) batches.set(season, batch);
    if (batch.length > 1) {
      completed.set(
        batch[0],
        yield* Effect.cached(
          Effect.gen(function* () {
            const startedAt = yield* Clock.currentTimeMillis;
            const payload = yield* request(
              `/tv/${tmdbId}?append_to_response=${batch.map((number) => `season/${number}`).join(',')}`,
            );
            return { startedAt, payload };
          }),
        ),
      );
    }
  }
  return Effect.fnUntraced(function* (season: number) {
    const batch = batches.get(season) ?? [season];
    if (batch.length === 1) {
      const startedAt = yield* Clock.currentTimeMillis;
      const payload = yield* request(`/tv/${tmdbId}/season/${season}`);
      return { startedAt, payload };
    }
    const { startedAt, payload: combined } = yield* completed.get(batch[0])!;
    const payload = yield* Schema.decodeUnknownEffect(Schema.Struct({ episodes: providerRecords }))(
      combined[`season/${season}`],
    ).pipe(
      Effect.mapError(
        () =>
          new ProviderIntegrationFailure({
            provider: 'tmdb',
            message: `TMDB did not return season ${season}`,
          }),
      ),
    );
    return { startedAt, payload };
  });
});

export async function loadTitleSchedules(
  ctx: ActionCtx,
  items: { item: LibraryTitle; hasSavedSchedule: boolean }[],
  startDate: string,
  endDate: string,
  region: string,
  cachedOnly: boolean,
) {
  return runProviderEffect(
    loadTitleSchedulesEffect(ctx, items, startDate, endDate, region, cachedOnly),
  );
}

type WorkingTitle = {
  item: LibraryTitle;
  read: CacheRead;
  failed: boolean;
  unavailableTitle: boolean;
  missingSeasons: number[];
  events: CalendarEvent[];
  relevant?: ReturnType<typeof relevantSeasons>;
  onFailure: (failure: unknown) => void;
};

export const loadTitleSchedulesEffect = Effect.fnUntraced(function* (
  ctx: ActionCtx,
  items: { item: LibraryTitle; hasSavedSchedule: boolean }[],
  startDate: string,
  endDate: string,
  region: string,
  cachedOnly: boolean,
) {
  if (!items.length) return { results: [], retryAfterMs: undefined };
  const snapshots: SnapshotMap = new Map();
  const pendingWrites: PendingSnapshotWrite[] = [];
  const keys = items.map(({ item }) =>
    item.mediaType === 'movie'
      ? `calendar:movie:${item.tmdbId}:${region}`
      : `calendar:tv:v2:${item.tmdbId}`,
  );
  yield* loadSnapshots(ctx, keys, snapshots);
  yield* loadSnapshots(
    ctx,
    [
      ...new Set(
        items.flatMap(({ item }, index) => {
          const snapshot = snapshots.get(keys[index]);
          return snapshot?.kind === 'calendarTvSchedule'
            ? relevantSeasons(snapshot.value, startDate, endDate).map(
                ({ season }) => `calendar:season:${item.tmdbId}:${season}`,
              )
            : [];
        }),
      ),
    ],
    snapshots,
  );

  let retryAfterMs: number | undefined;
  const now = yield* Clock.currentTimeMillis;
  // Size the shared budget reservation from actual cache-missing snapshots so cached
  // titles do not pre-allocate deployment-wide TMDB capacity unnecessarily.
  let uncachedCount = 0;
  for (const snapshot of snapshots.values()) {
    if (
      !snapshot ||
      isTruncatedSnapshot(snapshot.value) ||
      snapshot.refreshedAt <= now - CALENDAR_TTL_MS
    ) {
      uncachedCount += 1;
    }
  }
  const request = createRequestEffect(ctx, Math.min(25, Math.max(1, uncachedCount)));
  const working: WorkingTitle[] = items.map(({ item, hasSavedSchedule }) => {
    const entry: WorkingTitle = {
      item,
      read: {
        cachedOnly,
        hasSavedSchedule,
        needsRefresh: false,
        refreshedAt: now,
        publishedAt: Number.POSITIVE_INFINITY,
      },
      failed: false,
      unavailableTitle: false,
      missingSeasons: [],
      events: [],
      onFailure: (failure: unknown) => {
        const error = providerBoundaryFailure(actionFailureCause(failure));
        if (error instanceof MissingSchedule) return;
        entry.failed = true;
        if (
          error instanceof ConvexError &&
          typeof error.data === 'object' &&
          error.data?.code === 'provider_global_limiter'
        )
          retryAfterMs = 60_000;
      },
    };
    return entry;
  });

  // Stage 1: resolve all movie release dates and TV show season schedules in parallel.
  yield* Effect.forEach(
    working,
    (entry) =>
      Effect.gen(function* () {
        if (entry.item.mediaType === 'movie') {
          const outcome = yield* providerOutcome(
            cached(
              ctx,
              `calendar:movie:${entry.item.tmdbId}:${region}`,
              () =>
                request(`/movie/${entry.item.tmdbId}/release_dates`).pipe(
                  Effect.flatMap((payload) =>
                    parseCalendar(() => ({ value: normalizedMovieReleases(payload, region) })),
                  ),
                ),
              entry.onFailure,
              snapshots,
              entry.read,
              pendingWrites,
            ),
          );
          if (outcome.ok) {
            const date = movieDate(outcome.value, startDate, endDate, entry.item.releaseDate);
            if (date && inRange(date, startDate, endDate)) {
              entry.events = [
                {
                  ...entry.item,
                  id: `movie:${entry.item.tmdbId}:${date}`,
                  date,
                  kind: 'movie' as const,
                },
              ];
            }
          } else {
            entry.unavailableTitle = true;
            entry.onFailure(outcome.error);
          }
          return;
        }
        const outcome = yield* providerOutcome(
          cached(
            ctx,
            `calendar:tv:v2:${entry.item.tmdbId}`,
            () =>
              request(`/tv/${entry.item.tmdbId}`).pipe(
                Effect.flatMap((payload) =>
                  parseCalendar(() => ({ value: normalizedTvSchedule(payload) })),
                ),
              ),
            entry.onFailure,
            snapshots,
            entry.read,
            pendingWrites,
          ),
        );
        if (outcome.ok) {
          entry.relevant = relevantSeasons(outcome.value, startDate, endDate);
        } else {
          entry.unavailableTitle = true;
          entry.onFailure(outcome.error);
        }
      }),
    { concurrency: TITLE_CONCURRENCY, discard: true },
  );

  // Stage 2: batch-read newly discovered season snapshots, isolating expected RPC failures
  // to only the affected TV titles so unrelated movies and shows are preserved.
  const missingSeasonSnapshotKeys = [
    ...new Set(
      working.flatMap((entry) =>
        (entry.relevant ?? [])
          .map(({ season }) => `calendar:season:${entry.item.tmdbId}:${season}`)
          .filter((key) => !snapshots.has(key)),
      ),
    ),
  ];
  const failedSeasonSnapshots = yield* loadSnapshotsPartial(
    ctx,
    missingSeasonSnapshotKeys,
    snapshots,
  );
  if (failedSeasonSnapshots.size > 0) {
    for (const entry of working) {
      if (!entry.relevant?.length) continue;
      const remaining: typeof entry.relevant = [];
      for (const season of entry.relevant) {
        const key = `calendar:season:${entry.item.tmdbId}:${season.season}`;
        if (failedSeasonSnapshots.has(key)) {
          entry.missingSeasons.push(season.season);
          entry.onFailure(failedSeasonSnapshots.get(key));
        } else {
          remaining.push(season);
        }
      }
      entry.relevant = remaining;
    }
  }

  // Stage 3: fetch missing season episodes in parallel across all TV titles with relevant seasons.
  const tvWithRelevant = working.filter((entry) => entry.relevant && entry.relevant.length > 0);
  const seasonNow = yield* Clock.currentTimeMillis;
  yield* Effect.forEach(
    tvWithRelevant,
    (entry) =>
      Effect.gen(function* () {
        const relevant = entry.relevant!;
        const missing = relevant.filter(({ season }) => {
          const stored = snapshots.get(`calendar:season:${entry.item.tmdbId}:${season}`);
          return (
            !stored ||
            isTruncatedSnapshot(stored.value) ||
            stored.refreshedAt <= seasonNow - CALENDAR_TTL_MS
          );
        });
        const loadSeason = yield* seasonLoader(
          entry.item.tmdbId,
          missing.map(({ season }) => season),
          request,
        );
        const outcomes = yield* Effect.forEach(
          relevant,
          (season) =>
            providerOutcome(
              cached(
                ctx,
                `calendar:season:${entry.item.tmdbId}:${season.season}`,
                () =>
                  loadSeason(season.season).pipe(
                    Effect.flatMap(({ startedAt, payload }) =>
                      parseCalendar(() => ({
                        startedAt,
                        value: normalizedSeasonEpisodes(payload, season.season),
                      })),
                    ),
                  ),
                entry.onFailure,
                snapshots,
                entry.read,
                pendingWrites,
              ),
            ),
          { concurrency: SEASON_CONCURRENCY },
        );
        const seasonEpisodes = outcomes.flatMap((outcome, index) => {
          if (outcome.ok) return outcome.value;
          entry.missingSeasons.push(relevant[index]!.season);
          entry.onFailure(outcome.error);
          return [];
        });
        entry.events = seasonEpisodes.flatMap((episode) => {
          if (!inRange(episode.date, startDate, endDate)) return [];
          return [
            {
              ...entry.item,
              id: `episode:${entry.item.tmdbId}:${episode.season}:${episode.episode}:${episode.date}`,
              date: episode.date,
              kind: 'episode' as const,
              season: episode.season,
              episode: episode.episode,
              ...(episode.name && { episodeName: episode.name }),
            },
          ];
        });
      }),
    { concurrency: TITLE_CONCURRENCY, discard: true },
  );

  // Stage 4: persist all newly fetched provider snapshots in batched mutations.
  if (pendingWrites.length > 0) {
    yield* attempt(() => putBatchNonFatal(ctx, pendingWrites, 'calendar'));
  }

  return {
    results: working.map((entry) => ({
      item: entry.item,
      events: entry.events,
      failed: entry.failed,
      missingSeasons: entry.missingSeasons,
      unavailableTitle: entry.unavailableTitle,
      needsRefresh: entry.read.needsRefresh,
      refreshedAt: entry.read.refreshedAt,
      publishedAt:
        entry.failed || entry.read.needsRefresh
          ? undefined
          : Number.isFinite(entry.read.publishedAt)
            ? entry.read.publishedAt
            : entry.read.refreshedAt,
    })),
    retryAfterMs,
  };
});

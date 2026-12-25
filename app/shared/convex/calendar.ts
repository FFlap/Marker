import { Effect } from 'effect';
import { attempt, runActionEffect } from './actionEffects';
import { ConvexError, type Infer, v } from 'convex/values';
import { action, query, type ActionCtx } from './_generated/server';
import { internal } from './_generated/api';
import { requireUser } from './clerkAuth';
import { readMonthSnapshot } from './calendarCatalog';
import { ensureMonth } from './calendarDiscovery';
import { loadTitleSchedules } from './calendarProviders';
import { readAll, saveMany } from './calendarScheduleStore';
import {
  CALENDAR_TTL_MS,
  dateCursorValidator,
  eventValidator,
  isDate,
  inRange,
  monthEnd,
  releaseValidator,
  scheduleKey,
} from './calendarTypes';

const resultValidator = v.object({
  events: v.array(eventValidator),
  truncated: v.boolean(),
  failedTitles: v.object({ count: v.number(), names: v.array(v.string()) }),
  region: v.string(),
  nextCursor: v.union(dateCursorValidator, v.null()),
  retryAfterMs: v.optional(v.number()),
  refreshPending: v.optional(v.boolean()),
  needsRefresh: v.optional(v.boolean()),
});

const cachedMonthResultValidator = v.object({
  events: v.array(eventValidator),
  region: v.string(),
  complete: v.boolean(),
  oldestRefreshedAt: v.union(v.number(), v.null()),
});

function validateCalendarWindow(
  startDate: string,
  endDate: string,
  rawRegion: string | undefined,
  timeZoneOffsetMinutes: number,
) {
  if (!isDate(startDate) || !isDate(endDate) || startDate > endDate)
    throw new Error('Invalid calendar date range');
  if ((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000 > 93)
    throw new Error('Calendar ranges are limited to 93 days');
  if (!Number.isFinite(timeZoneOffsetMinutes) || Math.abs(timeZoneOffsetMinutes) > 14 * 60)
    throw new Error('Invalid calendar time zone');
  const region = /^[A-Za-z]{2}$/.test(rawRegion ?? '') ? rawRegion!.toUpperCase() : 'US';
  const currentMonth = new Date(Date.now() - timeZoneOffsetMinutes * 60_000)
    .toISOString()
    .slice(0, 7);
  return {
    region,
    currentMonth,
    past: endDate < `${currentMonth}-01`,
    clampedStartDate: startDate < `${currentMonth}-01` ? `${currentMonth}-01` : startDate,
  };
}

export const cachedMonth = query({
  args: {
    startDate: v.string(),
    endDate: v.string(),
    region: v.optional(v.string()),
    timeZoneOffsetMinutes: v.optional(v.number()),
  },
  returns: cachedMonthResultValidator,
  handler: async (
    ctx,
    { startDate, endDate, region: rawRegion, timeZoneOffsetMinutes = 0 },
  ): Promise<Infer<typeof cachedMonthResultValidator>> => {
    const userId = await requireUser(ctx);
    const { region, past, clampedStartDate } = validateCalendarWindow(
      startDate,
      endDate,
      rawRegion,
      timeZoneOffsetMinutes,
    );
    if (past) return { events: [], region, complete: true, oldestRefreshedAt: null };
    const month = clampedStartDate.slice(0, 7);
    if (month !== endDate.slice(0, 7)) {
      return { events: [], region, complete: false, oldestRefreshedAt: 0 };
    }
    const snapshot = await readMonthSnapshot(ctx, {
      userId,
      month,
      startDate: clampedStartDate,
      endDate,
      region,
    });
    if (snapshot.mode === 'paginated') {
      return {
        events: [],
        region,
        complete: !snapshot.hasCachedData,
        oldestRefreshedAt: 0,
      };
    }
    return {
      events: snapshot.events,
      region,
      complete: true,
      oldestRefreshedAt: snapshot.oldestRefreshedAt,
    };
  },
});

const isPendingDiscoveryError = (error: unknown): error is ConvexError<{ code: string }> =>
  error instanceof ConvexError &&
  typeof error.data === 'object' &&
  error.data !== null &&
  (error.data.code === 'provider_global_limiter' || error.data.code === 'calendar_refresh_pending');

type LoadedScheduleResult = Awaited<ReturnType<typeof loadTitleSchedules>>['results'][number];

async function prepareScheduleWrites(
  ctx: ActionCtx,
  results: LoadedScheduleResult[],
  savedByKey: Map<string, { refreshedAt: number; publishedAt?: number } | null>,
  month: string,
  region: string,
  startDate: string,
  endDate: string,
) {
  let needsRefresh = false;
  let totalReleases = 0;
  const toSave: {
    key: string;
    month: string;
    refreshedAt: number;
    publishedAt: number;
    events: Infer<typeof releaseValidator>[];
  }[] = [];
  const inRangeEvents: Infer<typeof eventValidator>[] = [];

  await runActionEffect(
    Effect.forEach(
      results,
      (result) =>
        attempt(async () => {
          needsRefresh ||= result.needsRefresh;
          const key = scheduleKey(month, region, result.item);
          const previous = savedByKey.get(key);
          const fallback =
            previous && (result.unavailableTitle || result.missingSeasons.length)
              ? (await readAll(ctx, key)).filter(
                  (event) =>
                    result.unavailableTitle ||
                    (event.season !== undefined && result.missingSeasons.includes(event.season)),
                )
              : [];
          const releases = [...result.events, ...fallback].map(
            ({ id, date, kind, season, episode, episodeName }) => ({
              id,
              date,
              kind,
              ...(season !== undefined && { season }),
              ...(episode !== undefined && { episode }),
              ...(episodeName !== undefined && { episodeName }),
            }),
          );
          totalReleases += releases.length;
          for (const release of releases) {
            if (inRange(release.date, startDate, endDate)) {
              inRangeEvents.push({ ...result.item, ...release });
            }
          }
          // Skip unchanged fallback-only writes so a failed refresh can never fence out
          // a concurrent successful refresh.
          if (previous && result.unavailableTitle) return;
          if (previous || releases.length || (!result.failed && !result.needsRefresh)) {
            if (result.failed || result.needsRefresh) {
              toSave.push({
                key,
                month,
                refreshedAt: previous ? previous.refreshedAt : 0,
                publishedAt: previous ? (previous.publishedAt ?? previous.refreshedAt) : 0,
                events: releases,
              });
            } else {
              toSave.push({
                key,
                month,
                refreshedAt: result.refreshedAt,
                publishedAt: result.publishedAt ?? result.refreshedAt,
                events: releases,
              });
            }
          }
        }),
      { concurrency: 4, discard: true },
    ),
  );

  return { toSave, inRangeEvents, totalReleases, needsRefresh };
}

export const upcoming = action({
  args: {
    startDate: v.string(),
    endDate: v.string(),
    region: v.optional(v.string()),
    cursor: v.optional(dateCursorValidator),
    timeZoneOffsetMinutes: v.optional(v.number()),
    cachedOnly: v.optional(v.boolean()),
  },
  returns: resultValidator,
  handler: async (
    ctx,
    {
      startDate,
      endDate,
      region: rawRegion,
      cursor,
      timeZoneOffsetMinutes = 0,
      cachedOnly = false,
    },
  ): Promise<Infer<typeof resultValidator>> => {
    const { region, past, clampedStartDate } = validateCalendarWindow(
      startDate,
      endDate,
      rawRegion,
      timeZoneOffsetMinutes,
    );
    const empty = {
      events: [],
      truncated: false,
      failedTitles: { count: 0, names: [] },
      region,
      nextCursor: null,
    };
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error('Authentication required');
    if (past) {
      await requireUser(ctx);
      return empty;
    }
    startDate = clampedStartDate;
    const month = cursor?.month ?? startDate.slice(0, 7);
    if (!isDate(`${month}-01`) || month < startDate.slice(0, 7) || month > endDate.slice(0, 7))
      throw new Error('Invalid calendar cursor');

    // Fast single-round-trip path for single-month loads up to 400 TV + 400 movies,
    // including pending-discovery follow-ups that skip already-resolved sibling media.
    const isResolvedMediaPoll =
      cursor !== undefined &&
      cursor.resolvedMedia !== undefined &&
      cursor.offset === 0 &&
      cursor.version === '' &&
      cursor.mediaType === undefined &&
      cursor.releaseOffset === undefined &&
      cursor.releaseVersion === undefined;
    const resolvedMedia = isResolvedMediaPoll ? cursor.resolvedMedia : undefined;
    const alreadyLoadedKeys = new Set<string>();
    const carriedFailedByKey = new Map<string, string>();
    const fastPathLoadedMedia = new Set<'tv' | 'movie'>();
    let carriedCatalogFailureCount = 0;
    let carriedCatalogPending = false;
    let carriedPendingMedia: 'tv' | 'movie' | undefined;
    let carriedRetryAfterMs: number | undefined;
    let overflowTvVersion: string | undefined;
    let overflowMovieVersion: string | undefined;

    if ((!cursor || isResolvedMediaPoll) && startDate.slice(0, 7) === endDate.slice(0, 7)) {
      let snapshot = await ctx.runQuery(internal.calendarCatalog.monthSnapshotForIdentity, {
        subject: identity.subject,
        month,
        startDate,
        endDate,
        region,
      });
      if (snapshot.mode === 'unauthenticated') throw new Error('Authentication required');

      if (snapshot.mode === 'direct') {
        const now = Date.now();
        const staleCutoff = now - CALENDAR_TTL_MS;
        const catalogsToEnsure: ('tv' | 'movie')[] = [];
        const failedMediaTypes = new Set<'tv' | 'movie'>();
        if (!cachedOnly) {
          if (
            resolvedMedia !== 'tv' &&
            snapshot.tv.needsCatalog &&
            (!snapshot.tv.hasCatalog || (snapshot.tv.catalogRefreshedAt ?? 0) <= staleCutoff)
          )
            catalogsToEnsure.push('tv');
          if (
            resolvedMedia !== 'movie' &&
            snapshot.movie.needsCatalog &&
            (!snapshot.movie.hasCatalog || (snapshot.movie.catalogRefreshedAt ?? 0) <= staleCutoff)
          )
            catalogsToEnsure.push('movie');
        }
        let catalogNeedsRefresh = false;
        if (catalogsToEnsure.length > 0) {
          // Always drain every started discovery worker so no claimed lease is abandoned.
          const outcomes = await Promise.allSettled(
            catalogsToEnsure.map((mediaType) => ensureMonth(ctx, month, region, mediaType)),
          );
          const fatalErrors: unknown[] = [];
          let anySucceeded = false;
          let anyPending = false;
          let anyRateLimited = false;

          for (let index = 0; index < outcomes.length; index += 1) {
            const mediaType = catalogsToEnsure[index]!;
            const outcome = outcomes[index]!;
            if (outcome.status === 'fulfilled') {
              anySucceeded = true;
            } else {
              failedMediaTypes.add(mediaType);
              if (isPendingDiscoveryError(outcome.reason)) {
                anyPending = true;
                if (outcome.reason.data.code === 'provider_global_limiter') anyRateLimited = true;
              } else {
                fatalErrors.push(outcome.reason);
              }
            }
          }

          const hasOtherActiveMedia =
            (resolvedMedia !== 'tv' && snapshot.tv.count > 0 && !failedMediaTypes.has('tv')) ||
            (resolvedMedia !== 'movie' &&
              snapshot.movie.count > 0 &&
              !failedMediaTypes.has('movie'));

          if (!hasOtherActiveMedia) {
            if (fatalErrors.length > 0) throw fatalErrors[0];
            if (anyPending) {
              return {
                ...empty,
                nextCursor: isResolvedMediaPoll ? cursor : null,
                refreshPending: true,
                retryAfterMs: anyRateLimited ? 60_000 : 250,
                failedTitles: { count: 1, names: [] },
              };
            }
          } else if (failedMediaTypes.size > 0) {
            catalogNeedsRefresh = true;
            if (fatalErrors.length > 0) {
              carriedCatalogFailureCount += fatalErrors.length;
            }
            if (anyPending && fatalErrors.length === 0) {
              carriedCatalogPending = true;
              carriedPendingMedia = failedMediaTypes.has('tv') ? 'tv' : 'movie';
              carriedRetryAfterMs = anyRateLimited ? 60_000 : 250;
            } else if (anyPending) {
              carriedCatalogFailureCount += failedMediaTypes.size - fatalErrors.length;
              if (anyRateLimited) carriedRetryAfterMs = 60_000;
            }
          }

          if (anySucceeded) {
            snapshot = await ctx.runQuery(internal.calendarCatalog.monthSnapshotForIdentity, {
              subject: identity.subject,
              month,
              startDate,
              endDate,
              region,
            });
            if (snapshot.mode === 'unauthenticated') throw new Error('Authentication required');
          }
        }

        if (snapshot.mode === 'direct') {
          const checkCutoff = Date.now() - CALENDAR_TTL_MS;
          // Exclude both already-resolved media (from an earlier poll) and any still-pending
          // catalog so stale events from a pending catalog are never committed as resolved.
          const excludedMedia =
            resolvedMedia ?? (carriedCatalogPending ? carriedPendingMedia : undefined);
          const activeTvTitles = excludedMedia === 'tv' ? [] : snapshot.tv.titles;
          const activeMovieTitles = excludedMedia === 'movie' ? [] : snapshot.movie.titles;
          const allTitles = [...activeTvTitles, ...activeMovieTitles];
          const activeSnapshotEvents = excludedMedia
            ? snapshot.events.filter((event) => event.mediaType !== excludedMedia)
            : snapshot.events;
          overflowTvVersion = snapshot.tv.direct
            ? `library:${JSON.stringify(snapshot.tv.titles.map(({ item }) => item.tmdbId))}`
            : (snapshot.tv.catalogVersion ?? undefined);
          overflowMovieVersion = snapshot.movie.direct
            ? `library:${JSON.stringify(snapshot.movie.titles.map(({ item }) => item.tmdbId))}`
            : (snapshot.movie.catalogVersion ?? undefined);
          const pendingPollCursor: Infer<typeof dateCursorValidator> | null =
            carriedCatalogPending && carriedPendingMedia
              ? {
                  month,
                  offset: 0,
                  version: '',
                  resolvedMedia: carriedPendingMedia === 'tv' ? 'movie' : 'tv',
                }
              : null;

          let needsRefresh =
            catalogNeedsRefresh ||
            (excludedMedia !== 'tv' &&
              snapshot.tv.needsCatalog &&
              (!snapshot.tv.hasCatalog || (snapshot.tv.catalogRefreshedAt ?? 0) <= checkCutoff)) ||
            (excludedMedia !== 'movie' &&
              snapshot.movie.needsCatalog &&
              (!snapshot.movie.hasCatalog ||
                (snapshot.movie.catalogRefreshedAt ?? 0) <= checkCutoff));

          const pending: { item: (typeof allTitles)[number]['item']; hasSavedSchedule: boolean }[] =
            [];
          const savedByKey = new Map<
            string,
            { refreshedAt: number; publishedAt?: number } | null
          >();
          for (const entry of allTitles) {
            const key = scheduleKey(month, region, entry.item);
            savedByKey.set(key, entry.saved);
            if (entry.saved && (cachedOnly || entry.saved.refreshedAt > checkCutoff)) {
              needsRefresh ||= entry.saved.refreshedAt <= checkCutoff;
            } else {
              pending.push({ item: entry.item, hasSavedSchedule: entry.saved !== null });
            }
          }

          if (pending.length === 0) {
            return {
              events: activeSnapshotEvents,
              truncated: false,
              nextCursor: pendingPollCursor,
              region,
              failedTitles: {
                count: carriedCatalogPending ? 0 : carriedCatalogFailureCount,
                names: [],
              },
              ...(carriedCatalogPending && { refreshPending: true }),
              ...((cachedOnly || needsRefresh) && { needsRefresh }),
              ...(carriedRetryAfterMs && { retryAfterMs: carriedRetryAfterMs }),
            };
          }

          const loaded = await loadTitleSchedules(
            ctx,
            pending,
            `${month}-01`,
            monthEnd(month),
            region,
            cachedOnly,
          );
          for (const entry of pending) {
            alreadyLoadedKeys.add(scheduleKey(month, region, entry.item));
          }
          for (const result of loaded.results) {
            if (result.failed) {
              carriedFailedByKey.set(scheduleKey(month, region, result.item), result.item.title);
            }
          }
          const retryAfterMs = loaded.retryAfterMs ?? carriedRetryAfterMs;

          const prepared = await prepareScheduleWrites(
            ctx,
            loaded.results,
            savedByKey,
            month,
            region,
            startDate,
            endDate,
          );
          needsRefresh ||= prepared.needsRefresh;

          const allSaved = await saveMany(ctx, prepared.toSave);
          if (excludedMedia !== 'tv' && !failedMediaTypes.has('tv')) {
            fastPathLoadedMedia.add('tv');
          }
          if (excludedMedia !== 'movie' && !failedMediaTypes.has('movie')) {
            fastPathLoadedMedia.add('movie');
          }
          if (!allSaved) {
            // A competing writer won at least one schedule fence; reread authoritative
            // published events and recompute freshness from the winning rows.
            const authoritative = await ctx.runQuery(
              internal.calendarCatalog.monthSnapshotForIdentity,
              {
                subject: identity.subject,
                month,
                startDate,
                endDate,
                region,
              },
            );
            if (authoritative.mode === 'unauthenticated')
              throw new Error('Authentication required');
            if (authoritative.mode === 'direct') {
              const savedKeys = new Set(prepared.toSave.map((schedule) => schedule.key));
              const authoritativeCutoff = Date.now() - CALENDAR_TTL_MS;
              const authoritativeTitles = [
                ...(excludedMedia === 'tv' ? [] : authoritative.tv.titles),
                ...(excludedMedia === 'movie' ? [] : authoritative.movie.titles),
              ];
              const anySavedKeyStale = authoritativeTitles.some((entry) => {
                const key = scheduleKey(month, region, entry.item);
                if (!savedKeys.has(key)) return false;
                return !entry.saved || entry.saved.refreshedAt <= authoritativeCutoff;
              });
              needsRefresh ||= anySavedKeyStale;
              const authoritativeEvents = excludedMedia
                ? authoritative.events.filter((event) => event.mediaType !== excludedMedia)
                : authoritative.events;
              const failedNames = [...carriedFailedByKey.values()];
              return {
                events: authoritativeEvents,
                truncated: false,
                nextCursor: pendingPollCursor,
                region,
                failedTitles: {
                  count:
                    failedNames.length + (carriedCatalogPending ? 0 : carriedCatalogFailureCount),
                  names: failedNames.slice(0, 5),
                },
                ...(carriedCatalogPending && { refreshPending: true }),
                ...((cachedOnly || needsRefresh) && { needsRefresh }),
                ...(retryAfterMs && { retryAfterMs }),
              };
            }
          } else {
            const retainedEvents = activeSnapshotEvents.filter(
              (event) => !alreadyLoadedKeys.has(scheduleKey(month, region, event)),
            );
            if (retainedEvents.length + prepared.totalReleases <= 500) {
              const failedNames = [...carriedFailedByKey.values()];
              return {
                events: [...retainedEvents, ...prepared.inRangeEvents].sort(
                  (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title),
                ),
                truncated: false,
                nextCursor: pendingPollCursor,
                region,
                failedTitles: {
                  count:
                    failedNames.length + (carriedCatalogPending ? 0 : carriedCatalogFailureCount),
                  names: failedNames.slice(0, 5),
                },
                ...(carriedCatalogPending && { refreshPending: true }),
                ...((cachedOnly || needsRefresh) && { needsRefresh }),
                ...(retryAfterMs && { retryAfterMs }),
              };
            }
          }
          carriedRetryAfterMs = retryAfterMs;
        }
      }
    }

    // Paginated path: cursored continuations, multi-month ranges, >400 titles, or >500 events.
    const userId = await requireUser(ctx);
    let mediaType: 'tv' | 'movie' = cursor?.mediaType ?? (resolvedMedia === 'tv' ? 'movie' : 'tv');
    const initialOverflowVersion =
      fastPathLoadedMedia.has(mediaType) && !cursor?.version
        ? mediaType === 'tv'
          ? overflowTvVersion
          : overflowMovieVersion
        : undefined;
    const pageArgs: {
      mediaType: 'tv' | 'movie';
      userId: typeof userId;
      month: string;
      region: string;
      offset: number;
      version?: string;
    } = {
      mediaType,
      userId,
      month,
      region,
      offset: cursor?.offset ?? 0,
      ...(cursor?.version
        ? { version: cursor.version }
        : initialOverflowVersion
          ? { version: initialOverflowVersion }
          : {}),
    };
    let page = await ctx.runQuery(internal.calendarCatalog.page, pageArgs);
    if (page.emptyLibrary && page.nextMediaType && resolvedMedia !== page.nextMediaType) {
      mediaType = page.nextMediaType;
      pageArgs.mediaType = mediaType;
      pageArgs.offset = 0;
      if (fastPathLoadedMedia.has('movie') && overflowMovieVersion) {
        pageArgs.version = overflowMovieVersion;
      } else {
        delete pageArgs.version;
      }
      page = await ctx.runQuery(internal.calendarCatalog.page, pageArgs);
    }
    const skipRefresh = fastPathLoadedMedia.has(mediaType) || cursor?.skipRefresh === true;
    const carrySkipRefresh = fastPathLoadedMedia.has('movie') || cursor?.skipRefresh === true;
    const staleCutoff = Date.now() - CALENDAR_TTL_MS;
    const needsCurrentDiscovery =
      !skipRefresh &&
      !page.emptyLibrary &&
      !page.direct &&
      !cachedOnly &&
      !cursor?.version &&
      (!page.catalog || page.catalog.refreshedAt <= staleCutoff);
    const shouldPrefetchMovieDiscovery =
      needsCurrentDiscovery &&
      mediaType === 'tv' &&
      !cursor &&
      page.nextMediaCatalog?.needsCatalog === true &&
      page.nextMediaCatalog.refreshedAt <= staleCutoff;
    if (needsCurrentDiscovery) {
      if (shouldPrefetchMovieDiscovery) {
        // Overlap TV and movie discovery on initial paginated cold loads while draining both workers.
        const [tvOutcome] = await Promise.allSettled([
          ensureMonth(ctx, month, region, 'tv'),
          ensureMonth(ctx, month, region, 'movie'),
        ]);
        if (tvOutcome.status === 'rejected') {
          if (isPendingDiscoveryError(tvOutcome.reason))
            return {
              ...empty,
              refreshPending: true,
              retryAfterMs: tvOutcome.reason.data.code === 'provider_global_limiter' ? 60_000 : 250,
              failedTitles: { count: 1, names: [] },
            };
          throw tvOutcome.reason;
        }
      } else {
        try {
          await ensureMonth(ctx, month, region, mediaType);
        } catch (error) {
          if (isPendingDiscoveryError(error))
            return {
              ...empty,
              refreshPending: true,
              retryAfterMs: error.data.code === 'provider_global_limiter' ? 60_000 : 250,
              failedTitles: { count: 1, names: [] },
            };
          throw error;
        }
      }
      page = await ctx.runQuery(internal.calendarCatalog.page, pageArgs);
    }
    const [year, number] = month.split('-').map(Number);
    const nextMonth = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 7);
    const nextMediaAllowed = page.nextMediaType && resolvedMedia !== page.nextMediaType;
    let nextCursor: Infer<typeof dateCursorValidator> | null =
      page.nextOffset !== null
        ? {
            month,
            mediaType,
            offset: page.nextOffset,
            version: page.version,
            ...(resolvedMedia && { resolvedMedia }),
            ...(carrySkipRefresh && { skipRefresh: true }),
          }
        : nextMediaAllowed
          ? {
              month,
              mediaType: page.nextMediaType!,
              offset: 0,
              version:
                fastPathLoadedMedia.has('movie') && overflowMovieVersion
                  ? overflowMovieVersion
                  : '',
              ...(carrySkipRefresh && { skipRefresh: true }),
            }
          : nextMonth <= endDate.slice(0, 7)
            ? { month: nextMonth, offset: 0, version: '' }
            : null;
    let needsRefresh =
      !page.emptyLibrary &&
      !page.direct &&
      (!page.catalog || page.catalog.refreshedAt <= Date.now() - CALENDAR_TTL_MS);
    const pending = [];
    const releaseContinuation = (cursor?.releaseOffset ?? 0) > 0;
    if (releaseContinuation && !cursor?.releaseVersion)
      throw new Error('Calendar loading changed. Please retry.');
    for (const entry of page.titles) {
      const key = scheduleKey(month, region, entry.item);
      if (skipRefresh || alreadyLoadedKeys.has(key)) {
        if (cachedOnly) {
          needsRefresh ||= !entry.saved || entry.saved.refreshedAt <= Date.now() - CALENDAR_TTL_MS;
        }
        continue;
      }
      if (entry.saved && (cachedOnly || entry.saved.refreshedAt > Date.now() - CALENDAR_TTL_MS)) {
        needsRefresh ||= entry.saved.refreshedAt <= Date.now() - CALENDAR_TTL_MS;
      } else if (!releaseContinuation)
        pending.push({ item: entry.item, hasSavedSchedule: entry.saved !== null });
    }
    const loaded = await loadTitleSchedules(
      ctx,
      pending,
      `${month}-01`,
      monthEnd(month),
      region,
      cachedOnly,
    );
    const savedByKey = new Map(
      page.titles.map((entry) => [scheduleKey(month, region, entry.item), entry.saved]),
    );
    for (const result of loaded.results) {
      if (result.failed) {
        carriedFailedByKey.set(scheduleKey(month, region, result.item), result.item.title);
      }
    }
    const effectiveRetryAfterMs =
      loaded.retryAfterMs ?? (carriedCatalogPending ? undefined : carriedRetryAfterMs);
    const prepared = await prepareScheduleWrites(
      ctx,
      loaded.results,
      savedByKey,
      month,
      region,
      startDate,
      endDate,
    );
    needsRefresh ||= prepared.needsRefresh;
    const allSaved = await saveMany(ctx, prepared.toSave);
    const releases = await ctx.runQuery(internal.calendarScheduleStore.releases, {
      month,
      region,
      items: page.titles.map((entry) => entry.item),
      offset: cursor?.releaseOffset ?? 0,
      ...(cursor?.releaseVersion && { version: cursor.releaseVersion }),
    });
    if (!allSaved) {
      const savedKeys = new Set(prepared.toSave.map((schedule) => schedule.key));
      const authoritativeCutoff = Date.now() - CALENDAR_TTL_MS;
      const anySavedKeyStale = page.titles.some((entry, index) => {
        const key = scheduleKey(month, region, entry.item);
        if (!savedKeys.has(key)) return false;
        return (releases.refreshedAts[index] ?? 0) <= authoritativeCutoff;
      });
      needsRefresh ||= anySavedKeyStale;
    }
    if (releases.nextOffset !== null)
      nextCursor = {
        month,
        mediaType,
        offset: pageArgs.offset,
        version: page.version,
        releaseOffset: releases.nextOffset,
        releaseVersion: releases.version,
        ...(resolvedMedia && { resolvedMedia }),
        ...(carrySkipRefresh && { skipRefresh: true }),
      };
    const failedNames = [...carriedFailedByKey.values()];
    return {
      events: releases.events
        .filter((event) => inRange(event.date, startDate, endDate))
        .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title)),
      truncated: nextCursor !== null,
      nextCursor,
      region,
      failedTitles: {
        count: failedNames.length + carriedCatalogFailureCount,
        names: failedNames.slice(0, 5),
      },
      ...((cachedOnly || needsRefresh) && { needsRefresh }),
      ...(effectiveRetryAfterMs && { retryAfterMs: effectiveRetryAfterMs }),
    };
  },
});

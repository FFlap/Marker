import { Effect, Schema } from 'effect';
import { actionFailureCause, attempt, providerOutcome, runActionEffect } from './actionEffects';
import { ConvexError, v } from 'convex/values';
import { internalAction } from './_generated/server';
import type { ActionCtx } from './_generated/server';
import { internal } from './_generated/api';
import { createRequestEffect } from './calendarProviders';
import { advanceDiscovery } from './lifecycles';
import { providerBoundaryFailure } from './providerHttp';
import { CALENDAR_TTL_MS, catalogRegion, monthEnd } from './calendarTypes';

const DISCOVERY_BATCH_PAGES = 30;
const DISCOVERY_CONCURRENCY = 30;
const MAX_CHECKPOINT_CANDIDATES = 1000;
const INLINE_DISCOVERY_BUDGET_MS = 6_000;
const BACKGROUND_DISCOVERY_BUDGET_MS = 25_000;

const discoveryPage = Schema.Struct({
  total_pages: Schema.Number.check(Schema.isInt(), Schema.isGreaterThanOrEqualTo(0)),
  results: Schema.Array(
    Schema.Struct({
      id: Schema.Number.check(Schema.isInt(), Schema.isGreaterThan(0)),
    }),
  ).check(Schema.isMaxLength(1000)),
});

type DiscoveryPage = Schema.Schema.Type<typeof discoveryPage>;
type DiscoveryRunOutcome = 'done' | 'yielded' | 'failed' | 'rate_limited';

const discoveryPath = (month: string, region: string, feed: number) => {
  const start = `${month}-01`;
  const end = monthEnd(month);
  if (region === 'tv')
    return `/discover/tv?include_adult=true&include_null_first_air_dates=true&timezone=UTC&air_date.gte=${start}&air_date.lte=${end}`;
  return feed === 0
    ? `/discover/movie?include_adult=true&include_video=true&region=${region.slice(6)}&release_date.gte=${start}&release_date.lte=${end}`
    : `/discover/movie?include_adult=true&include_video=true&primary_release_date.gte=${start}&primary_release_date.lte=${end}`;
};

const isRateLimitedError = (error: unknown) => {
  const cause = providerBoundaryFailure(actionFailureCause(error));
  return (
    cause instanceof ConvexError &&
    typeof cause.data === 'object' &&
    cause.data?.code === 'provider_global_limiter'
  );
};

async function recordDiscoveryFailure(
  ctx: ActionCtx,
  args: { month: string; region: string; token: string },
  progress: { feed: number; page: number },
  error: unknown,
) {
  const cause = providerBoundaryFailure(actionFailureCause(error));
  const message =
    cause instanceof Error && cause.message.trim() ? cause.message : 'Release discovery failed';
  const permanent = /Invalid release|narrower date range|not configured|request failed \(4/.test(
    message,
  );
  await ctx.runMutation(internal.calendarRefresh.failed, {
    ...args,
    ...progress,
    permanent,
    message,
  });
}

async function runDiscovery(
  ctx: ActionCtx,
  args: { month: string; region: string; token: string },
  maxDurationMs: number,
): Promise<DiscoveryRunOutcome> {
  let progress = await ctx.runQuery(internal.calendarRefresh.progress, args);
  if (!progress) return 'done';
  const startedAt = Date.now();
  const mediaType = args.region === 'tv' ? ('tv' as const) : ('movie' as const);
  const feeds = args.region === 'tv' ? 1 : 2;
  const knownTotalPages = new Map<number, number>();
  const prefetchedPages = new Map<string, DiscoveryPage>();
  const sessionSeenIds = new Set<number>();
  const singleRequest = createRequestEffect(ctx, 1);

  const maxPrefetchedTotalForFeed = (feed: number, minPage: number) => {
    let maxTotal = 0;
    for (const [key, value] of prefetchedPages) {
      const [f, p] = key.split(':').map(Number);
      if (f === feed && p! >= minPage) {
        maxTotal = Math.max(maxTotal, value.total_pages, value.results.length > 0 ? p! : 0);
      }
    }
    return maxTotal;
  };

  const fetchPageWith = (
    request: ReturnType<typeof createRequestEffect>,
    feed: number,
    pageNumber: number,
  ) =>
    request(`${discoveryPath(args.month, args.region, feed)}&page=${pageNumber}`).pipe(
      Effect.flatMap((payload) =>
        Schema.decodeUnknownEffect(discoveryPage)(payload).pipe(
          Effect.mapError(() => new Error('Invalid release discovery response')),
        ),
      ),
      Effect.flatMap((decoded) =>
        decoded.total_pages > 500
          ? Effect.fail(new Error('Release discovery needs a narrower date range'))
          : Effect.succeed(decoded),
      ),
    );

  // Fast dual-feed start for movies: overlap feed 0 and feed 1 page 1 (and remaining pages
  // when both feeds fit within one checkpoint and later pages do not expand total_pages).
  if (feeds === 2 && progress.feed === 0 && progress.page === 1) {
    const initRequest = createRequestEffect(ctx, 2);
    const [feed0First, feed1First] = await runActionEffect(
      Effect.all(
        [
          providerOutcome(fetchPageWith(initRequest, 0, 1)),
          providerOutcome(fetchPageWith(initRequest, 1, 1)),
        ],
        { concurrency: 2 },
      ),
    );
    if (!feed0First.ok) {
      await recordDiscoveryFailure(ctx, args, { feed: 0, page: 1 }, feed0First.error);
      return isRateLimitedError(feed0First.error) ? 'rate_limited' : 'failed';
    }
    knownTotalPages.set(0, feed0First.value.total_pages);
    prefetchedPages.set('0:1', feed0First.value);
    if (feed1First.ok) {
      knownTotalPages.set(1, feed1First.value.total_pages);
      prefetchedPages.set('1:1', feed1First.value);
      const f0Total = feed0First.value.total_pages;
      const f1Total = feed1First.value.total_pages;
      const f0Rest =
        f0Total > 1
          ? Array.from({ length: f0Total - 1 }, (_, i) => ({ feed: 0, page: i + 2 }))
          : [];
      const f1Rest =
        f1Total > 1
          ? Array.from({ length: f1Total - 1 }, (_, i) => ({ feed: 1, page: i + 2 }))
          : [];
      const combinedRest = [...f0Rest, ...f1Rest];
      if (
        combinedRest.length <= DISCOVERY_BATCH_PAGES * 2 &&
        (f0Total + f1Total) * 20 <= MAX_CHECKPOINT_CANDIDATES
      ) {
        const restRequest =
          combinedRest.length > 0
            ? createRequestEffect(ctx, Math.min(30, combinedRest.length))
            : singleRequest;
        const restOutcomes = combinedRest.length
          ? await runActionEffect(
              Effect.forEach(
                combinedRest,
                ({ feed, page }) => providerOutcome(fetchPageWith(restRequest, feed, page)),
                { concurrency: DISCOVERY_CONCURRENCY },
              ),
            )
          : [];
        const allOk = restOutcomes.every((outcome) => outcome.ok);
        let expandedTotal = false;
        if (allOk) {
          const f0Pages = [
            feed0First.value,
            ...restOutcomes
              .slice(0, f0Rest.length)
              .map((o) => (o as { ok: true; value: DiscoveryPage }).value),
          ];
          const f1Pages = [
            feed1First.value,
            ...restOutcomes
              .slice(f0Rest.length)
              .map((o) => (o as { ok: true; value: DiscoveryPage }).value),
          ];
          const f0MaxTotal = Math.max(...f0Pages.map((p) => p.total_pages));
          const f1MaxTotal = Math.max(...f1Pages.map((p) => p.total_pages));
          const f0Covered = Math.max(1, f0Total);
          const f1Covered = Math.max(1, f1Total);
          if (f0MaxTotal > f0Covered || f1MaxTotal > f1Covered) {
            expandedTotal = true;
          } else {
            const seenIds = new Set<number>();
            const candidates: { mediaType: 'tv' | 'movie'; tmdbId: number }[] = [];
            for (const decoded of [...f0Pages, ...f1Pages]) {
              for (const entry of decoded.results) {
                if (!seenIds.has(entry.id)) {
                  seenIds.add(entry.id);
                  candidates.push({ mediaType, tmdbId: entry.id });
                }
              }
            }
            if (candidates.length <= MAX_CHECKPOINT_CANDIDATES) {
              const publishOutcome = await runActionEffect(
                providerOutcome(
                  attempt(() =>
                    ctx.runMutation(internal.calendarRefresh.checkpoint, {
                      ...args,
                      feed: 0,
                      endFeed: 1,
                      page: 1,
                      endPage: f1Covered,
                      totalPages: Math.max(f1MaxTotal, f1Covered),
                      candidates,
                      scheduleNext: false,
                    }),
                  ),
                ),
              );
              if (!publishOutcome.ok) {
                await recordDiscoveryFailure(ctx, args, { feed: 0, page: 1 }, publishOutcome.error);
                return 'failed';
              }
              return 'done';
            }
          }
          if (expandedTotal) {
            knownTotalPages.set(0, Math.max(f0Total, f0MaxTotal));
            knownTotalPages.set(1, Math.max(f1Total, f1MaxTotal));
          }
        }
        // Cache any pages that succeeded so the sequential feed loop reuses them.
        for (let i = 0; i < combinedRest.length; i += 1) {
          const outcome = restOutcomes[i]!;
          if (outcome.ok) {
            const { feed, page } = combinedRest[i]!;
            prefetchedPages.set(`${feed}:${page}`, outcome.value);
          }
        }
      }
    }
  }

  while (progress) {
    const current = progress;
    const knownTotal = knownTotalPages.get(current.feed);
    const cachedFirst = prefetchedPages.get(`${current.feed}:${current.page}`);
    if (cachedFirst) prefetchedPages.delete(`${current.feed}:${current.page}`);

    let pagesToFetch: number[];
    let firstOutcome:
      { ok: true; value: DiscoveryPage } | { ok: false; error: unknown } | undefined;

    if (cachedFirst) {
      firstOutcome = { ok: true, value: cachedFirst };
      const prefetchedMax = maxPrefetchedTotalForFeed(current.feed, current.page + 1);
      const totalPages = Math.max(
        cachedFirst.total_pages,
        prefetchedMax,
        prefetchedMax > 0 ? (knownTotal ?? 0) : 0,
      );
      knownTotalPages.set(current.feed, totalPages);
      const batchEnd = Math.min(totalPages, current.page + DISCOVERY_BATCH_PAGES - 1);
      pagesToFetch =
        batchEnd > current.page
          ? Array.from({ length: batchEnd - current.page }, (_, i) => current.page + 1 + i)
          : [];
    } else if (knownTotal === undefined) {
      firstOutcome = await runActionEffect(
        providerOutcome(fetchPageWith(singleRequest, current.feed, current.page)),
      );
      if (!firstOutcome.ok) {
        await recordDiscoveryFailure(ctx, args, current, firstOutcome.error);
        return isRateLimitedError(firstOutcome.error) ? 'rate_limited' : 'failed';
      }
      knownTotalPages.set(current.feed, firstOutcome.value.total_pages);
      const totalPages = firstOutcome.value.total_pages;
      const batchEnd = Math.min(totalPages, current.page + DISCOVERY_BATCH_PAGES - 1);
      pagesToFetch =
        batchEnd > current.page
          ? Array.from({ length: batchEnd - current.page }, (_, i) => current.page + 1 + i)
          : [];
    } else {
      const batchEnd = Math.min(knownTotal, current.page + DISCOVERY_BATCH_PAGES - 1);
      pagesToFetch =
        batchEnd >= current.page
          ? Array.from({ length: batchEnd - current.page + 1 }, (_, i) => current.page + i)
          : [current.page];
    }

    const uncachedPages = pagesToFetch.filter(
      (pageNumber) => !prefetchedPages.has(`${current.feed}:${pageNumber}`),
    );
    const batchRequest =
      uncachedPages.length > 0
        ? createRequestEffect(ctx, Math.min(DISCOVERY_BATCH_PAGES, uncachedPages.length))
        : singleRequest;

    const restOutcomes = pagesToFetch.length
      ? await runActionEffect(
          Effect.forEach(
            pagesToFetch,
            (pageNumber) => {
              const hit = prefetchedPages.get(`${current.feed}:${pageNumber}`);
              if (hit) {
                prefetchedPages.delete(`${current.feed}:${pageNumber}`);
                return Effect.succeed({ ok: true as const, value: hit });
              }
              return providerOutcome(fetchPageWith(batchRequest, current.feed, pageNumber));
            },
            { concurrency: DISCOVERY_CONCURRENCY },
          ),
        )
      : [];

    let totalPages = knownTotalPages.get(current.feed) ?? 0;
    // Compute required coverage across every successful concurrent response (including
    // tail responses past a failed page and remaining prefetched pages) before walking
    // the contiguous checkpoint prefix.
    let maxObservedTotalPages = maxPrefetchedTotalForFeed(current.feed, current.page + 1);
    if (firstOutcome?.ok) {
      maxObservedTotalPages = Math.max(maxObservedTotalPages, firstOutcome.value.total_pages);
    }
    for (let index = 0; index < restOutcomes.length; index += 1) {
      const outcome = restOutcomes[index]!;
      if (outcome.ok) {
        const pageNumber = pagesToFetch[index]!;
        maxObservedTotalPages = Math.max(
          maxObservedTotalPages,
          outcome.value.total_pages,
          outcome.value.results.length > 0 ? pageNumber : 0,
        );
      }
    }
    let endPage = current.page - 1;
    const batchSeenIds = new Set<number>();
    const candidates: { mediaType: 'tv' | 'movie'; tmdbId: number }[] = [];
    let failedPage: number | undefined;
    let failedError: unknown;

    const appendPage = (pageNumber: number, decoded: DiscoveryPage): boolean => {
      let newCount = 0;
      for (const entry of decoded.results) {
        if (!sessionSeenIds.has(entry.id) && !batchSeenIds.has(entry.id)) newCount += 1;
      }
      if (candidates.length > 0 && candidates.length + newCount > MAX_CHECKPOINT_CANDIDATES) {
        return false;
      }
      for (const entry of decoded.results) {
        if (!sessionSeenIds.has(entry.id) && !batchSeenIds.has(entry.id)) {
          batchSeenIds.add(entry.id);
          candidates.push({ mediaType, tmdbId: entry.id });
        }
      }
      totalPages = decoded.total_pages;
      if (decoded.total_pages > maxObservedTotalPages) {
        maxObservedTotalPages = decoded.total_pages;
      }
      endPage = pageNumber;
      return true;
    };

    if (firstOutcome?.ok) {
      appendPage(current.page, firstOutcome.value);
    }

    for (let index = 0; index < restOutcomes.length; index += 1) {
      const pageNumber = pagesToFetch[index]!;
      const outcome = restOutcomes[index]!;
      if (!outcome.ok) {
        failedPage = pageNumber;
        failedError = outcome.error;
        break;
      }
      if (!appendPage(pageNumber, outcome.value)) {
        for (let rest = index; rest < restOutcomes.length; rest += 1) {
          const extra = restOutcomes[rest]!;
          if (extra.ok) {
            prefetchedPages.set(`${current.feed}:${pagesToFetch[rest]!}`, extra.value);
          }
        }
        break;
      }
    }

    if (endPage < current.page) {
      await recordDiscoveryFailure(
        ctx,
        args,
        { feed: current.feed, page: failedPage ?? current.page },
        failedError,
      );
      return isRateLimitedError(failedError) ? 'rate_limited' : 'failed';
    }

    // Preserve confirmed shrinking totals on a single resumed page with no later
    // successful responses, while retaining the maximum coverage observed across
    // all concurrent/prefetched responses.
    const effectiveTotalPages =
      endPage > current.page
        ? Math.max(maxObservedTotalPages, endPage)
        : Math.max(totalPages, maxObservedTotalPages);
    knownTotalPages.set(current.feed, effectiveTotalPages);
    const next = advanceDiscovery(current.feed, endPage, effectiveTotalPages, feeds);
    const failureMatchesNextCursor =
      failedPage !== undefined &&
      next.state === 'next' &&
      next.feed === current.feed &&
      next.page === failedPage;
    const shouldYield =
      !failureMatchesNextCursor && next.state === 'next' && Date.now() - startedAt >= maxDurationMs;

    const checkpointOutcome = await runActionEffect(
      providerOutcome(
        attempt(() =>
          ctx.runMutation(internal.calendarRefresh.checkpoint, {
            ...args,
            feed: current.feed,
            page: current.page,
            endPage,
            totalPages: effectiveTotalPages,
            candidates,
            scheduleNext: shouldYield,
          }),
        ),
      ),
    );
    if (!checkpointOutcome.ok) {
      await recordDiscoveryFailure(ctx, args, current, checkpointOutcome.error);
      return 'failed';
    }
    for (const id of batchSeenIds) sessionSeenIds.add(id);
    const hasMore = checkpointOutcome.value;

    if (failureMatchesNextCursor && failedPage !== undefined) {
      await recordDiscoveryFailure(
        ctx,
        args,
        { feed: current.feed, page: failedPage },
        failedError,
      );
      return isRateLimitedError(failedError) ? 'rate_limited' : 'failed';
    }

    if (!hasMore) return 'done';
    if (shouldYield) return 'yielded';
    progress = next.state === 'next' ? { feed: next.feed, page: next.page } : null;
  }
  return 'done';
}

export const continueDiscovery = internalAction({
  args: { month: v.string(), region: v.string(), token: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    await runDiscovery(ctx, args, BACKGROUND_DISCOVERY_BUDGET_MS);
    return null;
  },
});

export async function ensureMonth(
  ctx: ActionCtx,
  month: string,
  region: string,
  mediaType: 'tv' | 'movie',
) {
  const args = { month, region: catalogRegion(region, mediaType) };
  const current = await ctx.runQuery(internal.calendarCatalog.metadata, args);
  if (current && current.refreshedAt > Date.now() - CALENDAR_TTL_MS) return;
  if (current?.error && (current.retryAt ?? 0) > Date.now()) {
    if (current.version) return;
    throw new Error(current.error);
  }
  const token = crypto.randomUUID();
  const claimed = await ctx.runMutation(internal.calendarCatalog.claim, {
    ...args,
    token,
    schedule: false,
  });
  if (claimed) {
    const outcome = await runDiscovery(ctx, { ...args, token }, INLINE_DISCOVERY_BUDGET_MS);
    if (outcome === 'rate_limited') {
      throw new ConvexError({ code: 'provider_global_limiter', retryable: true });
    }
  }
  const saved = await ctx.runQuery(internal.calendarCatalog.metadata, args);
  if (saved && saved.refreshedAt > Date.now() - CALENDAR_TTL_MS) return;
  if (saved?.error && (saved.retryAt ?? 0) > Date.now()) {
    if (saved.version) return;
    throw new Error(saved.error);
  }
  throw new ConvexError({ code: 'calendar_refresh_pending', retryable: true });
}

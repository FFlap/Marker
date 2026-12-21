import * as DateTime from 'effect/DateTime';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

export type CalendarEvent = {
  id: string;
  date: string;
  kind: 'movie' | 'episode';
  title: string;
  season?: number;
  episode?: number;
  episodeName?: string;
};

export type CalendarCursor = {
  month: string;
  offset: number;
  version: string;
  mediaType?: 'movie' | 'tv';
  releaseOffset?: number;
  releaseVersion?: string;
  resolvedMedia?: 'movie' | 'tv';
  skipRefresh?: boolean;
};

export type CalendarResult = {
  events: CalendarEvent[];
  failedTitles: { count: number; names: string[] };
  truncated?: boolean;
  nextCursor?: CalendarCursor | null;
  retryAfterMs?: number;
  refreshPending?: boolean;
  needsRefresh?: boolean;
};

export const CALENDAR_TTL_MS = 6 * 60 * 60 * 1000;

export type CalendarWindow = {
  startDate: string;
  endDate: string;
  region: string;
  timeZoneOffsetMinutes?: number;
  cachedOnly?: boolean;
};

export type CachedMonthResult = {
  events: CalendarEvent[];
  region: string;
  complete: boolean;
  oldestRefreshedAt: number | null;
};

export type CalendarCachedFetch = (
  args: Omit<CalendarWindow, 'cachedOnly'>,
  options?: { signal?: AbortSignal },
) => Promise<CachedMonthResult>;

export type CalendarFetch = (
  args: CalendarWindow & { cursor?: CalendarCursor },
  options?: { signal?: AbortSignal },
) => Promise<CalendarResult>;

export class CalendarRequestError extends Schema.TaggedError<CalendarRequestError>()(
  'CalendarRequestError',
  { cause: Schema.Defect() },
) {
  get message() {
    return this.cause instanceof Error ? this.cause.message : 'Calendar could not be loaded';
  }
}

export class CalendarRefreshTimeout extends Schema.TaggedError<CalendarRefreshTimeout>()(
  'CalendarRefreshTimeout',
  {},
) {
  readonly message = 'Release dates are still updating. Please retry.';
}

export class CalendarPaginationError extends Schema.TaggedError<CalendarPaginationError>()(
  'CalendarPaginationError',
  { message: Schema.String },
) {}

export const currentCalendarMonth = () => {
  const now = DateTime.setZone(DateTime.nowUnsafe(), DateTime.zoneMakeLocal());
  return DateTime.formatIsoDate(now).slice(0, 7);
};

type CalendarTraversal =
  | {
      state: 'fetching';
      cursor?: CalendarCursor;
      retries: number;
      pendingPolls: number;
      refreshWaitMs: number;
    }
  | {
      state: 'waiting';
      cursor?: CalendarCursor;
      retries: number;
      pendingPolls: number;
      refreshWaitMs: number;
      delayMs: number;
    }
  | { state: 'complete' };

export const loadCalendarPagesEffect = Effect.fn('calendar.loadPages')(function* (
  fetch: CalendarFetch,
  args: CalendarWindow,
  onProgress: (result: CalendarResult) => void,
) {
  const events = new Map<string, CalendarEvent>();
  const names = new Set<string>();
  let count = 0;
  let needsRefresh = false;
  let traversal: CalendarTraversal = {
    state: 'fetching',
    retries: 0,
    pendingPolls: 0,
    refreshWaitMs: 0,
  };
  const readTraversal = (): CalendarTraversal => traversal;
  let result: CalendarResult = {
    events: [],
    failedTitles: { count, names: [] },
  };
  while (true) {
    const current = readTraversal();
    if (current.state === 'complete') return result;
    if (current.state === 'waiting') yield* Effect.sleep(current.delayMs);
    const cursor = current.cursor;
    const page = yield* Effect.tryPromise({
      try: (signal) => fetch({ ...args, ...(cursor && { cursor }) }, { signal }),
      catch: (cause) => new CalendarRequestError({ cause }),
    });
    if (page.refreshPending) {
      // Discovery can span several provider windows; preserve any already-resolved healthy-media
      // progress via the continuation cursor while polling only the pending catalog.
      let nextPendingCursor = cursor;
      const pendingNext = page.nextCursor ?? undefined;
      if (pendingNext && JSON.stringify(pendingNext) !== JSON.stringify(cursor)) {
        for (const event of page.events) events.set(event.id, event);
        count += page.failedTitles.count;
        for (const name of page.failedTitles.names) if (names.size < 5) names.add(name);
        nextPendingCursor = pendingNext;
      }
      if (events.size > 0 || page.events.length > 0) {
        const merged = new Map(events);
        for (const event of page.events) merged.set(event.id, event);
        onProgress({
          events: [...merged.values()].sort(
            (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title),
          ),
          failedTitles: { count, names: [...names].slice(0, 5) },
          truncated: false,
          needsRefresh: true,
        });
      }
      const baseDelay = Math.min(Math.max(page.retryAfterMs ?? 1_000, 250), 60_000);
      const delay =
        baseDelay < 1_000
          ? Math.min(2_000, baseDelay * 2 ** Math.min(current.pendingPolls, 3))
          : baseDelay;
      if (current.refreshWaitMs + delay > 5 * 60_000) return yield* new CalendarRefreshTimeout();
      traversal = {
        ...current,
        cursor: nextPendingCursor,
        state: 'waiting',
        pendingPolls: current.pendingPolls + 1,
        refreshWaitMs: current.refreshWaitMs + delay,
        delayMs: delay,
      };
      continue;
    }
    const merged = new Map(events);
    for (const event of page.events) merged.set(event.id, event);
    result = {
      events: [...merged.values()].sort(
        (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title),
      ),
      failedTitles: {
        count: count + page.failedTitles.count,
        names: [...new Set([...names, ...page.failedTitles.names])].slice(0, 5),
      },
      truncated: false,
      ...((needsRefresh || page.needsRefresh) && { needsRefresh: true }),
    };
    onProgress(result);
    if (page.retryAfterMs && current.retries < 2) {
      const delay = Math.min(page.retryAfterMs, 60_000);
      traversal = { ...current, state: 'waiting', retries: current.retries + 1, delayMs: delay };
      continue;
    }
    if (page.truncated && !page.nextCursor)
      return yield* new CalendarPaginationError({
        message: 'The calendar backend must be updated to load the full library',
      });
    needsRefresh ||= page.needsRefresh === true;
    for (const event of page.events) events.set(event.id, event);
    count += page.failedTitles.count;
    for (const name of page.failedTitles.names) if (names.size < 5) names.add(name);
    const next = page.nextCursor ?? undefined;
    if (next && JSON.stringify(next) === JSON.stringify(cursor))
      return yield* new CalendarPaginationError({ message: 'Calendar pagination did not advance' });
    traversal = next
      ? {
          state: 'fetching',
          cursor: next,
          retries: 0,
          pendingPolls: 0,
          refreshWaitMs: current.refreshWaitMs,
        }
      : { state: 'complete' };
  }
});

/** Promise boundary for React/Convex callers. Polling and requests share cancellation. */
export const loadCalendarPages = (
  fetch: CalendarFetch,
  args: CalendarWindow,
  onProgress: (result: CalendarResult) => void,
  options?: { signal?: AbortSignal },
): Promise<CalendarResult> =>
  Effect.runPromise(loadCalendarPagesEffect(fetch, args, onProgress), options);

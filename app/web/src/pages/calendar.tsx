import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { ChevronLeft, ChevronRight, Film, Tv2 } from "lucide-react";
import { useAction, useQuery } from "convex/react";
import { api } from "@marker/shared/api";
import {
  currentCalendarMonth,
  type CalendarEvent,
} from "@marker/shared/calendar";
import { CalendarCache } from "@marker/shared/calendarCache";
import { Page, PageHeader } from "@/components/page";
import { IconButton, TextAction } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/content";
import { localDateKey as dateKey } from "@/hooks/use-local-today";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const CHIP_HEIGHT = 20;

/**
 * One day of the month. Wider screens list release titles beside a dot (as many as fit,
 * then "+n more"); phones show just a dot per release.
 */
function CalendarDay({
  day,
  events,
  inMonth,
  today,
  selected,
  disabled,
  onSelect,
}: {
  day: Date;
  events: CalendarEvent[] | undefined;
  inMonth: boolean;
  today: boolean;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const [height, setHeight] = useState(0);
  const observe = useCallback((element: HTMLButtonElement | null) => {
    if (!element) return undefined;
    const update = () => {
      const next = element.getBoundingClientRect().height;
      setHeight((current) => (Math.abs(current - next) > 0.5 ? next : current));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const list = inMonth ? (events ?? []) : [];
  // The cell's padding, its number and the gap under it take 48px; a release line is CHIP_HEIGHT.
  const capacity = Math.max(1, Math.floor((height - 48) / CHIP_HEIGHT));
  const overflow = list.length > capacity;
  const shown = overflow ? Math.max(0, capacity - 1) : list.length;
  // With room for two lines each, titles wrap rather than cut off after a few letters.
  const wrap = list.length * 2 <= capacity;

  return (
    <button
      ref={observe}
      type="button"
      aria-pressed={selected}
      aria-current={today ? "date" : undefined}
      aria-label={
        events === undefined || !inMonth
          ? day.toLocaleDateString()
          : `${day.toLocaleDateString()}, ${list.length} release${list.length === 1 ? "" : "s"}`
      }
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "group flex min-h-[56px] min-w-0 flex-col items-stretch gap-1 overflow-hidden border-t border-line px-1 pb-1 pt-2.5 text-left transition-colors duration-fast sm:min-h-[108px] sm:px-2.5 sm:py-2 sm:[&:not(:nth-child(7n))]:border-r",
        // Phones mark the chosen day on its number; a filled square reads heavy without columns.
        // Today already wears its white circle, so choosing it adds no fill.
        selected && !today ? "sm:bg-surface" : "hover:bg-surface/60",
        disabled && "cursor-default hover:bg-transparent",
      )}
    >
      <span
        className={cn(
          "grid size-6 shrink-0 place-items-center self-center rounded-full text-caption font-semibold tabular-nums sm:size-7 sm:text-meta",
          today
            ? "bg-fg text-bg"
            : inMonth
              ? "text-fg"
              : disabled
                ? "text-fg-faint"
                : "text-fg-muted",
          selected && !today && "max-sm:bg-elevated",
        )}
      >
        {day.getDate()}
      </span>
      {list.length > 0 && (
        <>
          <span
            aria-hidden="true"
            className="flex flex-wrap justify-center gap-[3px] sm:hidden"
          >
            {list.slice(0, 3).map((event) => (
              <span key={event.id} className="size-[5px] rounded-full bg-fg" />
            ))}
          </span>
          <span aria-hidden="true" className="hidden min-w-0 gap-0.5 sm:grid">
            {list.slice(0, shown).map((event) => (
              // A dot and the title, like the phone's dots: light enough for a busy month.
              <span
                key={event.id}
                className="flex min-w-0 items-start gap-1.5 text-meta font-medium text-fg"
              >
                <span className="mt-[6.5px] size-[5px] shrink-0 rounded-full bg-fg" />
                <span
                  className={cn(
                    "min-w-0",
                    wrap ? "line-clamp-2 break-words" : "truncate",
                  )}
                >
                  {event.title}
                </span>
              </span>
            ))}
            {overflow && (
              <span className="truncate text-meta text-fg-muted">
                +{list.length - shown} more
              </span>
            )}
          </span>
        </>
      )}
    </button>
  );
}

const monthStart = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), 1);
const addDays = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

function regionFromLocale() {
  try {
    const region = new Intl.Locale(navigator.language).maximize().region;
    return region && /^[A-Z]{2}$/u.test(region) ? region : "US";
  } catch {
    return "US";
  }
}

export function CalendarPage() {
  const upcoming = useAction(api.calendar.upcoming);
  const fetchUpcoming = useCallback(
    (args: Parameters<typeof upcoming>[0]) => upcoming(args),
    [upcoming],
  );
  const libraryRevision = useQuery(api.calendarLibrary.revision);
  const [cache] = useState(() => new CalendarCache());
  useEffect(() => () => cache.dispose(), [cache]);
  const [month, setMonth] = useState(() => monthStart(new Date(Date.now())));
  const [today, setToday] = useState(() => dateKey(new Date(Date.now())));
  const [selectedDate, setSelectedDate] = useState(() =>
    dateKey(new Date(Date.now())),
  );
  const visibleMonth =
    dateKey(month).slice(0, 7) < today.slice(0, 7)
      ? new Date(`${today.slice(0, 7)}-01T00:00:00`)
      : month;
  const visibleDate =
    selectedDate.slice(0, 7) < today.slice(0, 7) ? today : selectedDate;
  const start = monthStart(visibleMonth);
  const monthKey = dateKey(start).slice(0, 7);
  const region = regionFromLocale();
  const subscribe = useCallback(
    (listener: () => void) => cache.subscribe(monthKey, region, listener),
    [cache, monthKey, region],
  );
  const getSnapshot = useCallback(
    () => cache.get(monthKey, region),
    [cache, monthKey, region],
  );
  const { result, loading, error } = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getSnapshot,
  );
  const events = result?.events;
  const partialFailure = result?.failedTitles.count
    ? `Some titles could not be loaded${result.failedTitles.names.length ? `: ${result.failedTitles.names.join(", ")}` : "."}`
    : "";
  const gridStart = addDays(start, -start.getDay());
  const days = Array.from({ length: 42 }, (_, index) =>
    addDays(gridStart, index),
  );

  useEffect(() => {
    if (libraryRevision === undefined) return () => undefined;
    cache.setLibraryRevision(libraryRevision);
    const load = () => {
      setToday(dateKey(new Date(Date.now())));
      void cache.load(monthKey, region, fetchUpcoming);
    };
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [cache, monthKey, region, fetchUpcoming, libraryRevision]);

  const changeMonth = (next: Date) => {
    const nextMonth = monthStart(next);
    if (dateKey(nextMonth).slice(0, 7) < currentCalendarMonth()) return;
    setMonth(nextMonth);
    setSelectedDate(dateKey(nextMonth));
  };

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const event of events ?? []) {
      const dayEvents = map.get(event.date);
      if (dayEvents) dayEvents.push(event);
      else map.set(event.date, [event]);
    }
    return map;
  }, [events]);
  const selectedEvents = byDate.get(visibleDate) ?? [];

  const canGoBack = monthKey > currentCalendarMonth();
  // "Nothing" is only said after a complete answer: not while the request failed or some
  // titles couldn't be checked.
  const complete = !loading && !error && !partialFailure;
  const quietMonth = complete && events !== undefined && events.length === 0;
  const weeks = Math.ceil(
    (start.getDay() +
      new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate()) /
      7,
  );
  const shownDays = days.slice(0, weeks * 7);
  const retry = () => void cache.load(monthKey, region, fetchUpcoming, true);

  return (
    <>
      <PageHeader title="Calendar" back="phone" />
      <Page width="wide">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start lg:gap-10">
          <section aria-labelledby="calendar-month">
            <div className="flex min-h-[56px] items-center gap-3">
              <div className="grid min-w-0 flex-1 gap-0.5">
                <h2
                  id="calendar-month"
                  aria-live="polite"
                  className="text-section-title text-fg"
                >
                  {visibleMonth.toLocaleDateString(undefined, {
                    month: "long",
                    year: "numeric",
                  })}
                </h2>
                <p aria-live="polite" className="text-caption text-fg-muted">
                  {loading
                    ? result?.needsRefresh && result.events.length > 0
                      ? "Updating release dates…"
                      : "Loading releases…"
                    : quietMonth
                      ? "No releases from your library"
                      : ""}
                </p>
              </div>
              {/* Both arrows sit together on the right. On the earliest month the back arrow is
                  hidden, as in the app, and its place is kept so "next" doesn't move. */}
              <div className="-mr-2.5 flex shrink-0 gap-1">
                <IconButton
                  aria-label="Previous month"
                  disabled={!canGoBack}
                  className={cn(!canGoBack && "invisible")}
                  onClick={() =>
                    changeMonth(
                      new Date(
                        visibleMonth.getFullYear(),
                        visibleMonth.getMonth() - 1,
                        1,
                      ),
                    )
                  }
                >
                  <ChevronLeft strokeWidth={2} />
                </IconButton>
                <IconButton
                  aria-label="Next month"
                  onClick={() =>
                    changeMonth(
                      new Date(
                        visibleMonth.getFullYear(),
                        visibleMonth.getMonth() + 1,
                        1,
                      ),
                    )
                  }
                >
                  <ChevronRight strokeWidth={2} />
                </IconButton>
              </div>
            </div>
            <div aria-hidden="true" className="mt-2 grid grid-cols-7 pb-2">
              {WEEKDAYS.map((day) => (
                <span
                  key={day}
                  className="text-center text-nav-label font-semibold text-fg-secondary sm:text-caption"
                >
                  {/* Two letters on phones, so Tuesday and Thursday don't both read "T". */}
                  <span className="sm:hidden">{day.slice(0, 2)}</span>
                  <span className="max-sm:hidden">{day}</span>
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 border-b border-line">
              {shownDays.map((day) => {
                const key = dateKey(day);
                const inMonth = day.getMonth() === visibleMonth.getMonth();
                return (
                  <CalendarDay
                    key={key}
                    day={day}
                    events={
                      events === undefined ? undefined : (byDate.get(key) ?? [])
                    }
                    inMonth={inMonth}
                    today={key === today}
                    selected={visibleDate === key}
                    disabled={key.slice(0, 7) < currentCalendarMonth()}
                    onSelect={() => {
                      if (!inMonth) changeMonth(day);
                      setSelectedDate(key);
                    }}
                  />
                );
              })}
            </div>
            {!loading && (error || partialFailure) && (
              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
                <output className="text-meta text-fg-secondary">
                  {error ? "Couldn’t refresh release dates." : partialFailure}
                </output>
                <TextAction
                  aria-label={
                    error
                      ? "Retry release dates"
                      : "Retry missing release dates"
                  }
                  onClick={retry}
                >
                  Try again
                </TextAction>
              </div>
            )}
          </section>
          <aside
            aria-labelledby="calendar-day"
            // Pinned at the header's edge, so it starts level with the month: any lower and the
            // sticky offset would push it down before the page even scrolls.
            className="lg:sticky lg:top-header-md"
          >
            {/* Beside the grid, the day sits in the month heading's row, on one line with it. */}
            <h2
              id="calendar-day"
              className="text-section-title text-fg lg:flex lg:min-h-[56px] lg:items-center"
            >
              {new Date(`${visibleDate}T00:00:00`).toLocaleDateString(
                undefined,
                {
                  weekday: "long",
                  month: "long",
                  day: "numeric",
                },
              )}
            </h2>
            {!selectedEvents.length && loading ? (
              <div aria-hidden="true" className="mt-3 grid gap-1">
                {[0, 1, 2].map((key) => (
                  <div key={key} className="flex min-h-16 items-center gap-3">
                    <Skeleton className="size-5 rounded-full" />
                    <div className="grid flex-1 gap-2">
                      <Skeleton className="h-3.5 w-3/5 rounded-full" />
                      <Skeleton className="h-3 w-1/3 rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : selectedEvents.length ? (
              <ul className="mt-3 grid gap-1">
                {selectedEvents.map((event) => {
                  const Icon = event.kind === "movie" ? Film : Tv2;
                  return (
                    <li
                      key={event.id}
                      className="flex min-h-16 items-start gap-3 py-2"
                    >
                      <Icon
                        className="mt-0.5 size-[18px] shrink-0 text-fg-muted"
                        strokeWidth={1.8}
                      />
                      <span className="grid min-w-0 gap-0.5">
                        <span className="text-row-title text-fg">
                          {event.title}
                        </span>
                        {event.episodeName && (
                          <span className="text-body text-fg-secondary">
                            {event.episodeName}
                          </span>
                        )}
                        <span className="text-meta text-fg-muted">
                          {event.kind === "episode"
                            ? `Season ${event.season} · Episode ${event.episode}`
                            : "Movie release"}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : complete ? (
              <p className="mt-3 text-body text-fg-muted">No releases</p>
            ) : null}
          </aside>
        </div>
      </Page>
    </>
  );
}

import { useMemo, useRef, useState, type ReactNode } from "react";
import type { FunctionReturnType } from "convex/server";
import { TrendingDown, TrendingUp } from "lucide-react";
import type { api } from "@marker/shared/api";
import {
  formatActivityDate,
  summarizeWatchActivity,
  type WatchActivityDay,
} from "@marker/shared/watchActivityStats";
import {
  ProfileFavorites,
  type Favorite,
} from "@/components/profile-favorites";
import { WatchHeatmap } from "@/components/watch-heatmap";
import { SectionHeading, StatTile, TagList } from "@/components/ui/content";
import { Segmented } from "@/components/ui/controls";
import { useLocalToday } from "@/hooks/use-local-today";
import {
  analyzeActivity,
  analyzeLibrary,
  STATS_PERIODS,
  type ActivityBucket,
  type StatsPeriod,
} from "@/lib/profile-analytics";
import { cn } from "@/lib/utils";

type ProfileStatsValue = {
  totalWatchMinutes: number;
  episodesWatched: number;
  moviesWatched: number;
  showsWatched: number;
  totalItems: number;
  avgRating: number;
  favorites: Favorite[];
  topTags: { tag: string; count: number }[];
  watchActivity: WatchActivityDay[];
};
type LibraryItem = FunctionReturnType<
  typeof api.library.items.listItems
>[number];

const CHART_HEIGHT = 148;
const periodWord: Record<StatsPeriod, string> = {
  week: "last 7 days",
  month: "last 30 days",
  year: "last 12 months",
};
const previousWord: Record<Exclude<StatsPeriod, "year">, string> = {
  week: "previous 7 days",
  month: "previous 30 days",
};
/** Year compares the same number of days just before, which can start mid-month: name it. */
const previousLabel = (
  period: StatsPeriod,
  range: { start: string; end: string },
) =>
  period === "year"
    ? `${formatActivityDate(range.start)} – ${formatActivityDate(range.end)}`
    : previousWord[period];

const plural = (count: number, word: string) =>
  `${count.toLocaleString()} ${word}${count === 1 ? "" : "s"}`;

/** "45m", "5h 12m" or "4d 5h". */
function formatWatchTime(value: number) {
  // Whole minutes first, so 119.75 reads "2h", not "1h 60m".
  const minutes = Math.round(value);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  if (days) return hours ? `${days}d ${hours}h` : `${days}d`;
  if (hours) return rest ? `${hours}h ${rest}m` : `${hours}h`;
  return `${rest}m`;
}

/** "Today", "Nov 3" this year, or the full date. */
function shortDate(date: string, today: string) {
  if (date === today) return "Today";
  const full = formatActivityDate(date);
  return date.slice(0, 4) === today.slice(0, 4)
    ? full.replace(/, \d{4}$/, "")
    : full;
}

const oneDecimal = (value: number) => value.toFixed(1).replace(/\.0$/, "");

/** A filled card: the stats page's only container. */
function Card({
  title,
  children,
  className,
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "grid min-w-0 content-start gap-5 rounded-lg bg-surface p-5 sm:p-6",
        className,
      )}
    >
      {title ? <h3 className="text-row-title text-fg">{title}</h3> : null}
      {children}
    </section>
  );
}

/**
 * Episodes per day or month. The peak is white and labelled with its count and date;
 * hovering a bar reads that one instead, and clicking keeps it.
 */
function ActivityChart({
  buckets,
  periodKey,
  summary,
}: {
  buckets: ActivityBucket[];
  periodKey: string;
  summary: string;
}) {
  const max = Math.max(0, ...buckets.map((bucket) => bucket.episodes));
  let peakIndex = -1;
  buckets.forEach((bucket, index) => {
    if (max && bucket.episodes === max) peakIndex = index;
  });
  // Held by the bucket's date, so when the window moves on (a new day) the same date stays
  // picked, and a date that has left the window is no longer picked.
  type Pick = { period: string; key: string };
  const [selection, setSelection] = useState<Pick>();
  const [hover, setHover] = useState<Pick>();
  const indexOf = (pick?: Pick) => {
    if (pick?.period !== periodKey) return undefined;
    const index = buckets.findIndex((bucket) => bucket.key === pick.key);
    return index < 0 ? undefined : index;
  };
  const selected = indexOf(selection);
  const hovered = indexOf(hover);
  const labelled = hovered ?? selected ?? peakIndex;
  const focusIndex = selected ?? buckets.length - 1;
  const bars = useRef<(HTMLButtonElement | null)[]>([]);
  const dense = buckets.length > 14;
  // Date ticks at the start and thirds; a tick near the peak moves onto it, so the date under
  // the tallest bar is the one its label names.
  const marks = dense
    ? [
        0,
        Math.round((buckets.length - 1) / 3),
        Math.round(((buckets.length - 1) * 2) / 3),
      ].map((mark) =>
        mark > 0 &&
        peakIndex > 1 &&
        peakIndex < buckets.length - 3 &&
        Math.abs(mark - peakIndex) <= 3
          ? peakIndex
          : mark,
      )
    : [];
  const align = (index: number) =>
    index < Math.max(1, buckets.length * 0.2)
      ? "left-0 text-left"
      : index >= Math.min(buckets.length - 2, buckets.length * 0.7)
        ? "right-0 text-right"
        : "left-1/2 -translate-x-1/2 text-center";

  return (
    <figure aria-label={summary}>
      <div
        className={cn(
          "flex items-end",
          dense ? "gap-[3px] sm:gap-1" : "gap-2 sm:gap-4",
        )}
        style={{ height: CHART_HEIGHT + 24 }}
        onPointerLeave={() => setHover(undefined)}
      >
        {buckets.map((bucket, index) => {
          const height =
            max && bucket.episodes
              ? Math.max(4, (bucket.episodes / max) * CHART_HEIGHT)
              : 0;
          const strong = index === labelled;
          return (
            <button
              key={bucket.key}
              ref={(element) => {
                bars.current[index] = element;
              }}
              type="button"
              tabIndex={index === focusIndex ? 0 : -1}
              aria-label={`${plural(bucket.episodes, "episode")}, ${bucket.long}`}
              aria-pressed={index === selected}
              onPointerEnter={(event) =>
                event.pointerType === "mouse" &&
                setHover({ period: periodKey, key: bucket.key })
              }
              onFocus={() => setHover({ period: periodKey, key: bucket.key })}
              onBlur={() => setHover(undefined)}
              onClick={() =>
                setSelection(
                  index === selected
                    ? undefined
                    : { period: periodKey, key: bucket.key },
                )
              }
              onKeyDown={(event) => {
                const step =
                  event.key === "ArrowRight"
                    ? 1
                    : event.key === "ArrowLeft"
                      ? -1
                      : 0;
                if (!step) return;
                event.preventDefault();
                const next = Math.max(
                  0,
                  Math.min(buckets.length - 1, index + step),
                );
                setSelection({ period: periodKey, key: buckets[next]!.key });
                bars.current[next]?.focus();
              }}
              className="group relative flex h-full min-w-0 flex-1 flex-col items-center justify-end rounded-xs focus-visible:outline-none"
            >
              {strong && (
                <span
                  className={cn(
                    "pointer-events-none absolute top-0 animate-fade-in whitespace-nowrap text-caption font-bold tabular-nums text-fg",
                    align(index),
                  )}
                >
                  {`${bucket.episodes.toLocaleString()} · ${bucket.long}`}
                </span>
              )}
              {bucket.episodes ? (
                <span
                  className={cn(
                    "block w-full rounded-t-[5px] transition-[height,background-color] duration-slow ease-out",
                    // Slim bars on wide screens, so a month keeps the app's rhythm of separate days.
                    dense ? "max-w-3" : "max-w-14",
                    strong
                      ? "bg-fg"
                      : "bg-chart-soft group-hover:bg-chart-2 group-focus-visible:bg-chart-2",
                  )}
                  style={{ height }}
                />
              ) : (
                // Empty days keep a stub, so every day (today included) has a slot.
                <span
                  className={cn(
                    "block h-0.5 w-full rounded-full bg-line-strong",
                    dense ? "max-w-3" : "max-w-14",
                  )}
                />
              )}
            </button>
          );
        })}
      </div>
      <div className="h-px bg-line-strong" />
      {dense ? (
        <div aria-hidden="true" className="relative mt-0.5 h-6">
          {[...marks, buckets.length - 1].map((index) => {
            const center = `${((index + 0.5) / buckets.length) * 100}%`;
            const last = index === buckets.length - 1;
            return (
              <span key={index}>
                <span
                  className="absolute top-0 h-[5px] w-px bg-fg-faint"
                  style={{ left: center }}
                />
                <span
                  className={cn(
                    // Axis labels read at a glance: 12px, a step brighter than muted.
                    "absolute top-[7px] whitespace-nowrap text-caption",
                    last
                      ? "right-0 font-semibold text-fg"
                      : "font-medium text-fg-secondary",
                    index === 0 && "left-0",
                    index !== 0 && !last && "-translate-x-1/2",
                  )}
                  style={index !== 0 && !last ? { left: center } : undefined}
                >
                  {last ? "Today" : buckets[index].long}
                </span>
              </span>
            );
          })}
        </div>
      ) : (
        <div aria-hidden="true" className="mt-2 flex gap-2 sm:gap-4">
          {buckets.map((bucket, index) => (
            <span
              key={bucket.key}
              className={cn(
                "min-w-0 flex-1 truncate text-center text-caption",
                index === buckets.length - 1
                  ? "font-semibold text-fg"
                  : "font-medium text-fg-secondary",
              )}
            >
              {bucket.label}
            </span>
          ))}
        </div>
      )}
    </figure>
  );
}

/** One bar per row against a shared total; the largest row is white. */
function HorizontalBars({
  rows,
  total,
}: {
  rows: { label: string; value: number }[];
  total?: number;
}) {
  const peak = Math.max(0, ...rows.map((row) => row.value));
  const max = total ?? peak;
  return (
    // The label column fits the card's longest label, so short labels leave the bars room.
    <ul className="grid grid-cols-[minmax(0,max-content)_minmax(0,1fr)_minmax(2rem,max-content)] gap-x-3 gap-y-3">
      {rows.map((row) => {
        const fraction = max ? row.value / max : 0;
        return (
          <li
            key={row.label}
            className="col-span-3 grid grid-cols-subgrid items-center"
          >
            <span className="truncate text-meta font-medium text-fg-secondary">
              {row.label}
            </span>
            <span className="h-2.5 overflow-hidden rounded-full bg-elevated">
              <span
                className={cn(
                  "block h-full rounded-full transition-[width] duration-slow ease-out",
                  peak > 0 && row.value === peak ? "bg-fg" : "bg-chart-soft",
                )}
                style={{
                  width: `${Math.max(row.value ? 3 : 0, fraction * 100)}%`,
                }}
              />
            </span>
            <span className="text-right text-meta font-semibold tabular-nums text-fg">
              {row.value.toLocaleString()}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const SHADES = ["bg-fg", "bg-chart-2", "bg-chart-3"] as const;

/** Parts of one whole in a single bar, with a legend under it. */
function Segments({ parts }: { parts: { label: string; count: number }[] }) {
  const total = parts.reduce((sum, part) => sum + part.count, 0);
  return (
    <div className="grid gap-4">
      <div
        aria-hidden="true"
        className="flex h-3 gap-[3px] overflow-hidden rounded-full"
      >
        {total ? (
          parts.map((part, index) =>
            part.count ? (
              <span
                key={part.label}
                className={cn(
                  "h-full transition-[flex-grow] duration-slow ease-out",
                  SHADES[index],
                )}
                style={{ flexGrow: part.count, flexBasis: 0 }}
              />
            ) : null,
          )
        ) : (
          <span className="h-full flex-1 bg-elevated" />
        )}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-2">
        {parts.map((part, index) => (
          <li key={part.label} className="flex items-center gap-2 text-meta">
            <span
              aria-hidden="true"
              className={cn("size-2 rounded-full", SHADES[index])}
            />
            <span className="text-fg-secondary">{part.label}</span>
            <span className="font-semibold tabular-nums text-fg">
              {part.count.toLocaleString()}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const RATING_ROWS = [
  { label: "5★", index: 4 },
  { label: "4–4½★", index: 3 },
  { label: "3–3½★", index: 2 },
  { label: "2–2½★", index: 1 },
  { label: "½–1½★", index: 0 },
];

/** The Stats tab: recent activity, all-time totals and, on your own profile, the library. */
export function ProfileMetrics({
  stats,
  items,
  alsoWatching = 0,
}: {
  stats: ProfileStatsValue;
  /** The owner's library, for composition charts. Omitted on other people's profiles. */
  items?: readonly LibraryItem[];
  /** Watched shows currently also listed under Watching. */
  alsoWatching?: number;
}) {
  const today = useLocalToday();
  const [period, setPeriod] = useState<StatsPeriod>("month");
  const streaks = summarizeWatchActivity(stats.watchActivity, today);
  const activity = useMemo(
    () => analyzeActivity(stats.watchActivity, today, period),
    [period, stats.watchActivity, today],
  );
  const library = useMemo(
    () => (items ? analyzeLibrary(items) : undefined),
    [items],
  );
  const rated = library
    ? library.ratings.reduce((sum, count) => sum + count, 0)
    : 0;
  const change = activity.total - activity.previousTotal;
  const titleCount = items?.length ?? stats.totalItems;

  return (
    <div className="grid gap-4">
      <Segmented
        label="Period"
        options={STATS_PERIODS}
        value={period}
        onChange={setPeriod}
        // The same width cap as every switch and slider on tablet and desktop.
        className="w-full md:max-w-pane"
      />

      <Card>
        <div className="grid gap-1">
          <span className="text-label text-fg-muted">
            Episodes watched · {periodWord[period]}
          </span>
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <span className="text-stat-hero tabular-nums text-fg">
              {activity.total.toLocaleString()}
            </span>
            {(activity.total > 0 || activity.previousTotal > 0) && (
              <span
                className={cn(
                  "inline-flex min-w-0 items-center gap-1.5 text-meta font-semibold",
                  change > 0 ? "text-fg" : "text-fg-muted",
                )}
              >
                {change > 0 ? (
                  <TrendingUp className="size-4 shrink-0" strokeWidth={2} />
                ) : change < 0 ? (
                  <TrendingDown className="size-4 shrink-0" strokeWidth={2} />
                ) : null}
                {change === 0
                  ? `Same as ${previousLabel(period, activity.previousRange)}`
                  : `${change > 0 ? "+" : ""}${change.toLocaleString()} vs ${previousLabel(period, activity.previousRange)}`}
              </span>
            )}
          </div>
        </div>
        <ActivityChart
          buckets={activity.buckets}
          periodKey={period}
          summary={`${plural(activity.total, "episode")} in the ${periodWord[period]}${
            activity.bestDay
              ? `, most on ${formatActivityDate(activity.bestDay.date)} with ${activity.bestDay.episodes}`
              : ""
          }`}
        />
      </Card>
      <div
        className={cn(
          "grid grid-cols-2 gap-3",
          // Four across only where each tile has room for its caption on one line.
          activity.activeDays > 1 && "xl:grid-cols-4",
        )}
      >
        <StatTile
          label="Active days"
          value={activity.activeDays.toLocaleString()}
          detail={`of ${activity.periodDays.toLocaleString()} days`}
        />
        <StatTile
          label="Daily average"
          value={oneDecimal(activity.perDay)}
          detail="episodes a day"
        />
        {activity.activeDays > 1 && (
          <StatTile
            label="Per active day"
            value={oneDecimal(activity.perActiveDay)}
            detail="on days you watched"
          />
        )}
        {activity.activeDays > 1 && activity.bestDay && (
          <StatTile
            label="Best day"
            value={activity.bestDay.episodes.toLocaleString()}
            detail={`episodes · ${shortDate(activity.bestDay.date, today)}`}
          />
        )}
      </div>

      {/* The past year doesn't follow Week, Month or Year, so it stands apart from them. */}
      <Card className="mt-6">
        <WatchHeatmap days={stats.watchActivity} today={today} />
      </Card>

      <SectionHeading title="All time" className="mt-6" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatTile
          label="Watch time"
          value={formatWatchTime(stats.totalWatchMinutes)}
        />
        <StatTile
          label="Unique episodes"
          value={stats.episodesWatched.toLocaleString()}
        />
        <StatTile
          label="Current streak"
          value={plural(streaks.currentStreak, "day")}
          detail={
            streaks.watchedToday
              ? "Watched today"
              : streaks.currentStreak
                ? "Not yet today"
                : undefined
          }
        />
        <StatTile
          label="Longest streak"
          value={plural(streaks.longestStreak, "day")}
        />
        <StatTile
          label="Shows watched"
          value={stats.showsWatched.toLocaleString()}
        />
        <StatTile
          label="Movies watched"
          value={stats.moviesWatched.toLocaleString()}
        />
      </div>

      {library && (
        <>
          <SectionHeading
            title="Library"
            count={stats.totalItems}
            className="mt-6"
          />
          {items && items.length < stats.totalItems && (
            <p className="-mt-2 text-meta text-fg-muted">
              Breakdowns cover {items.length.toLocaleString()} of{" "}
              {stats.totalItems.toLocaleString()} titles.
            </p>
          )}
          {/* By type always spans the top. Wide screens set the rest side by side; narrower ones
              stack every card, so bars of the same kind always share one scale. */}
          <div
            className={cn(
              "grid gap-4",
              library.genres.length > 0 ? "lg:grid-cols-3" : "lg:grid-cols-2",
            )}
          >
            <Card
              title="By type"
              className={
                library.genres.length > 0 ? "lg:col-span-3" : "lg:col-span-2"
              }
            >
              <Segments
                parts={[
                  { label: "Anime", count: library.kinds.anime },
                  { label: "TV shows", count: library.kinds.tv },
                  { label: "Movies", count: library.kinds.movie },
                ]}
              />
            </Card>
            <Card title="By status">
              {/* A show can be in both Watched and Watching, so these aren't parts of one whole. */}
              <HorizontalBars
                total={titleCount}
                rows={[
                  { label: "Watched", value: library.status.watched },
                  {
                    label: "Watching",
                    value: library.status.watching + alsoWatching,
                  },
                  { label: "Watchlist", value: library.status.watchlist },
                  { label: "Dropped", value: library.status.dropped },
                ]}
              />
              {alsoWatching > 0 && (
                <p className="text-meta text-fg-muted">
                  {alsoWatching === 1
                    ? "1 show is in both Watched and Watching."
                    : `${alsoWatching} shows are in both Watched and Watching.`}
                </p>
              )}
            </Card>
            <Card title="Ratings">
              {/* Against the whole library, like the cards beside it, so 1 never looks bigger
                  than 9. */}
              <HorizontalBars
                total={titleCount}
                rows={RATING_ROWS.map((row) => ({
                  label: row.label,
                  value: library.ratings[row.index],
                }))}
              />
              {/* A footnote, like By type's, so the three cards' bars start level. */}
              {rated > 0 && (
                <p className="text-meta text-fg-muted">
                  {plural(rated, "rated title")} · Average ★{" "}
                  {library.averageRating?.toFixed(1) ?? "None"}
                </p>
              )}
            </Card>
            {library.genres.length > 0 && (
              <Card title="Top genres">
                <HorizontalBars
                  total={titleCount}
                  rows={library.genres.map((genre) => ({
                    label: genre.genre,
                    value: genre.count,
                  }))}
                />
              </Card>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** The tags most titles carry, counted as the Tags page counts them. */
function topTitleTags(items: readonly { tags?: string[] }[]) {
  const counts = new Map<string, { tag: string; count: number }>();
  for (const item of items)
    for (const tag of new Set(
      (item.tags ?? []).map((entry) => entry.trim()).filter(Boolean),
    )) {
      const key = tag.toLocaleLowerCase();
      const current = counts.get(key);
      counts.set(key, {
        tag: current?.tag ?? tag,
        count: (current?.count ?? 0) + 1,
      });
    }
  return [...counts.values()]
    .toSorted(
      (left, right) =>
        right.count - left.count || left.tag.localeCompare(right.tag),
    )
    .slice(0, 8)
    .map((entry) => entry.tag);
}

/** The Collection tab: favorites, then the tags used most. */
export function ProfileCollection({
  stats,
  items,
  interactive = true,
}: {
  stats: ProfileStatsValue;
  /** The owner's library: Top tags count its titles and open their tag pages. */
  items?: readonly LibraryItem[];
  interactive?: boolean;
}) {
  const ownTags = useMemo(
    // A truncated library list would miss tags, so only a complete one replaces the server's ranking.
    () =>
      items && items.length >= stats.totalItems
        ? topTitleTags(items)
        : undefined,
    [items, stats.totalItems],
  );
  const tags = ownTags ?? stats.topTags.map((entry) => entry.tag);
  return (
    <div className="grid gap-12">
      <ProfileFavorites favorites={stats.favorites} interactive={interactive} />
      {tags.length > 0 && (
        <section className="grid gap-4">
          <SectionHeading title="Top tags" />
          <TagList tags={tags} linkTo={ownTags ? "tag" : undefined} />
        </section>
      )}
    </div>
  );
}

import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  buildActivityHeatmap,
  formatActivityDate,
  type WatchActivityDay,
} from "@marker/shared/watchActivityStats";
import { IconButton } from "@/components/ui/button";
import { scrollFade } from "@/hooks/use-scroll-edges";
import { cn } from "@/lib/utils";

const CELL = 14;
const GAP = 3;
const WEEKS = 53;
/** Narrower than this, a year of 14px days scrolls sideways instead of shrinking. */
const FIT_WIDTH = WEEKS * (11 + GAP) - GAP;
// Empty days take the hairline shade, a clear step above the card, so the year's grid and the
// legend's "Less" swatch stay visible.
const LEVEL_CLASSES = [
  "bg-line",
  "bg-fg/25",
  "bg-fg/45",
  "bg-fg/70",
  "bg-fg",
] as const;
// Rows run Sunday to Saturday; Mon / Wed / Fri are named so a single bright cell reads as a day.
const WEEKDAY_MARKS = [
  { day: "sun", mark: "" },
  { day: "mon", mark: "Mon" },
  { day: "tue", mark: "" },
  { day: "wed", mark: "Wed" },
  { day: "thu", mark: "" },
  { day: "fri", mark: "Fri" },
  { day: "sat", mark: "" },
];

const episodesLabel = (count: number) =>
  `${count.toLocaleString()} episode${count === 1 ? "" : "s"}`;

/**
 * Daily activity for the past year (53 weeks) at every size. Wide cards fit the whole year;
 * narrower ones scroll sideways, open on the latest week, with arrows to page back. Hovering
 * or focusing a day reads it in the caption; arrow keys move by day and week.
 */
export function WatchHeatmap({
  days,
  today,
}: {
  days: WatchActivityDay[];
  today: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [edges, setEdges] = useState({ start: true, end: true });
  const [selectedDate, setSelectedDate] = useState<string>();
  const observe = useCallback((node: HTMLDivElement | null) => {
    if (!node) return undefined;
    container.current = node;
    const update = () => {
      setWidth(node.getBoundingClientRect().width);
      setEdges({
        start: node.scrollLeft <= 2,
        end: node.scrollLeft + node.clientWidth >= node.scrollWidth - 2,
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    node.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", update);
      container.current = null;
    };
  }, []);
  const fits = width >= FIT_WIDTH;
  const cell = fits ? (width - GAP * (WEEKS - 1)) / WEEKS : CELL;
  const columns = fits
    ? `repeat(${WEEKS}, minmax(0, 1fr))`
    : `repeat(${WEEKS}, ${CELL}px)`;
  // A scrolling year opens on the latest week, once per switch into scrolling.
  const scrolling = width > 0 && !fits;
  useLayoutEffect(() => {
    const node = container.current;
    if (scrolling && node) node.scrollLeft = node.scrollWidth;
  }, [scrolling]);
  const heatmap = useMemo(
    () => buildActivityHeatmap(days, today, WEEKS),
    [days, today],
  );
  const page = (direction: -1 | 1) => {
    const node = container.current;
    node?.scrollBy({
      left: direction * node.clientWidth * 0.8,
      behavior: "smooth",
    });
  };
  // A month that begins fewer than four weeks before the next shows no label, so a year
  // starting late in a month doesn't open with two labels jammed together.
  const months = heatmap.months.filter(
    (month, index, all) =>
      index === all.length - 1 || all[index + 1].week - month.week >= 4,
  );
  const cells = heatmap.weeks.flat().filter((day) => day !== null);
  const selected = cells.find((day) => day.date === selectedDate);
  const caption = selected
    ? `${episodesLabel(selected.episodes)} · ${formatActivityDate(selected.date)}`
    : episodesLabel(heatmap.total);

  const navigate = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const steps: Record<string, number> = {
      ArrowUp: -1,
      ArrowDown: 1,
      ArrowLeft: -7,
      ArrowRight: 7,
    };
    let next: number;
    if (event.key in steps) next = index + steps[event.key];
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = cells.length - 1;
    else return;
    event.preventDefault();
    const date = cells[Math.max(0, Math.min(cells.length - 1, next))].date;
    container.current
      ?.querySelector<HTMLButtonElement>(`[data-date="${date}"]`)
      ?.focus();
  };

  return (
    <figure className="grid min-w-0 gap-4">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h3 className="text-row-title text-fg">Past year</h3>
        {scrolling && (
          // The calendar's month arrows, overhanging the heading row so it keeps its height.
          <div className="-my-1 -mr-2.5 flex gap-1">
            <IconButton
              aria-label="Earlier weeks"
              disabled={edges.start}
              onClick={() => page(-1)}
            >
              <ChevronLeft strokeWidth={2} />
            </IconButton>
            <IconButton
              aria-label="Later weeks"
              disabled={edges.end}
              onClick={() => page(1)}
            >
              <ChevronRight strokeWidth={2} />
            </IconButton>
          </div>
        )}
      </div>
      {/* A clear gutter after the day names, so scrolled weeks fade out well before them. */}
      <div className="flex min-w-0 gap-3">
        <div
          aria-hidden="true"
          className="mt-[18px] grid w-7 shrink-0"
          style={{ gap: GAP }}
        >
          {WEEKDAY_MARKS.map(({ day, mark }) => (
            <span
              key={day}
              className="flex items-center text-caption font-medium text-fg-secondary"
              style={{ height: cell }}
            >
              {mark}
            </span>
          ))}
        </div>
        <div
          ref={observe}
          className="no-scrollbar min-w-0 flex-1 overflow-x-auto"
          style={
            scrolling
              ? {
                  maskImage: scrollFade(edges),
                  WebkitMaskImage: scrollFade(edges),
                }
              : undefined
          }
          onPointerLeave={(event) =>
            event.pointerType === "mouse" && setSelectedDate(undefined)
          }
        >
          {width > 0 && (
            <div
              style={{ width: fits ? undefined : WEEKS * (CELL + GAP) - GAP }}
            >
              <div
                aria-hidden="true"
                className="mb-1 grid h-3.5 text-caption font-medium text-fg-secondary"
                style={{ gridTemplateColumns: columns, columnGap: GAP }}
              >
                {months.map(({ week, label }) => (
                  <span
                    key={week}
                    className="whitespace-nowrap"
                    style={{
                      gridColumnStart: week + 1,
                      justifySelf: week === WEEKS - 1 ? "end" : "start",
                    }}
                  >
                    {label}
                  </span>
                ))}
              </div>
              <fieldset
                className="grid min-w-0 grid-flow-col"
                style={{
                  gridTemplateRows: "repeat(7, auto)",
                  gridTemplateColumns: columns,
                  gap: GAP,
                }}
              >
                <legend className="sr-only">
                  Daily watch activity. Arrow keys move between days and weeks.
                </legend>
                {cells.map((day, index) => (
                  <button
                    key={day.date}
                    type="button"
                    data-date={day.date}
                    tabIndex={day.date === (selected?.date ?? today) ? 0 : -1}
                    aria-label={`${episodesLabel(day.episodes)} on ${formatActivityDate(day.date)}`}
                    onPointerEnter={(event) =>
                      event.pointerType === "mouse" && setSelectedDate(day.date)
                    }
                    onFocus={() => setSelectedDate(day.date)}
                    onClick={() => setSelectedDate(day.date)}
                    onKeyDown={(event) => navigate(event, index)}
                    className={cn(
                      "aspect-square min-w-0 rounded-2xs p-0 transition-shadow duration-fast focus-visible:outline-none",
                      LEVEL_CLASSES[day.level],
                      selected?.date === day.date &&
                        "ring-2 ring-inset ring-fg",
                    )}
                  />
                ))}
              </fieldset>
            </div>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <figcaption
          className="text-meta tabular-nums text-fg-muted"
          aria-live="polite"
        >
          {caption}
        </figcaption>
        <span
          aria-hidden="true"
          className="flex shrink-0 items-center gap-[3px] text-caption text-fg-secondary"
        >
          <span className="mr-1">Less</span>
          {LEVEL_CLASSES.map((level) => (
            <span
              key={level}
              // The cells' own size, corners and fills, so the key shows exactly the squares above.
              className={cn("size-3.5 rounded-2xs", level)}
            />
          ))}
          <span className="ml-1">More</span>
        </span>
      </div>
    </figure>
  );
}

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Link } from "@tanstack/react-router";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { IconButton } from "@/components/ui/button";
import { useMediaQuery } from "@/hooks/use-media-query";
import { scrollFade, useScrollEdges } from "@/hooks/use-scroll-edges";
import {
  RowGrid,
  SectionHeading,
  Skeleton,
  TagList,
} from "@/components/ui/content";
import { cn, posterUrl } from "@/lib/utils";

/** A section of a detail page: heading, then its content. */
export function DetailSection({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("grid gap-4", className)}>
      <SectionHeading title={title} action={action} />
      {children}
    </section>
  );
}

/** "Your entry": status, rating and times watched side by side, then tags. Empty reads "None". */
export function EntrySummary({
  status,
  statusNote,
  rating,
  timesWatched,
  tags,
  tagLinks = true,
  layout = "columns",
  className,
}: {
  status?: string;
  statusNote?: string;
  rating?: number;
  /** Left out when it isn't known, as for an episode the catalog no longer lists. */
  timesWatched?: number;
  tags: string[];
  /** A title's tags open their tag pages; an episode's don't, since those list titles. */
  tagLinks?: boolean;
  /**
   * `narrow` sets the facts two across for the side column of wide screens, with tags filling
   * the fourth cell beside "Times watched" so the grid has no hole.
   */
  layout?: "columns" | "narrow";
  className?: string;
}) {
  const narrow = layout === "narrow";
  return (
    // Label above value at every size, as in the app.
    <dl
      className={cn(
        "grid gap-x-4 gap-y-5",
        narrow ? "grid-cols-2" : "grid-cols-3",
        className,
      )}
    >
      <Fact label="Status" value={status} note={statusNote} />
      <Fact
        label="Rating"
        value={rating === undefined ? undefined : `★ ${rating.toFixed(1)}`}
      />
      {/* A count of 0 is quiet, like the empty values beside it. */}
      {timesWatched !== undefined && (
        <Fact
          label="Times watched"
          value={String(timesWatched)}
          empty={!timesWatched}
        />
      )}
      <div
        className={cn(
          "grid min-w-0 content-start gap-1",
          !narrow && "col-span-3",
        )}
      >
        <dt className="text-meta text-fg-muted">Tags</dt>
        <dd>
          {tags.length ? (
            <TagList
              tags={tags}
              linkTo={tagLinks ? "tag" : undefined}
              className="pt-1"
            />
          ) : (
            <span className="text-row-title font-medium text-fg-muted">
              None
            </span>
          )}
        </dd>
      </div>
    </dl>
  );
}

function Fact({
  label,
  value,
  note,
  empty = value === undefined,
}: {
  label: string;
  value?: string;
  note?: string;
  empty?: boolean;
}) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <dt className="text-meta text-fg-muted">{label}</dt>
      <dd
        className={cn(
          "truncate text-row-title tabular-nums",
          empty ? "font-medium text-fg-muted" : "text-fg",
        )}
      >
        {value ?? "None"}
      </dd>
      {note && <dd className="text-caption text-fg-secondary">{note}</dd>}
    </div>
  );
}

const ROW_ITEM = 104;
/** Phones swipe, so cards are a little narrower and the next one always peeks in. */
const ROW_ITEM_PHONE = 88;
const ROW_GAP = 20;

/**
 * A row that scrolls sideways. With a mouse, arrow buttons beside the heading page through
 * it, and the cards stretch a little so the row shows only whole ones. Touch screens swipe:
 * in a single column the row runs out to the screen edges, so the next card is cut by the
 * screen itself; beside the wide layout's side column it fades instead.
 */
export function ScrollRow({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const edges = useScrollEdges(ref, [children]);
  const pointer = useMediaQuery("(hover: hover)");
  const wide = useMediaQuery("(min-width: 1024px)");
  const phone = useMediaQuery("(max-width: 639px)");
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return undefined;
    // The row's inner width, inside its 4px side padding.
    const update = () => setWidth(element.clientWidth - 8);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const whole = pointer && width > 0;
  const perView = Math.max(
    1,
    Math.floor((width + ROW_GAP) / (ROW_ITEM + ROW_GAP)),
  );
  const item = whole
    ? (width - ROW_GAP * (perView - 1)) / perView
    : phone && !pointer
      ? ROW_ITEM_PHONE
      : ROW_ITEM;
  const page = (direction: -1 | 1) => {
    const element = ref.current;
    const step = whole
      ? perView * (item + ROW_GAP)
      : (element?.clientWidth ?? 0) * 0.85;
    element?.scrollBy({ left: direction * step, behavior: "smooth" });
  };
  const bleed = !pointer && !wide;
  const fade = whole || bleed ? undefined : scrollFade(edges);
  return (
    <DetailSection
      title={title}
      className={className}
      action={
        edges.start && edges.end ? undefined : (
          // The calendar's month arrows, overhanging the heading row so it keeps its height.
          <div className="-my-1 -mr-2.5 flex gap-1 [@media(hover:none)]:hidden">
            <IconButton
              aria-label="Scroll back"
              disabled={edges.start}
              onClick={() => page(-1)}
            >
              <ChevronLeft strokeWidth={2} />
            </IconButton>
            <IconButton
              aria-label="Scroll on"
              disabled={edges.end}
              onClick={() => page(1)}
            >
              <ChevronRight strokeWidth={2} />
            </IconButton>
          </div>
        )
      }
    >
      <div
        ref={ref}
        className={cn(
          "no-scrollbar -mx-1 flex snap-x scroll-px-1 gap-5 overflow-x-auto scroll-smooth px-1 pb-1",
          // Out to the page gutters, which are the screen edges below the wide layout.
          bleed && "-mx-5 scroll-px-5 px-5 sm:-mx-8 sm:scroll-px-8 sm:px-8",
        )}
        style={
          {
            maskImage: fade,
            WebkitMaskImage: fade,
            "--row-item": `${item}px`,
          } as CSSProperties
        }
      >
        {children}
      </div>
    </DetailSection>
  );
}

type CastMember = {
  name: string;
  character: string;
  profilePath?: string;
  characterImageUrl?: string;
};

function CastPortrait({ member }: { member: CastMember }) {
  const src = member.characterImageUrl || posterUrl(member.profilePath);
  // Only the address that failed falls back; new artwork for the same credit loads.
  const [failedSrc, setFailedSrc] = useState<string>();
  const failed = failedSrc !== undefined && failedSrc === src;
  return (
    <span className="relative block aspect-[3/4] overflow-hidden rounded-md bg-surface">
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          onError={() => setFailedSrc(src)}
          className="size-full object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className="absolute inset-0 grid place-items-center text-row-title text-fg-faint"
        >
          {member.name
            .split(/\s+/u)
            .slice(0, 2)
            .map((part) => part[0])
            .join("")}
        </span>
      )}
    </span>
  );
}

/**
 * Names wrap at spaces, never at a hyphen inside a name ("Tora-taroh"): a word joiner after
 * each hyphen forbids the break and draws nothing.
 */
function keepHyphenated(text: string) {
  return text.replaceAll("-", "-\u2060");
}

/** The cast, as a sideways row of portraits; skeletons hold its place while it loads. */
export function CastSection({
  members,
  loading,
}: {
  members: CastMember[];
  loading: boolean;
}) {
  if (!members.length && !loading) return null;
  return (
    <ScrollRow title="Cast">
      {members.length
        ? members.map((member) => (
            // Each credit sits right under its name; a name that wraps just runs a line longer.
            <div
              key={`${member.name}-${member.character}`}
              className="w-[var(--row-item)] shrink-0 snap-start"
            >
              <CastPortrait member={member} />
              <p className="mt-2 line-clamp-2 text-label text-fg">
                {keepHyphenated(member.name)}
              </p>
              <p className="mt-0.5 line-clamp-2 text-meta text-fg-secondary">
                {keepHyphenated(member.character)}
              </p>
            </div>
          ))
        : [0, 1, 2, 3, 4].map((index) => (
            <div
              key={index}
              aria-hidden="true"
              className="w-[var(--row-item)] shrink-0"
            >
              <Skeleton className="aspect-[3/4] rounded-md" />
              <Skeleton className="mt-2 h-3.5 w-20 rounded-full" />
              <Skeleton className="mt-1.5 h-3 w-14 rounded-full" />
            </div>
          ))}
    </ScrollRow>
  );
}

/** An episode's still at 16:9, or its number when there is none. */
export function EpisodeStill({
  url,
  episode,
  className,
  size = "md",
}: {
  url?: string;
  episode: number;
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  // Only the address that failed falls back; a refreshed still for the episode loads.
  const [failedUrl, setFailedUrl] = useState<string>();
  const failed = failedUrl !== undefined && failedUrl === url;
  return (
    <span
      className={cn(
        "relative grid aspect-video shrink-0 place-items-center overflow-hidden bg-surface",
        size === "lg"
          ? "rounded-lg"
          : size === "md"
            ? "rounded-sm"
            : "rounded-xs",
        className,
      )}
    >
      {url && !failed ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          onError={() => setFailedUrl(url)}
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className={cn(
            "font-bold tabular-nums text-fg-faint",
            size === "lg"
              ? "text-stat-hero"
              : size === "md"
                ? "text-section-title"
                : "text-label",
          )}
        >
          {String(episode).padStart(2, "0")}
        </span>
      )}
    </span>
  );
}

/** The watched circle: an outlined ring that fills white with a tick once watched. */
export function EpisodeCheck({
  watched,
  label,
  disabled,
  loading,
  onToggle,
}: {
  watched: boolean;
  label: string;
  disabled?: boolean;
  /** The saved state hasn't loaded: hold the place without guessing. */
  loading?: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={loading ? undefined : watched}
      aria-label={label}
      disabled={disabled || loading}
      onClick={onToggle}
      className="group/check grid size-icon-md shrink-0 place-items-center rounded-full transition-transform duration-fast active:scale-90 disabled:cursor-default"
    >
      <span
        className={cn(
          // A larger circle on wide screens, where it is the row's main action beside bigger stills.
          "grid size-[26px] place-items-center rounded-full border-1.5 transition-[background-color,border-color,opacity] duration-base ease-out sm:size-8",
          loading && "opacity-0",
          watched
            ? "border-fg bg-fg text-bg"
            : "border-fg-muted text-transparent group-hover/check:border-fg-secondary",
          disabled && !loading && "opacity-50",
        )}
      >
        <Check
          className={cn(
            "size-3.5 transition-transform duration-base ease-out sm:size-4",
            watched ? "scale-100" : "scale-0",
          )}
          strokeWidth={3}
        />
      </span>
    </button>
  );
}

/** A show page's episode row: the row opens the episode; the circle only ticks it. */
export function EpisodeRow({
  to,
  episode,
  name,
  runtime,
  imageUrl,
  overview,
  timesWatched,
  trailing,
  kicker,
  showName,
}: {
  /** The episode's page; titles not in the library have none. */
  to?: { itemId: string; season: number; episode: number };
  episode: number;
  name: string;
  runtime?: number;
  imageUrl?: string;
  overview?: string;
  timesWatched?: number;
  trailing?: ReactNode;
  /** Replaces the "E3 · 24 min" line (the Episodes tab names the show there). */
  kicker?: ReactNode;
  /** The show and season, named in the link where the page isn't already that show's. */
  showName?: string;
}) {
  const body = (
    <>
      <EpisodeStill
        url={imageUrl}
        episode={episode}
        className="w-[112px] sm:w-[148px]"
      />
      <span className="grid min-w-0 flex-1 gap-1">
        <span className="truncate text-meta text-fg-muted">
          {kicker ?? (
            <>
              <span className="font-semibold text-fg-secondary">
                E{episode}
              </span>
              {runtime ? ` · ${runtime} min` : ""}
              {timesWatched && timesWatched > 1
                ? ` · Watched ${timesWatched}×`
                : ""}
            </>
          )}
        </span>
        <span className="line-clamp-1 text-row-title text-fg">{name}</span>
        {overview && (
          <span className="line-clamp-2 text-meta text-fg-muted">
            {overview}
          </span>
        )}
      </span>
    </>
  );
  const bodyClass =
    "flex min-w-0 flex-1 items-center gap-4 rounded-md py-3 pl-3";
  return (
    <div
      className={cn(
        "group/episode -mx-3 flex items-center gap-2 rounded-md pr-2",
        to && "transition-colors duration-fast hover:bg-surface",
      )}
    >
      {to ? (
        <Link
          to="/item/$itemId/episode/$season/$episode"
          params={{
            itemId: to.itemId,
            season: String(to.season),
            episode: String(to.episode),
          }}
          aria-label={`${showName ? `${showName}, ` : ""}Episode ${episode}, ${name}`}
          className={bodyClass}
        >
          {body}
        </Link>
      ) : (
        <div className={bodyClass}>{body}</div>
      )}
      {trailing}
    </div>
  );
}

/** Rows shaped like episodes while a season loads. */
export function EpisodeSkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <RowGrid aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="flex items-center gap-4 py-3">
          <Skeleton className="aspect-video w-[112px] rounded-sm sm:w-[148px]" />
          <span className="grid flex-1 gap-2">
            <Skeleton className="h-3 w-16 rounded-full" />
            <Skeleton className="h-4 w-3/5 rounded-full" />
          </span>
          <Skeleton className="size-[26px] rounded-full sm:size-8" />
        </div>
      ))}
    </RowGrid>
  );
}

/** A detail page while it loads: artwork, title lines and an entry block. */
export function DetailSkeleton({ landscape = false }: { landscape?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="grid gap-8 pt-4 lg:grid-cols-[theme(spacing.detail-aside)_minmax(0,1fr)] lg:gap-14"
    >
      <div className="flex gap-5 lg:block">
        <Skeleton
          className={cn(
            "shrink-0 rounded-md",
            landscape
              ? "aspect-video w-full"
              : "aspect-[2/3] w-[132px] sm:w-[160px] lg:w-full",
          )}
        />
        <div className="grid flex-1 content-center gap-3 lg:hidden">
          <Skeleton className="h-7 w-4/5 rounded-full" />
          <Skeleton className="h-4 w-24 rounded-full" />
        </div>
      </div>
      <div className="grid content-start gap-4">
        <Skeleton className="hidden h-9 w-3/5 rounded-full lg:block" />
        <Skeleton className="hidden h-4 w-32 rounded-full lg:block" />
        <Skeleton className="mt-2 h-4 w-full rounded-full" />
        <Skeleton className="h-4 w-11/12 rounded-full" />
        <Skeleton className="h-4 w-4/5 rounded-full" />
      </div>
    </div>
  );
}

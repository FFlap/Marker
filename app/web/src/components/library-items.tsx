import type { KeyboardEvent, ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { PosterImage, SectionHeading, Skeleton } from "@/components/ui/content";
import {
  ActionMenu,
  ContextActions,
  type MenuAction,
} from "@/components/ui/menu";
import {
  listTypography,
  posterGrid,
  type GridColumns,
  type ListSpacing,
  type ListTextSize,
  type PosterLabels,
} from "@/lib/display-preferences";
import { cn } from "@/lib/utils";
import type { WebLibraryItem } from "@/types";

export type CardItem = Pick<
  WebLibraryItem,
  "_id" | "title" | "posterPath" | "rating"
>;

export type LibraryDisplay = {
  view: "list" | "posters";
  gridColumns: GridColumns;
  listColumns: 1 | 2;
  listTextSize: ListTextSize;
  listSpacing: ListSpacing;
  posterLabels: PosterLabels;
};

/** The section's grid: list rows in one or two columns, or posters sized by the setting. */
export function LibraryGrid({
  display,
  children,
  className,
}: {
  display: LibraryDisplay;
  children: ReactNode;
  className?: string;
}) {
  if (display.view === "list")
    return (
      <div
        className={cn(
          // The chosen columns on phones and tablets. Wider pages fit more, as they do posters,
          // so a rating stays near its title; there the list reads down each column, so a ranked
          // list keeps its order and "Move up" goes up. The gap holds a row's hover menu.
          "-mx-3 grid lg:block lg:[&>*]:break-inside-avoid",
          display.listColumns === 2
            ? "grid-cols-2 gap-x-2 sm:gap-x-6 lg:columns-[theme(spacing.row-tile-sm)]"
            : "lg:columns-[theme(spacing.row-tile)] lg:gap-x-12",
          className,
        )}
      >
        {children}
      </div>
    );
  const grid = posterGrid(display.gridColumns);
  return (
    <div className={cn(grid.className, className)} style={grid.style}>
      {children}
    </div>
  );
}

/** Where a card opens when it isn't a title in your library (someone else's public tag). */
export type CardLink = {
  to: "/item/$itemId" | "/title/$mediaType/$tmdbId";
  params: Record<string, string>;
  search?: Record<string, string>;
};

function cardTarget(item: CardItem, link?: CardLink) {
  // Routes are typed per call site; the card only passes them through.
  return (link ?? {
    to: "/item/$itemId",
    params: { itemId: String(item._id) },
  }) as {
    to: "/item/$itemId";
    params: { itemId: string };
    search?: never;
  };
}

type DragBindings = {
  itemProps: Record<string, string | undefined>;
  dragProps: Record<string, unknown>;
};

/**
 * One title in a library section, as a list row or a poster. The whole card opens the title.
 * It can be dragged to reorder (on a touch screen, held until it lifts), right-clicked for its
 * actions (or held and let go), and hovering shows its ⋮ menu. Alt + ↑/↓ moves it with the
 * keyboard.
 */
const NO_ACTIONS: readonly (readonly MenuAction[])[] = [];
const DEFAULT_SECTIONS = ["Watched", "Watching"] as const;
const SKELETON_WIDTHS = [
  "62%",
  "48%",
  "71%",
  "40%",
  "56%",
  "66%",
  "44%",
  "52%",
];

export function LibraryCard({
  item,
  display,
  rank,
  actions = NO_ACTIONS,
  drag,
  onKeyboardMove,
  link,
}: {
  item: CardItem;
  display: LibraryDisplay;
  /** Shown in ranked sections (Watched, a tag's list). */
  rank?: number;
  actions?: readonly (readonly MenuAction[])[];
  drag?: DragBindings;
  onKeyboardMove?: (direction: -1 | 1) => void;
  link?: CardLink;
}) {
  const onKeyDown = onKeyboardMove
    ? (event: KeyboardEvent<HTMLElement>) => {
        if (!event.altKey) return;
        const direction =
          event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
        if (!direction) return;
        event.preventDefault();
        onKeyboardMove(direction);
      }
    : undefined;
  // The link's name replaces its text, so a visible rating is named too.
  const label = `${rank !== undefined ? `${rank}. ` : ""}${item.title}${
    item.rating !== undefined ? `, rated ${item.rating} out of 5` : ""
  }`;
  const menu = (
    <ActionMenu
      label={`Actions for ${item.title}`}
      groups={actions}
      className={cn(
        "opacity-0 transition-opacity duration-fast focus-visible:opacity-100 group-hover/card:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:hidden",
        display.view === "posters" &&
          "absolute right-1.5 top-1.5 bg-bg/70 text-fg backdrop-blur-md hover:bg-bg/90",
      )}
    />
  );
  return (
    <ContextActions groups={actions}>
      <div
        {...drag?.itemProps}
        {...drag?.dragProps}
        className={cn(
          // Positions the poster's menu, also on cards that can't be dragged.
          "group/card relative min-w-0",
          display.view === "list" &&
            "flex items-center rounded-md pr-1 transition-colors duration-fast hover:bg-surface",
          // The hover menu sits in the page's gutter, so ratings end on the page's right edge.
          display.view === "list" &&
            display.listColumns === 1 &&
            actions.some((group) => group.length > 0) &&
            "lg:[@media(hover:hover)]:-mr-8",
          drag && "cursor-default",
        )}
      >
        {display.view === "list" ? (
          <LibraryRowContent
            item={item}
            display={display}
            rank={rank}
            label={label}
            link={link}
            onKeyDown={onKeyDown}
          />
        ) : (
          <LibraryPosterContent
            item={item}
            display={display}
            rank={rank}
            label={label}
            link={link}
            onKeyDown={onKeyDown}
          />
        )}
        {menu}
      </div>
    </ContextActions>
  );
}

function Rating({ value, className }: { value: number; className: string }) {
  return (
    <span
      aria-label={`Rated ${value} out of 5`}
      className={cn("shrink-0 tabular-nums text-fg-secondary", className)}
    >
      <span aria-hidden="true" className="text-fg-muted">
        ★
      </span>{" "}
      {value.toFixed(1)}
    </span>
  );
}

function LibraryRowContent({
  item,
  display,
  rank,
  label,
  link,
  onKeyDown,
}: {
  item: CardItem;
  display: LibraryDisplay;
  rank?: number;
  label: string;
  link?: CardLink;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
}) {
  const type = listTypography(display.listTextSize, display.listSpacing);
  const twoColumn = display.listColumns === 2;
  return (
    <Link
      {...cardTarget(item, link)}
      draggable={false}
      onKeyDown={onKeyDown}
      aria-label={label}
      aria-keyshortcuts={onKeyDown ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
      className="flex min-w-0 flex-1 items-center gap-3 rounded-md pl-3 pr-2"
      style={{ minHeight: type.minHeight, paddingBlock: type.padding }}
    >
      {rank !== undefined && (
        <span
          className={cn(
            type.text,
            "min-w-[1.4em] shrink-0 self-start font-medium tabular-nums text-fg-muted",
            !twoColumn && "self-center",
          )}
        >
          {rank}
        </span>
      )}
      {twoColumn ? (
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className={cn(type.text, "line-clamp-2 font-medium text-fg")}>
            {item.title}
          </span>
          {item.rating !== undefined && (
            <Rating value={item.rating} className={type.rating} />
          )}
        </span>
      ) : (
        <>
          <span
            className={cn(
              type.text,
              "min-w-0 flex-1 truncate font-medium text-fg",
            )}
          >
            {item.title}
          </span>
          {item.rating !== undefined && (
            <Rating value={item.rating} className={type.rating} />
          )}
        </>
      )}
    </Link>
  );
}

function LibraryPosterContent({
  item,
  display,
  rank,
  label,
  link,
  onKeyDown,
}: {
  item: CardItem;
  display: LibraryDisplay;
  rank?: number;
  label: string;
  link?: CardLink;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
}) {
  const compact = display.gridColumns === 5;
  const labels = display.posterLabels;
  return (
    <Link
      {...cardTarget(item, link)}
      draggable={false}
      onKeyDown={onKeyDown}
      aria-label={label}
      aria-keyshortcuts={onKeyDown ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
      className="block rounded-sm"
    >
      <span className="relative block">
        <PosterImage
          path={item.posterPath}
          title={item.title}
          className="transition-[filter] duration-base ease-out group-hover/card:brightness-110"
        />
        {labels === "onPoster" && rank !== undefined && (
          <span
            aria-hidden="true"
            className={cn(
              "absolute left-1.5 top-1.5 grid h-6 min-w-6 place-items-center rounded-full bg-bg/80 px-1.5 font-bold tabular-nums text-fg backdrop-blur-md",
              compact ? "text-caption" : "text-meta",
            )}
          >
            {rank}
          </span>
        )}
      </span>
      {labels !== "hidden" && (
        <span
          aria-hidden="true"
          className={cn(
            "mt-2 line-clamp-2 font-semibold text-fg",
            compact ? "text-caption" : "text-meta",
          )}
        >
          {labels === "beside" && rank !== undefined && (
            <span className="text-fg-muted">{rank}.&nbsp;</span>
          )}
          {item.title}
        </span>
      )}
    </Link>
  );
}

/** Loading placeholders in the person's chosen view, so nothing jumps when titles arrive. */
export function LibrarySkeleton({
  display,
  sections = DEFAULT_SECTIONS,
}: {
  display: LibraryDisplay;
  sections?: readonly string[];
}) {
  const type = listTypography(display.listTextSize, display.listSpacing);
  return (
    <div aria-hidden="true" className="grid gap-10">
      {sections.map((section) => (
        <section key={section} className="grid gap-3">
          <SectionHeading title={section} />
          <LibraryGrid display={display}>
            {SKELETON_WIDTHS.map((width) =>
              display.view === "list" ? (
                <span
                  key={width}
                  className="flex items-center gap-3 px-3"
                  style={{
                    minHeight: type.minHeight,
                    paddingBlock: type.padding,
                  }}
                >
                  <Skeleton className="h-3.5 rounded-full" style={{ width }} />
                </span>
              ) : (
                <span key={width} className="grid gap-2">
                  <Skeleton className="aspect-[2/3] rounded-sm" />
                  {display.posterLabels !== "hidden" && (
                    <Skeleton
                      className="h-3 rounded-full"
                      style={{ width: "72%" }}
                    />
                  )}
                </span>
              ),
            )}
          </LibraryGrid>
        </section>
      ))}
    </div>
  );
}

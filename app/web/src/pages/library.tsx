import { useMemo, useRef, useState } from "react";
import { Effect } from "effect";
import { useAction, useMutation, useQuery } from "convex/react";
import { ArrowDown, ArrowUp, Grid3X3, List, Plus } from "lucide-react";
import { api } from "@marker/shared/api";
import { saveLibrary } from "@marker/shared/clientEffects";
import { FilterPanel, type FilterSection } from "@/components/filter-panel";
import {
  LibraryCard,
  LibraryGrid,
  LibrarySkeleton,
  type LibraryDisplay,
} from "@/components/library-items";
import { Page, PageHeader } from "@/components/page";
import { AddTitleDialog } from "@/components/title-dialog";
import { Button, Fab, IconButton, TextAction } from "@/components/ui/button";
import { EmptyState, SectionHeading } from "@/components/ui/content";
import { SearchField } from "@/components/ui/input";
import type { MenuAction } from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { WatchedConfirmDialog } from "@/components/watched-confirm-dialog";
import { localDateKey, useLocalToday } from "@/hooks/use-local-today";
import { useOperation } from "@/hooks/use-operation";
import {
  usePointerSortable,
  type SortableLocation,
  type SortableTarget,
} from "@/hooks/use-pointer-sortable";
import { useSessionLibraryView } from "@/hooks/use-session-library-view";
import { DEFAULT_DISPLAY, gridColumnsOf } from "@/lib/display-preferences";
import {
  LIBRARY_SORTS,
  filterLibraryItems,
  isAlsoWatching,
  sortLibraryItems,
  uniqueTags,
  type LibraryFilters,
  type LibrarySort,
} from "@/lib/library-filters";
import { libraryStatusLabels, libraryStatuses } from "@/lib/library-status";
import type { WebLibraryItem } from "@/types";

type Status = WebLibraryItem["status"];

const NO_FILTERS: LibraryFilters = {
  media: "all",
  minimum: 0,
  status: "all",
  tags: [],
};

const MEDIA_OPTIONS = [
  { value: "all", label: "All types" },
  { value: "movie", label: "Movies" },
  { value: "tv", label: "TV shows" },
  { value: "anime", label: "Anime" },
] as const;

const STATUS_OPTIONS = [
  { value: "all", label: "All statuses" },
  ...libraryStatuses.map((value) => ({
    value,
    label: libraryStatusLabels[value],
  })),
];

export function LibraryPage() {
  const runOperation = useOperation();
  const toast = useToast();
  const items = useQuery(api.library.items.listItems, {});
  const settings = useQuery(api.settings.getSettings, {});
  const setSettings = useMutation(api.settings.setSettings);
  const reorderItem = useMutation(api.library.ordering.reorderItem);
  const moveItemToWatched = useAction(
    api.library.seasonWatched.moveItemToWatched,
  );
  const { view, setView } = useSessionLibraryView(
    settings?.defaultView ?? DEFAULT_DISPLAY.defaultView,
  );
  const display: LibraryDisplay = {
    view,
    gridColumns: gridColumnsOf(settings?.gridColumns),
    listColumns: settings?.listColumns === 2 ? 2 : 1,
    listTextSize: settings?.listTextSize ?? DEFAULT_DISPLAY.listTextSize,
    listSpacing: settings?.listSpacing ?? DEFAULT_DISPLAY.listSpacing,
    posterLabels: settings?.posterLabels ?? DEFAULT_DISPLAY.posterLabels,
  };
  const today = useLocalToday();
  const automaticAiring = settings?.airingInWatching !== false;

  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<LibraryFilters>(NO_FILTERS);
  const [sort, setSort] = useState<LibrarySort>("custom");
  const [orders, setOrders] = useState<Partial<Record<Status, string[]>>>({});
  const [moving, setMoving] = useState<string>();
  /** A title moving to another section, shown in its new place while the move saves. */
  const [placing, setPlacing] = useState<{
    id: string;
    status: Status;
    index: number;
  }>();
  const movePending = useRef(false);
  const [announcement, setAnnouncement] = useState("");
  const [confirming, setConfirming] = useState<{
    item: WebLibraryItem;
    index?: number;
  }>();

  const allTags = useMemo(
    () => uniqueTags((items ?? []).flatMap((item) => item.tags)),
    [items],
  );
  const alsoWatchingIds = useMemo(
    () =>
      new Set(
        (items ?? [])
          .filter((item) => isAlsoWatching(item, automaticAiring, today))
          .map((item) => String(item._id)),
      ),
    [automaticAiring, items, today],
  );
  const filtered = useMemo(
    () =>
      filterLibraryItems(items ?? [], filters, search, (item) =>
        alsoWatchingIds.has(String(item._id)),
      ),
    [items, filters, search, alsoWatchingIds],
  );
  const visibleIds = useMemo(
    () => new Set(filtered.map((item) => String(item._id))),
    [filtered],
  );
  const filtersActive =
    Boolean(search.trim()) ||
    filters.media !== "all" ||
    filters.status !== "all" ||
    filters.minimum > 0 ||
    filters.tags.length > 0;
  const sorted = sort !== "custom";
  const reorderLocked = filtersActive || sorted;
  const visibleStatuses = libraryStatuses.filter(
    (status) => filters.status === "all" || filters.status === status,
  );

  const statusOf = (item: WebLibraryItem) =>
    placing?.id === String(item._id) ? placing.status : item.status;

  /** A section in saved order, with any move still being saved applied. */
  const ordered = (status: Status) => {
    const section = (items ?? [])
      .filter((item) => statusOf(item) === status)
      .toSorted((left, right) => left.rank - right.rank);
    const order = orders[status];
    const position = (id: string) => {
      const index = order?.indexOf(id) ?? -1;
      return index < 0 ? Number.MAX_SAFE_INTEGER : index;
    };
    const inOrder = order
      ? section.toSorted(
          (left, right) =>
            position(String(left._id)) - position(String(right._id)) ||
            left.rank - right.rank,
        )
      : section;
    if (placing?.status !== status) return inOrder;
    const others = inOrder.filter((item) => String(item._id) !== placing.id);
    const moved = inOrder.find((item) => String(item._id) === placing.id);
    if (moved) others.splice(Math.min(placing.index, others.length), 0, moved);
    return others;
  };

  const move = async (status: Status, from: number, to: number) => {
    const section = ordered(status);
    if (
      reorderLocked ||
      movePending.current ||
      from === to ||
      to < 0 ||
      to >= section.length
    )
      return;
    const next = [...section];
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    next.splice(to, 0, moved);
    setAnnouncement(
      `${moved.title} moved to position ${to + 1} of ${section.length} in ${libraryStatusLabels[status]}.`,
    );
    setOrders((current) => ({
      ...current,
      [status]: next.map((item) => String(item._id)),
    }));
    movePending.current = true;
    setMoving(String(moved._id));
    await runOperation.write(
      Effect.gen(function* () {
        yield* saveLibrary(() =>
          reorderItem({
            itemId: moved._id,
            status,
            ...(next[to - 1] && { beforeId: next[to - 1]._id }),
            ...(next[to + 1] && { afterId: next[to + 1]._id }),
          }),
        );
      }),
      {
        failure: () => toast.show("Couldn’t save the new order"),
        settled: () => {
          setOrders((current) => ({ ...current, [status]: undefined }));
          movePending.current = false;
          setMoving(undefined);
        },
      },
    );
  };

  const moveStatus = async (
    item: WebLibraryItem,
    status: Status,
    targetIndex?: number,
  ) => {
    if (movePending.current || item.status === status) return false;
    const target = ordered(status).filter((entry) => entry._id !== item._id);
    const insertion = Math.max(
      0,
      Math.min(targetIndex ?? target.length, target.length),
    );
    const placed = [...target];
    placed.splice(insertion, 0, item);
    movePending.current = true;
    setMoving(String(item._id));
    setPlacing({ id: String(item._id), status, index: insertion });
    let saved = false;
    await runOperation.write(
      Effect.gen(function* () {
        const placement = {
          itemId: item._id,
          ...(placed[insertion - 1] && { beforeId: placed[insertion - 1]._id }),
          ...(placed[insertion + 1] && { afterId: placed[insertion + 1]._id }),
        };
        if (status === "watched")
          yield* saveLibrary(() =>
            moveItemToWatched({ ...placement, activityDate: localDateKey() }),
          );
        else yield* saveLibrary(() => reorderItem({ ...placement, status }));
      }),
      {
        success: () => {
          saved = true;
          setOrders({});
          toast.show(`Moved to ${libraryStatusLabels[status]}`);
        },
        failure: () =>
          toast.show(
            status === "watched"
              ? "Couldn’t mark every episode watched"
              : "Couldn’t move this title",
          ),
        settled: () => {
          movePending.current = false;
          setMoving(undefined);
          setPlacing(undefined);
        },
      },
    );
    return saved;
  };

  /** Moving to Watched asks first, unless the person turned that off. */
  const requestStatusMove = (
    item: WebLibraryItem,
    status: Status,
    index?: number,
  ) => {
    if (status === "watched" && settings?.confirmWatchedMove !== false) {
      setConfirming({ item, index });
      return;
    }
    void moveStatus(item, status, index);
  };

  const sortable = usePointerSortable({
    onMove: (source: SortableLocation, target: SortableTarget) => {
      const from = libraryStatuses.find((status) => status === source.group);
      const to = libraryStatuses.find((status) => status === target.group);
      if (!from || !to) return;
      if (from === to) {
        // Resolve the dragged title by id, as the section can change during the drag.
        const section = ordered(from);
        const index = section.findIndex(
          (item) => String(item._id) === source.id,
        );
        if (index >= 0)
          void move(from, index, Math.min(target.index, section.length - 1));
        return;
      }
      const item = (items ?? []).find(
        (entry) => String(entry._id) === source.id,
      );
      if (item) requestStatusMove(item, to, target.index);
    },
  });

  const actionsFor = (
    item: WebLibraryItem,
    index: number,
    count: number,
  ): MenuAction[][] => [
    reorderLocked
      ? []
      : [
          {
            key: "up",
            label: "Move up",
            icon: ArrowUp,
            disabled: index === 0 || Boolean(moving),
            onSelect: () => void move(item.status, index, index - 1),
          },
          {
            key: "down",
            label: "Move down",
            icon: ArrowDown,
            disabled: index >= count - 1 || Boolean(moving),
            onSelect: () => void move(item.status, index, index + 1),
          },
        ],
    libraryStatuses
      .filter((status) => status !== item.status)
      .map((status) => ({
        key: `to-${status}`,
        label: `Move to ${libraryStatusLabels[status]}`,
        disabled: Boolean(moving),
        onSelect: () => requestStatusMove(item, status),
      })),
  ];

  const filterSections: FilterSection[] = [
    {
      kind: "single",
      key: "sort",
      label: "Sort by",
      options: LIBRARY_SORTS,
      value: sort,
      defaultValue: "custom",
      onChange: (value) => setSort(value as LibrarySort),
    },
    {
      kind: "single",
      key: "media",
      label: "Type",
      options: MEDIA_OPTIONS,
      value: filters.media,
      defaultValue: "all",
      onChange: (value) =>
        setFilters((current) => ({
          ...current,
          media: value as LibraryFilters["media"],
        })),
    },
    {
      kind: "single",
      key: "status",
      label: "Status",
      options: STATUS_OPTIONS,
      value: filters.status,
      defaultValue: "all",
      onChange: (value) =>
        setFilters((current) => ({
          ...current,
          status: value as LibraryFilters["status"],
        })),
    },
    {
      kind: "rating",
      key: "rating",
      label: "Rating",
      value: filters.minimum,
      onChange: (minimum) => setFilters((current) => ({ ...current, minimum })),
    },
    ...(allTags.length
      ? [
          {
            kind: "multi" as const,
            key: "tags",
            label: "Tags",
            options: allTags.map((tag) => ({ value: tag, label: tag })),
            values: filters.tags,
            onChange: (tags: string[]) =>
              setFilters((current) => ({ ...current, tags })),
          },
        ]
      : []),
  ];

  const loading = items === undefined || settings === undefined;
  const reset = () => {
    setSearch("");
    setFilters(NO_FILTERS);
    setSort("custom");
  };

  return (
    <>
      <PageHeader
        tab
        title="Library"
        center={
          <SearchField
            aria-label="Search your library"
            placeholder="Search library"
            value={search}
            onValueChange={setSearch}
            containerClassName="w-full md:max-w-search"
          />
        }
        actions={
          <>
            {/* Phones keep the app's header (search and filters); the layout lives in Settings. */}
            <IconButton
              aria-label={view === "list" ? "Show posters" : "Show list"}
              className="max-md:hidden"
              onClick={() => setView(view === "list" ? "posters" : "list")}
            >
              {view === "list" ? (
                <Grid3X3 strokeWidth={1.9} />
              ) : (
                <List strokeWidth={1.9} />
              )}
            </IconButton>
            <FilterPanel
              title="Sort and filter"
              label="Sort and filter"
              sections={filterSections}
              // Last in the row on phones, where "Add title" is the floating button instead.
              className="max-md:-mr-2.5"
            />
            <AddTitleDialog>
              <Button size="sm" className="ml-2 max-md:hidden">
                <Plus strokeWidth={2.2} />
                Add title
              </Button>
            </AddTitleDialog>
          </>
        }
      />
      <Page className="pt-2">
        <p aria-live="polite" className="sr-only">
          {announcement}
        </p>
        {reorderLocked && !loading && (
          <div className="mb-4 flex min-h-8 animate-fade-in items-center justify-between gap-3">
            <p aria-live="polite" className="truncate text-meta text-fg-muted">
              {filtered.length} {filtered.length === 1 ? "title" : "titles"}
              {sorted
                ? ` · ${LIBRARY_SORTS.find((option) => option.value === sort)?.label}`
                : ""}
            </p>
            <TextAction onClick={reset}>Reset</TextAction>
          </div>
        )}
        {loading ? (
          <LibrarySkeleton display={display} />
        ) : !items.length ? (
          <EmptyState
            title="Your library is empty"
            detail="Add the shows and movies you’ve watched, are watching or want to watch."
            className="py-24"
          />
        ) : (
          <div
            data-testid={view === "posters" ? "poster-grid" : "library-list"}
            className="grid gap-10"
          >
            {visibleStatuses.map((status) => {
              const own = ordered(status).filter((item) =>
                visibleIds.has(String(item._id)),
              );
              const also =
                status === "watching"
                  ? ordered("watched").filter(
                      (item) =>
                        alsoWatchingIds.has(String(item._id)) &&
                        visibleIds.has(String(item._id)),
                    )
                  : [];
              // In your order, shows also in Watched lead the section in their Watched order and
              // can't be dragged here. Any other sort orders the whole section together.
              const leading = sorted ? [] : also;
              const data = sortLibraryItems(
                sorted ? [...also, ...own] : own,
                sort,
              );
              // Ranks are the saved Watched positions, also while filters hide some titles.
              const savedRank =
                status === "watched"
                  ? new Map(
                      ordered("watched").map((item, index) => [
                        String(item._id),
                        index + 1,
                      ]),
                    )
                  : undefined;
              const count = leading.length + data.length;
              const dropping = sortable.dropGroup === status;
              return (
                <section
                  key={status}
                  {...sortable.groupProps(status)}
                  className="-mx-3 grid gap-3 rounded-lg px-3 py-1"
                >
                  <SectionHeading
                    title={libraryStatusLabels[status]}
                    count={count}
                    size={
                      view === "list" && display.listTextSize === "large"
                        ? "lg"
                        : "md"
                    }
                  />
                  {!count ? (
                    dropping ? (
                      // Opens a place the size of the title, as a section with titles does.
                      <LibraryGrid display={display}>
                        {sortable.gap(status)}
                      </LibraryGrid>
                    ) : sortable.dragging ? (
                      <p className="grid min-h-16 place-items-center rounded-md border border-dashed border-line-strong text-meta text-fg-muted">
                        Drop here
                      </p>
                    ) : (
                      <p className="py-2 text-body text-fg-muted">
                        {filtersActive ? "No matches" : "No titles yet"}
                      </p>
                    )
                  ) : (
                    <LibraryGrid display={display}>
                      {leading.map((item) => (
                        <LibraryCard
                          key={`also-${item._id}`}
                          item={item}
                          display={display}
                          actions={actionsFor(item, 0, 0).slice(1)}
                          // Not draggable, but a title dropped on one lands at the top of the section.
                          drag={{
                            itemProps: sortable.fixedProps(),
                            dragProps: {},
                          }}
                        />
                      ))}
                      {data.map((item, index) => {
                        const location = {
                          group: status,
                          id: String(item._id),
                          index,
                        };
                        const locked = reorderLocked || Boolean(moving);
                        return (
                          <LibraryCard
                            key={item._id}
                            item={item}
                            display={display}
                            rank={savedRank?.get(String(item._id))}
                            actions={actionsFor(item, index, data.length)}
                            drag={
                              statusOf(item) === status
                                ? {
                                    itemProps: sortable.itemProps(location),
                                    dragProps: sortable.dragProps(
                                      location,
                                      locked,
                                    ),
                                  }
                                : undefined
                            }
                            onKeyboardMove={
                              locked
                                ? undefined
                                : (direction) =>
                                    void move(status, index, index + direction)
                            }
                          />
                        );
                      })}
                      {sortable.gap(status)}
                    </LibraryGrid>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </Page>
      <AddTitleDialog>
        <Fab aria-label="Add title">
          <Plus strokeWidth={2.2} />
        </Fab>
      </AddTitleDialog>
      <WatchedConfirmDialog
        item={confirming?.item}
        pending={Boolean(moving)}
        onCancel={() => setConfirming(undefined)}
        onConfirm={(item, { dontAskAgain }) => {
          void (async () => {
            let saved = false;
            try {
              saved = await moveStatus(item, "watched", confirming?.index);
            } finally {
              // Closed as soon as the move settles, so it can't be confirmed twice while the
              // preference saves.
              setConfirming(undefined);
            }
            if (saved && dontAskAgain)
              await setSettings({ confirmWatchedMove: false }).catch(() =>
                toast.show("Couldn’t save that preference"),
              );
          })();
        }}
      />
    </>
  );
}

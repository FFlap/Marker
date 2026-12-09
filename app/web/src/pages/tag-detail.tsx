import { useMemo, useRef, useState } from "react";
import { Effect } from "effect";
import { useAction, useMutation, useQuery } from "convex/react";
import { useNavigate, useParams } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowUp,
  EllipsisVertical,
  Globe2,
  Grid3X3,
  List,
  LockKeyhole,
  Plus,
} from "lucide-react";
import { api } from "@marker/shared/api";
import { saveLibrary } from "@marker/shared/clientEffects";
import {
  FilterPanel,
  NO_FILTERS,
  titleFilterSections,
} from "@/components/filter-panel";
import {
  LibraryCard,
  LibraryGrid,
  LibrarySkeleton,
  type LibraryDisplay,
} from "@/components/library-items";
import { Page, PageHeader } from "@/components/page";
import { Button, Fab, IconButton, TextAction } from "@/components/ui/button";
import { SectionHeading } from "@/components/ui/content";
import { Radio } from "@/components/ui/controls";
import { SearchField } from "@/components/ui/input";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuTrigger,
  type MenuAction,
} from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { WatchedConfirmDialog } from "@/components/watched-confirm-dialog";
import { localDateKey, useLocalToday } from "@/hooks/use-local-today";
import { useOperation } from "@/hooks/use-operation";
import {
  usePointerSortable,
  type SortableLocation,
  type SortableTarget,
} from "@/hooks/use-pointer-sortable";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useSessionLibraryView } from "@/hooks/use-session-library-view";
import { DEFAULT_DISPLAY, gridColumnsOf } from "@/lib/display-preferences";
import {
  filterLibraryItems,
  isAlsoWatching,
  normalizeTag,
  type LibraryFilters,
} from "@/lib/library-filters";
import { libraryStatusLabels, libraryStatuses } from "@/lib/library-status";
import type { WebLibraryItem } from "@/types";

type Status = WebLibraryItem["status"];
type RankedItem = WebLibraryItem & { tagRank?: number };

/** Who can see a tag: public (on your profile and in Explore) or only you. */
function VisibilityMenu({
  tag,
  className,
}: {
  tag: string;
  className?: string;
}) {
  const runOperation = useOperation();
  const toast = useToast();
  const visibility = useQuery(api.tags.visibility, { tag });
  const setVisibility = useMutation(api.tags.setVisibility);
  const [pending, setPending] = useState(false);
  const update = (isPublic: boolean) => {
    if (pending || visibility?.isPublic === isPublic) return;
    setPending(true);
    void runOperation.write(
      saveLibrary(() => setVisibility({ tag, isPublic })),
      {
        success: () =>
          toast.show(isPublic ? `${tag} is public` : `${tag} is private`),
        failure: () => toast.show("Couldn’t update who can see this tag"),
        settled: () => setPending(false),
      },
    );
  };
  const options = [
    {
      value: true,
      label: "Public",
      detail: "On your profile and in Explore",
      icon: Globe2,
    },
    { value: false, label: "Private", detail: "Only you", icon: LockKeyhole },
  ];
  return (
    <Menu modal={false}>
      <MenuTrigger asChild>
        <IconButton aria-label={`Who can see ${tag}`} className={className}>
          <EllipsisVertical strokeWidth={2} />
        </IconButton>
      </MenuTrigger>
      <MenuContent className="w-[300px]">
        <MenuLabel>Who can see {tag}</MenuLabel>
        {options.map((option) => (
          <MenuItem
            key={option.label}
            role="menuitemradio"
            aria-checked={visibility?.isPublic === option.value}
            disabled={pending || visibility === undefined}
            onSelect={(event) => {
              event.preventDefault();
              update(option.value);
            }}
            className="min-h-14 py-2.5"
          >
            <option.icon strokeWidth={1.8} />
            <span className="grid flex-1 gap-0.5">
              <span className="text-label text-fg">{option.label}</span>
              <span className="text-meta font-normal text-fg-muted">
                {option.detail}
              </span>
            </span>
            <Radio selected={visibility?.isPublic === option.value} />
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

export function TagDetailPage() {
  const { tag } = useParams({ from: "/app/tags/$tag" });
  return <TagDetail key={tag} tag={tag} />;
}

/** One of your tags: its titles by status, in the order you give them for this tag. */
function TagDetail({ tag }: { tag: string }) {
  const runOperation = useOperation();
  const toast = useToast();
  const navigate = useNavigate();
  const library = useQuery(api.library.items.listItems, {});
  const rankQuery = useQuery(api.library.items.listTagRanks, { tag });
  const settings = useQuery(api.settings.getSettings, {});
  const today = useLocalToday();
  const automaticAiring = settings?.airingInWatching !== false;
  const setSettings = useMutation(api.settings.setSettings);
  const reorderTagItem = useMutation(api.library.ordering.reorderTagItem);
  const reorderItem = useMutation(api.library.ordering.reorderItem);
  const moveItemToWatched = useAction(
    api.library.seasonWatched.moveItemToWatched,
  );
  const { view, setView } = useSessionLibraryView(
    settings?.defaultView ?? DEFAULT_DISPLAY.defaultView,
  );
  // From tablet widths up the header holds the layout switch and Add title. The search and
  // filter join it only on wide screens: a tag's name can be long, so on tablets and phones
  // they take their own row beneath it.
  const roomy = useMediaQuery("(min-width: 768px)");
  const wide = useMediaQuery("(min-width: 1024px)");
  const display: LibraryDisplay = {
    view,
    gridColumns: gridColumnsOf(settings?.gridColumns),
    listColumns: settings?.listColumns === 2 ? 2 : 1,
    listTextSize: settings?.listTextSize ?? DEFAULT_DISPLAY.listTextSize,
    listSpacing: settings?.listSpacing ?? DEFAULT_DISPLAY.listSpacing,
    posterLabels: settings?.posterLabels ?? DEFAULT_DISPLAY.posterLabels,
  };
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<LibraryFilters>(NO_FILTERS);
  const [orders, setOrders] = useState<Partial<Record<Status, string[]>>>({});
  const [moving, setMoving] = useState<string>();
  /** A title moving to another section, shown in its new place while the move saves. */
  const [placing, setPlacing] = useState<{
    id: string;
    status: Status;
    index: number;
  }>();
  const movePending = useRef(false);
  const [confirming, setConfirming] = useState<{
    item: RankedItem;
    index?: number;
  }>();

  const ranked = useMemo<RankedItem[]>(() => {
    const rankById = new Map(
      (rankQuery ?? []).map((entry) => [String(entry.itemId), entry.rank]),
    );
    const key = normalizeTag(tag);
    return (library ?? [])
      .filter((item) => item.tags.some((entry) => normalizeTag(entry) === key))
      .map((item) =>
        Object.assign({}, item, { tagRank: rankById.get(String(item._id)) }),
      )
      .toSorted(
        (left, right) =>
          (left.tagRank ?? Number.MAX_SAFE_INTEGER) -
            (right.tagRank ?? Number.MAX_SAFE_INTEGER) ||
          left.rank - right.rank,
      );
  }, [library, rankQuery, tag]);
  /** A watched show that is also listed under Watching, as in Library. */
  const alsoWatching = (item: RankedItem) =>
    isAlsoWatching(item, automaticAiring, today);
  const filtered = useMemo(
    () =>
      filterLibraryItems(ranked, filters, search, (item) =>
        isAlsoWatching(item, automaticAiring, today),
      ),
    [automaticAiring, filters, ranked, search, today],
  );
  const filtersActive =
    Boolean(search.trim()) ||
    filters.media !== "all" ||
    filters.status !== "all" ||
    filters.minimum > 0;

  const statusOf = (item: RankedItem) =>
    placing?.id === String(item._id) ? placing.status : item.status;

  const ordered = (status: Status, source: RankedItem[] = ranked) => {
    const items = source.filter((item) => statusOf(item) === status);
    const order = orders[status];
    const position = (id: string) => {
      const index = order?.indexOf(id) ?? -1;
      return index < 0 ? Number.MAX_SAFE_INTEGER : index;
    };
    const inOrder = order
      ? items.toSorted(
          (left, right) =>
            position(String(left._id)) - position(String(right._id)) ||
            left.rank - right.rank,
        )
      : items;
    if (placing?.status !== status) return inOrder;
    const others = inOrder.filter((item) => String(item._id) !== placing.id);
    const moved = inOrder.find((item) => String(item._id) === placing.id);
    if (moved) others.splice(Math.min(placing.index, others.length), 0, moved);
    return others;
  };

  const move = async (status: Status, from: number, to: number) => {
    const items = ordered(status);
    if (
      filtersActive ||
      movePending.current ||
      to < 0 ||
      to >= items.length ||
      from === to
    )
      return;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    next.splice(to, 0, moved);
    setOrders((current) => ({
      ...current,
      [status]: next.map((item) => String(item._id)),
    }));
    movePending.current = true;
    setMoving(String(moved._id));
    await runOperation.write(
      Effect.gen(function* () {
        yield* saveLibrary(() =>
          reorderTagItem({
            tag,
            itemId: moved._id,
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
    item: RankedItem,
    status: Status,
    targetIndex?: number,
  ) => {
    if (movePending.current || item.status === status) return false;
    const target = (library ?? [])
      .filter((entry) => entry.status === status && entry._id !== item._id)
      .toSorted((left, right) => left.rank - right.rank);
    // In Library it joins the end of the new section; in this tag it goes where it was dropped.
    const tagSection = ordered(status).filter(
      (entry) => entry._id !== item._id,
    );
    const insertion = Math.max(
      0,
      Math.min(targetIndex ?? tagSection.length, tagSection.length),
    );
    movePending.current = true;
    setMoving(String(item._id));
    setPlacing({ id: String(item._id), status, index: insertion });
    let saved = false;
    let placed = true;
    await runOperation.write(
      Effect.gen(function* () {
        const placement = {
          itemId: item._id,
          ...(target.at(-1) && { beforeId: target.at(-1)!._id }),
        };
        if (status === "watched")
          yield* saveLibrary(() =>
            moveItemToWatched({ ...placement, activityDate: localDateKey() }),
          );
        else yield* saveLibrary(() => reorderItem({ ...placement, status }));
        placed = yield* saveLibrary(() =>
          reorderTagItem({
            tag,
            itemId: item._id,
            ...(tagSection[insertion - 1] && {
              beforeId: tagSection[insertion - 1]._id,
            }),
            ...(tagSection[insertion] && {
              afterId: tagSection[insertion]._id,
            }),
          }),
        ).pipe(
          Effect.as(true),
          Effect.catchTag("LibraryError", () => Effect.succeed(false)),
        );
      }),
      {
        success: () => {
          saved = true;
          setOrders({});
          toast.show(
            placed
              ? `Moved to ${libraryStatusLabels[status]}`
              : "Moved, but its place in this tag couldn’t be saved",
          );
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

  const requestStatusMove = (
    item: RankedItem,
    status: Status,
    index?: number,
  ) => {
    if (status === "watched" && settings?.confirmWatchedMove !== false)
      setConfirming({ item, index });
    else void moveStatus(item, status, index);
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
      const item = ranked.find((entry) => String(entry._id) === source.id);
      if (item) requestStatusMove(item, to, target.index);
    },
  });

  const actionsFor = (
    item: RankedItem,
    index: number,
    count: number,
  ): MenuAction[][] => [
    filtersActive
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

  const sections = titleFilterSections(filters, setFilters);

  const loading =
    library === undefined || rankQuery === undefined || settings === undefined;
  const searchField = (
    <SearchField
      aria-label={`Search titles in ${tag}`}
      placeholder={`Search ${tag}`}
      value={search}
      onValueChange={setSearch}
      containerClassName={wide ? "w-full max-w-search" : "flex-1"}
    />
  );
  const filterPanel = (
    <FilterPanel
      title="Filter titles"
      label="Filter titles"
      sections={sections}
      // In its own row it ends the row at the gutter, under the menu, as Library's does.
      className={wide ? undefined : "-mr-2.5"}
    />
  );
  const openAdd = () =>
    void navigate({ to: "/tags/$tag/add", params: { tag } });
  return (
    <>
      <PageHeader
        title={tag || "Tag"}
        back="always"
        backFallback="/tags"
        center={wide ? searchField : undefined}
        actions={
          <>
            {roomy && (
              <>
                <IconButton
                  aria-label={view === "list" ? "Show posters" : "Show list"}
                  onClick={() => setView(view === "list" ? "posters" : "list")}
                >
                  {view === "list" ? (
                    <Grid3X3 strokeWidth={1.9} />
                  ) : (
                    <List strokeWidth={1.9} />
                  )}
                </IconButton>
                {wide && filterPanel}
              </>
            )}
            {/* Last in the row on phones, where adding titles is the floating button. */}
            <VisibilityMenu
              tag={tag}
              className={roomy ? undefined : "-mr-2.5"}
            />
            {roomy && (
              <Button size="sm" className="ml-2" onClick={openAdd}>
                <Plus strokeWidth={2.2} />
                Add title
              </Button>
            )}
          </>
        }
      />
      <Page className={roomy ? "pt-2" : "pt-1"}>
        {!wide && (
          <div className="mb-6 flex items-center gap-2">
            {searchField}
            {filterPanel}
          </div>
        )}
        {filtersActive && !loading && (
          <div className="mb-4 flex min-h-8 animate-fade-in items-center justify-between gap-3">
            <p aria-live="polite" className="text-meta text-fg-muted">
              {filtered.length} {filtered.length === 1 ? "title" : "titles"}
            </p>
            <TextAction
              onClick={() => {
                setSearch("");
                setFilters(NO_FILTERS);
              }}
            >
              Reset
            </TextAction>
          </div>
        )}
        {loading ? (
          <LibrarySkeleton display={display} />
        ) : (
          <div className="grid gap-10">
            {libraryStatuses
              .filter(
                (status) =>
                  filters.status === "all" || filters.status === status,
              )
              .map((status) => {
                const all = ordered(status);
                const items = ordered(status, filtered);
                // As in Library: watched shows also under Watching lead it, in their Watched
                // order, and can't be dragged here.
                const also =
                  status === "watching"
                    ? ordered("watched", filtered).filter(alsoWatching)
                    : [];
                const dropping = sortable.dropGroup === status;
                return (
                  <section
                    key={status}
                    {...sortable.groupProps(status)}
                    className="-mx-3 grid gap-3 rounded-lg px-3 py-1"
                  >
                    <SectionHeading
                      title={libraryStatusLabels[status]}
                      count={also.length + items.length}
                      size={
                        view === "list" && display.listTextSize === "large"
                          ? "lg"
                          : "md"
                      }
                    />
                    {also.length || items.length ? (
                      <LibraryGrid display={display}>
                        {also.map((item) => (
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
                        {items.map((item, index) => {
                          const location = {
                            group: status,
                            id: String(item._id),
                            index,
                          };
                          const locked = filtersActive || Boolean(moving);
                          return (
                            <LibraryCard
                              key={item._id}
                              item={item}
                              display={display}
                              rank={
                                status === "watched"
                                  ? all.indexOf(item) + 1
                                  : undefined
                              }
                              actions={actionsFor(item, index, items.length)}
                              drag={{
                                itemProps: sortable.itemProps(location),
                                dragProps: sortable.dragProps(location, locked),
                              }}
                              onKeyboardMove={
                                locked
                                  ? undefined
                                  : (direction) =>
                                      void move(
                                        status,
                                        index,
                                        index + direction,
                                      )
                              }
                            />
                          );
                        })}
                        {sortable.gap(status)}
                      </LibraryGrid>
                    ) : dropping ? (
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
                        {filtersActive
                          ? "No matches"
                          : "Drag a title here to move it"}
                      </p>
                    )}
                  </section>
                );
              })}
          </div>
        )}
      </Page>
      <Fab
        aria-label={`Add titles to ${tag}`}
        className="bottom-[calc(20px+env(safe-area-inset-bottom))]"
        onClick={openAdd}
      >
        <Plus strokeWidth={2.2} />
      </Fab>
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

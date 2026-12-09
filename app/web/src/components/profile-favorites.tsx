import { Effect } from "effect";
import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Minus, Plus, Trash2 } from "lucide-react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@marker/shared/api";
import { saveLibrary } from "@marker/shared/clientEffects";
import type { Id } from "@marker/shared/dataModel";
import { IconButton, Button, TextAction } from "@/components/ui/button";
import { PosterImage, Skeleton } from "@/components/ui/content";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import { SearchField } from "@/components/ui/input";
import {
  ActionMenu,
  ContextActions,
  type MenuAction,
} from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import { useOperation } from "@/hooks/use-operation";
import {
  usePointerSortable,
  type SortableLocation,
  type SortableTarget,
} from "@/hooks/use-pointer-sortable";
import { DEFAULT_DISPLAY, posterGrid } from "@/lib/display-preferences";
import { cn } from "@/lib/utils";

const favoritesGrid = posterGrid(DEFAULT_DISPLAY.gridColumns);

type MediaType = "movie" | "tv";
type FavoriteSection = MediaType | "anime";

export type Favorite = {
  _id: string;
  title: string;
  mediaType: MediaType;
  isAnime: boolean;
  posterPath?: string;
  rank: number;
};

const sections: {
  section: FavoriteSection;
  title: string;
  plural: string;
  singular: string;
}[] = [
  { section: "tv", title: "TV shows", plural: "TV shows", singular: "TV show" },
  { section: "anime", title: "Anime", plural: "anime", singular: "anime" },
  { section: "movie", title: "Movies", plural: "movies", singular: "movie" },
];

const favoriteSection = (
  favorite: Pick<Favorite, "isAnime" | "mediaType">,
): FavoriteSection => (favorite.isAnime ? "anime" : favorite.mediaType);

/**
 * Favorite TV shows, anime and movies as poster shelves. On your own profile a shelf is
 * reordered by dragging a poster (or Alt+arrow keys, or its menu) and edited in a dialog.
 */
export function ProfileFavorites({
  favorites,
  interactive = true,
}: {
  favorites: Favorite[];
  interactive?: boolean;
}) {
  const runOperation = useOperation();
  const toast = useToast();
  const [pickerType, setPickerType] = useState<FavoriteSection>();
  const [search, setSearch] = useState("");
  // While the picker covers the page, a failure shows inside it instead of a toast behind it.
  const [pickerError, setPickerError] = useState<string>();
  // Each opening of the picker is its own session. A save that fails shows inside the picker only
  // while the session it started in is still open (not a later one), and as a toast otherwise.
  const pickerSession = useRef<number | undefined>(undefined);
  const pickerSessions = useRef(0);
  const openPicker = (section: FavoriteSection | undefined) => {
    pickerSessions.current += 1;
    pickerSession.current =
      section === undefined ? undefined : pickerSessions.current;
    setPickerError(undefined);
    setSearch("");
    setPickerType(section);
  };
  const reportFailure = (message: string, session: number | undefined) => {
    if (session !== undefined && pickerSession.current === session)
      setPickerError(message);
    else toast.show(message);
  };
  const eligible = useQuery(
    api.profileFavorites.eligible,
    interactive && pickerType !== undefined
      ? { search: search.trim() || undefined, section: pickerType }
      : "skip",
  );
  const addFavorite = useMutation(api.profileFavorites.add);
  const removeFavorite = useMutation(api.profileFavorites.remove);
  const reorderFavorite = useMutation(api.profileFavorites.reorder);
  const [pendingId, setPendingId] = useState<string>();
  // The ref turns away a second move in the same moment; the state locks the controls until the
  // save settles.
  const reorderPending = useRef(false);
  const [reordering, setReordering] = useState(false);
  const [orders, setOrders] = useState<
    Partial<Record<FavoriteSection, string[]>>
  >({});
  const persisted = useMemo(
    () => favorites.toSorted((left, right) => left.rank - right.rank),
    [favorites],
  );

  const displayedFor = (section: FavoriteSection) => {
    const group = persisted.filter(
      (favorite) => favoriteSection(favorite) === section,
    );
    const order = orders[section];
    if (
      !order ||
      order.length !== group.length ||
      order.some((id) => !group.some((item) => item._id === id))
    )
      return group;
    return order
      .map((id) => group.find((favorite) => favorite._id === id))
      .filter((favorite): favorite is Favorite => favorite !== undefined);
  };

  const move = async (section: FavoriteSection, from: number, to: number) => {
    const displayed = displayedFor(section);
    if (
      reorderPending.current ||
      from === to ||
      to < 0 ||
      to >= displayed.length
    )
      return;
    const next = [...displayed];
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    next.splice(to, 0, moved);
    reorderPending.current = true;
    setReordering(true);
    setOrders((current) => ({
      ...current,
      [section]: next.map((favorite) => favorite._id),
    }));
    await runOperation.write(
      Effect.gen(function* () {
        yield* saveLibrary(() =>
          reorderFavorite({
            itemId: moved._id as Id<"items">,
            ...(next[to - 1] && { beforeId: next[to - 1]._id as Id<"items"> }),
            ...(next[to + 1] && { afterId: next[to + 1]._id as Id<"items"> }),
          }),
        );
      }),
      {
        failure: () => toast.show("Couldn’t save the new order"),
        settled: () => {
          setOrders((current) => ({ ...current, [section]: undefined }));
          reorderPending.current = false;
          setReordering(false);
        },
      },
    );
  };

  const remove = async (favorite: Favorite) => {
    if (pendingId) return;
    const session = pickerSession.current;
    setPendingId(favorite._id);
    setPickerError(undefined);
    await runOperation.write(
      Effect.gen(function* () {
        yield* saveLibrary(() =>
          removeFavorite({ itemId: favorite._id as Id<"items"> }),
        );
      }),
      {
        success: () =>
          setOrders((current) => ({
            ...current,
            [favoriteSection(favorite)]: undefined,
          })),
        failure: () => reportFailure("Couldn’t remove this favorite", session),
        settled: () => setPendingId(undefined),
      },
    );
  };

  const add = async (itemId: Id<"items">) => {
    if (pendingId || !pickerType) return;
    const session = pickerSession.current;
    setPendingId(itemId);
    setPickerError(undefined);
    await runOperation.write(
      Effect.gen(function* () {
        yield* saveLibrary(() => addFavorite({ itemId }));
      }),
      {
        success: () =>
          setOrders((current) => ({ ...current, [pickerType]: undefined })),
        failure: () => reportFailure("Couldn’t add this favorite", session),
        settled: () => setPendingId(undefined),
      },
    );
  };

  const sortable = usePointerSortable({
    // Each shelf keeps its own kind of title.
    crossGroups: false,
    onMove: (source: SortableLocation, target: SortableTarget) => {
      if (source.group !== target.group) return;
      const section = sections.find(
        (entry) => entry.section === source.group,
      )?.section;
      if (!section) return;
      // Resolve the dragged poster by id, as the shelf can change during the drag.
      const displayed = displayedFor(section);
      const from = displayed.findIndex(
        (favorite) => favorite._id === source.id,
      );
      if (from >= 0)
        void move(section, from, Math.min(target.index, displayed.length - 1));
    },
  });

  const picker = sections.find((entry) => entry.section === pickerType);
  const current = pickerType ? displayedFor(pickerType) : [];
  const query = search.trim().toLocaleLowerCase();
  const currentMatches = query
    ? current.filter((favorite) =>
        favorite.title.toLocaleLowerCase().includes(query),
      )
    : current;
  const addable = eligible?.filter(
    (item) => favoriteSection(item) === pickerType,
  );

  return (
    <section aria-labelledby="favorites-heading" className="grid gap-8">
      {/* A step above the section headings, as it heads the three groups below it. */}
      <h2 id="favorites-heading" className="text-section-title-lg text-fg">
        Favorites
      </h2>
      {sections.map(({ section, title, plural, singular }) => {
        const displayed = displayedFor(section);
        return (
          <section
            key={section}
            aria-labelledby={`favorite-${section}-heading`}
            className="-m-2 grid gap-3 rounded-lg p-2 transition-colors duration-fast"
            {...sortable.groupProps(section)}
          >
            <div className="flex min-h-8 items-center justify-between gap-3">
              {/* White like every section heading, two steps below "Favorites" so the groups read as its parts. */}
              <h3
                id={`favorite-${section}-heading`}
                className="flex items-baseline gap-2 text-row-title text-fg"
              >
                {title}
                <span className="text-label font-medium tabular-nums text-fg-muted">
                  {displayed.length}
                </span>
              </h3>
              {interactive && (
                <TextAction
                  className="text-fg-secondary"
                  aria-label={
                    displayed.length
                      ? `Edit favorite ${plural}`
                      : `Add a favorite ${singular}`
                  }
                  onClick={() => openPicker(section)}
                >
                  {displayed.length ? "Edit" : "Add"}
                </TextAction>
              )}
            </div>
            {displayed.length ? (
              // Same poster size and gaps as the library's default poster grid.
              <div
                className={favoritesGrid.className}
                style={favoritesGrid.style}
              >
                {displayed.map((favorite, index) => (
                  <FavoriteCard
                    key={favorite._id}
                    favorite={favorite}
                    interactive={interactive}
                    drag={
                      interactive
                        ? {
                            itemProps: sortable.itemProps({
                              group: section,
                              id: favorite._id,
                              index,
                            }),
                            dragProps: sortable.dragProps(
                              { group: section, id: favorite._id, index },
                              Boolean(pendingId) || reordering,
                            ),
                          }
                        : undefined
                    }
                    // Off while a reorder saves, as dragging and the menu are.
                    onMove={
                      reordering
                        ? undefined
                        : (direction) =>
                            void move(section, index, index + direction)
                    }
                    actions={[
                      [
                        ...(index > 0
                          ? [
                              {
                                key: "left",
                                label: "Move left",
                                icon: ArrowLeft,
                                disabled: reordering,
                                onSelect: () =>
                                  void move(section, index, index - 1),
                              },
                            ]
                          : []),
                        ...(index < displayed.length - 1
                          ? [
                              {
                                key: "right",
                                label: "Move right",
                                icon: ArrowRight,
                                disabled: reordering,
                                onSelect: () =>
                                  void move(section, index, index + 1),
                              },
                            ]
                          : []),
                      ],
                      [
                        {
                          key: "remove",
                          label: "Remove from favorites",
                          icon: Trash2,
                          tone: "danger",
                          onSelect: () => void remove(favorite),
                        },
                      ],
                    ]}
                  />
                ))}
              </div>
            ) : (
              <p className="text-body text-fg-muted">None yet</p>
            )}
          </section>
        );
      })}

      <Dialog
        open={pickerType !== undefined}
        onOpenChange={(open) => {
          if (!open) openPicker(undefined);
        }}
      >
        <DialogContent className="h-[min(680px,calc(100dvh-32px))]">
          <DialogHeader title={`Favorite ${picker?.title ?? "titles"}`} />
          <div className="px-6 pb-2 pt-2">
            <SearchField
              aria-label="Search titles"
              placeholder="Search titles"
              value={search}
              onValueChange={setSearch}
            />
          </div>
          <DialogBody className="content-start gap-1 px-3">
            {pickerError && (
              <p role="alert" className="px-3 pb-2 text-meta text-danger">
                {pickerError}
              </p>
            )}
            {currentMatches.length > 0 && (
              <>
                <PickerGroup>Your favorites</PickerGroup>
                {currentMatches.map((favorite) => (
                  <div
                    key={favorite._id}
                    className="flex min-h-[72px] items-center gap-3 rounded-md px-3"
                  >
                    <PosterImage
                      path={favorite.posterPath}
                      title={favorite.title}
                      rounded="xs"
                      className="w-10 shrink-0"
                    />
                    <span className="min-w-0 flex-1 line-clamp-2 text-body font-medium text-fg">
                      {favorite.title}
                    </span>
                    <IconButton
                      aria-label={`Remove ${favorite.title} from favorites`}
                      disabled={pendingId === favorite._id}
                      onClick={() => void remove(favorite)}
                    >
                      <Minus strokeWidth={2} />
                    </IconButton>
                  </div>
                ))}
              </>
            )}
            {addable === undefined ? (
              <div className="grid gap-1">
                {Array.from({ length: 5 }, (_, index) => (
                  <span
                    key={index}
                    className="flex min-h-[72px] items-center gap-3 px-3"
                  >
                    <Skeleton className="aspect-[2/3] w-10 rounded-xs" />
                    <Skeleton className="h-3.5 w-2/5 rounded-full" />
                  </span>
                ))}
              </div>
            ) : addable.length ? (
              <>
                <PickerGroup
                  className={cn(currentMatches.length > 0 && "mt-4")}
                >
                  Add from watched
                </PickerGroup>
                {addable.map((item) => (
                  <button
                    key={item._id}
                    type="button"
                    aria-label={`Add ${item.title} to favorites`}
                    disabled={pendingId === item._id}
                    onClick={() => void add(item._id)}
                    className="flex min-h-[72px] items-center gap-3 rounded-md px-3 text-left transition-colors duration-fast hover:bg-elevated disabled:opacity-45"
                  >
                    <PosterImage
                      path={item.posterPath}
                      title={item.title}
                      rounded="xs"
                      className="w-10 shrink-0"
                    />
                    <span className="min-w-0 flex-1 line-clamp-2 text-body font-medium text-fg">
                      {item.title}
                    </span>
                    <span className="grid size-icon-md place-items-center text-fg">
                      <Plus className="size-[19px]" strokeWidth={2} />
                    </span>
                  </button>
                ))}
              </>
            ) : query ? (
              currentMatches.length === 0 && (
                <p className="px-3 py-10 text-center text-body text-fg-muted">
                  No matching titles
                </p>
              )
            ) : (
              <p className="px-3 py-10 text-center text-body text-fg-muted">
                No more watched {picker?.plural ?? "titles"} to add
              </p>
            )}
          </DialogBody>
          <DialogFooter>
            <Button size="lg" onClick={() => openPicker(undefined)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

function PickerGroup({
  children,
  className,
}: {
  children: string;
  className?: string;
}) {
  return (
    <h3 className={cn("px-3 pb-1 pt-2 text-label text-fg-muted", className)}>
      {children}
    </h3>
  );
}

function FavoriteCard({
  favorite,
  interactive,
  drag,
  actions,
  onMove,
}: {
  favorite: Favorite;
  interactive: boolean;
  drag?: {
    itemProps: Record<string, string | undefined>;
    dragProps: Record<string, unknown>;
  };
  actions: readonly (readonly MenuAction[])[];
  onMove?: (direction: -1 | 1) => void;
}) {
  const onKeyDown =
    interactive && onMove
      ? (event: KeyboardEvent<HTMLElement>) => {
          if (!event.altKey) return;
          const direction =
            event.key === "ArrowLeft" || event.key === "ArrowUp"
              ? -1
              : event.key === "ArrowRight" || event.key === "ArrowDown"
                ? 1
                : 0;
          if (!direction) return;
          event.preventDefault();
          onMove(direction);
        }
      : undefined;
  const card = (
    <div
      {...drag?.itemProps}
      {...drag?.dragProps}
      className="group/card relative min-w-0"
    >
      <Link
        to="/item/$itemId"
        params={{ itemId: favorite._id }}
        draggable={false}
        onKeyDown={onKeyDown}
        aria-keyshortcuts={
          onKeyDown ? "Alt+ArrowLeft Alt+ArrowRight" : undefined
        }
        className="block rounded-sm"
      >
        <PosterImage
          path={favorite.posterPath}
          title={favorite.title}
          className="transition-[filter] duration-base ease-out group-hover/card:brightness-110"
        />
        <span className="mt-2 line-clamp-2 text-meta font-semibold text-fg">
          {favorite.title}
        </span>
      </Link>
      {interactive && (
        <ActionMenu
          label={`Actions for ${favorite.title}`}
          groups={actions}
          className="absolute right-1.5 top-1.5 bg-bg/70 text-fg opacity-0 backdrop-blur-md transition-opacity duration-fast hover:bg-bg/90 focus-visible:opacity-100 group-hover/card:opacity-100 data-[state=open]:opacity-100 [@media(hover:none)]:hidden"
        />
      )}
    </div>
  );
  return interactive ? (
    <ContextActions groups={actions}>{card}</ContextActions>
  ) : (
    card
  );
}

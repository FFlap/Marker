import { useTaskState } from "@/hooks/use-task-state";
import { localDateKey } from "@/hooks/use-local-today";
import { Effect } from "effect";
import { touchMetadata, saveLibrary } from "@marker/shared/clientEffects";
import { useOperation } from "@/hooks/use-operation";
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useAction, useMutation, useQuery } from "convex/react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { api } from "@marker/shared/api";
import { Button, IconButton } from "@/components/ui/button";
import {
  Chip,
  EmptyState,
  PosterImage,
  Skeleton,
} from "@/components/ui/content";
import { SearchField } from "@/components/ui/input";
import {
  LibraryEntryControls,
  type EntryDraft,
} from "@/components/library-entry-controls";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import {
  TITLE_SEARCH_MAX_LENGTH,
  titleRuntime,
  type SearchResult,
} from "@/lib/catalog";
import { useTitleSearch } from "@/hooks/use-title-search";

const initialDraft: EntryDraft = {
  status: "watchlist",
  rating: undefined,
  timesWatched: 0,
  tags: [],
};

type MediaFilter = "all" | "movie" | "tv";
const mediaFilters: { value: MediaFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "movie", label: "Movies" },
  { value: "tv", label: "TV shows" },
];

function useDebounced(value: string, delay: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [delay, value]);
  return debounced;
}

/** One search result: poster, title, then year and kind. Saved titles open their entry. */
function ResultRow({
  result,
  inLibrary,
  onSelect,
}: {
  result: SearchResult;
  inLibrary: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-label={[
        inLibrary ? `Open ${result.title}` : `Select ${result.title}`,
        result.releaseDate?.slice(0, 4),
        result.mediaType === "movie" ? "movie" : "TV show",
        inLibrary && "in your library",
      ]
        .filter(Boolean)
        .join(", ")}
      className="group flex w-full items-center gap-4 rounded-md px-3 py-2.5 text-left transition-colors duration-fast hover:bg-elevated"
    >
      <PosterImage
        path={result.posterPath}
        title={result.title}
        rounded="xs"
        className="w-11 shrink-0"
      />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="line-clamp-2 text-row-title text-fg">
          {result.title}
        </span>
        <span className="text-meta text-fg-muted">
          {[
            result.releaseDate?.slice(0, 4),
            result.mediaType === "movie" ? "Movie" : "TV show",
            inLibrary && "In library",
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
      <ChevronRight
        aria-hidden="true"
        className="size-[18px] shrink-0 text-fg-muted transition-transform duration-fast group-hover:translate-x-0.5"
        strokeWidth={1.8}
      />
    </button>
  );
}

export function AddTitleDialog({
  children,
  initialSelection,
  onAdded,
  open: controlledOpen,
  onOpenChange,
}: {
  children?: ReactNode;
  initialSelection?: SearchResult;
  onAdded?: (itemId: string) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const runOperation = useOperation();
  const navigate = useNavigate();
  const toast = useToast();
  const addItemAndMarkWatched = useAction(
    api.library.seasonWatched.addItemAndMarkWatched,
  );
  const addItem = useMutation(api.library.items.addItem);
  const touchTitle = useMutation(api.resolvedMetadata.touch.touchTitle);
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlledOpen ?? ownOpen;
  const setOpen = (next: boolean) => {
    setOwnOpen(next);
    onOpenChange?.(next);
  };
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<MediaFilter>("all");
  const debouncedQuery = useDebounced(query.trim(), 350);
  const [selected, setSelected] = useState(initialSelection);
  const [draft, setDraft] = useState(initialDraft);
  const {
    pending: busy,
    error: saveError,
    setPending: setBusy,
    setError: setSaveError,
  } = useTaskState();
  const { status, rating, timesWatched, tags } = draft;
  const {
    results,
    loading,
    error: searchError,
    retry,
    hasMore,
    loadingMore,
    loadMoreFailed,
    loadMore,
  } = useTitleSearch(
    debouncedQuery,
    open && !selected,
    // Movies and TV shows search their own category, past the mixed first page.
    filter === "all" ? undefined : filter,
  );
  const searching =
    loading || (query.trim().length >= 2 && query.trim() !== debouncedQuery);
  const library = useQuery(api.library.items.listItems, open ? {} : "skip");
  const libraryEntry = (result: SearchResult) =>
    library?.find(
      (item) =>
        item.tmdbId === result.id && item.mediaType === result.mediaType,
    );
  const visible = results.filter(
    (result) => filter === "all" || result.mediaType === filter,
  );
  const resolvedTitle = useQuery(
    api.resolvedMetadata.reads.getTitle,
    open && selected
      ? { mediaType: selected.mediaType, tmdbId: selected.id }
      : "skip",
  );
  const [tagPrefix, setTagPrefix] = useState("");
  const suggestions = useQuery(
    api.library.items.listTagSuggestions,
    !open || !selected ? "skip" : { prefix: tagPrefix.trim() || undefined },
  );
  const canonicalRuntime = titleRuntime(resolvedTitle, selected?.runtime);

  const refreshSelection = (selection: SearchResult) => {
    void runOperation(
      touchMetadata(() =>
        touchTitle({
          mediaType: selection.mediaType,
          tmdbId: selection.id,
          title: selection.title,
        }),
      ),
      { failure: () => undefined },
    );
  };

  const save = async () => {
    if (!selected) return;
    setBusy(true);
    setSaveError("");
    await runOperation.write(
      Effect.gen(function* () {
        const addArgs = {
          tmdbId: selected.id,
          mediaType: selected.mediaType,
          title: selected.title,
          ...(selected.posterPath && { posterPath: selected.posterPath }),
          ...(selected.overview && { overview: selected.overview }),
          ...(selected.releaseDate && { releaseDate: selected.releaseDate }),
          ...(canonicalRuntime !== undefined && { runtime: canonicalRuntime }),
          ...((resolvedTitle?.genres ?? selected.genres) && {
            genres: resolvedTitle?.genres ?? selected.genres,
          }),
          status,
          ...(rating !== undefined && { rating }),
          timesWatched,
          tags,
        };
        return selected.mediaType === "tv" && status === "watched"
          ? yield* saveLibrary(() =>
              addItemAndMarkWatched({
                ...addArgs,
                activityDate: localDateKey(),
              }),
            )
          : yield* saveLibrary(() => addItem(addArgs));
      }),
      {
        success: (itemId) => {
          setOpen(false);
          toast.show(`${selected.title} added`);
          onAdded?.(String(itemId));
        },
        failure: ({ cause }) => {
          setSaveError(
            cause instanceof Error && /already exists/iu.test(cause.message)
              ? "That title is already in your library."
              : "Couldn’t add this title. Try again.",
          );
        },
        settled: () => {
          setBusy(false);
        },
      },
    );
  };

  // Every opening starts fresh, whether from the trigger or from the page that controls it.
  const [shownOpen, setShownOpen] = useState(open);
  if (open !== shownOpen) {
    setShownOpen(open);
    if (open) {
      setQuery("");
      setFilter("all");
      setSelected(initialSelection);
      setDraft(initialDraft);
      setTagPrefix("");
      setSaveError("");
    }
  }

  const loadMoreButton = hasMore && (
    <Button
      variant="outline"
      size="md"
      className="mt-3 justify-self-center"
      disabled={loadingMore}
      onClick={loadMore}
    >
      {loadingMore
        ? "Loading…"
        : loadMoreFailed
          ? "Couldn’t load more · Try again"
          : "Load more"}
    </Button>
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy && !next) return;
        setOpen(next);
        if (next && initialSelection) refreshSelection(initialSelection);
      }}
    >
      {children ? <DialogTrigger asChild>{children}</DialogTrigger> : null}
      <DialogContent
        size="lg"
        className="max-h-[min(640px,calc(100dvh_-_max(64px,10dvh)_-_16px))]"
      >
        {selected ? (
          <>
            <div className="flex items-center gap-2 px-4 pt-4">
              {!initialSelection && (
                <IconButton
                  aria-label="Back to results"
                  disabled={busy}
                  onClick={() => {
                    setSelected(undefined);
                    setDraft(initialDraft);
                    setSaveError("");
                  }}
                >
                  <ArrowLeft strokeWidth={2} />
                </IconButton>
              )}
            </div>
            <DialogHeader title="Add to library" className="pt-1" />
            <DialogBody className="animate-slide-in-right">
              <div className="flex items-center gap-4">
                <PosterImage
                  path={selected.posterPath}
                  title={selected.title}
                  rounded="xs"
                  className="w-14 shrink-0"
                />
                <div className="min-w-0">
                  <p className="line-clamp-2 text-row-title text-fg">
                    {selected.title}
                  </p>
                  <p className="mt-0.5 text-meta text-fg-muted">
                    {[
                      selected.releaseDate?.slice(0, 4),
                      selected.mediaType === "movie" ? "Movie" : "TV show",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              </div>
              <LibraryEntryControls
                mode="add"
                value={draft}
                suggestions={suggestions ?? []}
                onTagInputChange={setTagPrefix}
                onChange={setDraft}
                watchedHint={
                  selected.mediaType === "tv"
                    ? "All released episodes will be marked watched."
                    : undefined
                }
              />
              {saveError && (
                <p role="alert" className="text-meta text-danger">
                  {saveError}
                </p>
              )}
            </DialogBody>
            <DialogFooter className="pt-4">
              <Button size="lg" onClick={() => void save()} disabled={busy}>
                {busy ? "Adding…" : "Add to library"}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader title="Add title" />
            <div className="grid gap-3 px-6 pb-3 pt-2">
              <SearchField
                aria-label="Search movies and TV"
                placeholder="Search movies and TV"
                maxLength={TITLE_SEARCH_MAX_LENGTH}
                value={query}
                onValueChange={setQuery}
              />
              <fieldset className="flex min-w-0 gap-2">
                <legend className="sr-only">Type</legend>
                {mediaFilters.map((option) => (
                  <Chip
                    key={option.value}
                    selected={filter === option.value}
                    onClick={() => setFilter(option.value)}
                  >
                    {option.label}
                  </Chip>
                ))}
              </fieldset>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
              {/* Before a search, the app's prompt, so the dialog never looks half loaded. */}
              {query.trim().length < 2 ? (
                <EmptyState
                  title="Find a title"
                  detail="Search by name to add it to your library."
                />
              ) : searching ? (
                <div className="grid gap-1 px-3 pt-1" aria-label="Searching">
                  {[0, 1, 2, 3, 4].map((key) => (
                    <div key={key} className="flex items-center gap-4 py-2.5">
                      <Skeleton className="aspect-[2/3] w-11 rounded-xs" />
                      <span className="grid flex-1 gap-2">
                        <Skeleton className="h-4 w-1/2 rounded-full" />
                        <Skeleton className="h-3 w-24 rounded-full" />
                      </span>
                    </div>
                  ))}
                </div>
              ) : searchError ? (
                <EmptyState
                  title="Search isn’t available"
                  detail={searchError}
                  action={
                    <Button variant="secondary" size="sm" onClick={retry}>
                      Try again
                    </Button>
                  }
                />
              ) : visible.length === 0 ? (
                // A page can come back empty with more after it, so Load more stays offered.
                <EmptyState
                  title="No matching titles"
                  detail="Check the spelling or try another name."
                  action={loadMoreButton || undefined}
                />
              ) : (
                <div className="grid animate-fade-in gap-0.5">
                  {visible.map((result) => {
                    const entry = libraryEntry(result);
                    return (
                      <ResultRow
                        key={`${result.mediaType}:${result.id}`}
                        result={result}
                        inLibrary={Boolean(entry)}
                        onSelect={() => {
                          if (entry) {
                            setOpen(false);
                            void navigate({
                              to: "/item/$itemId",
                              params: { itemId: String(entry._id) },
                            });
                            return;
                          }
                          setSelected(result);
                          refreshSelection(result);
                          setDraft(initialDraft);
                          setSaveError("");
                        }}
                      />
                    );
                  })}
                  {loadMoreButton}
                </div>
              )}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

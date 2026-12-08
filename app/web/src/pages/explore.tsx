import { useEffect, useMemo, useRef, useState } from "react";
import { Effect } from "effect";
import { useUser } from "@clerk/react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Clock, RefreshCw, X } from "lucide-react";
import { api } from "@marker/shared/api";
import { saveProfile } from "@marker/shared/clientEffects";
import { Page, PageHeader } from "@/components/page";
import {
  MediaResultRow,
  PersonResultRow,
  ResultSection,
  ResultSkeletonRows,
  TagResultRow,
} from "@/components/result-rows";
import { Button, IconButton, TextAction } from "@/components/ui/button";
import { Chip, EmptyState } from "@/components/ui/content";
import { SearchField } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useOperation } from "@/hooks/use-operation";
import { usePendingTasks } from "@/hooks/use-pending-tasks";
import { useTitleSearch } from "@/hooks/use-title-search";
import {
  TITLE_SEARCH_MAX_LENGTH,
  byTitleMatch,
  titleMatchRank,
} from "@/lib/catalog";
import {
  readRecentSearches,
  restoredRecentSearches,
  withRecentSearch,
  writeRecentSearches,
} from "@/lib/recent-searches";

type Filter = "all" | "movie" | "tv" | "people" | "tags";
type Person = FunctionReturnType<typeof api.profiles.search>[number];

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "movie", label: "Movies" },
  { value: "tv", label: "TV shows" },
  { value: "people", label: "People" },
  { value: "tags", label: "Tags" },
];
const PREVIEW = 4;

/** Search everything: titles to add, people to follow, and public tags. */
export function ExplorePage() {
  const runOperation = useOperation();
  const toast = useToast();
  const { user } = useUser();
  const userId = user?.id;
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [recent, setRecent] = useState<string[]>([]);
  const [pendingPeople, setPendingPeople] = usePendingTasks();
  const follow = useMutation(api.profiles.follow);
  const unfollow = useMutation(api.profiles.unfollow);
  const library = useQuery(api.library.items.listItems, {});
  const searchRef = useRef<HTMLInputElement>(null);
  // Explore opens to type into: focus the search once, like a search page.
  useEffect(() => searchRef.current?.focus(), []);
  useEffect(() => setRecent(readRecentSearches(userId)), [userId]);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);
  const ready = debounced.length >= 2;
  const people = useQuery(
    api.profiles.search,
    ready && (filter === "all" || filter === "people")
      ? { query: debounced }
      : "skip",
  );
  const publicTags = useQuery(
    api.tags.searchPublic,
    ready && (filter === "all" || filter === "tags")
      ? { query: debounced }
      : "skip",
  );
  const needsMedia = ready && filter !== "people" && filter !== "tags";
  const {
    results: media,
    loading: mediaLoading,
    error: mediaError,
    retry,
    hasMore: mediaHasMore,
    loadingMore: mediaLoadingMore,
    loadMoreFailed: mediaLoadMoreFailed,
    loadMore: loadMoreMedia,
  } = useTitleSearch(
    debounced,
    needsMedia,
    // Movies and TV shows search their own category, so "See all" isn't limited to the
    // titles on the mixed first page.
    filter === "movie" || filter === "tv" ? filter : undefined,
  );
  const inLibrary = useMemo(
    () =>
      new Map(
        (library ?? []).map((item) => [
          `${item.mediaType}:${item.tmdbId}`,
          String(item._id),
        ]),
      ),
    [library],
  );

  const saveRecent = (next: string[]) => {
    setRecent(next);
    writeRecentSearches(userId, next);
  };
  const remember = () => saveRecent(withRecentSearch(recent, debounced));

  const ranked = byTitleMatch(media, debounced);
  const movies = ranked.filter((item) => item.mediaType === "movie");
  const shows = ranked.filter((item) => item.mediaType === "tv");
  // The section holding the closest match comes first, so an exact title isn't buried.
  const bestMatch = (list: typeof media) =>
    list[0] ? titleMatchRank(list[0].title, debounced) : -1;
  const mediaSections = [
    { type: "movie" as const, title: "Movies", items: movies },
    { type: "tv" as const, title: "TV shows", items: shows },
  ].toSorted((a, b) => bestMatch(b.items) - bestMatch(a.items));
  const visibleMedia =
    filter === "movie" ? movies : filter === "tv" ? shows : ranked;
  const visiblePeople =
    filter === "all" || filter === "people" ? (people ?? []) : [];
  const visibleTags =
    filter === "all" || filter === "tags" ? (publicTags ?? []) : [];
  const loading =
    ready &&
    (filter === "people"
      ? people === undefined
      : filter === "tags"
        ? publicTags === undefined
        : filter === "all"
          ? (mediaLoading && !people?.length && !publicTags?.length) ||
            people === undefined ||
            publicTags === undefined
          : mediaLoading);
  const hasResults =
    visibleMedia.length > 0 ||
    visiblePeople.length > 0 ||
    visibleTags.length > 0;

  const updateFollow = async (person: Person) => {
    if (person.relationship === "self" || pendingPeople.has(person.username))
      return;
    setPendingPeople((current) => new Set(current).add(person.username));
    await runOperation.write(
      Effect.gen(function* () {
        if (person.relationship === "none")
          yield* saveProfile(() => follow({ username: person.username }));
        else yield* saveProfile(() => unfollow({ username: person.username }));
      }),
      {
        failure: () => toast.show("Couldn’t update that follow"),
        settled: () =>
          setPendingPeople((current) => {
            const next = new Set(current);
            next.delete(person.username);
            return next;
          }),
      },
    );
  };

  const mediaRows = (list: typeof media) =>
    list.map((item) => (
      <MediaResultRow
        key={`${item.mediaType}:${item.id}`}
        item={item}
        itemId={inLibrary.get(`${item.mediaType}:${item.id}`)}
        onOpen={remember}
      />
    ));
  const personRows = (list: Person[]) =>
    list.map((person) => (
      <PersonResultRow
        key={person.username}
        person={person}
        pending={pendingPeople.has(person.username)}
        onFollow={() => void updateFollow(person)}
        onOpen={remember}
      />
    ));
  const seeAll = (value: Filter) => (
    <TextAction className="text-fg-secondary" onClick={() => setFilter(value)}>
      See all
    </TextAction>
  );
  const searchFailed = (
    <div className="flex items-center justify-between gap-4 rounded-md bg-surface px-4 py-3">
      <p className="text-meta text-fg-secondary">
        Title search isn’t available right now.
      </p>
      <Button variant="ghost" size="sm" onClick={retry}>
        <RefreshCw strokeWidth={2} /> Try again
      </Button>
    </div>
  );

  return (
    <>
      <PageHeader title="Explore" back="phone" />
      {/* Results are rows, so they keep to reading width like the library list. */}
      <Page className="pt-1" width="reading">
        <div className="sticky top-header z-10 md:top-header-md -mx-5 grid gap-3 bg-bg/90 px-5 pb-3 pt-1 backdrop-blur-xl sm:-mx-8 sm:px-8 lg:-mx-12 lg:px-12">
          <SearchField
            aria-label="Search movies, TV shows, people, and tags"
            placeholder="Search Marker"
            value={query}
            onValueChange={setQuery}
            onKeyDown={(event) => {
              if (event.key === "Enter")
                saveRecent(withRecentSearch(recent, query));
            }}
            maxLength={TITLE_SEARCH_MAX_LENGTH}
            ref={searchRef}
          />
          <fieldset className="no-scrollbar -mx-1 flex min-w-0 gap-1.5 overflow-x-auto px-1 sm:gap-2">
            <legend className="sr-only">Show</legend>
            {FILTERS.map((option) => (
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
        <div
          key={`${filter}:${ready}`}
          className="mt-4 animate-rise-in"
          aria-live="polite"
        >
          {!ready ? (
            recent.length ? (
              <ResultSection
                title="Recent searches"
                action={
                  <TextAction
                    className="text-fg-secondary"
                    onClick={() => {
                      const cleared = recent;
                      saveRecent([]);
                      toast.show("Recent searches cleared", {
                        action: {
                          label: "Undo",
                          onPress: () =>
                            saveRecent(
                              restoredRecentSearches(
                                readRecentSearches(userId),
                                cleared,
                              ),
                            ),
                        },
                      });
                    }}
                  >
                    Clear
                  </TextAction>
                }
              >
                {recent.map((entry) => (
                  <div
                    key={entry}
                    className="group -mx-3 flex items-center rounded-md transition-colors duration-fast hover:bg-surface"
                  >
                    <button
                      type="button"
                      onClick={() => setQuery(entry)}
                      aria-label={`Search for ${entry}`}
                      className="flex min-h-12 min-w-0 flex-1 items-center gap-3.5 px-3 text-left"
                    >
                      <Clock
                        className="size-[17px] shrink-0 text-fg-muted"
                        strokeWidth={1.8}
                      />
                      <span className="truncate text-body text-fg">
                        {entry}
                      </span>
                    </button>
                    <IconButton
                      size="sm"
                      tone="muted"
                      aria-label={`Remove ${entry} from recent searches`}
                      className="mr-1"
                      onClick={() =>
                        saveRecent(recent.filter((value) => value !== entry))
                      }
                    >
                      <X strokeWidth={2} />
                    </IconButton>
                  </div>
                ))}
              </ResultSection>
            ) : (
              <EmptyState
                title="Search Marker"
                detail="Find movies, TV shows, people and public tags."
              />
            )
          ) : loading ? (
            <ResultSkeletonRows count={6} />
          ) : !hasResults ? (
            mediaError && needsMedia ? (
              searchFailed
            ) : (
              <EmptyState title="No results" detail="Try a different search." />
            )
          ) : filter === "all" ? (
            <div className="grid gap-9">
              {mediaError && searchFailed}
              {mediaLoading && <ResultSkeletonRows count={2} />}
              {mediaSections.map(
                (section) =>
                  section.items.length > 0 && (
                    <ResultSection
                      key={section.type}
                      title={section.title}
                      action={seeAll(section.type)}
                    >
                      {mediaRows(section.items.slice(0, PREVIEW))}
                    </ResultSection>
                  ),
              )}
              {visiblePeople.length > 0 && (
                <ResultSection
                  title="People"
                  action={
                    visiblePeople.length > PREVIEW
                      ? seeAll("people")
                      : undefined
                  }
                >
                  {personRows(visiblePeople.slice(0, PREVIEW))}
                </ResultSection>
              )}
              {visibleTags.length > 0 && (
                <ResultSection
                  title="Tags"
                  action={
                    visibleTags.length > PREVIEW ? seeAll("tags") : undefined
                  }
                >
                  {visibleTags.slice(0, PREVIEW).map((tag) => (
                    <TagResultRow
                      key={tag.tag.toLocaleLowerCase()}
                      tag={tag}
                      onOpen={remember}
                    />
                  ))}
                </ResultSection>
              )}
            </div>
          ) : filter === "people" ? (
            <div className="grid">{personRows(visiblePeople)}</div>
          ) : filter === "tags" ? (
            <div className="grid">
              {visibleTags.map((tag) => (
                <TagResultRow
                  key={tag.tag.toLocaleLowerCase()}
                  tag={tag}
                  onOpen={remember}
                />
              ))}
            </div>
          ) : (
            <div className="grid">
              {mediaRows(visibleMedia)}
              {mediaHasMore && (
                <Button
                  variant="outline"
                  size="md"
                  className="mt-4 justify-self-center"
                  disabled={mediaLoadingMore}
                  onClick={loadMoreMedia}
                >
                  {mediaLoadingMore
                    ? "Loading…"
                    : mediaLoadMoreFailed
                      ? "Couldn’t load more · Try again"
                      : "Load more"}
                </Button>
              )}
            </div>
          )}
        </div>
      </Page>
    </>
  );
}

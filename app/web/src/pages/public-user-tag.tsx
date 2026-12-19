import { useMemo, useState } from "react";
import { Link, useParams, useSearch } from "@tanstack/react-router";
import { LockKeyhole } from "lucide-react";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "@marker/shared/api";
import {
  FilterPanel,
  NO_FILTERS,
  titleFilterSections,
} from "@/components/filter-panel";
import {
  LibraryCard,
  LibraryGrid,
  LibrarySkeleton,
} from "@/components/library-items";
import { Page, PageHeader } from "@/components/page";
import { Button, TextAction } from "@/components/ui/button";
import { EmptyState, SectionHeading } from "@/components/ui/content";
import { SearchField } from "@/components/ui/input";
import { filterLibraryItems, type LibraryFilters } from "@/lib/library-filters";
import { libraryStatusLabels, libraryStatuses } from "@/lib/library-status";
import {
  publicDisplay,
  publicTitleCard,
  publicTitleKey,
} from "@/lib/public-titles";

/** One person's public tag, laid out like your own tags: by status, Watched ranked. */
export function PublicUserTagPage() {
  const { username, tag } = useParams({ from: "/u/$username/tags/$tag" });
  const { isAuthenticated } = useConvexAuth();
  const { cursor } = useSearch({ from: "/u/$username/tags/$tag" });
  const collection = useQuery(api.tags.publicByUser, { username, tag, cursor });
  const library = useQuery(
    api.library.items.listItems,
    isAuthenticated ? {} : "skip",
  );
  const settings = useQuery(
    api.settings.getSettings,
    isAuthenticated ? {} : "skip",
  );
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<LibraryFilters>(NO_FILTERS);
  const display = publicDisplay(settings);
  const owned = useMemo(
    () =>
      new Map(
        (library ?? []).map((item) => [publicTitleKey(item), String(item._id)]),
      ),
    [library],
  );
  const titles = useMemo(
    () => filterLibraryItems(collection?.titles ?? [], filters, search),
    [collection, filters, search],
  );
  const filtersActive =
    Boolean(search.trim()) ||
    filters.media !== "all" ||
    filters.status !== "all" ||
    filters.minimum > 0;
  const watchedRank = useMemo(
    () =>
      new Map(
        (collection?.titles ?? [])
          .filter((title) => title.status === "watched")
          .toSorted((left, right) => left.rank - right.rank)
          .map((title, index) => [publicTitleKey(title), index + 1]),
      ),
    [collection],
  );
  const name = collection?.tag ?? tag;

  return (
    <>
      <PageHeader title={name} back="always" backFallback="/explore" />
      <Page width="wide">
        {collection === null ? (
          <EmptyState
            icon={LockKeyhole}
            title="Tag not available"
            detail="This collection is private or no longer exists."
            className="mt-10"
          />
        ) : (
          <>
            <div className="mb-6 grid gap-3">
              <div className="flex items-center gap-2">
                <SearchField
                  aria-label={`Search @${username}’s ${name} tag`}
                  placeholder={`Search ${name}`}
                  value={search}
                  onValueChange={setSearch}
                  containerClassName="flex-1"
                />
                <FilterPanel
                  title="Filter titles"
                  label="Filter titles"
                  sections={titleFilterSections(filters, setFilters)}
                />
              </div>
              <p className="text-meta text-fg-muted">
                By{" "}
                <Link
                  to="/u/$username"
                  params={{ username }}
                  className="font-semibold text-fg transition-opacity duration-fast hover:opacity-70"
                >
                  @{username}
                </Link>
              </p>
            </div>
            {filtersActive && collection && (
              <div className="mb-4 flex min-h-8 animate-fade-in items-center justify-between gap-3">
                <p aria-live="polite" className="text-meta text-fg-muted">
                  {titles.length} {titles.length === 1 ? "title" : "titles"}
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
            {collection === undefined ? (
              <LibrarySkeleton display={display} />
            ) : (
              <div className="grid gap-10">
                {libraryStatuses
                  .filter(
                    (status) =>
                      filters.status === "all" || filters.status === status,
                  )
                  .map((status) => {
                    const entries = titles
                      .filter((title) => title.status === status)
                      .toSorted((left, right) => left.rank - right.rank);
                    return (
                      <section key={status} className="grid gap-3">
                        <SectionHeading
                          title={libraryStatusLabels[status]}
                          count={entries.length}
                        />
                        {entries.length ? (
                          <LibraryGrid display={display}>
                            {entries.map((title) => {
                              const card = publicTitleCard(title, owned);
                              return (
                                <LibraryCard
                                  key={publicTitleKey(title)}
                                  item={card.item}
                                  link={card.link}
                                  display={display}
                                  rank={
                                    status === "watched" && !cursor
                                      ? watchedRank.get(publicTitleKey(title))
                                      : undefined
                                  }
                                />
                              );
                            })}
                          </LibraryGrid>
                        ) : (
                          <p className="text-body text-fg-muted">
                            {filtersActive ? "No matches" : "None"}
                          </p>
                        )}
                      </section>
                    );
                  })}
              </div>
            )}
            {collection?.nextCursor ? (
              <Button asChild variant="outline" className="mt-10 w-full">
                <Link
                  to="/u/$username/tags/$tag"
                  params={{ username, tag }}
                  search={{ cursor: collection.nextCursor }}
                >
                  Next titles
                </Link>
              </Button>
            ) : null}
          </>
        )}
      </Page>
    </>
  );
}

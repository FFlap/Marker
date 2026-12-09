import { useMemo, useState } from "react";
import { Link, useParams, useSearch } from "@tanstack/react-router";
import { Tags } from "lucide-react";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "@marker/shared/api";
import {
  LibraryCard,
  LibraryGrid,
  LibrarySkeleton,
} from "@/components/library-items";
import { Page, PageHeader } from "@/components/page";
import { Button } from "@/components/ui/button";
import { EmptyState, SectionHeading } from "@/components/ui/content";
import { SearchField } from "@/components/ui/input";
import {
  publicDisplay,
  publicTitleCard,
  publicTitleKey,
} from "@/lib/public-titles";

/** Everyone's public titles under one tag, as found from Explore. */
export function PublicTagPage() {
  const { tag } = useParams({ from: "/tag/$tag" });
  const { isAuthenticated } = useConvexAuth();
  const { cursor } = useSearch({ from: "/tag/$tag" });
  const collection = useQuery(api.tags.publicDetails, { tag, cursor });
  const library = useQuery(
    api.library.items.listItems,
    isAuthenticated ? {} : "skip",
  );
  const settings = useQuery(
    api.settings.getSettings,
    isAuthenticated ? {} : "skip",
  );
  const [search, setSearch] = useState("");
  const display = publicDisplay(settings);
  const owned = useMemo(
    () =>
      new Map(
        (library ?? []).map((item) => [publicTitleKey(item), String(item._id)]),
      ),
    [library],
  );
  const titles = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return (collection?.titles ?? []).filter(
      (title) => !query || title.title.toLocaleLowerCase().includes(query),
    );
  }, [collection, search]);
  const name = collection?.tag ?? tag;

  return (
    <>
      <PageHeader title={name} back="always" backFallback="/explore" />
      <Page width="wide">
        {collection === null ? (
          <EmptyState
            icon={Tags}
            title="Public tag not found"
            detail="This tag may have been made private."
            className="mt-10"
          />
        ) : (
          <>
            <div className="mb-6 grid gap-3">
              <SearchField
                aria-label={`Search titles in ${name}`}
                placeholder={`Search ${name}`}
                value={search}
                onValueChange={setSearch}
              />
              {collection && (
                <p className="text-meta text-fg-muted">
                  {/* The titles shown (after search) on this page of the tag. */}
                  {titles.length.toLocaleString()}{" "}
                  {titles.length === 1 ? "title" : "titles"} on this page from{" "}
                  {collection.contributorCount.toLocaleString()}{" "}
                  {collection.contributorCount === 1 ? "person" : "people"}
                </p>
              )}
            </div>
            {collection === undefined ? (
              <LibrarySkeleton
                display={display}
                sections={["Movies", "TV shows"]}
              />
            ) : !titles.length ? (
              <EmptyState title="No matches" className="mt-6" />
            ) : (
              <div className="grid gap-10">
                {(["movie", "tv"] as const).map((mediaType) => {
                  const entries = titles.filter(
                    (title) => title.mediaType === mediaType,
                  );
                  if (!entries.length) return null;
                  return (
                    <section key={mediaType} className="grid gap-3">
                      <SectionHeading
                        title={mediaType === "movie" ? "Movies" : "TV shows"}
                        count={entries.length}
                      />
                      <LibraryGrid display={display}>
                        {entries.map((title) => {
                          const card = publicTitleCard(title, owned);
                          return (
                            <LibraryCard
                              key={publicTitleKey(title)}
                              item={card.item}
                              link={card.link}
                              display={display}
                            />
                          );
                        })}
                      </LibraryGrid>
                    </section>
                  );
                })}
              </div>
            )}
            {collection?.nextCursor ? (
              <Button asChild variant="outline" className="mt-10 w-full">
                <Link
                  to="/tag/$tag"
                  params={{ tag }}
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

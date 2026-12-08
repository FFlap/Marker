import { useMemo, useState } from "react";
import { usePaginatedQuery } from "convex/react";
import { api } from "@marker/shared/api";
import { Page, PageHeader } from "@/components/page";
import { TagGallery, TagGallerySkeleton } from "@/components/tag-gallery";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/content";
import { SearchField } from "@/components/ui/input";

/** Every tag you use, as a gallery of collections, the biggest first. */
export function TagsPage() {
  const { results, status, loadMore } = usePaginatedQuery(
    api.tags.mine,
    {},
    { initialNumItems: 100 },
  );
  const [search, setSearch] = useState("");
  const collections = useMemo(
    () =>
      status === "LoadingFirstPage"
        ? undefined
        : results.toSorted(
            (left, right) =>
              right.count - left.count || left.tag.localeCompare(right.tag),
          ),
    [results, status],
  );
  const visible = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return (collections ?? []).filter(
      (entry) => !query || entry.tag.toLocaleLowerCase().includes(query),
    );
  }, [collections, search]);
  return (
    <>
      <PageHeader
        tab
        title="Tags"
        center={
          <SearchField
            aria-label="Search your tags"
            placeholder="Search your tags"
            value={search}
            onValueChange={setSearch}
            containerClassName="w-full md:max-w-search"
          />
        }
      />
      <Page className="pt-4">
        {collections === undefined ? (
          <TagGallerySkeleton />
        ) : visible.length ? (
          <TagGallery
            entries={visible.map((group) => ({
              key: group.tag.toLocaleLowerCase(),
              label: group.tag,
              posters: group.posters.map((poster) => ({
                key: poster.itemId ?? `${group.tag}:${poster.title}`,
                title: poster.title,
                posterPath: poster.posterPath,
              })),
            }))}
            link={(entry) => ({
              to: "/tags/$tag",
              params: { tag: entry.label },
            })}
          />
        ) : (
          <EmptyState
            fill
            title={collections.length ? "No matching tags" : "No tags yet"}
            detail={
              collections.length
                ? "Try a different search."
                : "Add tags to titles and they’ll become visual collections here."
            }
            className="py-24"
          />
        )}
        {(status === "CanLoadMore" || status === "LoadingMore") && (
          <div className="mt-10 flex justify-center">
            <Button
              variant="outline"
              disabled={status === "LoadingMore"}
              onClick={() => loadMore(100)}
            >
              {status === "LoadingMore" ? "Loading…" : "Load more tags"}
            </Button>
          </div>
        )}
      </Page>
    </>
  );
}

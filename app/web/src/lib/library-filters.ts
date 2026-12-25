import { compareTitles } from "@marker/shared/titles";
import type { WebLibraryItem } from "@/types";

export type LibraryFilters = {
  media: "all" | "movie" | "tv" | "anime";
  minimum: number;
  status: "all" | WebLibraryItem["status"];
  tags: string[];
};

export const normalizeTag = (tag: string) => tag.trim().toLowerCase();

export function uniqueTags(tags: string[]) {
  return [
    ...new Map(tags.map((tag) => [normalizeTag(tag), tag])).values(),
  ].toSorted((left, right) => left.localeCompare(right));
}

type FilterableItem = Pick<
  WebLibraryItem,
  "title" | "mediaType" | "isAnime" | "status" | "rating"
> & { tags?: string[] };

export function filterLibraryItems<T extends FilterableItem>(
  items: T[],
  filters: LibraryFilters,
  search: string,
  /** Watched shows also listed under Watching, which the Watching filter includes. */
  alsoWatching?: (item: T) => boolean,
) {
  const query = search.trim().toLowerCase();
  const tags = filters.tags.map(normalizeTag);
  return items.filter(
    (item) =>
      item.title.toLowerCase().includes(query) &&
      (filters.media === "all" ||
        (item.isAnime ? "anime" : item.mediaType) === filters.media) &&
      (filters.status === "all" ||
        item.status === filters.status ||
        (filters.status === "watching" && Boolean(alsoWatching?.(item)))) &&
      (!filters.minimum || (item.rating ?? -1) >= filters.minimum) &&
      tags.every((tag) =>
        item.tags?.some((entry) => normalizeTag(entry) === tag),
      ),
  );
}

export type LibrarySort = "custom" | "title" | "rating" | "added" | "updated";

export const LIBRARY_SORTS = [
  { value: "custom", label: "Your order" },
  { value: "title", label: "Title A–Z" },
  { value: "rating", label: "Highest rated" },
  { value: "added", label: "Recently added" },
  { value: "updated", label: "Recently updated" },
] as const satisfies readonly { value: LibrarySort; label: string }[];

type Sortable = {
  title: string;
  rating?: number;
  createdAt: number;
  updatedAt: number;
};

/** A sorted copy, or the same order for the person's own ranking. */
export function sortLibraryItems<T extends Sortable>(
  items: readonly T[],
  sort: LibrarySort,
): T[] {
  const sorted = [...items];
  if (sort === "title")
    sorted.sort((left, right) => compareTitles(left.title, right.title));
  if (sort === "rating")
    sorted.sort((left, right) => (right.rating ?? -1) - (left.rating ?? -1));
  if (sort === "added")
    sorted.sort((left, right) => right.createdAt - left.createdAt);
  if (sort === "updated")
    sorted.sort((left, right) => right.updatedAt - left.updatedAt);
  return sorted;
}

type AlsoWatchingItem = {
  status: WebLibraryItem["status"];
  mediaType: "movie" | "tv";
  alsoWatching?: boolean;
  nextEpisode?: { airDate?: string; undatedReleased?: boolean };
};

/**
 * Whether a watched show is also listed under Watching: automatically while a new episode
 * is out, or by hand (Edit entry) when the automatic setting is off.
 */
export function isAlsoWatching(
  item: AlsoWatchingItem,
  automatic: boolean,
  today: string,
) {
  if (item.status !== "watched" || item.mediaType !== "tv") return false;
  if (!automatic) return Boolean(item.alsoWatching);
  const next = item.nextEpisode;
  return (
    Boolean(next) &&
    (next?.airDate !== undefined
      ? next.airDate <= today
      : Boolean(next?.undatedReleased))
  );
}

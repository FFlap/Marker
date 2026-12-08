import type {
  CardItem,
  CardLink,
  LibraryDisplay,
} from "@/components/library-items";
import {
  DEFAULT_DISPLAY,
  gridColumnsOf,
  type PosterLabels,
} from "@/lib/display-preferences";

export type PublicTitle = {
  tmdbId: number;
  mediaType: "movie" | "tv";
  title: string;
  posterPath?: string;
  overview?: string;
  releaseDate?: string;
  rating?: number;
};

export const publicTitleKey = (
  title: Pick<PublicTitle, "mediaType" | "tmdbId">,
) => `${title.mediaType}:${title.tmdbId}`;

/** A public title as a card: your own copy when it's in your library, else its title page. */
export function publicTitleCard(
  title: PublicTitle,
  owned: Map<string, string>,
) {
  const key = publicTitleKey(title);
  const itemId = owned.get(key);
  const item: CardItem = {
    _id: key as CardItem["_id"],
    title: title.title,
    posterPath: title.posterPath,
    rating: title.rating,
  };
  const link: CardLink = itemId
    ? { to: "/item/$itemId", params: { itemId } }
    : {
        to: "/title/$mediaType/$tmdbId",
        params: { mediaType: title.mediaType, tmdbId: String(title.tmdbId) },
        search: {
          preview: JSON.stringify({
            id: title.tmdbId,
            mediaType: title.mediaType,
            title: title.title,
            posterPath: title.posterPath,
            overview: title.overview,
            releaseDate: title.releaseDate,
          }),
        },
      };
  return { item, link };
}

/** Public collections show posters, sized by the viewer's own setting when signed in. */
export function publicDisplay(
  settings:
    { gridColumns?: number; posterLabels?: PosterLabels } | null | undefined,
): LibraryDisplay {
  return {
    view: "posters",
    gridColumns: gridColumnsOf(settings?.gridColumns),
    listColumns: 1,
    listTextSize: DEFAULT_DISPLAY.listTextSize,
    listSpacing: DEFAULT_DISPLAY.listSpacing,
    posterLabels: settings?.posterLabels ?? DEFAULT_DISPLAY.posterLabels,
  };
}

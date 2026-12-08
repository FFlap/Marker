import type { CSSProperties } from "react";

/**
 * How the person's display settings (Settings → Appearance) lay out their library. Text
 * size picks one of the `list-*` type tokens; spacing only changes row height, never text.
 */
export type ListTextSize = "small" | "medium" | "large";
export type ListSpacing = "compact" | "standard" | "relaxed";
export type PosterLabels = "beside" | "onPoster" | "hidden";
export type GridColumns = 3 | 4 | 5;

export const DEFAULT_DISPLAY = {
  defaultView: "list",
  gridColumns: 3,
  listColumns: 1,
  listTextSize: "medium",
  listSpacing: "standard",
  posterLabels: "beside",
} as const;

const listText = {
  small: {
    text: "text-list-sm",
    rating: "text-caption",
    lineHeight: 18,
    minHeight: 44,
  },
  medium: {
    text: "text-list-md",
    rating: "text-meta",
    lineHeight: 22,
    minHeight: 44,
  },
  large: {
    text: "text-list-lg",
    rating: "text-body",
    lineHeight: 26,
    minHeight: 52,
  },
} as const;

export function listTypography(
  size: ListTextSize = "medium",
  spacing: ListSpacing = "standard",
) {
  const type = listText[size] ?? listText.medium;
  return {
    text: type.text,
    rating: type.rating,
    minHeight:
      spacing === "compact"
        ? type.lineHeight + 10
        : spacing === "relaxed"
          ? type.minHeight + 12
          : type.minHeight,
    padding: spacing === "compact" ? 4 : spacing === "relaxed" ? 12 : 8,
  };
}

/**
 * Poster columns. Phones show exactly the chosen number; wider screens fit as many posters
 * as the chosen size allows, so 5 still means small posters on a desktop.
 */
export const posterMinWidth: Record<GridColumns, number> = {
  3: 184,
  4: 150,
  5: 124,
};

/**
 * A poster grid's classes and sizes: phones show exactly the chosen number of columns,
 * tablets one more (so posters there aren't larger than on a desktop), and wider screens as
 * many as the chosen poster size allows. Library, tags and favorites all use it.
 */
export function posterGrid(columns: GridColumns) {
  return {
    className:
      "grid grid-cols-[repeat(var(--cols),minmax(0,1fr))] gap-x-3 gap-y-5 sm:grid-cols-[repeat(auto-fill,minmax(var(--poster-min),1fr))] sm:gap-x-5 sm:gap-y-7 md:max-lg:grid-cols-[repeat(var(--tablet-cols),minmax(0,1fr))]",
    style: {
      "--cols": columns,
      "--tablet-cols": columns + 1,
      "--poster-min": `${posterMinWidth[columns]}px`,
    } as CSSProperties,
  };
}

export function gridColumnsOf(value: unknown): GridColumns {
  return value === 4 || value === 5 ? value : 3;
}

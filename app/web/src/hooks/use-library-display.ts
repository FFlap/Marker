import { useEffect, useState } from "react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@marker/shared/api";
import type { LibraryDisplay } from "@/components/library-items";
import { useSessionLibraryView } from "@/hooks/use-session-library-view";
import { DEFAULT_DISPLAY, gridColumnsOf } from "@/lib/display-preferences";

type Settings = FunctionReturnType<typeof api.settings.getSettings>;
type Layout = Pick<
  Settings,
  | "defaultView"
  | "gridColumns"
  | "listColumns"
  | "listTextSize"
  | "listSpacing"
  | "posterLabels"
>;

const STORAGE_KEY = "marker-library-layout";

function oneOf<T extends string>(value: unknown, options: readonly T[]) {
  return options.find((option) => option === value);
}

/** The layout this browser last showed, checked value by value, as storage can hold anything. */
function rememberedLayout(): Partial<Layout> {
  try {
    const stored = JSON.parse(
      window.localStorage.getItem(STORAGE_KEY) ?? "{}",
    ) as Record<string, unknown>;
    return {
      defaultView: oneOf(stored.defaultView, ["list", "posters"] as const),
      gridColumns: gridColumnsOf(stored.gridColumns),
      listColumns: stored.listColumns === 2 ? 2 : 1,
      listTextSize: oneOf(stored.listTextSize, [
        "small",
        "medium",
        "large",
      ] as const),
      listSpacing: oneOf(stored.listSpacing, [
        "compact",
        "standard",
        "relaxed",
      ] as const),
      posterLabels: oneOf(stored.posterLabels, [
        "beside",
        "onPoster",
        "hidden",
      ] as const),
    };
  } catch {
    // Private windows can refuse storage; loading then uses the default layout.
    return {};
  }
}

/**
 * The library's layout from the person's display settings. Until those load, it's the layout
 * this browser showed last, so the loading placeholders already match what arrives.
 */
export function useLibraryDisplay(settings: Settings | undefined) {
  const [remembered] = useState(rememberedLayout);
  const layout: Partial<Layout> = settings ?? remembered;
  const { view, setView } = useSessionLibraryView(
    layout.defaultView ?? DEFAULT_DISPLAY.defaultView,
  );
  useEffect(() => {
    if (!settings) return;
    const { defaultView, gridColumns, listColumns, listTextSize } = settings;
    const { listSpacing, posterLabels } = settings;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          defaultView,
          gridColumns,
          listColumns,
          listTextSize,
          listSpacing,
          posterLabels,
        }),
      );
    } catch {
      // Private windows can refuse storage; the next visit just loads in the default layout.
    }
  }, [settings]);
  const display: LibraryDisplay = {
    view,
    gridColumns: gridColumnsOf(layout.gridColumns),
    listColumns: layout.listColumns === 2 ? 2 : 1,
    listTextSize: layout.listTextSize ?? DEFAULT_DISPLAY.listTextSize,
    listSpacing: layout.listSpacing ?? DEFAULT_DISPLAY.listSpacing,
    posterLabels: layout.posterLabels ?? DEFAULT_DISPLAY.posterLabels,
  };
  return { display, setView };
}

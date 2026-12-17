import { renderHook } from "@testing-library/react";
import type { FunctionReturnType } from "convex/server";
import type { api } from "@marker/shared/api";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useLibraryDisplay } from "@/hooks/use-library-display";

type Settings = FunctionReturnType<typeof api.settings.getSettings>;
const posters = {
  defaultView: "posters",
  gridColumns: 5,
  listColumns: 1,
  listTextSize: "medium",
  listSpacing: "standard",
  posterLabels: "hidden",
} as const;

// Node's own storage global stands in front of jsdom's, so each test gets a fresh one in memory.
function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, value),
  };
}
beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal("sessionStorage", memoryStorage());
});
afterEach(() => vi.unstubAllGlobals());

it("loads in the layout this browser showed last, then remembers the person's settings", () => {
  const { rerender, result } = renderHook(
    ({ settings }: { settings?: Settings }) => useLibraryDisplay(settings),
    { initialProps: {} },
  );
  expect(result.current.display.view).toBe("list");
  rerender({ settings: posters as unknown as Settings });
  expect(result.current.display).toMatchObject({
    view: "posters",
    gridColumns: 5,
  });

  const next = renderHook(() => useLibraryDisplay(undefined));
  expect(next.result.current.display).toMatchObject({
    view: "posters",
    gridColumns: 5,
    posterLabels: "hidden",
  });
});

it("ignores a remembered layout it doesn't recognise", () => {
  window.localStorage.setItem(
    "marker-library-layout",
    JSON.stringify({
      defaultView: "cards",
      gridColumns: 9,
      listTextSize: "huge",
    }),
  );
  const { result } = renderHook(() => useLibraryDisplay(undefined));
  expect(result.current.display).toMatchObject({
    view: "list",
    gridColumns: 3,
    listTextSize: "medium",
  });
});

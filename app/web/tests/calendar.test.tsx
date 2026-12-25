import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  CalendarCachedFetch,
  CalendarFetch,
} from "@marker/shared/calendar";
import { StrictMode } from "react";

const upcoming = vi.fn<CalendarFetch>();
let cachedMonthQuery: CalendarCachedFetch | undefined;
let libraryRevision: number | undefined = 0;

const mockConvex = {
  query: (_ref: unknown, args: Parameters<CalendarCachedFetch>[0]) =>
    cachedMonthQuery!(args),
};

vi.mock("convex/react", () => ({
  useAction: () => upcoming,
  useConvex: () => (cachedMonthQuery ? mockConvex : undefined),
  useQuery: () => libraryRevision,
}));
vi.mock("@/lib/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/utils")>()),
}));

import { CalendarPage, CalendarProvider } from "@/pages/calendar";

describe("calendar partial failures", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  beforeEach(() => {
    libraryRevision = 0;
    cachedMonthQuery = undefined;
    upcoming.mockReset();
    upcoming.mockResolvedValue({
      events: [],
      failedTitles: { count: 1, names: ["Broken title"] },
      truncated: false,
    });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
  });

  it("lets a partial calendar retry missing titles", async () => {
    render(<CalendarPage />);
    const retry = await screen.findByRole("button", {
      name: "Retry missing release dates",
    });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Some titles could not be loaded: Broken title",
    );
    upcoming.mockResolvedValue({
      events: [],
      failedTitles: { count: 0, names: [] },
    });
    fireEvent.click(retry);
    await waitFor(() => expect(upcoming).toHaveBeenCalledTimes(2));
    expect(upcoming.mock.calls[1][0].cachedOnly).toBeUndefined();
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  });

  it("disconnects day observers on Strict Mode replay and unmount", async () => {
    const observers: { disconnect: ReturnType<typeof vi.fn> }[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        disconnect = vi.fn<() => void>();
        constructor() {
          observers.push(this);
        }
        observe() {}
      },
    );
    const view = render(<StrictMode><CalendarPage /></StrictMode>);
    await screen.findByRole("button", { name: "Retry missing release dates" });
    expect(observers.filter((observer) => observer.disconnect.mock.calls.length === 0)).toHaveLength(42);
    const count = observers.length;
    view.rerender(<StrictMode><CalendarPage /></StrictMode>);
    expect(observers).toHaveLength(count);
    view.unmount();
    for (const observer of observers) expect(observer.disconnect).toHaveBeenCalledOnce();
  });

  it("loads the selected adjacent month instead of showing a false empty day", async () => {
    vi.spyOn(Date, "now").mockReturnValue(new Date(2026, 9, 15).getTime());
    upcoming.mockResolvedValue({
      events: [],
      failedTitles: { count: 0, names: [] },
    });
    render(<CalendarPage />);
    await waitFor(() => expect(upcoming).toHaveBeenCalledTimes(1));
    upcoming.mockResolvedValue({
      events: [
        {
          id: "next",
          date: "2026-11-01",
          kind: "movie",
          title: "November premiere",
        },
      ],
      failedTitles: { count: 0, names: [] },
    });
    fireEvent.click(
      screen.getByRole("button", {
        name: `${new Date(2026, 10, 1).toLocaleDateString()}, 0 releases`,
      }),
    );
    await waitFor(() =>
      expect(screen.getAllByText("November premiere")).toHaveLength(2),
    );
    expect(upcoming.mock.calls[1][0].startDate).toBe("2026-11-01");
    expect(
      screen.getByRole("heading", { name: "November 2026" }),
    ).toBeInTheDocument();
  });

  it("advances an obsolete month when the tab regains focus after month end", async () => {
    const clock = vi
      .spyOn(Date, "now")
      .mockReturnValue(new Date(2026, 9, 31).getTime());
    upcoming.mockResolvedValue({
      events: [],
      failedTitles: { count: 0, names: [] },
    });
    render(<CalendarPage />);
    await waitFor(() => expect(upcoming).toHaveBeenCalledTimes(1));
    clock.mockReturnValue(new Date(2026, 10, 1).getTime());
    fireEvent.focus(window);
    await waitFor(() => expect(upcoming).toHaveBeenCalledTimes(2));
    expect(upcoming.mock.calls[1][0].startDate).toBe("2026-11-01");
    expect(
      screen.getByRole("heading", { name: "November 2026" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Previous month" }),
    ).toBeDisabled();
  });

  it("reloads fresh calendar data when library membership changes", async () => {
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    upcoming.mockResolvedValue({
      events: [{ id: "removed", date, kind: "movie", title: "Removed title" }],
      failedTitles: { count: 0, names: [] },
    });
    const view = render(<CalendarPage />);
    await waitFor(() =>
      expect(screen.getAllByText("Removed title")).toHaveLength(2),
    );
    upcoming.mockResolvedValue({
      events: [{ id: "added", date, kind: "movie", title: "Added title" }],
      failedTitles: { count: 0, names: [] },
    });
    libraryRevision = 1;
    view.rerender(<CalendarPage />);
    await waitFor(() =>
      expect(screen.getAllByText("Added title")).toHaveLength(2),
    );
    expect(screen.queryByText("Removed title")).toBeNull();
    expect(upcoming).toHaveBeenCalledTimes(2);
  });

  it("loads every page and reuses saved months without requesting past months", async () => {
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    upcoming.mockResolvedValue({
      events: [],
      failedTitles: { count: 0, names: [] },
      nextCursor: null,
    });
    upcoming.mockResolvedValueOnce({
      events: [],
      failedTitles: { count: 0, names: [] },
      nextCursor: { month: date.slice(0, 7), offset: 20, version: "saved" },
      truncated: true,
    });
    upcoming.mockResolvedValueOnce({
      events: [
        { id: "later", date, kind: "movie", title: "Later library title" },
      ],
      failedTitles: { count: 0, names: [] },
      nextCursor: null,
    });
    render(<CalendarPage />);
    expect(
      screen.getByRole("button", { name: "Previous month" }),
    ).toBeDisabled();
    await waitFor(() =>
      expect(screen.getAllByText("Later library title")).toHaveLength(2),
    );
    expect(upcoming).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "Next month" }));
    await waitFor(() => expect(upcoming).toHaveBeenCalledTimes(3));
    fireEvent.click(screen.getByRole("button", { name: "Previous month" }));
    await waitFor(() =>
      expect(screen.getAllByText("Later library title").length).toBeGreaterThan(
        0,
      ),
    );
    expect(upcoming).toHaveBeenCalledTimes(3);
  });

  it("uses cachedMonth query for warm loads without calling upcoming action and persists across remounts", async () => {
    const now = new Date();
    const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const queryMock = vi.fn<CalendarCachedFetch>(async () => ({
      events: [{ id: "warm", date, kind: "movie", title: "Warm movie" }],
      region: "US",
      complete: true,
      oldestRefreshedAt: Date.now(),
    }));
    cachedMonthQuery = queryMock;
    const view = render(
      <CalendarProvider>
        <CalendarPage />
      </CalendarProvider>,
    );
    await waitFor(() =>
      expect(screen.getAllByText("Warm movie")).toHaveLength(2),
    );
    expect(queryMock).toHaveBeenCalledTimes(1);
    expect(upcoming).not.toHaveBeenCalled();

    // Navigating away and returning inside CalendarProvider reuses the in-memory cache with 0 RPCs.
    view.rerender(<CalendarProvider><div /></CalendarProvider>);
    view.rerender(
      <CalendarProvider>
        <CalendarPage />
      </CalendarProvider>,
    );
    expect(screen.getAllByText("Warm movie")).toHaveLength(2);
    expect(queryMock).toHaveBeenCalledTimes(1);
    expect(upcoming).not.toHaveBeenCalled();
  });
});

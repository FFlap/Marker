import { StrictMode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WatchHeatmap } from "@/components/watch-heatmap";

let width = 109;
let onResize: () => void;
const disconnect = vi.fn<() => void>();

beforeEach(() => {
  width = 109;
  disconnect.mockClear();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        onResize = callback;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ width }) as DOMRect,
  );
});

/** The day cells, not the arrows that page through the year. */
const dayButtons = () => within(screen.getByRole("group")).getAllByRole("button");

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("supports touch selection, reactive counts, and one keyboard tab stop", () => {
  const view = render(
    <WatchHeatmap
      days={[{ date: "2026-10-09", episodes: 2 }]}
      today="2026-10-10"
    />,
  );
  const day = screen.getByRole("button", { name: "2 episodes on Oct 9, 2026" });
  expect(
    dayButtons().filter((button) => button.tabIndex === 0),
  ).toHaveLength(1);
  fireEvent.click(day);
  expect(screen.getByText("2 episodes · Oct 9, 2026")).toBeInTheDocument();
  expect(day.tabIndex).toBe(0);
  view.rerender(
    <WatchHeatmap
      days={[{ date: "2026-10-09", episodes: 5 }]}
      today="2026-10-10"
    />,
  );
  expect(screen.getByText("5 episodes · Oct 9, 2026")).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "5 episodes on Oct 9, 2026" }),
  ).toBe(day);
  view.rerender(<WatchHeatmap days={[]} today="2026-10-10" />);
  expect(screen.getByText("0 episodes · Oct 9, 2026")).toBeInTheDocument();
});

it("moves keyboard focus by day and week, and clamps navigation at both ends", () => {
  render(<WatchHeatmap days={[]} today="2026-10-07" />);
  const today = screen.getByRole("button", {
    name: "0 episodes on Oct 7, 2026",
  });
  act(() => today.focus());
  fireEvent.keyDown(today, { key: "ArrowUp" });
  expect(
    screen.getByRole("button", { name: "0 episodes on Oct 6, 2026" }),
  ).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
  expect(
    screen.getByRole("button", { name: "0 episodes on Sep 29, 2026" }),
  ).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
  fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
  expect(today).toHaveFocus();
  fireEvent.keyDown(today, { key: "ArrowDown" });
  expect(today).toHaveFocus();
  fireEvent.keyDown(today, { key: "Home" });
  expect(dayButtons()[0]).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
  expect(dayButtons()[0]).toHaveFocus();
  fireEvent.keyDown(document.activeElement!, { key: "End" });
  expect(today).toHaveFocus();
  expect(
    dayButtons().filter((button) => button.tabIndex === 0),
  ).toEqual([today]);
});

it("always shows the past year, and keeps a usable tab stop after midnight removes the selected day", () => {
  const view = render(<WatchHeatmap days={[]} today="2026-10-10" />);
  const yearOfDays = dayButtons().length;
  expect(yearOfDays).toBeGreaterThanOrEqual(365);
  fireEvent.click(dayButtons()[0]!);
  width = 13;
  act(() => onResize());
  expect(dayButtons()).toHaveLength(yearOfDays);
  view.rerender(<WatchHeatmap days={[]} today="2026-10-24" />);
  expect(
    screen.getByRole("button", { name: "0 episodes on Oct 24, 2026" }).tabIndex,
  ).toBe(0);
  expect(dayButtons().filter((button) => button.tabIndex === 0)).toHaveLength(1);
  view.unmount();
  expect(disconnect).toHaveBeenCalledOnce();
});

it("owns the observer for the mounted node through Strict Mode replay", () => {
  const view = render(
    <StrictMode><WatchHeatmap days={[]} today="2026-10-10" /></StrictMode>,
  );
  expect(disconnect).toHaveBeenCalledTimes(1);
  view.rerender(
    <StrictMode><WatchHeatmap days={[]} today="2026-10-11" /></StrictMode>,
  );
  expect(disconnect).toHaveBeenCalledTimes(1);
  width = 13;
  act(() => onResize());
  expect(screen.getByText("Past year")).toBeInTheDocument();
  expect(screen.getByText("0 episodes")).toBeInTheDocument();
  view.unmount();
  expect(disconnect).toHaveBeenCalledTimes(2);
});

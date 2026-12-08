import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Id } from "@marker/shared/dataModel";

const mocks = vi.hoisted(() => ({ save: vi.fn<(args: Record<string, unknown>) => Promise<void>>() }));
vi.mock("convex/react", () => ({
  useMutation: () => mocks.save,
  useQuery: () => [],
}));
vi.mock("@marker/shared/api", () => ({
  api: {
    library: {
      episodes: { setEpisodeState: "save" },
      items: { listTagSuggestions: "tags" },
    },
  },
}));

import { EpisodeEntryDialog } from "@/components/episode-dialog";
import { ToastProvider } from "@/components/ui/toast";
import { useEpisodeEditor } from "@/hooks/use-episode-editor";

function Harness() {
  const editor = useEpisodeEditor("item" as Id<"items">);
  return (
    <EpisodeEntryDialog
      open
      onOpenChange={() => undefined}
      editor={editor}
      episode={{ season: 1, episode: 1, name: "Pilot" }}
      saved={{ watched: true, rating: 2, tags: [], timesWatched: 1 }}
      seasonName="Season 1"
      showTitle="Show"
    />
  );
}

const renderDialog = () =>
  render(
    <ToastProvider>
      <Harness />
    </ToastProvider>,
  );

afterEach(cleanup);
beforeEach(() => {
  mocks.save.mockReset();
});

it("shows a new rating at once and restores the saved one when the save fails", async () => {
  let rejectSave!: (error: Error) => void;
  mocks.save.mockReturnValue(
    new Promise((_, reject) => {
      rejectSave = reject;
    }),
  );
  renderDialog();
  expect(screen.getByRole("button", { name: "2 stars" })).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(screen.getByRole("button", { name: "3 stars" }));
  expect(screen.getByRole("button", { name: "3 stars" })).toHaveAttribute("aria-pressed", "true");
  expect(mocks.save).toHaveBeenCalledWith(
    expect.objectContaining({ itemId: "item", season: 1, episode: 1, rating: 3 }),
  );
  await act(async () => {
    rejectSave(new Error("offline"));
  });
  expect(screen.getByRole("button", { name: "2 stars" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("Couldn’t update this episode")).toBeInTheDocument();
});

it("keeps the newest rating when an older save finishes after it", async () => {
  const resolvers: (() => void)[] = [];
  mocks.save.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        resolvers.push(resolve);
      }),
  );
  renderDialog();
  fireEvent.click(screen.getByRole("button", { name: "3 stars" }));
  fireEvent.click(screen.getByRole("button", { name: "4 stars" }));
  await act(async () => {
    resolvers[0]();
  });
  expect(screen.getByRole("button", { name: "4 stars" })).toHaveAttribute("aria-pressed", "true");
});

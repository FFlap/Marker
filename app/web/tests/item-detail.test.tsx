import { localDateKey } from "@/hooks/use-local-today";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SeasonPage } from "@/lib/catalog";

const mocks = vi.hoisted(() => ({
  itemId: "owned-item",
  itemRemoved: false,
  itemStatus: "watching" as "watching" | "watched",
  navigate: vi.fn<(args: { to: string }) => Promise<void>>(),
  tmdbId: 1,
  touch: vi.fn<(args: Record<string, unknown>) => Promise<void>>(),
  episode: vi.fn<(args: Record<string, unknown>) => Promise<void>>(),
  mutation: vi.fn<() => Promise<void>>(),
  request: null as { state: "inFlight" | "succeeded" | "failed" } | null,
  pages: [] as SeasonPage[],
  progress: [] as { season: number; watchedCount: number; total: number; currentWatchedCount: number; currentTotal: number; identityStale: boolean }[],
  upcoming: null as { upcoming: number; watchedUpcoming: number } | null | undefined,
  cast: [] as { name: string; character: string; profilePath?: string; characterImageUrl?: string }[],
  genres: [] as string[],
  loadMore: vi.fn<(count: number) => void>(),
  settings: {} as Record<string, unknown>,
}));
vi.mock("@tanstack/react-router", async () => {
  const mock = await import("./router-mock");
  return {
    ...mock,
    useParams: () => ({ itemId: mocks.itemId, mediaType: "tv", tmdbId: String(mocks.tmdbId) }),
    useNavigate: () => mocks.navigate,
  };
});
vi.mock("@/components/app-shell", () => ({ AccountMenu: () => null }));
vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  return {
    useMutation: (ref: Parameters<typeof getFunctionName>[0]) => {
      const name = getFunctionName(ref);
      if (name === "resolvedMetadata/touch:touchItemView" || name === "resolvedMetadata/touch:touchTitle") return mocks.touch;
      if (name === "library/episodes:setEpisodeState") return mocks.episode;
      return mocks.mutation;
    },
    useAction: () => mocks.mutation,
    useQuery: (ref: Parameters<typeof getFunctionName>[0], args: unknown) => {
      if (args === "skip") return undefined;
      const name = getFunctionName(ref);
      const title = {
        title: "Example", tmdbId: mocks.tmdbId, mediaType: "tv",
        seasons: [1, 2].map((season) => ({ season, name: `Season ${season}`, episodeCount: 2, episodeCountVerified: true })),
        genres: mocks.genres, cast: mocks.cast, episodeRunTime: [],
      };
      if (name === "resolvedMetadata/reads:getItemView") return mocks.itemRemoved ? null : {
        item: { _id: mocks.itemId, title: "Example", tmdbId: mocks.tmdbId, mediaType: "tv", status: mocks.itemStatus, tags: [], timesWatched: 0 },
        title,
      };
      if (name === "resolvedMetadata/reads:getTitleView") return { title };
      if (name === "library/items:getOwnedItemByTmdb") return null;
      if (name === "library/items:listTagSuggestions") return [];
      if (name === "settings:getSettings") return mocks.settings;
      if (name.endsWith("RequestState")) return mocks.request;
      if (name === "library/episodes:listEpisodes") return [];
      if (name === "library/episodes:listEpisodeProgress") return mocks.progress;
      if (name === "library/episodes:getSeasonUpcoming") return mocks.upcoming;
      throw new Error(`Unexpected query: ${name}`);
    },
    usePaginatedQuery: () => ({ results: mocks.pages, status: "Exhausted", loadMore: mocks.loadMore }),
  };
});
import { ItemDetailPage } from "@/pages/item-detail";
import { ToastProvider } from "@/components/ui/toast";
import { TitleDetailPage } from "@/pages/title-detail";

/** The first element comes before the second: the name people scan for leads. */
const expectBefore = (first: HTMLElement, second: HTMLElement) =>
  expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

async function pickSeason(name: string) {
  fireEvent.keyDown(screen.getByRole("button", { name: /^Season,/ }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitemcheckbox", { name }));
}

const withToasts = (ui: React.ReactElement) => <ToastProvider>{ui}</ToastProvider>;

afterEach(cleanup);
beforeEach(() => {
  mocks.itemId = "owned-item";
  mocks.itemRemoved = false;
  mocks.itemStatus = "watching";
  mocks.settings = {};
  mocks.navigate.mockReset().mockResolvedValue(undefined);
  mocks.tmdbId = 1;
  mocks.touch.mockReset().mockResolvedValue(undefined);
  mocks.episode.mockReset().mockResolvedValue(undefined);
  mocks.mutation.mockReset().mockResolvedValue(undefined);
  mocks.request = null;
  mocks.pages = [];
  mocks.progress = [];
  mocks.upcoming = null;
  mocks.cast = [];
  mocks.genres = [];
});

describe.each([
  ["library item", ItemDetailPage],
  ["catalog title", TitleDetailPage],
] as const)("%s retry scope", (_name, DetailPage) => {
  it("shows animated characters above voice actors without falling back to actor photos", () => {
    mocks.genres = ["Animation"];
    mocks.cast = [
      { name: "Voice actor", character: "Animated character (voice)", profilePath: "/actor.jpg", characterImageUrl: "https://artworks.thetvdb.com/character.jpg" },
      { name: "Other actor", character: "Other character", profilePath: "/other-actor.jpg" },
    ];
    const { container } = render(<DetailPage />);
    const sources = Array.from(container.querySelectorAll("img")).map((image) => image.getAttribute("src"));
    expect(sources).toContain("https://artworks.thetvdb.com/character.jpg");
    expect(sources).not.toContain("https://image.tmdb.org/t/p/w500/other-actor.jpg");
    expect(sources).not.toContain("https://image.tmdb.org/t/p/w500/actor.jpg");
    expectBefore(screen.getByText("Animated character"), screen.getByText("Voice actor"));
    expect(screen.queryByText("Other character")).not.toBeInTheDocument();
    expect(screen.queryByText("Other actor")).not.toBeInTheDocument();
  });
  it("hides the cast section when animated characters have no artwork", () => {
    mocks.genres = ["Animation"];
    mocks.cast = [{ name: "Voice actor", character: "Unillustrated character", profilePath: "/actor.jpg" }];
    render(<DetailPage />);
    expect(screen.queryByText("Cast")).not.toBeInTheDocument();
    expect(screen.queryByText("Unillustrated character")).not.toBeInTheDocument();
  });
  it("keeps actor portraits and actor-first labels for live-action titles", () => {
    mocks.cast = [{ name: "Actor", character: "Role", profilePath: "/actor.jpg" }];
    const { container } = render(<DetailPage />);
    expect(container.querySelector('img[src="https://image.tmdb.org/t/p/w500/actor.jpg"]')).not.toBeNull();
    expectBefore(screen.getByText("Actor"), screen.getByText("Role"));
  });
  it.each(["season", "title", "leave and return"])("ignores a late retry failure after changing %s", async (change) => {
    let rejectRetry!: (error: Error) => void;
    mocks.touch.mockRejectedValueOnce(new Error("Initial failure"))
      .mockReturnValueOnce(new Promise<void>((_resolve, reject) => { rejectRetry = reject; }));
    const { rerender } = render(<DetailPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(mocks.touch).toHaveBeenCalledTimes(2));
    if (change === "title") {
      mocks.itemId = "other-item";
      mocks.tmdbId = 2;
      rerender(<DetailPage />);
    } else {
      await pickSeason("Season 2");
      if (change === "leave and return") await pickSeason("Season 1");
    }
    await act(async () => { rejectRetry(new Error("Late failure")); });
    expect(screen.queryByText("Episodes couldn’t be loaded.")).not.toBeInTheDocument();
    expect(screen.queryByText("Couldn’t retry loading episodes.")).not.toBeInTheDocument();
    expect(screen.queryByText("No episodes available")).not.toBeInTheDocument();
  });

  it("still reports a retry failure for the current season", async () => {
    mocks.touch.mockRejectedValue(new Error("Unavailable"));
    render(<DetailPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Episodes couldn’t be loaded.")).toBeInTheDocument();
  });

  it("ignores a superseded retry for the same season", async () => {
    let rejectRetry!: (error: Error) => void;
    mocks.request = { state: "failed" };
    mocks.touch.mockResolvedValueOnce(undefined)
      .mockReturnValueOnce(new Promise<void>((_resolve, reject) => { rejectRetry = reject; }));
    const { rerender } = render(<DetailPage />);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(mocks.touch).toHaveBeenCalledTimes(3));
    mocks.request = { state: "inFlight" };
    rerender(<DetailPage />);
    await act(async () => { rejectRetry(new Error("Old retry failed")); });
    expect(screen.queryByText("Episodes couldn’t be loaded.")).not.toBeInTheDocument();
    expect(screen.queryByText("Couldn’t retry loading episodes.")).not.toBeInTheDocument();
  });
});

describe("item detail metadata lifecycle", () => {
  it("returns to the library when a reactive deletion unmounts the dialog before its mutation settles", async () => {
    let finishRemove!: () => void;
    mocks.mutation.mockReturnValueOnce(new Promise<void>((resolve) => { finishRemove = resolve; }));
    const view = render(withToasts(<ItemDetailPage />));
    fireEvent.click(screen.getByRole("button", { name: "Edit entry" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove from library" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" }).at(-1)!);
    mocks.itemRemoved = true;
    view.rerender(withToasts(<ItemDetailPage />));
    expect(screen.getByText("Title not found")).toBeInTheDocument();
    await act(async () => { finishRemove(); });
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/" });
  });

  it("surfaces a rejected refresh and retries it instead of showing an empty guide", async () => {
    mocks.touch.mockRejectedValueOnce(new Error("Unavailable"));
    render(<ItemDetailPage />);
    expect(screen.queryByText("No episodes available")).not.toBeInTheDocument();
    expect(await screen.findByText("Episodes couldn’t be loaded.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(mocks.touch).toHaveBeenCalledWith({ itemId: "owned-item", season: 1, force: true }));
    expect(screen.queryByText("Episodes couldn’t be loaded.")).not.toBeInTheDocument();
    expect(screen.queryByText("No episodes available")).not.toBeInTheDocument();
  });

  it("keeps each episode disabled until its own watched mutation completes", async () => {
    mocks.pages = [{ season: 1, totalCount: 2, chunkIndex: 0, metadataProvider: "tmdb", orderEpoch: 1, seasonVersion: "current", episodes: [
      { season: 1, episode: 1, name: "First" }, { season: 1, episode: 2, name: "Second" },
    ] }];
    let finishFirst!: () => void;
    let finishSecond!: () => void;
    mocks.episode.mockReturnValueOnce(new Promise<void>((resolve) => { finishFirst = resolve; })).mockReturnValueOnce(new Promise<void>((resolve) => { finishSecond = resolve; }));
    render(<ItemDetailPage />);
    const first = screen.getByRole("button", { name: "Mark episode 1 watched" });
    const second = screen.getByRole("button", { name: "Mark episode 2 watched" });
    fireEvent.click(first);
    fireEvent.click(second);
    expect(mocks.episode).toHaveBeenCalledWith(expect.objectContaining({
      season: 1, episode: 1, watched: true, activityDate: localDateKey(),
    }));
    expect(first).toBeDisabled();
    expect(second).toBeDisabled();
    await act(async () => { finishFirst(); });
    expect(first).toBeEnabled();
    expect(second).toBeDisabled();
    await act(async () => { finishSecond(); });
    expect(second).toBeEnabled();
  });
});


it("passes the local watch date when marking a season watched from title details", async () => {
  mocks.pages = [{ season: 1, totalCount: 1, chunkIndex: 0, metadataProvider: "tmdb", orderEpoch: 1, seasonVersion: "current", episodes: [
    { season: 1, episode: 1, name: "First" },
  ] }];
  render(<ItemDetailPage />);
  fireEvent.click(screen.getByRole("button", { name: "Mark season watched" }));
  await waitFor(() => expect(mocks.mutation).toHaveBeenCalledWith({
    itemId: "owned-item", season: 1, watched: true,
    activityDate: localDateKey(), orderEpoch: 1, metadataProvider: "tmdb",
  }));
});

it("offers unwatching an airing season once every aired episode is watched", async () => {
  mocks.pages = [{ season: 1, totalCount: 2, chunkIndex: 0, metadataProvider: "tmdb", orderEpoch: 1, seasonVersion: "current", episodes: [
    { season: 1, episode: 1, name: "Aired" },
    { season: 1, episode: 2, name: "Next week" },
  ] }];
  mocks.progress = [{ season: 1, watchedCount: 1, total: 1, currentWatchedCount: 1, currentTotal: 2, identityStale: false }];
  mocks.upcoming = { upcoming: 1, watchedUpcoming: 0 };
  render(<ItemDetailPage />);
  fireEvent.click(screen.getByRole("button", { name: "Mark season unwatched" }));
  expect(await screen.findByRole("heading", { name: "Mark season unwatched?" })).toBeInTheDocument();
  fireEvent.click(screen.getAllByRole("button", { name: "Mark unwatched" }).at(-1)!);
  await waitFor(() => expect(mocks.mutation).toHaveBeenCalledWith(expect.objectContaining({ season: 1, watched: false })));
});

it("has nothing to mark before an airing season's first episode", () => {
  mocks.pages = [{ season: 1, totalCount: 1, chunkIndex: 0, metadataProvider: "tmdb", orderEpoch: 1, seasonVersion: "current", episodes: [
    { season: 1, episode: 1, name: "Next week" },
  ] }];
  mocks.upcoming = { upcoming: 1, watchedUpcoming: 0 };
  render(<ItemDetailPage />);
  expect(screen.getByText("No episodes aired yet")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Mark season watched" })).not.toBeInTheDocument();
});

it("keeps the season button disabled until its counts arrive", () => {
  mocks.pages = [{ season: 1, totalCount: 1, chunkIndex: 0, metadataProvider: "tmdb", orderEpoch: 1, seasonVersion: "current", episodes: [
    { season: 1, episode: 1, name: "First" },
  ] }];
  mocks.upcoming = undefined;
  render(<ItemDetailPage />);
  expect(screen.getByRole("button", { name: "Mark season watched" })).toBeDisabled();
});

it("doesn't mark newly aired episodes when an already watched show's entry is edited", async () => {
  mocks.itemStatus = "watched";
  render(<ItemDetailPage />);
  fireEvent.click(screen.getByRole("button", { name: "Edit entry" }));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(mocks.mutation).toHaveBeenCalledWith(expect.objectContaining({ status: "watched", tags: [] })));
  expect(mocks.mutation).not.toHaveBeenCalledWith(expect.objectContaining({ activityDate: expect.any(String) }));
});

it("doesn't move a show to Watched again when keeping it in Watching fails", async () => {
  // Airing shows leave Watching by default, so the dialog offers keeping it there.
  mocks.settings = { airingInWatching: false };
  render(withToasts(<ItemDetailPage />));
  fireEvent.click(screen.getByRole("button", { name: "Edit entry" }));
  fireEvent.click(screen.getByRole("radio", { name: "Watched" }));
  fireEvent.click(screen.getByRole("switch", { name: "Also in Watching" }));
  mocks.mutation
    .mockResolvedValueOnce(undefined)
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error("Unavailable"));
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Marked watched, but keeping it in Watching didn’t save. Try again.")).toBeInTheDocument();
  // The page's item still says Watching, as if its query hasn't caught up: the retry saves
  // the fields as a Watched show's and doesn't move it again.
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() => expect(mocks.mutation).toHaveBeenLastCalledWith(expect.objectContaining({ status: "watched", alsoWatching: true })));
  const moves = mocks.mutation.mock.calls.filter((call) => JSON.stringify(call).includes("activityDate"));
  expect(moves).toHaveLength(1);
});

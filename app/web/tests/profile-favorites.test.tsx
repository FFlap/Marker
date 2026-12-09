import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  add: vi.fn<(args: unknown) => Promise<void>>(),
  eligible: [
    { _id: "eligible-tv", title: "Severance", mediaType: "tv", isAnime: false },
    { _id: "eligible-anime", title: "Frieren", mediaType: "tv", isAnime: true },
    {
      _id: "eligible-movie",
      title: "Arrival",
      mediaType: "movie",
      isAnime: false,
    },
  ],
  remove: vi.fn<(args: unknown) => Promise<void>>(),
  reorder: vi.fn<(args: unknown) => Promise<void>>(),
}));

vi.mock("convex/react", () => ({
  useMutation: (ref: string) => {
    if (ref === "profileFavorites.add") return mocks.add;
    if (ref === "profileFavorites.remove") return mocks.remove;
    if (ref === "profileFavorites.reorder") return mocks.reorder;
    throw new Error(`Unexpected mutation: ${ref}`);
  },
  useQuery: (ref: string) => {
    if (ref === "profileFavorites.eligible") return mocks.eligible;
    throw new Error(`Unexpected query: ${ref}`);
  },
}));

vi.mock("@marker/shared/api", () => ({
  api: {
    profileFavorites: {
      add: "profileFavorites.add",
      eligible: "profileFavorites.eligible",
      remove: "profileFavorites.remove",
      reorder: "profileFavorites.reorder",
    },
  },
}));

vi.mock("@tanstack/react-router", () => import("./router-mock"));

import { ProfileFavorites, type Favorite } from "@/components/profile-favorites";
import { ToastProvider } from "@/components/ui/toast";

const renderFavorites = (favorites: Favorite[]) =>
  render(
    <ToastProvider>
      <ProfileFavorites favorites={favorites} />
    </ToastProvider>,
  );

const openMenu = (name: string) =>
  fireEvent.keyDown(screen.getByRole("button", { name }), { key: "Enter" });

const posterOrder = (region: HTMLElement) =>
  within(region)
    .getAllByRole("link")
    .map((link) => link.lastElementChild?.textContent);

afterEach(cleanup);

describe("profile favorites", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  const favorites: Favorite[] = [
    { _id: "favorite-tv", title: "The Office", mediaType: "tv", isAnime: false, rank: 1 },
    { _id: "favorite-anime", title: "One Piece", mediaType: "tv", isAnime: true, rank: 2 },
    { _id: "favorite-movie", title: "Heat", mediaType: "movie", isAnime: false, rank: 3 },
  ];
  const twoMovies: Favorite[] = [
    ...favorites,
    { _id: "favorite-movie-2", title: "Arrival", mediaType: "movie", isAnime: false, rank: 4 },
  ];

  it("reports a failed add and leaves the title ready to retry", async () => {
    mocks.add.mockRejectedValueOnce(new Error("offline"));
    renderFavorites(favorites);
    fireEvent.click(screen.getByRole("button", { name: "Edit favorite TV shows" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Add Severance to favorites" }));
    expect(await screen.findByText("Couldn’t add this favorite")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Add Severance to favorites" })).toBeEnabled();
  });

  it("shows a failed add from a closed picker as a toast, not in a picker opened since", async () => {
    const save: { fail?: (error: Error) => void } = {};
    mocks.add.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          save.fail = reject;
        }),
    );
    renderFavorites(favorites);
    fireEvent.click(screen.getByRole("button", { name: "Edit favorite TV shows" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Add Severance to favorites" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit favorite anime" }));
    save.fail?.(new Error("offline"));
    expect(await screen.findByText("Couldn’t add this favorite")).toBeInTheDocument();
    expect(
      within(screen.getByRole("dialog")).queryByText("Couldn’t add this favorite"),
    ).not.toBeInTheDocument();
  });

  it("keeps anime out of the TV picker", () => {
    renderFavorites(favorites);
    fireEvent.click(screen.getByRole("button", { name: "Edit favorite TV shows" }));
    expect(screen.getByRole("heading", { name: "Favorite TV shows" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Severance to favorites" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add Frieren to favorites" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit favorite anime" }));
    expect(screen.getByRole("heading", { name: "Favorite Anime" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add Frieren to favorites" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add Severance to favorites" })).not.toBeInTheDocument();
  });

  it("persists favorite add, remove, and reorder actions", async () => {
    renderFavorites(twoMovies);

    openMenu("Actions for Heat");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Move right" }));
    await waitFor(() =>
      expect(mocks.reorder).toHaveBeenCalledWith({
        itemId: "favorite-movie",
        beforeId: "favorite-movie-2",
      }),
    );

    openMenu("Actions for The Office");
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove from favorites" }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith({ itemId: "favorite-tv" }));

    fireEvent.click(screen.getByRole("button", { name: "Edit favorite TV shows" }));
    fireEvent.click(screen.getByRole("button", { name: "Add Severance to favorites" }));
    await waitFor(() => expect(mocks.add).toHaveBeenCalledWith({ itemId: "eligible-tv" }));
  });

  it("reorders with Alt+Arrow shortcuts and restores the order after a failed save", async () => {
    mocks.reorder.mockRejectedValueOnce(new Error("offline"));
    renderFavorites(twoMovies);
    const movies = screen.getByRole("region", { name: /^Movies/ });
    const heat = within(movies).getByRole("link", { name: "Heat" });
    fireEvent.keyDown(heat, { key: "ArrowRight" });
    expect(mocks.reorder).not.toHaveBeenCalled();

    fireEvent.keyDown(heat, { key: "ArrowRight", altKey: true });
    expect(mocks.reorder).toHaveBeenCalledWith({
      itemId: "favorite-movie",
      beforeId: "favorite-movie-2",
    });
    expect(posterOrder(movies)).toEqual(["Arrival", "Heat"]);
    expect(await screen.findByText("Couldn’t save the new order")).toBeInTheDocument();
    expect(posterOrder(movies)).toEqual(["Heat", "Arrival"]);

    fireEvent.keyDown(within(movies).getByRole("link", { name: "Arrival" }), {
      key: "ArrowLeft",
      altKey: true,
    });
    await waitFor(() =>
      expect(mocks.reorder).toHaveBeenLastCalledWith({
        itemId: "favorite-movie-2",
        afterId: "favorite-movie",
      }),
    );
  });

  it("turns the reorder shortcut off until a save settles", async () => {
    const save: { done?: () => void } = {};
    mocks.reorder.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          save.done = resolve;
        }),
    );
    renderFavorites(twoMovies);
    const movies = screen.getByRole("region", { name: /^Movies/ });
    fireEvent.keyDown(within(movies).getByRole("link", { name: "Heat" }), {
      key: "ArrowRight",
      altKey: true,
    });
    const heat = within(movies).getByRole("link", { name: "Heat" });
    expect(heat).not.toHaveAttribute("aria-keyshortcuts");
    fireEvent.keyDown(heat, { key: "ArrowLeft", altKey: true });
    expect(mocks.reorder).toHaveBeenCalledTimes(1);
    save.done?.();
    await waitFor(() =>
      expect(within(movies).getByRole("link", { name: "Heat" })).toHaveAttribute(
        "aria-keyshortcuts",
        "Alt+ArrowLeft Alt+ArrowRight",
      ),
    );
  });
});

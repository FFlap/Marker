import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BackButton } from "@/components/page";

beforeEach(() => vi.stubGlobal("scrollTo", vi.fn<() => void>()));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(initialEntries: string[]) {
  const root = createRootRoute({ component: Outlet });
  const home = createRoute({
    getParentRoute: () => root,
    path: "/",
    component: () => <h1>Home</h1>,
  });
  const list = createRoute({
    getParentRoute: () => root,
    path: "/settings",
    component: () => (
      <>
        <h1>List</h1>
        <Link
          to="/settings/$section"
          params={{ section: "appearance" }}
          state={{ parent: "/settings" }}
        >
          Appearance
        </Link>
      </>
    ),
  });
  const category = createRoute({
    getParentRoute: () => root,
    path: "/settings/$section",
    component: () => (
      <>
        <h1>Category</h1>
        <BackButton to="/settings" />
      </>
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([home, list, category]),
    history: createMemoryHistory({ initialEntries }),
  });
  render(<RouterProvider router={router as never} />);
  return router;
}

it("steps back to the list a category was opened from", async () => {
  const router = setup(["/", "/settings"]);
  fireEvent.click(await screen.findByRole("link", { name: "Appearance" }));
  const back = await screen.findByRole("link", { name: "Go back" });
  expect(back).toHaveAttribute("href", "/settings");

  fireEvent.click(back);
  await screen.findByRole("heading", { name: "List" });
  // It went back to the list's own entry rather than adding another one.
  expect(router.history.location.state.__TSR_index).toBe(1);
  router.history.back();
  expect(await screen.findByRole("heading", { name: "Home" })).toBeVisible();
});

it("replaces a category reached another way with the list", async () => {
  const router = setup(["/", "/settings/appearance"]);
  fireEvent.click(await screen.findByRole("link", { name: "Go back" }));
  await screen.findByRole("heading", { name: "List" });
  expect(router.state.location.pathname).toBe("/settings");

  router.history.back();
  expect(await screen.findByRole("heading", { name: "Home" })).toBeVisible();
});

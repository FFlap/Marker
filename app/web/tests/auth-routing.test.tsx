import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ authenticated: false, clerkLoaded: true }));
vi.mock("@clerk/react", () => ({
  useAuth: () => ({
    userId: mocks.clerkLoaded ? "viewer" : undefined,
    isLoaded: mocks.clerkLoaded,
    isSignedIn: mocks.clerkLoaded ? mocks.authenticated : undefined,
  }),
}));
vi.mock("@/components/app-shell", async () => {
  const { Outlet } = await import("@tanstack/react-router");
  return { AppShell: Outlet };
});
vi.mock("@/pages/item-detail", () => ({
  ItemDetailPage: () => <input aria-label="Item draft" defaultValue="" />,
}));
vi.mock("@/hooks/use-marker-account", () => ({
  useMarkerAccount: () => ({
    isAuthenticated: mocks.authenticated,
    isLoading: !mocks.clerkLoaded,
    accountReady: true,
    accountError: false,
  }),
}));
vi.mock("convex/react", () => ({
  useQuery: () => (mocks.authenticated ? { username: "viewer" } : undefined),
  useConvex: () => ({}),
  ConvexProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/pages/login", () => ({ LoginPage: () => <h1>Login screen</h1> }));
vi.mock("@/pages/library", () => ({ LibraryPage: () => <h1>Your library</h1> }));
vi.mock("@/pages/extension-connect", () => ({
  ExtensionConnectPage: () => <h1>Extension connection</h1>,
}));
import { router } from "@/router";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  mocks.clerkLoaded = true;
  document.cookie = "__client_uat=; max-age=0";
});
it.each([
  [false, "/extension/connect", "/login", "Login screen"],
  [
    true,
    "/login?next=%2Fextension%2Fconnect",
    "/extension/connect",
    "Extension connection",
  ],
  [
    true,
    "/setup?next=%2Fextension%2Fconnect",
    "/extension/connect",
    "Extension connection",
  ],
] as const)(
  "preserves the redirect destination from %s %s",
  async (authenticated, entry, destination, heading) => {
    vi.stubGlobal("scrollTo", vi.fn<() => void>());
    mocks.authenticated = authenticated;
    const testRouter = createRouter({
      routeTree: router.routeTree,
      history: createMemoryHistory({ initialEntries: [entry] }),
      scrollRestoration: false,
    });
    render(<RouterProvider router={testRouter} />);
    expect(
      await screen.findByRole("heading", { name: heading }),
    ).toBeInTheDocument();
    expect(testRouter.state.location.pathname).toBe(destination);
    expect(testRouter.state.location.search).toEqual(
      authenticated ? {} : { next: "/extension/connect" },
    );
  },
);

it("resets item drafts when navigating directly between items", async () => {
  mocks.authenticated = true;
  const testRouter = createRouter({
    routeTree: router.routeTree,
    history: createMemoryHistory({ initialEntries: ["/item/first"] }),
    scrollRestoration: false,
  });
  render(<RouterProvider router={testRouter} />);
  const input = await screen.findByRole("textbox", { name: "Item draft" });
  fireEvent.change(input, { target: { value: "first item edit" } });
  await testRouter.navigate({ to: "/item/$itemId", params: { itemId: "second" } });
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Item draft" })).toHaveValue(""));
});

it.each([
  ["the landing page to signed-out visitors", false, "Keep score of everything you watch."],
  ["the library to signed-in people", true, "Your library"],
] as const)("shows %s at /", async (_, authenticated, heading) => {
  vi.stubGlobal("scrollTo", vi.fn<() => void>());
  mocks.authenticated = authenticated;
  const testRouter = createRouter({
    routeTree: router.routeTree,
    history: createMemoryHistory({ initialEntries: ["/"] }),
    scrollRestoration: false,
  });
  render(<RouterProvider router={testRouter} />);
  expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
  expect(testRouter.state.location.pathname).toBe("/");
});

function renderWhileClerkLoads(entry: string, signedInAt: string) {
  vi.stubGlobal("scrollTo", vi.fn<() => void>());
  mocks.authenticated = false;
  mocks.clerkLoaded = false;
  document.cookie = `__client_uat=${signedInAt}`;
  const testRouter = createRouter({
    routeTree: router.routeTree,
    history: createMemoryHistory({ initialEntries: [entry] }),
    scrollRestoration: false,
  });
  render(<RouterProvider router={testRouter} />);
}

it.each([
  ["the landing page", "/", "Keep score of everything you watch."],
  ["the login form", "/login", "Login screen"],
] as const)("shows %s at %s while Clerk loads, when its cookie says signed out", async (_, entry, heading) => {
  renderWhileClerkLoads(entry, "0");
  expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
});

it("shows the app at / while Clerk loads, when its cookie says signed in", async () => {
  renderWhileClerkLoads("/", "1796789217");
  expect(await screen.findByRole("heading", { level: 1, name: "Your library" })).toBeInTheDocument();
});

it("keeps the blank wait for setup while Clerk loads", async () => {
  renderWhileClerkLoads("/setup", "1796789217");
  await waitFor(() => expect(document.querySelector("[aria-busy]")).toBeInTheDocument());
});

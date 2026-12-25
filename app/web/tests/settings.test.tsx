import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  stored: { defaultView: "list" } as Record<string, unknown>,
  save: vi.fn<() => Promise<void>>(),
  signOut: vi.fn<() => Promise<void>>(),
}));
vi.mock("convex/react", () => ({
  useQuery: (ref: string) => (ref === "get" ? mocks.stored : ref === "items" ? [] : undefined),
  useMutation: () => mocks.save,
}));
vi.mock("@clerk/react", () => ({
  useClerk: () => ({ signOut: mocks.signOut }),
}));
vi.mock("@marker/shared/api", () => ({
  api: {
    settings: { getSettings: "get", setSettings: "set" },
    profiles: { me: "me" },
    library: { items: { listItems: "items" } },
  },
}));
vi.mock("@tanstack/react-router", () => import("./router-mock"));
vi.mock("@/components/app-shell", () => ({ AccountMenu: () => null }));

import { ToastProvider } from "@/components/ui/toast";
import { SettingsPage } from "@/pages/settings";
import { router } from "./router-mock";

const Settings = () => (
  <ToastProvider>
    <SettingsPage />
  </ToastProvider>
);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
beforeEach(() => {
  mocks.stored = { defaultView: "list" };
  mocks.save.mockReset().mockResolvedValue(undefined);
  mocks.signOut.mockReset().mockResolvedValue(undefined);
  router.params = {};
  router.state = {};
});

it("follows server preferences after an optimistic save completes", async () => {
  router.params = { section: "appearance" };
  mocks.save.mockImplementation(async () => {
    mocks.stored = { defaultView: "posters" };
  });
  const { rerender } = render(<Settings />);
  fireEvent.click(screen.getByRole("radio", { name: "Posters" }));
  expect(screen.getByRole("radio", { name: "Posters" })).toBeChecked();
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ defaultView: "posters" }));
  await waitFor(() => expect(screen.getByRole("radio", { name: "Posters" })).toBeEnabled());
  mocks.stored = { defaultView: "list" };
  rerender(<Settings />);
  expect(screen.getByRole("radio", { name: "List" })).toBeChecked();
});

it.each([
  [
    "beside the list, choosing a category replaces the open pane",
    { wide: true, section: "preferences", state: {} },
    "",
    null,
  ],
  [
    "beside the list, replacing a pane opened from the list keeps its way back",
    { wide: true, section: "preferences", state: { parent: "/settings" } },
    "",
    "/settings",
  ],
  [
    "beside the list with no category chosen, the first goes back to the list",
    { wide: true, section: undefined, state: {} },
    null,
    "/settings",
  ],
  [
    "on a phone, a category opens as a page that goes back to the list",
    { wide: false, section: undefined, state: {} },
    null,
    "/settings",
  ],
] as const)("%s", (_name, { wide, section, state }, replace, parent) => {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: wide && query === "(min-width: 1024px)",
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
  router.params = section ? { section } : {};
  router.state = state;
  render(<Settings />);
  const row = screen.getByRole("link", { name: /^Notifications/ });
  expect(row.getAttribute("data-replace")).toBe(replace);
  expect(row.getAttribute("data-parent")).toBe(parent);
});

it("reports failed sign-out and allows another attempt", async () => {
  mocks.signOut.mockRejectedValueOnce(new Error("offline"));
  render(<Settings />);
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect(await screen.findByText("Couldn’t sign out")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Sign out" })).toBeEnabled();
});

import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  userId: "first",
  profile: undefined as { username: string; isPublic: boolean } | undefined,
  save: vi.fn<(args: unknown) => Promise<void>>(),
}));
vi.mock("@clerk/react", () => ({ useAuth: () => ({ userId: mocks.userId }) }));
vi.mock("@/hooks/use-marker-account", () => ({
  useMarkerAccount: () => ({ isAuthenticated: true, isLoading: false, accountReady: true, accountError: false }),
}));
vi.mock("convex/react", () => ({
  useQuery: () => mocks.profile,
  useMutation: () => mocks.save,
  useConvex: () => ({}),
  ConvexProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@tanstack/react-router", () => import("./router-mock"));
vi.mock("@marker/shared/api", () => ({
  api: { profiles: { me: "me", save: "save" } },
}));
vi.mock("@/hooks/use-avatar-upload", () => ({
  useAvatarUpload: () => ({ pending: false, upload: vi.fn<() => void>(), clear: vi.fn<() => void>() }),
}));
vi.mock("@/components/page", () => ({
  Page: ({ children }: { children: ReactNode }) => <main>{children}</main>,
  PageHeader: () => null,
}));
import { ProfileEditPage } from "@/pages/profile-edit";
import { AuthGate } from "@/components/auth-gate";

afterEach(cleanup);
it("preserves profile edits on server updates and clears them on account switch", async () => {
  mocks.save.mockResolvedValue(undefined);
  const { rerender } = render(<ProfileEditPage />, { wrapper: AuthGate });
  mocks.profile = { username: "original", isPublic: true };
  rerender(<ProfileEditPage />);
  expect(screen.getByRole("textbox", { name: "Username" })).toHaveValue("original");
  fireEvent.change(screen.getByRole("textbox", { name: "Username" }), {
    target: { value: "draft_name" },
  });
  fireEvent.click(screen.getByRole("radio", { name: /^Private/ }));
  mocks.profile = { username: "server_update", isPublic: true };
  rerender(<ProfileEditPage />);
  expect(screen.getByRole("textbox", { name: "Username" })).toHaveValue("draft_name");
  expect(screen.getByRole("radio", { name: /^Private/ })).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({
    username: "draft_name", isPublic: false,
  }));
  mocks.userId = "second";
  mocks.profile = { username: "other_account", isPublic: true };
  rerender(<ProfileEditPage />);
  expect(screen.getByRole("textbox", { name: "Username" })).toHaveValue("other_account");
  expect(screen.getByRole("radio", { name: /^Public/ })).toBeChecked();
});

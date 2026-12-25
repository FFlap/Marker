import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const signIn = {
    status: null as string | null,
    create: vi.fn<(...args: unknown[]) => Promise<{ error: unknown | null }>>(),
    password: vi.fn<(...args: unknown[]) => Promise<{ error: unknown | null }>>(),
    finalize: vi.fn<(...args: unknown[]) => Promise<{ error: unknown | null }>>(),
    reset: vi.fn<(...args: unknown[]) => Promise<{ error: unknown | null }>>(),
    sso: vi.fn<(...args: unknown[]) => Promise<{ error: unknown | null }>>(),
    resetPasswordEmailCode: {
      sendCode: vi.fn<(...args: unknown[]) => Promise<{ error: unknown | null }>>(),
      verifyCode: vi.fn<(...args: unknown[]) => Promise<{ error: unknown | null }>>(),
      submitPassword: vi.fn<(...args: unknown[]) => Promise<{ error: unknown | null }>>(),
    },
    mfa: {
      sendEmailCode: vi.fn<(...args: unknown[]) => Promise<{ error: unknown | null }>>(),
      verifyEmailCode: vi.fn<(...args: unknown[]) => Promise<{ error: unknown | null }>>(),
    },
  };
  const signUp = {
    status: null as string | null,
    missingFields: [] as string[],
    password: vi.fn<(...args: unknown[]) => Promise<{ error: unknown | null }>>(),
    finalize: vi.fn<(...args: unknown[]) => Promise<{ error: unknown | null }>>(),
    reset: vi.fn<(...args: unknown[]) => Promise<{ error: unknown | null }>>(),
    update: vi.fn<(...args: unknown[]) => Promise<{ error: unknown | null }>>(),
    verifications: {
      sendEmailCode: vi.fn<(...args: unknown[]) => Promise<{ error: unknown | null }>>(),
      verifyEmailCode: vi.fn<(...args: unknown[]) => Promise<{ error: unknown | null }>>(),
    },
  };
  return {
    navigate: vi.fn<(...args: unknown[]) => Promise<void>>(),
    searchNext: undefined as string | undefined,
    searchFlow: undefined as "signIn" | "signUp" | undefined,
    signIn,
    signUp,
  };
});

vi.mock("@clerk/react", () => {
  return {
    useSignIn: () => ({ signIn: mocks.signIn }),
    useSignUp: () => ({ signUp: mocks.signUp }),
  };
});

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
  useNavigate: () => mocks.navigate,
  useSearch: () => ({ next: mocks.searchNext, flow: mocks.searchFlow }),
}));

import { LoginPage } from "@/pages/login";

afterEach(cleanup);

describe("login page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.signIn.status = null;
    mocks.signUp.status = null;
    mocks.signUp.missingFields = [];
    mocks.searchNext = undefined;
    mocks.searchFlow = undefined;
    for (const mock of [
      mocks.signIn.create,
      mocks.signIn.finalize,
      mocks.signIn.password,
      mocks.signIn.reset,
      mocks.signIn.sso,
      mocks.signIn.resetPasswordEmailCode.sendCode,
      mocks.signIn.resetPasswordEmailCode.verifyCode,
      mocks.signIn.resetPasswordEmailCode.submitPassword,
      mocks.signIn.mfa.sendEmailCode,
      mocks.signIn.mfa.verifyEmailCode,
      mocks.signUp.password,
      mocks.signUp.finalize,
      mocks.signUp.reset,
      mocks.signUp.update,
      mocks.signUp.verifications.sendEmailCode,
      mocks.signUp.verifications.verifyEmailCode,
    ]) {
      mock.mockResolvedValue({ error: null });
    }
  });
  it("derives the username prompt from current OAuth requirements", () => {
    mocks.signUp.status = "missing_requirements";
    mocks.signUp.missingFields = ["username"];
    const { rerender } = render(<LoginPage />);
    expect(screen.getByRole("heading", { name: "Choose a username." })).toBeInTheDocument();
    mocks.signUp.status = null;
    mocks.signUp.missingFields = [];
    rerender(<LoginPage />);
    expect(screen.queryByRole("heading", { name: "Choose a username." })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log in" })).toBeInTheDocument();
  });
  it.each([
    ["signUp", "Make it yours."],
    ["signIn", "Sign in."],
  ] as const)("opens the %s form the landing page asked for", (flow, heading) => {
    mocks.searchFlow = flow;
    render(<LoginPage />);
    expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
  });
  it("keeps the address in step with the chosen form", () => {
    mocks.searchNext = "/tags";
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    expect(mocks.navigate).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: { next: "/tags", flow: "signUp" }, replace: true }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Account options" }));
    expect(mocks.navigate).toHaveBeenLastCalledWith(
      expect.objectContaining({ search: { next: "/tags", flow: undefined }, replace: true }),
    );
  });
  it("blocks an external post-login redirect", async () => {
    mocks.searchNext = "https://attacker.example";
    mocks.signIn.password.mockImplementation(async () => {
      mocks.signIn.status = "complete";
      return { error: null };
    });
    render(<LoginPage />);

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    fireEvent.change(screen.getByLabelText("Username or email"), {
      target: { value: "viewer@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "long-enough-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith({ to: "/" }));
  });

  it("shows a fallback for malformed SDK error messages", async () => {
    mocks.signUp.password.mockResolvedValueOnce({ error: { message: { detail: "unavailable" } } });
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }));
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "viewer" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "viewer@example.com" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "long-enough-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn’t sign you in. Check your details and try again.",
    );
    expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
  });

  it("prevents switching accounts while sign-in is pending", async () => {
    let finish!: (value: { error: null }) => void;
    mocks.signIn.password.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    fireEvent.change(screen.getByLabelText("Username or email"), {
      target: { value: "viewer@example.com" },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: "password123" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(
      screen.getByRole("button", { name: "Account options" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "New here? Create an account" }),
    ).toBeDisabled();
    finish({ error: null });
    await screen.findByRole("alert");
    expect(
      screen.getByRole("button", { name: "Account options" }),
    ).toBeEnabled();
  });

  it("resets a password through Clerk and signs out other sessions", async () => {
    mocks.signIn.resetPasswordEmailCode.verifyCode.mockImplementation(async () => {
      mocks.signIn.status = "needs_new_password";
      return { error: null };
    });
    mocks.signIn.resetPasswordEmailCode.submitPassword.mockImplementation(async () => {
      mocks.signIn.status = "complete";
      return { error: null };
    });
    render(<LoginPage />);

    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
    fireEvent.change(screen.getByLabelText("Email or username"), {
      target: { value: "viewer@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send reset code" }));
    await waitFor(() =>
      expect(mocks.signIn.create).toHaveBeenCalledWith({
        identifier: "viewer@example.com",
      }),
    );
    expect(mocks.signIn.resetPasswordEmailCode.sendCode).toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Verification code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    await waitFor(() =>
      expect(mocks.signIn.resetPasswordEmailCode.verifyCode).toHaveBeenCalledWith({
        code: "123456",
      }),
    );

    fireEvent.change(screen.getByLabelText("New password"), {
      target: { value: "new-password" },
    });
    fireEvent.change(screen.getByLabelText("Confirm new password"), {
      target: { value: "new-password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));
    await waitFor(() =>
      expect(
        mocks.signIn.resetPasswordEmailCode.submitPassword,
      ).toHaveBeenCalledWith({
        password: "new-password",
        signOutOfOtherSessions: true,
      }),
    );
    expect(mocks.signIn.finalize).toHaveBeenCalled();
    expect(mocks.navigate).toHaveBeenCalledWith({ to: "/" });
  });

  it("does not submit mismatched replacement passwords", async () => {
    mocks.signIn.resetPasswordEmailCode.verifyCode.mockImplementation(async () => {
      mocks.signIn.status = "needs_new_password";
      return { error: null };
    });
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
    fireEvent.change(screen.getByLabelText("Email or username"), { target: { value: "viewer@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Send reset code" }));
    await screen.findByLabelText("Verification code");
    fireEvent.change(screen.getByLabelText("Verification code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify code" }));
    await screen.findByLabelText("New password");
    fireEvent.change(screen.getByLabelText("New password"), { target: { value: "first-password" } });
    fireEvent.change(screen.getByLabelText("Confirm new password"), { target: { value: "second-password" } });
    fireEvent.click(screen.getByRole("button", { name: "Update password" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Those passwords do not match.");
    expect(mocks.signIn.resetPasswordEmailCode.submitPassword).not.toHaveBeenCalled();
  });

  it.each([
    ["verification code expired", "That reset code is invalid or expired."],
    ["password is too weak", "Choose a stronger password with at least eight characters."],
    ["too many attempts; throttled", "Too many reset attempts. Wait a moment, then try again."],
  ])("shows an inline recovery error for %s", async (message, expected) => {
    mocks.signIn.create.mockResolvedValueOnce({ error: new Error(message) });
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: "Log in" }));
    fireEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
    fireEvent.change(screen.getByLabelText("Email or username"), {
      target: { value: "viewer@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send reset code" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(expected);
  });
});

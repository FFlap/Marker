import { useTaskState } from "@/hooks/use-task-state";
import {
  transitionAuthScreen,
  type AuthScreen,
  type AuthFlow,
  type RecoveryStage,
} from "@marker/shared/lifecycle";
import { Effect, Option, Schema } from "effect";
import {
  sessionStep,
  sessionResult,
  SessionError,
} from "@marker/shared/clientEffects";
import { useOperation } from "@/hooks/use-operation";
import { useState } from "react";
import { useSignIn, useSignUp } from "@clerk/react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, LogIn, UserPlus } from "lucide-react";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { safeInternalPath } from "@/lib/utils";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4">
      <path
        fill="#4285F4"
        d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.4Z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1a5.8 5.8 0 0 1-5.5-4H3.2v2.6A10 10 0 0 0 12 22Z"
      />
      <path
        fill="#FBBC05"
        d="M6.5 14.1a6 6 0 0 1 0-4.2V7.3H3.2a10 10 0 0 0 0 9.4l3.3-2.6Z"
      />
      <path
        fill="#EA4335"
        d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.8A9.7 9.7 0 0 0 3.2 7.3l3.3 2.6A5.8 5.8 0 0 1 12 5.9Z"
      />
    </svg>
  );
}

const AuthErrorDetail = Schema.Struct({
  message: Schema.optional(Schema.String),
  longMessage: Schema.optional(Schema.String),
});
const AuthFailure = Schema.Struct({
  ...AuthErrorDetail.fields,
  errors: Schema.optional(Schema.Array(AuthErrorDetail)),
});

function clerkError(cause: unknown) {
  const value = Option.getOrUndefined(
    Schema.decodeUnknownOption(AuthFailure)(cause),
  );
  return (
    value?.errors?.[0]?.longMessage ??
    value?.errors?.[0]?.message ??
    value?.longMessage ??
    value?.message ??
    ""
  );
}

function recoveryError(cause: unknown) {
  const message = clerkError(cause);
  if (/too many|throttl|rate.?limit|try again later/i.test(message)) {
    return "Too many reset attempts. Wait a moment, then try again.";
  }
  if (/code|verification/i.test(message)) {
    return "That reset code is invalid or expired.";
  }
  if (/passwords? do not match/i.test(message)) {
    return "Those passwords do not match.";
  }
  if (
    /password|pwned|breach|compromised|too short|minimum|length/i.test(message)
  ) {
    return "Choose a stronger password with at least eight characters.";
  }
  return "We couldn’t reset that password. Check the account details and try again.";
}

export function LoginPage() {
  const runOperation = useOperation();
  const search = useSearch({ strict: false }) as {
    next?: string;
    flow?: "signIn" | "signUp";
  };
  const next = safeInternalPath(search.next);
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const navigate = useNavigate();
  const [authScreen, setAuthScreen] = useState<AuthScreen>(() => ({
    state: "form",
    flow: search.flow ?? "choose",
  }));
  const chosenFlow = authScreen.flow;
  const chosenVerification =
    authScreen.state === "verification" ? authScreen.verification : null;
  const recovery = authScreen.state === "recovery" ? authScreen.stage : null;
  // The address follows the chosen form, so a reload reopens the same one.
  const setFlow = (flow: AuthFlow) => {
    setAuthScreen((current) =>
      transitionAuthScreen(current, { type: "choose", flow }),
    );
    void navigate({
      to: "/login",
      search: { next: search.next, flow: flow === "choose" ? undefined : flow },
      replace: true,
      resetScroll: false,
    });
  };
  const setVerification = (verification: "signUp" | "clientTrust" | null) =>
    setAuthScreen((current) =>
      transitionAuthScreen(current, { type: "verify", verification }),
    );
  const setRecovery = (stage: RecoveryStage | null) =>
    setAuthScreen((current) =>
      transitionAuthScreen(current, { type: "recover", stage }),
    );
  const [identifier, setIdentifier] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const {
    pending: busy,
    error,
    setPending: setBusy,
    setError,
  } = useTaskState();
  const chooseFlow = (nextFlow: "signIn" | "signUp") => {
    setFlow(nextFlow);
    setIdentifier("");
    setUsername("");
    setPassword("");
    setCode("");
    setVerification(null);
    setRecovery(null);
    setConfirmPassword("");
    setError("");
  };
  const returnToChoices = () => {
    void signIn.reset();
    void signUp.reset();
    setFlow("choose");
    setIdentifier("");
    setUsername("");
    setPassword("");
    setCode("");
    setVerification(null);
    setRecovery(null);
    setConfirmPassword("");
    setError("");
  };
  const needsOAuthUsername =
    signUp.status === "missing_requirements" &&
    signUp.missingFields.includes("username");
  const flow = needsOAuthUsername ? "signUp" : chosenFlow;
  const verification = needsOAuthUsername
    ? "oauthUsername"
    : chosenVerification;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    await runOperation(
      Effect.gen(function* () {
        if (recovery === "identifier") {
          yield* sessionResult(
            yield* sessionStep(() =>
              signIn.create({ identifier: identifier.trim() }),
            ),
          );
          yield* sessionResult(
            yield* sessionStep(() => signIn.resetPasswordEmailCode.sendCode()),
          );
          setCode("");
          setRecovery("code");
        } else if (recovery === "code") {
          yield* sessionResult(
            yield* sessionStep(() =>
              signIn.resetPasswordEmailCode.verifyCode({ code: code.trim() }),
            ),
          );
          if (signIn.status !== "needs_new_password") {
            return yield* Effect.fail(
              new SessionError({
                cause: new Error("Password reset verification is incomplete"),
              }),
            );
          }
          setCode("");
          setPassword("");
          setConfirmPassword("");
          setRecovery("password");
        } else if (recovery === "password") {
          if (password !== confirmPassword)
            return yield* Effect.fail(
              new SessionError({ cause: new Error("Passwords do not match") }),
            );
          yield* sessionResult(
            yield* sessionStep(() =>
              signIn.resetPasswordEmailCode.submitPassword({
                password,
                signOutOfOtherSessions: true,
              }),
            ),
          );
          if (signIn.status === "complete") {
            yield* sessionResult(yield* sessionStep(() => signIn.finalize()));
            yield* sessionStep(() => navigate({ to: next }));
          } else if (signIn.status === "needs_client_trust") {
            yield* sessionResult(
              yield* sessionStep(() => signIn.mfa.sendEmailCode()),
            );
            setRecovery(null);
            setVerification("clientTrust");
          } else {
            return yield* Effect.fail(
              new SessionError({
                cause: new Error("Additional sign-in verification is required"),
              }),
            );
          }
        } else if (verification === "oauthUsername") {
          yield* sessionResult(
            yield* sessionStep(() =>
              signUp.update({ username: username.trim() }),
            ),
          );
          if (signUp.status !== "complete")
            return yield* Effect.fail(
              new SessionError({ cause: new Error("Username is required") }),
            );
          yield* sessionResult(yield* sessionStep(() => signUp.finalize()));
          yield* sessionStep(() => navigate({ to: next }));
        } else if (verification === "signUp") {
          yield* sessionResult(
            yield* sessionStep(() =>
              signUp.verifications.verifyEmailCode({ code: code.trim() }),
            ),
          );
          if (signUp.status !== "complete")
            return yield* Effect.fail(
              new SessionError({
                cause: new Error("Email verification is incomplete"),
              }),
            );
          yield* sessionResult(yield* sessionStep(() => signUp.finalize()));
          yield* sessionStep(() => navigate({ to: next }));
        } else if (verification === "clientTrust") {
          yield* sessionResult(
            yield* sessionStep(() =>
              signIn.mfa.verifyEmailCode({ code: code.trim() }),
            ),
          );
          if (signIn.status !== "complete")
            return yield* Effect.fail(
              new SessionError({
                cause: new Error("Verification is incomplete"),
              }),
            );
          yield* sessionResult(yield* sessionStep(() => signIn.finalize()));
          yield* sessionStep(() => navigate({ to: next }));
        } else if (flow === "signUp") {
          yield* sessionResult(
            yield* sessionStep(() =>
              signUp.password({
                emailAddress: identifier.trim(),
                username: username.trim(),
                password,
              }),
            ),
          );
          if (signUp.status === "complete") {
            yield* sessionResult(yield* sessionStep(() => signUp.finalize()));
            yield* sessionStep(() => navigate({ to: next }));
          } else {
            yield* sessionResult(
              yield* sessionStep(() => signUp.verifications.sendEmailCode()),
            );
            setVerification("signUp");
          }
        } else {
          yield* sessionResult(
            yield* sessionStep(() =>
              signIn.password({ identifier: identifier.trim(), password }),
            ),
          );
          if (signIn.status === "complete") {
            yield* sessionResult(yield* sessionStep(() => signIn.finalize()));
            yield* sessionStep(() => navigate({ to: next }));
          } else if (signIn.status === "needs_client_trust") {
            yield* sessionResult(
              yield* sessionStep(() => signIn.mfa.sendEmailCode()),
            );
            setVerification("clientTrust");
          } else {
            return yield* Effect.fail(
              new SessionError({
                cause: new Error("Additional sign-in verification is required"),
              }),
            );
          }
        }
        return undefined;
      }).pipe(
        Effect.catch(({ cause }) =>
          Effect.sync(() => {
            if (recovery) {
              setError(recoveryError(cause));
              return;
            }
            const message = clerkError(cause);
            setError(
              /taken/i.test(message)
                ? "That username is already taken."
                : /already/i.test(message)
                  ? "An account with that email already exists."
                  : /code|verification/i.test(message)
                    ? "That verification code is invalid or expired."
                    : "We couldn’t sign you in. Check your details and try again.",
            );
          }),
        ),
      ),
      {
        settled: () => {
          setBusy(false);
        },
      },
    );
  };
  const resetToSignIn = () => {
    void signIn.reset();
    setFlow("signIn");
    setRecovery(null);
    setVerification(null);
    setCode("");
    setPassword("");
    setConfirmPassword("");
    setError("");
  };
  const signInWithGoogle = async () => {
    setBusy(true);
    setError("");
    await runOperation(
      Effect.gen(function* () {
        yield* sessionResult(
          yield* sessionStep(() =>
            signIn.sso({
              strategy: "oauth_google",
              redirectUrl: next,
              redirectCallbackUrl: next,
            }),
          ),
        );
      }).pipe(
        Effect.catch(({ cause }) =>
          Effect.sync(() => {
            setError(
              clerkError(cause) ||
                "Google sign-in couldn’t start. Please try again.",
            );
            setBusy(false);
          }),
        ),
      ),
      {},
    );
  };
  const enteringCode = Boolean(verification) || recovery === "code";
  const heading =
    verification === "oauthUsername"
      ? "Choose a username."
      : verification || recovery === "code"
        ? "Check your email."
        : recovery === "identifier"
          ? "Reset your password."
          : recovery === "password"
            ? "Choose a new password."
            : flow === "choose"
              ? "Welcome to Marker."
              : flow === "signIn"
                ? "Sign in."
                : "Make it yours.";
  return (
    <main className="relative grid min-h-dvh bg-bg lg:grid-cols-[1.05fr_.95fr]">
      <section className="relative hidden bg-surface p-12 lg:flex lg:flex-col lg:justify-center">
        <Link
          to="/"
          aria-label="Marker home"
          className="absolute left-12 top-12 rounded-sm"
        >
          <Brand />
        </Link>
        <div className="max-w-xl animate-rise-in">
          <p className="text-display text-fg">
            A quiet home
            <br />
            for everything
            <br />
            <span className="text-fg-muted">you watch.</span>
          </p>
          <p className="mt-7 max-w-sm text-body text-fg-secondary">
            Rank the stories that stay with you. Keep the next episode close.
            Let the rest fall away.
          </p>
        </div>
      </section>
      <section className="relative flex min-h-dvh items-center justify-center px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] sm:p-10">
        <div className="w-full max-w-[400px] animate-rise-in">
          <Link
            to="/"
            aria-label="Marker home"
            className="mb-12 flex w-fit rounded-sm lg:hidden"
          >
            <Brand />
          </Link>
          {flow !== "choose" && !verification && !recovery && (
            <button
              type="button"
              className="-ml-1 mb-6 inline-flex min-h-10 items-center gap-2 rounded-full px-1 text-meta font-semibold text-fg-secondary transition-colors duration-fast hover:text-fg"
              disabled={busy}
              onClick={returnToChoices}
            >
              <ArrowLeft className="size-4" strokeWidth={2} /> Account options
            </button>
          )}
          <h1 className="text-detail-title text-fg">{heading}</h1>
          {flow === "choose" && !verification && !recovery ? (
            <div className="mt-8 grid gap-3">
              <p className="mb-3 max-w-sm text-body text-fg-secondary">
                Sign in to pick up where you left off, or create an account to
                start your watchlist.
              </p>
              <Button
                size="lg"
                className="w-full"
                onClick={() => chooseFlow("signIn")}
              >
                <LogIn /> Log in
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="w-full"
                onClick={() => chooseFlow("signUp")}
              >
                <UserPlus /> Sign up
              </Button>
            </div>
          ) : (
            <>
              {!verification && !recovery && (
                <Button
                  variant="outline"
                  size="lg"
                  className="mt-8 w-full"
                  disabled={busy}
                  onClick={() => void signInWithGoogle()}
                >
                  <GoogleIcon /> Continue with Google
                </Button>
              )}
              {!verification && !recovery && (
                <div className="my-6 flex items-center gap-3 text-meta text-fg-muted">
                  <span className="h-px flex-1 bg-line" />
                  or
                  <span className="h-px flex-1 bg-line" />
                </div>
              )}
              <form onSubmit={submit} className="grid gap-3">
                {verification === "oauthUsername" ? (
                  <>
                    <p className="mb-2 text-body text-fg-secondary">
                      One last detail for your Marker profile.
                    </p>
                    <Input
                      aria-label="Username"
                      placeholder="Username"
                      autoComplete="username"
                      maxLength={24}
                      value={username}
                      onChange={(event) =>
                        setUsername(event.target.value.replace(/\s/g, ""))
                      }
                    />
                  </>
                ) : enteringCode ? (
                  <>
                    <p className="mb-2 text-body text-fg-secondary">
                      {recovery === "code"
                        ? "Enter the six-digit password reset code Clerk sent you."
                        : "Enter the six-digit code Clerk sent to your email address."}
                    </p>
                    <Input
                      aria-label="Verification code"
                      placeholder="Verification code"
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      value={code}
                      onChange={(event) =>
                        setCode(
                          event.target.value.replace(/\D/g, "").slice(0, 6),
                        )
                      }
                    />
                  </>
                ) : recovery === "password" ? (
                  <>
                    <p className="mb-2 text-body text-fg-secondary">
                      Use at least eight characters. You’ll be signed in when
                      it’s updated.
                    </p>
                    <Input
                      aria-label="New password"
                      placeholder="New password"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={128}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                    />
                    <Input
                      aria-label="Confirm new password"
                      placeholder="Confirm new password"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={128}
                      value={confirmPassword}
                      onChange={(event) =>
                        setConfirmPassword(event.target.value)
                      }
                    />
                  </>
                ) : (
                  !recovery &&
                  flow === "signUp" && (
                    <Input
                      aria-label="Username"
                      placeholder="Username"
                      autoComplete="username"
                      maxLength={24}
                      value={username}
                      onChange={(event) =>
                        setUsername(event.target.value.replace(/\s/g, ""))
                      }
                    />
                  )
                )}
                {!verification &&
                  recovery !== "code" &&
                  recovery !== "password" && (
                    <Input
                      aria-label={
                        recovery === "identifier"
                          ? "Email or username"
                          : flow === "signIn"
                            ? "Username or email"
                            : "Email"
                      }
                      placeholder={
                        recovery === "identifier"
                          ? "Email or username"
                          : flow === "signIn"
                            ? "Username or email"
                            : "Email"
                      }
                      type={flow === "signUp" ? "email" : "text"}
                      autoComplete="username"
                      maxLength={320}
                      value={identifier}
                      onChange={(event) => setIdentifier(event.target.value)}
                    />
                  )}
                {!verification && !recovery && (
                  <Input
                    aria-label="Password"
                    placeholder="Password"
                    type="password"
                    autoComplete={
                      flow === "signIn" ? "current-password" : "new-password"
                    }
                    minLength={8}
                    maxLength={128}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                )}
                {!verification && !recovery && flow === "signUp" && (
                  <div id="clerk-captcha" />
                )}
                {error && (
                  <p role="alert" className="text-meta text-danger">
                    {error}
                  </p>
                )}
                <Button
                  type="submit"
                  size="lg"
                  className="mt-2 w-full"
                  disabled={
                    busy ||
                    (verification === "oauthUsername"
                      ? username.length < 3
                      : enteringCode
                        ? code.length !== 6
                        : recovery === "identifier"
                          ? !identifier.trim()
                          : recovery === "password"
                            ? password.length < 8 || confirmPassword.length < 8
                            : !identifier ||
                              password.length < 8 ||
                              (flow === "signUp" && username.length < 3))
                  }
                >
                  {busy ? (
                    "Please wait…"
                  ) : verification === "oauthUsername" ? (
                    "Finish account"
                  ) : recovery === "identifier" ? (
                    "Send reset code"
                  ) : recovery === "code" ? (
                    "Verify code"
                  ) : recovery === "password" ? (
                    "Update password"
                  ) : verification ? (
                    "Verify email"
                  ) : flow === "signIn" ? (
                    <>
                      <LogIn /> Sign in
                      <ArrowRight />
                    </>
                  ) : (
                    <>
                      <UserPlus /> Create account
                    </>
                  )}
                </Button>
              </form>
              {!verification && !recovery && flow === "signIn" && (
                <button
                  type="button"
                  className="mt-4 min-h-10 rounded-full text-meta font-semibold text-fg-secondary transition-colors duration-fast hover:text-fg"
                  disabled={busy}
                  onClick={() => {
                    void signIn.reset();
                    setPassword("");
                    setError("");
                    setRecovery("identifier");
                  }}
                >
                  Forgot password?
                </button>
              )}
              <button
                type="button"
                className="mt-4 block min-h-10 rounded-full text-meta font-semibold text-fg-secondary transition-colors duration-fast hover:text-fg"
                disabled={busy}
                onClick={() => {
                  if (recovery) {
                    resetToSignIn();
                    return;
                  }
                  if (verification) {
                    void (verification === "clientTrust"
                      ? signIn.reset()
                      : signUp.reset());
                    setVerification(null);
                    setCode("");
                    setError("");
                    return;
                  }
                  chooseFlow(flow === "signIn" ? "signUp" : "signIn");
                }}
              >
                {verification
                  ? "Use a different account"
                  : recovery
                    ? "Back to sign in"
                    : flow === "signIn"
                      ? "New here? Create an account"
                      : "Already have an account? Sign in"}
              </button>
            </>
          )}
        </div>
      </section>
    </main>
  );
}

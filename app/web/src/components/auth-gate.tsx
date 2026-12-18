import { accountAccess } from "@marker/shared/lifecycle";
import { useAuth } from "@clerk/react";
import { useMemo, useState, type ReactNode } from "react";
import { Navigate, useRouterState, useSearch } from "@tanstack/react-router";
import { ConvexProvider, useConvex, useQuery } from "convex/react";
import { api } from "@marker/shared/api";
import { safeInternalPath } from "@/lib/utils";
import { useMarkerAccount } from "@/hooks/use-marker-account";
import { AccountLinkError, AccountLoading } from "@/components/account-states";
import { LandingPage } from "@/pages/landing";
import { hasSessionCookie } from "@/lib/session-cookie";
import { startupClient } from "@/lib/startup-client";

export function AuthGate(props: { children: ReactNode; setup?: boolean }) {
  const { userId } = useAuth();
  // Drafts reset when the account changes, so each account gets its own gate. The first account
  // of the visit keeps the gate it started with, so whatever showed while Clerk loaded stays put.
  const [firstUserId, setFirstUserId] = useState(userId);
  if (!firstUserId && userId) setFirstUserId(userId);
  return (
    <AccountGate
      key={userId && userId !== firstUserId ? userId : undefined}
      {...props}
    />
  );
}

function AccountGate({
  children,
  setup = false,
}: {
  children: ReactNode;
  setup?: boolean;
}) {
  const {
    isAuthenticated,
    isLoading,
    accountReady,
    accountError,
    retryAccountLink,
  } = useMarkerAccount();
  const profile = useQuery(
    api.profiles.me,
    !isAuthenticated || !accountReady ? "skip" : {},
  );
  const { isLoaded: clerkLoaded, isSignedIn } = useAuth();
  const convex = useConvex();
  const standIn = useMemo(() => startupClient(convex), [convex]);
  const search = useSearch({ strict: false });
  const location = useRouterState({ select: (state) => state.location });

  const access = accountAccess({
    isLoading,
    isAuthenticated,
    accountReady,
    accountError,
    profileLoaded: profile !== undefined,
    hasUsername: !!profile?.username,
  });
  if (access.state === "error")
    return <AccountLinkError onRetry={retryAccountLink} />;
  if (access.state === "loading") {
    // Before Clerk loads, its cookie already tells a signed-out browser apart, so the home page
    // can show the landing page at once instead of waiting.
    if (!clerkLoaded && location.pathname === "/" && !hasSessionCookie())
      return <LandingPage />;
    // Someone who's probably signed in gets the app straight away, each page showing its loading
    // state, while nothing reaches Convex until the account is ready.
    if (!setup && (clerkLoaded ? isSignedIn : hasSessionCookie()))
      return <ConvexProvider client={standIn}>{children}</ConvexProvider>;
    return <AccountLoading />;
  }

  const next = `${location.pathname}${location.searchStr}`;
  // Signed-out visitors to the home page meet the landing page; signed-in people get their library.
  if (access.state === "signedOut" && location.pathname === "/")
    return <LandingPage />;
  if (access.state === "signedOut")
    return location.pathname === "/login" ? (
      <AccountLoading />
    ) : (
      <Navigate to="/login" search={{ next }} replace />
    );
  if (access.state === "setupRequired" && !setup)
    return location.pathname === "/setup" ? (
      <AccountLoading />
    ) : (
      <Navigate to="/setup" search={{ next }} replace />
    );
  if (access.state === "ready" && setup) {
    if (location.pathname !== "/setup") return <AccountLoading />;
    const searchNext = (search as { next?: unknown }).next;
    return (
      <Navigate
        to={safeInternalPath(
          typeof searchNext === "string" ? searchNext : undefined,
        )}
        replace
      />
    );
  }
  // The same provider as while loading, so the page stays mounted as its queries go live.
  return <ConvexProvider client={convex}>{children}</ConvexProvider>;
}

import { OperationSessionProvider } from "@/hooks/operation-session";
import React from "react";
import ReactDOM from "react-dom/client";
import { ClerkProvider, useAuth } from "@clerk/react";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { RouterProvider } from "@tanstack/react-router";
import { router } from "@/router";
import { hasSessionCookie } from "@/lib/session-cookie";
import "@/styles.css";

const convexUrl = import.meta.env.VITE_CONVEX_URL;
if (!convexUrl) throw new Error("VITE_CONVEX_URL is required");
const convex = new ConvexReactClient(convexUrl);
// Convex connects on first use, which would otherwise wait for Clerk to load. Someone likely signed
// in needs it straight after, so the connection opens now, alongside Clerk.
if (hasSessionCookie()) convex.connectionState();
const clerkPublishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
if (!clerkPublishableKey)
  throw new Error("VITE_CLERK_PUBLISHABLE_KEY is required");
const root = document.getElementById("root");
if (!root) throw new Error("Marker root element was not found");
ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <ClerkProvider
      publishableKey={clerkPublishableKey}
      signInUrl="/login"
      signUpUrl="/login"
    >
      <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
        <OperationSessionProvider>
          <RouterProvider router={router} />
        </OperationSessionProvider>
      </ConvexProviderWithClerk>
    </ClerkProvider>
  </React.StrictMode>,
);

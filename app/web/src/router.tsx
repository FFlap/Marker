import { StatusScreen } from "@/components/account-states";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
} from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { AuthGate } from "@/components/auth-gate";
import { LoginGate } from "@/components/login-gate";
import { ToastProvider } from "@/components/ui/toast";
import { EpisodesPage } from "@/pages/episodes";
import { ExplorePage } from "@/pages/explore";
import { ExtensionConnectPage } from "@/pages/extension-connect";
import { LibraryPage } from "@/pages/library";
import { ProfilePage } from "@/pages/profile";
import { ProfileSetupPage } from "@/pages/profile-setup";
import { SettingsPage } from "@/pages/settings";
import { TagsPage } from "@/pages/tags";
import { NotificationsPage } from "@/pages/notifications";
import { CalendarPage } from "@/pages/calendar";
import { ItemDetailPage } from "@/pages/item-detail";
import { EpisodeDetailPage } from "@/pages/episode-detail";
import { TagDetailPage } from "@/pages/tag-detail";
import { TitleDetailPage } from "@/pages/title-detail";
import { PublicTagPage } from "@/pages/public-tag";
import { PublicProfilePage } from "@/pages/public-profile";
import { PublicUserTagPage } from "@/pages/public-user-tag";
import { ProfileEditPage } from "@/pages/profile-edit";
import { TagAddPage } from "@/pages/tag-add";

// Public pages (a shared profile) show toasts too, so the provider sits above every route.
const rootRoute = createRootRoute({
  component: () => (
    <ToastProvider>
      <Outlet />
    </ToastProvider>
  ),
});
const protectedLayout = createRoute({
  getParentRoute: () => rootRoute,
  id: "app",
  component: () => (
    <AuthGate>
      <AppShell />
    </AuthGate>
  ),
});
const protectedRoutes = [
  createRoute({
    getParentRoute: () => protectedLayout,
    path: "/",
    component: LibraryPage,
  }),
  createRoute({
    getParentRoute: () => protectedLayout,
    path: "/episodes",
    component: EpisodesPage,
  }),
  createRoute({
    getParentRoute: () => protectedLayout,
    path: "/tags",
    component: TagsPage,
  }),
  createRoute({
    getParentRoute: () => protectedLayout,
    path: "/explore",
    component: ExplorePage,
  }),
  createRoute({
    getParentRoute: () => protectedLayout,
    path: "/notifications",
    component: NotificationsPage,
  }),
  createRoute({
    getParentRoute: () => protectedLayout,
    path: "/calendar",
    component: CalendarPage,
  }),
  createRoute({
    getParentRoute: () => protectedLayout,
    path: "/profile",
    component: ProfilePage,
  }),
  createRoute({
    getParentRoute: () => protectedLayout,
    path: "/profile/edit",
    component: ProfileEditPage,
  }),
  createRoute({
    getParentRoute: () => protectedLayout,
    path: "/settings",
    component: SettingsPage,
  }),
  createRoute({
    getParentRoute: () => protectedLayout,
    path: "/settings/$section",
    component: SettingsPage,
  }),
  createRoute({
    getParentRoute: () => protectedLayout,
    path: "/item/$itemId",
    component: ItemDetailPage,
    remountDeps: ({ params }) => params.itemId,
  }),
  createRoute({
    getParentRoute: () => protectedLayout,
    path: "/item/$itemId/episode/$season/$episode",
    component: EpisodeDetailPage,
  }),
  createRoute({
    getParentRoute: () => protectedLayout,
    path: "/tags/$tag",
    component: TagDetailPage,
  }),
  createRoute({
    getParentRoute: () => protectedLayout,
    path: "/tags/$tag/add",
    component: TagAddPage,
  }),
  createRoute({
    getParentRoute: () => protectedLayout,
    path: "/title/$mediaType/$tmdbId",
    validateSearch: (search: Record<string, unknown>) => ({
      preview: typeof search.preview === "string" ? search.preview : undefined,
    }),
    component: TitleDetailPage,
    remountDeps: ({ params }) => [params.mediaType, params.tmdbId],
  }),
];
const publicRoutes = [
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/tag/$tag",
    validateSearch: (search: Record<string, unknown>): { cursor?: string } => ({
      cursor: typeof search.cursor === "string" ? search.cursor : undefined,
    }),
    component: () => (
      <AuthGate>
        <PublicTagPage />
      </AuthGate>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/u/$username",
    component: PublicProfilePage,
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: "/u/$username/tags/$tag",
    validateSearch: (search: Record<string, unknown>): { cursor?: string } => ({
      cursor: typeof search.cursor === "string" ? search.cursor : undefined,
    }),
    component: PublicUserTagPage,
  }),
];
const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  // `flow` opens the sign-in or sign-up form directly, from the landing page's buttons.
  validateSearch: (
    search: Record<string, unknown>,
  ): { next?: string; flow?: "signIn" | "signUp" } => ({
    next: typeof search.next === "string" ? search.next : undefined,
    flow:
      search.flow === "signIn" || search.flow === "signUp"
        ? search.flow
        : undefined,
  }),
  component: LoginGate,
});
const setupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/setup",
  validateSearch: (search: Record<string, unknown>) => ({
    next: typeof search.next === "string" ? search.next : undefined,
  }),
  component: () => (
    <AuthGate setup>
      <ProfileSetupPage />
    </AuthGate>
  ),
});
const extensionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/extension/connect",
  component: () => (
    <AuthGate>
      <ExtensionConnectPage />
    </AuthGate>
  ),
});
const routeTree = rootRoute.addChildren([
  protectedLayout.addChildren(protectedRoutes),
  ...publicRoutes,
  loginRoute,
  setupRoute,
  extensionRoute,
]);
export const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  defaultNotFoundComponent: () => <StatusScreen title="Page not found" />,
  defaultErrorComponent: () => (
    <StatusScreen
      title="This page couldn’t open"
      detail="Refresh the page or return to Marker."
    />
  ),
  scrollRestoration: true,
});
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

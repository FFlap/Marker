import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import {
  Bell,
  BookOpen,
  CalendarDays,
  Compass,
  ListVideo,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Tags,
  UserRound,
} from "lucide-react";
import { useQuery } from "convex/react";
import { api } from "@marker/shared/api";
import { Brand } from "@/components/brand";
import { Avatar, Skeleton } from "@/components/ui/content";
import { IconButton } from "@/components/ui/button";
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { useMediaQuery } from "@/hooks/use-media-query";
import { sizes } from "@/lib/tokens";
import { cn } from "@/lib/utils";

type Destination = {
  to:
    | "/"
    | "/episodes"
    | "/tags"
    | "/explore"
    | "/notifications"
    | "/calendar"
    | "/settings";
  label: string;
  icon: typeof BookOpen;
};

/** The three tabs, as on the phone app. */
const tabs: Destination[] = [
  { to: "/", label: "Library", icon: BookOpen },
  { to: "/episodes", label: "Episodes", icon: ListVideo },
  { to: "/tags", label: "Tags", icon: Tags },
];
/** Everything else the phone app keeps in its account menu. */
const more: Destination[] = [
  { to: "/explore", label: "Explore", icon: Compass },
  { to: "/notifications", label: "Notifications", icon: Bell },
  { to: "/calendar", label: "Calendar", icon: CalendarDays },
];
const settings: Destination = {
  to: "/settings",
  label: "Settings",
  icon: Settings,
};

const isActive = (path: string, to: string) =>
  to === "/"
    ? path === "/" || path.startsWith("/item/")
    : path === to || path.startsWith(`${to}/`);

const SIDEBAR_KEY = "marker-sidebar-collapsed";

function useCollapsedSidebar() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_KEY) === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_KEY, collapsed ? "1" : "0");
    } catch {
      // Private windows can refuse storage; the sidebar just won't remember.
    }
  }, [collapsed]);
  return [collapsed, setCollapsed] as const;
}

/**
 * A label beside a sidebar icon. It fades in place while the sidebar's edge clips it, and
 * never wraps or re-truncates, so nothing in the row moves as the sidebar narrows.
 */
function SidebarLabel({
  rail,
  className,
  children,
}: {
  rail: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "shrink-0 whitespace-nowrap transition-opacity duration-base ease-out",
        rail && "opacity-0",
        className,
      )}
    >
      {children}
    </span>
  );
}

function SidebarLink({
  destination,
  path,
  rail,
  dot,
}: {
  destination: Destination;
  path: string;
  rail: boolean;
  dot?: boolean;
}) {
  const { to, label, icon: Icon } = destination;
  const active = isActive(path, to);
  return (
    <Link
      to={to}
      // The rail hides the label, so the link carries its name itself.
      aria-label={label}
      title={rail ? label : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        // The same padding open or collapsed: the icon sits in the rail's center either way.
        "relative flex h-control-md items-center gap-3.5 overflow-hidden rounded-full px-4 text-label transition-colors duration-fast",
        // The current page takes the phone tab bar's soft pill; white stays for main actions.
        active
          ? "bg-elevated text-fg"
          : "text-fg-secondary hover:bg-surface hover:text-fg",
      )}
    >
      <span className="relative shrink-0">
        <Icon className="size-5" strokeWidth={active ? 2 : 1.8} />
        {dot && (
          <span
            aria-hidden="true"
            className="absolute -right-0.5 -top-0.5 size-1.5 rounded-full bg-fg"
          />
        )}
      </span>
      <SidebarLabel rail={rail}>{label}</SidebarLabel>
    </Link>
  );
}

function Sidebar({
  requestCount,
  collapsed,
  setCollapsed,
}: {
  requestCount: number;
  collapsed: boolean;
  setCollapsed: (update: (current: boolean) => boolean) => void;
}) {
  const path = useRouterState({ select: (state) => state.location.pathname });
  const profile = useQuery(api.profiles.me, {});
  const profileActive = isActive(path, "/profile");
  // Tablets always get the rail; wider screens get it when the sidebar is collapsed.
  const wide = useMediaQuery("(min-width: 1024px)");
  const rail = collapsed || !wide;
  // Collapsed, the expand button sits over the mark and shows on hover or focus.
  const markCovered = wide && collapsed;
  return (
    <aside
      aria-label="Main navigation"
      className={cn(
        // Short windows scroll the sidebar, so Settings and Profile stay reachable.
        "fixed inset-y-0 left-0 z-30 hidden flex-col overflow-y-auto overflow-x-hidden overscroll-contain border-r border-line bg-bg px-3 pb-4 pt-6 transition-[width] duration-slow ease-out md:flex",
        rail ? "w-rail" : "w-sidebar",
      )}
    >
      <div className="group/brand relative mb-6 flex h-control-md shrink-0 items-center">
        <Link
          to="/"
          aria-label="Marker home"
          aria-hidden={markCovered || undefined}
          tabIndex={markCovered ? -1 : undefined}
          className={cn(
            // Centers the mark in the rail, so it stays put as the name is clipped away.
            "rounded-sm pl-3 transition-opacity duration-fast",
            markCovered &&
              "group-hover/brand:opacity-0 group-has-[:focus-visible]/brand:opacity-0",
          )}
        >
          <Brand compact={rail} />
        </Link>
        {wide && (
          <IconButton
            size="sm"
            tone="muted"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            onClick={() => setCollapsed((current) => !current)}
            className={cn(
              // Held to the sidebar's edge: collapsing carries it onto the mark.
              "absolute right-[9px] top-1.5 transition-[background-color,color,opacity,transform]",
              markCovered &&
                "opacity-0 hover:opacity-100 focus-visible:opacity-100 group-hover/brand:opacity-100",
            )}
          >
            <PanelLeftClose
              strokeWidth={1.8}
              className={cn(
                "col-start-1 row-start-1 transition-opacity duration-base",
                collapsed && "opacity-0",
              )}
            />
            <PanelLeftOpen
              strokeWidth={1.8}
              className={cn(
                "col-start-1 row-start-1 transition-opacity duration-base",
                !collapsed && "opacity-0",
              )}
            />
          </IconButton>
        )}
      </div>
      <nav aria-label="Destinations" className="grid gap-1">
        {tabs.map((destination) => (
          <SidebarLink
            key={destination.to}
            destination={destination}
            path={path}
            rail={rail}
          />
        ))}
        <span aria-hidden="true" className="my-2.5 h-px bg-line" />
        {more.map((destination) => (
          <SidebarLink
            key={destination.to}
            destination={destination}
            path={path}
            rail={rail}
            dot={destination.to === "/notifications" && requestCount > 0}
          />
        ))}
      </nav>
      <div className="mt-auto grid gap-1">
        <SidebarLink destination={settings} path={path} rail={rail} />
        <Link
          to="/profile"
          aria-label="Profile"
          title={rail ? "Profile" : undefined}
          aria-current={profileActive ? "page" : undefined}
          className={cn(
            // The rail clips the name and keeps the avatar exactly where it was.
            "mt-2 flex h-14 items-center gap-3 overflow-hidden rounded-full p-1.5 pr-4 transition-colors duration-fast",
            // Selected like every other destination, on the rail too: the soft pill.
            profileActive ? "bg-elevated" : "hover:bg-surface",
          )}
        >
          {/* Until the profile arrives, its avatar and name hold their places. */}
          {profile ? (
            <Avatar
              username={profile.username}
              url={profile.avatarUrl}
              size={40}
            />
          ) : (
            <Skeleton className="size-10 shrink-0 rounded-full" />
          )}
          {/* The width the name has in the open sidebar, so it never re-truncates while collapsing. */}
          <SidebarLabel
            rail={rail}
            className="grid w-[calc(theme(spacing.sidebar)-99px)]"
          >
            {profile ? (
              <span className="truncate text-label text-fg">
                @{profile.username ?? "profile"}
              </span>
            ) : (
              <span className="flex h-[1lh] items-center text-label">
                <Skeleton className="h-3.5 w-24 rounded-full" />
              </span>
            )}
            <span className="text-caption text-fg-muted">View profile</span>
          </SidebarLabel>
        </Link>
      </div>
    </aside>
  );
}

/** Phone widths: the avatar opens the rest of Marker, as the phone app's account menu does. */
export function AccountMenu({ className }: { className?: string }) {
  const profile = useQuery(api.profiles.me, {});
  const requests = useQuery(api.profiles.followRequests, {});
  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          aria-label="Open account menu"
          className={cn(
            "relative grid size-icon-md shrink-0 place-items-center rounded-full transition-opacity duration-fast hover:opacity-85 md:hidden",
            className,
          )}
        >
          {profile ? (
            <Avatar
              username={profile.username}
              url={profile.avatarUrl}
              size={36}
            />
          ) : (
            <Skeleton className="size-9 rounded-full" />
          )}
          {(requests?.length ?? 0) > 0 && (
            <span
              aria-hidden="true"
              className="absolute right-0.5 top-0.5 size-2 rounded-full border-2 border-bg bg-fg"
            />
          )}
        </button>
      </MenuTrigger>
      <MenuContent align="start" className="w-64">
        <MenuItem asChild>
          <Link to="/profile">
            <UserRound />
            <span className="grid min-w-0">
              <span className="truncate">
                @{profile?.username ?? "profile"}
              </span>
              <span className="text-caption font-normal text-fg-muted">
                View profile
              </span>
            </span>
          </Link>
        </MenuItem>
        <MenuSeparator />
        {[...more, settings].map(({ to, label, icon: Icon }) => (
          <MenuItem key={to} asChild>
            <Link to={to}>
              <Icon />
              {label}
              {to === "/notifications" && (requests?.length ?? 0) > 0 && (
                <span
                  aria-hidden="true"
                  className="ml-auto size-1.5 rounded-full bg-fg"
                />
              )}
            </Link>
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

function BottomNav() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  return (
    <nav
      aria-label="Tabs"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-bg/[.92] pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden"
    >
      <div className="mx-auto grid h-bottom-nav max-w-[520px] grid-cols-3">
        {tabs.map(({ to, label, icon: Icon }) => {
          const active = isActive(path, to);
          return (
            <Link
              key={to}
              to={to}
              aria-current={active ? "page" : undefined}
              className="flex flex-col items-center justify-center gap-1"
            >
              <span
                className={cn(
                  "grid h-[30px] w-14 place-items-center rounded-full transition-colors duration-base",
                  active ? "bg-elevated text-fg" : "text-fg-muted",
                )}
              >
                <Icon className="size-5" strokeWidth={active ? 2 : 1.8} />
              </span>
              <span
                className={cn(
                  "text-nav-label",
                  active ? "text-fg" : "text-fg-muted",
                )}
              >
                {label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** Whether the phone's bottom tabs show on this page (only on the three tabs). */
export function useOnTab() {
  const path = useRouterState({ select: (state) => state.location.pathname });
  return path === "/" || path === "/episodes" || path === "/tags";
}

export function AppShell() {
  const requests = useQuery(api.profiles.followRequests, {});
  const onTab = useOnTab();
  const [collapsed, setCollapsed] = useCollapsedSidebar();
  return (
    <div
      className="min-h-[100dvh]"
      style={
        {
          "--sidebar-width": collapsed ? sizes.rail : sizes.sidebar,
        } as CSSProperties
      }
    >
      <Sidebar
        requestCount={requests?.length ?? 0}
        collapsed={collapsed}
        setCollapsed={setCollapsed}
      />
      <main
        className={cn(
          "min-h-[100dvh] transition-[padding] duration-slow ease-out md:pl-rail lg:pl-[var(--sidebar-width)]",
          onTab &&
            "pb-[calc(theme(spacing.bottom-nav)+env(safe-area-inset-bottom))] md:pb-0",
        )}
      >
        <Outlet />
      </main>
      {onTab && <BottomNav />}
    </div>
  );
}

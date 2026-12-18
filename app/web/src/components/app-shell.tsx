import { useEffect, useState, type CSSProperties } from "react";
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

function SidebarLink({
  destination,
  path,
  collapsed,
  dot,
}: {
  destination: Destination;
  path: string;
  collapsed: boolean;
  dot?: boolean;
}) {
  const { to, label, icon: Icon } = destination;
  const active = isActive(path, to);
  return (
    <Link
      to={to}
      // The rail hides the label, so the link carries its name itself.
      aria-label={label}
      title={collapsed ? label : undefined}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-control-md items-center gap-3.5 rounded-full text-label transition-colors duration-fast",
        // The rail shows icons only, centered; lg+ shows labels unless collapsed.
        "justify-center px-0 lg:justify-start lg:px-4",
        collapsed && "lg:justify-center lg:px-0",
        // The current page takes the phone tab bar's soft pill; white stays for main actions.
        active
          ? "bg-elevated text-fg"
          : "text-fg-secondary hover:bg-surface hover:text-fg",
      )}
    >
      <Icon className="size-5 shrink-0" strokeWidth={active ? 2 : 1.8} />
      <span
        className={cn("hidden truncate lg:inline", collapsed && "lg:hidden")}
      >
        {label}
      </span>
      {dot && (
        <span
          aria-hidden="true"
          className={cn(
            "absolute size-1.5 rounded-full bg-fg",
            "right-3 top-3 lg:right-4 lg:top-1/2 lg:-translate-y-1/2",
            collapsed && "lg:right-3 lg:top-3 lg:translate-y-0",
          )}
        />
      )}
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
  return (
    <aside
      aria-label="Main navigation"
      className={cn(
        // Short windows scroll the sidebar, so Settings and Profile stay reachable.
        "fixed inset-y-0 left-0 z-30 hidden flex-col overflow-y-auto overscroll-contain border-r border-line bg-bg px-3 pb-4 pt-6 transition-[width] duration-slow ease-out md:flex",
        "w-rail lg:w-sidebar",
        collapsed && "lg:w-rail",
      )}
    >
      <div
        className={cn(
          "mb-6 flex h-control-md items-center justify-center lg:justify-between lg:pl-2",
          collapsed && "lg:justify-center lg:pl-0",
        )}
      >
        <Link
          to="/"
          aria-label="Marker home"
          className={cn("hidden lg:block", collapsed && "lg:hidden")}
        >
          <Brand />
        </Link>
        <Link
          to="/"
          aria-label="Marker home"
          className={cn("lg:hidden", collapsed && "lg:block")}
        >
          <Brand compact />
        </Link>
        <IconButton
          size="sm"
          tone="muted"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded
          onClick={() => setCollapsed((current) => !current)}
          className={cn("hidden lg:inline-grid", collapsed && "lg:hidden")}
        >
          <PanelLeftClose strokeWidth={1.8} />
        </IconButton>
      </div>
      <nav aria-label="Destinations" className="grid gap-1">
        {tabs.map((destination) => (
          <SidebarLink
            key={destination.to}
            destination={destination}
            path={path}
            collapsed={collapsed}
          />
        ))}
        <span aria-hidden="true" className="my-2.5 h-px bg-line" />
        {more.map((destination) => (
          <SidebarLink
            key={destination.to}
            destination={destination}
            path={path}
            collapsed={collapsed}
            dot={destination.to === "/notifications" && requestCount > 0}
          />
        ))}
      </nav>
      <div className="mt-auto grid gap-1">
        {collapsed && (
          <IconButton
            size="md"
            tone="muted"
            aria-label="Expand sidebar"
            aria-expanded={false}
            onClick={() => setCollapsed(() => false)}
            className="mx-auto mb-2 hidden lg:inline-grid"
          >
            <PanelLeftOpen strokeWidth={1.8} />
          </IconButton>
        )}
        <SidebarLink destination={settings} path={path} collapsed={collapsed} />
        <Link
          to="/profile"
          aria-label="Profile"
          title={collapsed ? "Profile" : undefined}
          aria-current={profileActive ? "page" : undefined}
          className={cn(
            "mt-2 flex items-center gap-3 rounded-full transition-colors duration-fast",
            // The sidebar adds the name beside the avatar; the rail shows the avatar alone.
            "h-control-md justify-center lg:h-14 lg:justify-start lg:p-1.5 lg:pr-4",
            collapsed && "lg:h-control-md lg:justify-center lg:p-0",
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
              className={cn("max-lg:!size-7", collapsed && "lg:!size-7")}
            />
          ) : (
            <Skeleton
              className={cn(
                "size-10 shrink-0 rounded-full max-lg:size-7",
                collapsed && "lg:size-7",
              )}
            />
          )}
          <span
            className={cn("hidden min-w-0 lg:grid", collapsed && "lg:hidden")}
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
          </span>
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
        { "--sidebar-width": collapsed ? "76px" : "248px" } as CSSProperties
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

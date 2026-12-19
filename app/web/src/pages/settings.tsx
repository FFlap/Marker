import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useClerk } from "@clerk/react";
import { useQuery } from "convex/react";
import { Link, useParams, useRouterState } from "@tanstack/react-router";
import {
  Bell,
  ChevronRight,
  Clock3,
  Columns2,
  ExternalLink,
  Eye,
  Grid3X3,
  Info,
  LayoutGrid,
  List,
  LogOut,
  Rows2,
  SlidersVertical,
  Star,
} from "lucide-react";
import { api } from "@marker/shared/api";
import { sessionStep } from "@marker/shared/clientEffects";
import {
  LibraryCard,
  LibraryGrid,
  type LibraryDisplay,
} from "@/components/library-items";
import { Page, PageHeader } from "@/components/page";
import { Avatar, SectionHeading, Skeleton } from "@/components/ui/content";
import {
  ListGroup,
  ListRowButton,
  ListRowLink,
  Radio,
  RadioOption,
  Segmented,
  SwitchRow,
} from "@/components/ui/controls";
import { StepSlider } from "@/components/ui/step-slider";
import { useToast } from "@/components/ui/toast";
import { useLocalToday } from "@/hooks/use-local-today";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useOperation } from "@/hooks/use-operation";
import { useSettings } from "@/hooks/use-settings";
import type {
  GridColumns,
  ListSpacing,
  ListTextSize,
  PosterLabels,
} from "@/lib/display-preferences";
import { cn } from "@/lib/utils";

const SECTIONS = [
  "appearance",
  "preferences",
  "notifications",
  "about",
] as const;
type Section = (typeof SECTIONS)[number];
const TITLES: Record<Section, string> = {
  appearance: "Appearance",
  preferences: "Preferences",
  notifications: "Notifications",
  about: "About",
};

// One settings state for the page: the list's summaries match the open pane, and a save
// still pending when another category opens keeps its result and failure message.
const PageSettings = createContext<ReturnType<typeof useSettings> | null>(null);
function usePageSettings() {
  const settings = useContext(PageSettings);
  if (!settings) throw new Error("Settings panes render inside SettingsPage");
  return settings;
}

/** Settings: a list of rows that open sub-pages; on wide screens the open one sits beside it. */
export function SettingsPage() {
  const settings = useSettings();
  const params = useParams({ strict: false }) as { section?: string };
  const requested = SECTIONS.find((section) => section === params.section);
  const wide = useMediaQuery("(min-width: 1024px)");
  // Wide screens always show a page beside the list.
  const section = requested ?? (wide ? "appearance" : undefined);
  const phonePage = requested && !wide;
  return (
    <PageSettings.Provider value={settings}>
      <PageHeader
        title={phonePage ? TITLES[requested] : "Settings"}
        back={phonePage ? "always" : "phone"}
        // A category page always goes back to the list, however it was reached (one pane
        // after another on a wide screen adds history); the list itself goes back home.
        backFallback="/"
        backTo={phonePage ? "/settings" : undefined}
        width="wide"
      />
      <Page className="pt-2">
        <div className="grid gap-10 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-14">
          <nav
            aria-label="Settings"
            className={cn(phonePage && "hidden", "lg:block")}
          >
            <div className="lg:sticky lg:top-[calc(theme(spacing.header-md)+8px)]">
              <SettingsList
                active={wide ? section : undefined}
                opened={requested !== undefined}
              />
            </div>
          </nav>
          {section && (
            // Beside the list, every pane shares one width so switches and sliders sit near their
            // labels; on its own (tablet, phone) a pane fills the column like any other page.
            // The heading lines up with the list's first row, which sits 12px into its box.
            <div
              key={section}
              className={cn(
                "min-w-0 animate-rise-in lg:max-w-pane lg:pt-3",
                !requested && "hidden lg:block",
              )}
            >
              {wide && (
                <h2 className="mb-6 text-section-title-lg text-fg">
                  {TITLES[section]}
                </h2>
              )}
              {section === "appearance" && <AppearanceSettings />}
              {section === "preferences" && <PreferenceSettings />}
              {section === "notifications" && <NotificationSettings />}
              {section === "about" && <AboutSettings />}
            </div>
          )}
        </div>
      </Page>
    </PageSettings.Provider>
  );
}

const TEXT_SIZE_LABEL: Record<ListTextSize, string> = {
  small: "Small text",
  medium: "Standard text",
  large: "Large text",
};

function SettingsList({
  active,
  opened,
}: {
  active?: Section;
  /** Whether a category is open in the address, rather than the list's own. */
  opened: boolean;
}) {
  const runOperation = useOperation();
  const toast = useToast();
  const { signOut } = useClerk();
  const profile = useQuery(api.profiles.me, {});
  const { current, loaded } = usePageSettings();
  const [signingOut, setSigningOut] = useState(false);
  const notificationsOn = [
    current.activityRatings,
    current.activityWatching,
    current.activityWatched,
  ].filter(Boolean).length;
  // Beside an open pane the rows switch panes rather than opening pages, so they lose the chevron
  // and the open one keeps a soft pill. Like every list's hover fill, the pill reaches into the
  // gutter so the rows' icons and text line up with the page title.
  const chevron = active === undefined;
  const parent = useRouterState({
    select: (state) => state.location.state.parent,
  });
  // A category opened from the list (as its own page, or the first pane chosen beside it) goes
  // back to the list's entry. Choosing another pane replaces the open one, so panes never pile
  // up in history, and keeps where the open one went back to.
  const replace = !chevron && opened;
  const fromList = replace
    ? parent
      ? { parent }
      : undefined
    : { parent: "/settings" };
  const selected = (section: Section) =>
    active === undefined ? undefined : active === section;
  return (
    <div className="grid gap-6">
      {profile && (
        <Link
          to="/profile/edit"
          aria-label={`Edit profile, @${profile.username}`}
          className="group -mx-4 flex items-center gap-4 rounded-md px-4 py-3 transition-colors duration-fast hover:bg-surface"
        >
          <Avatar
            username={profile.username}
            url={profile.avatarUrl}
            size={48}
          />
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="truncate text-row-title text-fg">
              @{profile.username}
            </span>
            <span className="text-meta text-fg-muted">Edit profile</span>
          </span>
          {/* Beside an open pane no row has a chevron, so a chevron means one thing. */}
          {chevron && (
            <ChevronRight
              className="size-[18px] shrink-0 text-fg-muted transition-transform duration-fast group-hover:translate-x-0.5"
              strokeWidth={1.8}
            />
          )}
        </Link>
      )}
      <ListGroup>
        <ListRowLink
          to="/settings/$section"
          state={fromList}
          replace={replace}
          params={{ section: "appearance" }}
          label="Appearance"
          icon={LayoutGrid}
          selected={selected("appearance")}
          chevron={chevron}
          detail={
            loaded
              ? current.defaultView === "posters"
                ? `Posters · ${current.gridColumns} per row`
                : `List · ${TEXT_SIZE_LABEL[current.listTextSize]}`
              : undefined
          }
        />
        <ListRowLink
          to="/settings/$section"
          state={fromList}
          replace={replace}
          params={{ section: "preferences" }}
          label="Preferences"
          icon={SlidersVertical}
          selected={selected("preferences")}
          chevron={chevron}
          detail="Watching and moving to Watched"
        />
        <ListRowLink
          to="/settings/$section"
          state={fromList}
          replace={replace}
          params={{ section: "notifications" }}
          label="Notifications"
          icon={Bell}
          selected={selected("notifications")}
          chevron={chevron}
          detail={
            !loaded
              ? undefined
              : notificationsOn === 3
                ? "Following activity · All on"
                : notificationsOn
                  ? `Following activity · ${notificationsOn} of 3 on`
                  : "Following activity · Off"
          }
        />
        <ListRowLink
          to="/settings/$section"
          state={fromList}
          replace={replace}
          params={{ section: "about" }}
          label="About"
          icon={Info}
          selected={selected("about")}
          chevron={chevron}
          detail="Chrome extension and data sources"
        />
      </ListGroup>
      <ListGroup>
        <ListRowButton
          label={signingOut ? "Signing out…" : "Sign out"}
          icon={LogOut}
          tone="danger"
          disabled={signingOut}
          onClick={() => {
            setSigningOut(true);
            void runOperation(
              sessionStep(() => signOut()),
              {
                settled: () => setSigningOut(false),
                failure: () => toast.show("Couldn’t sign out"),
              },
            );
          }}
        />
      </ListGroup>
    </div>
  );
}

function ControlGroup({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <div className="grid gap-3">
      {/* Section headings, as in the app: the controls outrank the preview above them. */}
      <h3 className="text-section-title text-fg">{label}</h3>
      {children}
      {hint && <p className="text-meta text-fg-muted">{hint}</p>}
    </div>
  );
}

const TEXT_SIZES: ListTextSize[] = ["small", "medium", "large"];
const TEXT_SIZE_STOPS = ["Small", "Standard", "Large"];
const SPACINGS: ListSpacing[] = ["compact", "standard", "relaxed"];
const SPACING_STOPS = ["Compact", "Standard", "Relaxed"];
const GRID_COLUMNS: GridColumns[] = [3, 4, 5];
const POSTER_LABELS: { value: PosterLabels; label: string }[] = [
  { value: "beside", label: "Number beside title" },
  { value: "onPoster", label: "Number on poster" },
  { value: "hidden", label: "Posters only" },
];

function AppearanceSettings() {
  const {
    current,
    loaded: settingsLoaded,
    pending,
    update,
  } = usePageSettings();
  const items = useQuery(api.library.items.listItems, {});
  const loaded = settingsLoaded && items !== undefined;
  // Slider drags change the preview at once and save once on release.
  const [preview, setPreview] = useState<{
    text?: ListTextSize;
    spacing?: ListSpacing;
    grid?: GridColumns;
  }>({});
  const display: LibraryDisplay = {
    view: current.defaultView,
    gridColumns: preview.grid ?? current.gridColumns,
    listColumns: current.listColumns,
    listTextSize: preview.text ?? current.listTextSize,
    listSpacing: preview.spacing ?? current.listSpacing,
    posterLabels: current.posterLabels,
  };
  const watched = (items ?? [])
    .filter((item) => item.status === "watched")
    .toSorted((left, right) => left.rank - right.rank);
  // More than fits: the box shows as many as the chosen sizes allow.
  const sample = watched.slice(
    0,
    display.view === "list"
      ? display.listColumns === 2
        ? 16
        : 8
      : display.gridColumns * 2,
  );
  const list = display.view === "list";
  const frame = useRef<HTMLDivElement>(null);
  // The list fades out over its last whole rows, as in the app: rows the box would cut are
  // hidden and the fade ends at the last one shown, so no row is ever sliced. Posters fade
  // over the whole box, as a row of covers still reads with its foot cut.
  useLayoutEffect(() => {
    const element = frame.current;
    const box = element?.parentElement;
    const grid = element?.lastElementChild;
    if (!element || !box || !grid) return undefined;
    if (!list || typeof ResizeObserver === "undefined") {
      element.style.height = "";
      return undefined;
    }
    const measure = () => {
      const limit = box.getBoundingClientRect().bottom + 0.5;
      let end = 0;
      for (const row of grid.children) {
        if (!(row instanceof HTMLElement)) continue;
        const bottom = row.getBoundingClientRect().bottom;
        row.style.visibility = bottom > limit ? "hidden" : "";
        if (bottom <= limit) end = Math.max(end, bottom);
      }
      element.style.height = end
        ? `${end - element.getBoundingClientRect().top}px`
        : "";
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  });
  return (
    // Hidden and out of reach until the library loads, so nothing can be changed unseen.
    <div className={cn("grid gap-10", !loaded && "opacity-0")} inert={!loaded}>
      <div>
        {/* A fixed box, about six rows: enough to judge the look, and the controls below
            never move as the preview changes. */}
        <div
          aria-hidden="true"
          // A picture of the settings, not a list to use: its links can't be focused.
          inert
          className="pointer-events-none h-[252px] overflow-hidden"
        >
          <div ref={frame} className="fade-bottom max-h-full overflow-hidden">
            <SectionHeading
              title="Watched"
              count={watched.length}
              size={list && display.listTextSize === "large" ? "lg" : "md"}
              className="mb-3"
            />
            {sample.length ? (
              <LibraryGrid
                display={display}
                className={
                  list
                    ? undefined
                    : "!grid-cols-[repeat(var(--cols),minmax(0,1fr))] !gap-x-3 !gap-y-4"
                }
              >
                {sample.map((item, index) => (
                  <LibraryCard
                    key={item._id}
                    item={item}
                    display={display}
                    rank={index + 1}
                  />
                ))}
              </LibraryGrid>
            ) : (
              <div className="grid gap-3">
                {[0, 1, 2].map((index) => (
                  <Skeleton
                    key={index}
                    className="h-4 rounded-full"
                    style={{ width: `${70 - index * 12}%` }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
        <p className="mt-3 text-meta text-fg-muted">
          Your library and tags use this layout.
        </p>
      </div>
      {/* Switches and sliders share one width cap, so none stretches across a tablet. */}
      <div className="grid content-start gap-8 md:max-w-pane">
        <ControlGroup label="Layout">
          <Segmented
            label="Layout"
            options={[
              { value: "list", label: "List", icon: List },
              { value: "posters", label: "Posters", icon: Grid3X3 },
            ]}
            value={current.defaultView}
            disabled={pending.has("defaultView")}
            onChange={(value) => void update("defaultView", value)}
          />
        </ControlGroup>
        {current.defaultView === "list" ? (
          <>
            <ControlGroup label="List text size">
              <StepSlider
                label="List text size"
                stops={TEXT_SIZE_STOPS}
                index={Math.max(0, TEXT_SIZES.indexOf(current.listTextSize))}
                onPreview={(index) =>
                  setPreview((value) => ({
                    ...value,
                    text: index === undefined ? undefined : TEXT_SIZES[index],
                  }))
                }
                onChange={(index) =>
                  void update("listTextSize", TEXT_SIZES[index]!)
                }
              />
            </ControlGroup>
            <ControlGroup label="List spacing">
              <StepSlider
                label="List spacing"
                stops={SPACING_STOPS}
                index={Math.max(0, SPACINGS.indexOf(current.listSpacing))}
                onPreview={(index) =>
                  setPreview((value) => ({
                    ...value,
                    spacing: index === undefined ? undefined : SPACINGS[index],
                  }))
                }
                onChange={(index) =>
                  void update("listSpacing", SPACINGS[index]!)
                }
              />
            </ControlGroup>
            <ControlGroup
              label="Columns"
              hint="Wider screens fit more columns."
            >
              <Segmented
                label="Columns"
                options={[
                  { value: "1", label: "One column", icon: Rows2 },
                  { value: "2", label: "Two columns", icon: Columns2 },
                ]}
                value={String(current.listColumns) as "1" | "2"}
                disabled={pending.has("listColumns")}
                onChange={(value) =>
                  void update("listColumns", Number(value) as 1 | 2)
                }
              />
            </ControlGroup>
          </>
        ) : (
          <>
            <ControlGroup
              label="Posters per row"
              hint="Wider screens keep this poster size and fit more in a row."
            >
              <StepSlider
                label="Posters per row"
                stops={GRID_COLUMNS.map(String)}
                index={Math.max(0, GRID_COLUMNS.indexOf(current.gridColumns))}
                onPreview={(index) =>
                  setPreview((value) => ({
                    ...value,
                    grid: index === undefined ? undefined : GRID_COLUMNS[index],
                  }))
                }
                onChange={(index) =>
                  void update("gridColumns", GRID_COLUMNS[index]!)
                }
              />
            </ControlGroup>
            <ControlGroup label="Labels">
              <div role="radiogroup" aria-label="Labels" className="-mx-4 grid">
                {POSTER_LABELS.map((option) => {
                  const selected = current.posterLabels === option.value;
                  return (
                    <RadioOption
                      key={option.value}
                      name="poster-labels"
                      checked={selected}
                      disabled={pending.has("posterLabels")}
                      onSelect={() => void update("posterLabels", option.value)}
                      className="flex min-h-12 items-center gap-3 rounded-md px-4 text-left transition-colors duration-fast hover:bg-surface"
                    >
                      <span className="flex-1 text-body font-medium text-fg">
                        {option.label}
                      </span>
                      <Radio selected={selected} />
                    </RadioOption>
                  );
                })}
              </div>
            </ControlGroup>
          </>
        )}
      </div>
    </div>
  );
}

function PreferenceSettings() {
  const { current, loaded, pending, update } = usePageSettings();
  const today = useLocalToday();
  return (
    <ListGroup>
      <SwitchRow
        label="Ask before marking watched"
        detail="When you move a title to Watched"
        icon={Eye}
        checked={current.confirmWatchedMove}
        loading={!loaded}
        disabled={pending.has("confirmWatchedMove")}
        onCheckedChange={(value) => void update("confirmWatchedMove", value)}
      />
      <SwitchRow
        label="Automatically add to Watching"
        detail={
          !loaded
            ? undefined
            : current.airingInWatching
              ? "Watched shows with new episodes"
              : "Use “Also in Watching” in Edit entry"
        }
        icon={Clock3}
        checked={current.airingInWatching}
        loading={!loaded}
        disabled={pending.has("airingInWatching")}
        onCheckedChange={(value) =>
          void update("airingInWatching", value, { today })
        }
      />
      <SwitchRow
        label="Rate after marking watched"
        detail="Open an episode’s rating and tags when you tick it"
        icon={Star}
        checked={current.rateOnWatch}
        loading={!loaded}
        disabled={pending.has("rateOnWatch")}
        onCheckedChange={(value) => void update("rateOnWatch", value)}
      />
    </ListGroup>
  );
}

function NotificationSettings() {
  const { current, loaded, pending, update } = usePageSettings();
  return (
    <div className="grid gap-4">
      <p className="text-body text-fg-secondary">
        Choose what shows up from people you follow.
      </p>
      <ListGroup>
        <SwitchRow
          label="Ratings"
          icon={Star}
          checked={current.activityRatings}
          loading={!loaded}
          disabled={pending.has("activityRatings")}
          onCheckedChange={(value) => void update("activityRatings", value)}
        />
        <SwitchRow
          label="Started watching"
          icon={Clock3}
          checked={current.activityWatching}
          loading={!loaded}
          disabled={pending.has("activityWatching")}
          onCheckedChange={(value) => void update("activityWatching", value)}
        />
        <SwitchRow
          label="Finished titles and episodes"
          icon={Eye}
          checked={current.activityWatched}
          loading={!loaded}
          disabled={pending.has("activityWatched")}
          onCheckedChange={(value) => void update("activityWatched", value)}
        />
      </ListGroup>
    </div>
  );
}

function SourceRow({
  label,
  detail,
  href,
}: {
  label: string;
  detail: string;
  href: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="group flex items-start gap-3.5 rounded-md px-4 py-3.5 transition-colors duration-fast hover:bg-surface"
    >
      <span className="grid min-w-0 flex-1 gap-1">
        <span className="text-row-title font-medium text-fg">{label}</span>
        <span className="text-meta text-fg-muted">{detail}</span>
      </span>
      <ExternalLink
        className="mt-1 size-4 shrink-0 text-fg-muted group-hover:text-fg"
        strokeWidth={1.8}
      />
    </a>
  );
}

function AboutSettings() {
  return (
    <div className="grid gap-9">
      <section className="grid gap-2.5">
        <h3 className="text-section-title text-fg">Chrome extension</h3>
        <p className="text-body text-fg-secondary">
          Install the Marker extension in Chrome and sign in with this account
          to sync your watch history automatically.
        </p>
      </section>
      <section className="grid gap-1.5">
        <h3 className="text-section-title text-fg">Data sources</h3>
        <div className="-mx-4 grid">
          <SourceRow
            label="TMDB"
            href="https://www.themoviedb.org"
            detail="Titles, posters, cast and artwork. This product uses the TMDB API but is not endorsed or certified by TMDB."
          />
          <SourceRow
            label="TheTVDB"
            href="https://thetvdb.com"
            detail="Season and episode details for many series. Metadata provided by TheTVDB."
          />
        </div>
      </section>
    </div>
  );
}

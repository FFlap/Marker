import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import {
  Link,
  useNavigate,
  useRouter,
  type RegisteredRouter,
} from "@tanstack/react-router";
import { AccountMenu } from "@/components/app-shell";
import { IconButton } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type RoutePath = keyof RegisteredRouter["routesByPath"] & string;

declare module "@tanstack/history" {
  interface HistoryState {
    /** The fixed parent a page was opened from, so its Back can step back to it. */
    parent?: string;
  }
}

/** The column every page sits in, so titles and content start at the same place on each one. */
const PAGE_COLUMN = "mx-auto w-full max-w-content px-5 sm:px-8 lg:px-12";

/** The content column: one gutter and one maximum width for every page. */
export function Page({
  children,
  className,
  width = "wide",
}: {
  children: ReactNode;
  className?: string;
  /** `reading` centers a form at a comfortable line length; everything else fills the column. */
  width?: "reading" | "wide";
}) {
  return (
    <div className={cn(PAGE_COLUMN, "pb-28", className)}>
      {width === "reading" ? (
        <div className="mx-auto max-w-reading">{children}</div>
      ) : (
        children
      )}
    </div>
  );
}

export function BackButton({
  fallback = "/",
  to,
}: {
  fallback?: RoutePath;
  /** Always goes here, rather than back through history. */
  to?: RoutePath;
}) {
  const navigate = useNavigate();
  const router = useRouter();
  if (to)
    return (
      <IconButton asChild aria-label="Go back" className="-ml-2.5">
        <Link
          to={to}
          // Swaps this page for its parent, so Back never alternates between the two.
          replace
          onClick={(event) => {
            // Opened from that parent: step back to the entry already there instead.
            if (
              event.button === 0 &&
              !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) &&
              router.history.location.state.parent === to &&
              router.history.canGoBack()
            ) {
              event.preventDefault();
              router.history.back();
            }
          }}
        >
          <ArrowLeft strokeWidth={2} />
        </Link>
      </IconButton>
    );
  return (
    <IconButton
      aria-label="Go back"
      className="-ml-2.5"
      onClick={() => {
        if (router.history.canGoBack()) {
          router.history.back();
          return;
        }
        void navigate({ to: fallback });
      }}
    >
      <ArrowLeft strokeWidth={2} />
    </IconButton>
  );
}

function useScrolled(threshold: number = 4) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > threshold);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [threshold]);
  return scrolled;
}

/**
 * The header at the top of every page. It sticks while scrolling and gains a hairline once
 * content passes under it.
 *
 * - `tab` pages (Library, Episodes, Tags) show the account menu on phones, where there is no
 *   sidebar, and their title from tablet widths up.
 * - `back` pages show a back arrow; `backOn="phone"` only where the sidebar is hidden.
 */
export function PageHeader({
  title,
  heading = true,
  titleHidden = false,
  revealAfter,
  actions,
  center,
  back,
  backFallback,
  backTo,
  tab = false,
  className,
  width = "wide",
}: {
  title: ReactNode;
  /**
   * False when the page has its own main heading and the header names what it belongs to,
   * like an episode page showing its show beside the back button, as in the app. It keeps
   * the header's size; only the document outline changes.
   */
  heading?: boolean;
  /** Keep the title for screen readers only (the page shows it larger below). */
  titleHidden?: boolean;
  /** The page shows its title large; the header fades it in once scrolled this far. */
  revealAfter?: number;
  actions?: ReactNode;
  /** A search field or similar that fills the middle. */
  center?: ReactNode;
  back?: "always" | "phone";
  backFallback?: RoutePath;
  /** Where Back always goes, for pages with one fixed parent. */
  backTo?: RoutePath;
  tab?: boolean;
  className?: string;
  width?: "reading" | "wide";
}) {
  const scrolled = useScrolled();
  const revealed = useScrolled(revealAfter ?? 0);
  // When the page shows its title as its own heading, the header only echoes it.
  const Title = revealAfter !== undefined || !heading ? "p" : "h1";
  return (
    <header
      className={cn(
        "sticky top-0 z-20 border-b bg-bg/[.88] pt-[env(safe-area-inset-top)] backdrop-blur-xl transition-colors duration-base",
        scrolled ? "border-line" : "border-transparent",
        className,
      )}
    >
      <div className={PAGE_COLUMN}>
        <div
          className={cn(
            // Wider screens have no status bar above, so the title gets its own room; its centre
            // lines up with the sidebar's logo.
            "flex min-h-header items-center gap-2 md:min-h-header-md md:pt-2.5",
            width === "reading" && "mx-auto max-w-reading",
          )}
        >
          {tab && <AccountMenu className="mr-1" />}
          {back && (
            <span className={cn(back === "phone" && "md:hidden")}>
              <BackButton fallback={backFallback} to={backTo} />
            </span>
          )}
          <Title
            aria-hidden={revealAfter !== undefined || undefined}
            className={cn(
              "min-w-0 truncate text-screen-title text-fg",
              titleHidden && "sr-only",
              revealAfter !== undefined &&
                cn(
                  "text-section-title transition-[opacity,transform] duration-base ease-out",
                  revealed ? "opacity-100" : "translate-y-1 opacity-0",
                ),
              // Beside a search field a long title (a 40-character tag) truncates, so the
              // field and the actions keep their room.
              center && "sr-only md:not-sr-only md:mr-4 md:max-w-[45%]",
              !center && "flex-1",
            )}
          >
            {title}
          </Title>
          {center && (
            <div className="flex min-w-0 flex-1 items-center md:min-w-48 md:justify-end">
              {center}
            </div>
          )}
          {actions && (
            <div className="flex shrink-0 items-center gap-1">{actions}</div>
          )}
        </div>
      </div>
    </header>
  );
}

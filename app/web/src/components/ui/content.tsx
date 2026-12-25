import * as React from "react";
import { Link } from "@tanstack/react-router";
import { Film, Plus } from "lucide-react";
import { cn, posterUrl } from "@/lib/utils";

/** Heading for a block of content: always primary white, a muted count beside it. */
export function SectionHeading({
  title,
  count,
  action,
  className,
  as: Heading = "h2",
  size = "md",
}: {
  title: string;
  count?: number;
  action?: React.ReactNode;
  className?: string;
  as?: "h2" | "h3";
  /** Over large list text, so the heading stays bigger than the rows under it. */
  size?: "md" | "lg";
}) {
  return (
    <div
      className={cn(
        "flex min-h-8 items-center justify-between gap-3",
        className,
      )}
    >
      <div className="flex min-w-0 items-baseline gap-2">
        <Heading
          className={cn(
            "truncate text-fg",
            size === "lg" ? "text-section-title-lg" : "text-section-title",
          )}
        >
          {title}
        </Heading>
        {count !== undefined && (
          <span
            className={cn(
              "font-medium tabular-nums text-fg-muted",
              size === "lg"
                ? "text-row-title font-medium"
                : "text-label font-medium",
            )}
          >
            {count}
          </span>
        )}
      </div>
      {action}
    </div>
  );
}

const tagClass =
  "inline-flex h-[26px] max-w-full items-center truncate rounded-full border border-line-strong px-2.5 text-caption font-medium text-fg-secondary sm:h-7 sm:px-3 sm:text-meta";

/** Tags and genres: compact outlined chips, never filled, never `#`. */
export function TagList({
  tags,
  linkTo,
  className,
}: {
  tags: readonly string[];
  /** When set, each tag opens its page. */
  linkTo?: "tag";
  className?: string;
}) {
  if (!tags.length)
    return (
      <p className={cn("text-body font-medium text-fg", className)}>None</p>
    );
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {[...new Set(tags)].map((tag) =>
        linkTo ? (
          <Link
            key={tag}
            to="/tags/$tag"
            params={{ tag }}
            aria-label={`Open ${tag} tag`}
            className={cn(
              tagClass,
              "transition-colors duration-fast hover:border-control hover:text-fg",
            )}
          >
            {tag}
          </Link>
        ) : (
          <span key={tag} className={tagClass}>
            {tag}
          </span>
        ),
      )}
    </div>
  );
}

/**
 * A filter or choice chip. Selected is solid white; unselected is outlined, so it reads as
 * tappable without a grey fill.
 */
export const Chip = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    selected?: boolean;
    variant?: "choice" | "suggestion";
  }
>(
  (
    { selected = false, variant = "choice", className, children, ...props },
    ref,
  ) => (
    <button
      ref={ref}
      type="button"
      aria-pressed={variant === "choice" ? selected : undefined}
      className={cn(
        "inline-flex h-control-sm shrink-0 items-center gap-1.5 rounded-full border px-3 text-meta font-semibold transition-colors sm:px-4 duration-fast [&_svg]:size-3.5",
        variant === "suggestion" &&
          "h-[30px] border-dashed border-line-strong px-3 text-fg-secondary hover:border-control hover:text-fg",
        variant === "choice" &&
          (selected
            ? "border-fg bg-fg text-bg"
            : "border-line-strong text-fg-secondary hover:border-control hover:text-fg"),
        className,
      )}
      {...props}
    >
      {variant === "suggestion" && <Plus strokeWidth={2} />}
      {children}
    </button>
  ),
);
Chip.displayName = "Chip";

/**
 * Rows with artwork (episodes, search results): one to a line on phones and tablets, two once
 * the page has room for both, so the list fills the page instead of leaving half of it empty.
 */
export function RowGrid({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "grid grid-cols-[repeat(auto-fill,minmax(min(100%,theme(spacing.row-tile)),1fr))] gap-x-12",
        className,
      )}
      {...props}
    />
  );
}

export function EmptyState({
  title,
  detail,
  action,
  icon: Icon,
  fill = false,
  className,
}: {
  title: string;
  detail?: React.ReactNode;
  action?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  /** The whole page is empty: sit in the middle of the space below the header, not at its top. */
  fill?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid justify-items-center gap-1.5 px-6 py-14 text-center",
        fill && "min-h-[min(60dvh,560px)] content-center",
        className,
      )}
    >
      {Icon && <Icon className="mb-2 size-6 text-fg-muted" strokeWidth={1.6} />}
      <p className="text-row-title text-fg">{title}</p>
      {detail ? (
        <p className="max-w-sm text-balance text-body text-fg-muted">
          {detail}
        </p>
      ) : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function StatTile({
  label,
  value,
  detail,
  className,
}: {
  label: string;
  value: React.ReactNode;
  detail?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid content-start gap-1.5 rounded-lg bg-surface p-5",
        className,
      )}
    >
      <span className="text-meta font-semibold text-fg-muted">{label}</span>
      <span className="text-stat tabular-nums text-fg">{value}</span>
      {detail ? (
        <span className="text-meta text-fg-muted">{detail}</span>
      ) : null}
    </div>
  );
}

export function Skeleton({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("skeleton block", className)}
      style={style}
    />
  );
}

/**
 * Poster artwork at 2:3. Until the image paints (and if it never does) the tile shows the
 * title, or just its initial on thumbnail-sized posters.
 */
export function PosterImage({
  path,
  title,
  className,
  rounded = "sm",
  eager = false,
}: {
  path?: string;
  title: string;
  className?: string;
  rounded?: "xs" | "sm" | "md";
  eager?: boolean;
}) {
  const src = posterUrl(path);
  // Only the address that failed shows the placeholder; a new one for the same title loads.
  const [failedSrc, setFailedSrc] = React.useState<string>();
  const failed = failedSrc !== undefined && failedSrc === src;
  const thumbnail = rounded === "xs";
  const initial = title.match(/[\p{L}\p{N}]/u)?.[0]?.toLocaleUpperCase();
  return (
    <span
      className={cn(
        "relative block aspect-[2/3] overflow-hidden bg-surface",
        rounded === "xs" && "rounded-xs",
        rounded === "sm" && "rounded-sm",
        rounded === "md" && "rounded-md",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 grid place-items-center px-3 text-center text-meta font-semibold text-fg-muted"
      >
        {/* Too small for the whole title, a thumbnail shows its first letter instead. */}
        {thumbnail ? (
          initial ? (
            <span className="text-row-title text-fg-secondary">{initial}</span>
          ) : (
            <Film className="size-4 text-fg-faint" strokeWidth={1.8} />
          )
        ) : (
          <span className="line-clamp-4">{title}</span>
        )}
      </span>
      {src && !failed && (
        <img
          src={src}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          onError={() => setFailedSrc(src)}
          className="absolute inset-0 size-full object-cover"
        />
      )}
    </span>
  );
}

/** A round avatar; the username's first letter on white when there's no picture. */
export function Avatar({
  username,
  url,
  size = 36,
  className,
}: {
  username?: string;
  url?: string | null;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center overflow-hidden rounded-full bg-fg font-bold text-bg",
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }}
    >
      {url ? (
        <img src={url} alt="" className="size-full object-cover" />
      ) : (
        (username?.[0] ?? "M").toUpperCase()
      )}
    </span>
  );
}

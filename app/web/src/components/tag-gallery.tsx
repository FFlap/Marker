import { Link } from "@tanstack/react-router";
import { Tags } from "lucide-react";
import { PosterImage, Skeleton } from "@/components/ui/content";
import { DEFAULT_DISPLAY, posterGrid } from "@/lib/display-preferences";
import { cn } from "@/lib/utils";

export type TagGalleryEntry = {
  key: string;
  label: string;
  posters: { key: string; title: string; posterPath?: string }[];
};

/**
 * Back posters peek out above the front one, each a little narrower and darker, like a stack
 * seen from the front; hovering lifts them a touch further. They stay within the poster's
 * column, so the grid is exactly the library's.
 */
const DECK = [
  "relative z-[3] group-hover/tag:-translate-y-0.5",
  "absolute inset-x-0 top-0 z-[2] origin-top -translate-y-[4.5%] scale-x-[0.9] scale-y-[0.9] brightness-[0.6] group-hover/tag:-translate-y-[5.5%]",
  "absolute inset-x-0 top-0 z-[1] origin-top -translate-y-[9%] scale-x-[0.8] scale-y-[0.8] brightness-[0.4] group-hover/tag:-translate-y-[11%]",
] as const;

/** The library's poster grid, with a taller row gap for each tile's name. */
const grid = posterGrid(DEFAULT_DISPLAY.gridColumns);
const gridClassName = cn(grid.className, "gap-y-6 sm:gap-y-8");

/**
 * Tags as stacks of their posters with the tag's name under them. The front poster is as wide
 * as a library poster and starts at the content edge, like every other grid.
 */
export function TagGallery({
  entries,
  link,
}: {
  entries: TagGalleryEntry[];
  /** Where a tile opens: your tag, or someone's public one. */
  link: (entry: TagGalleryEntry) => {
    to: string;
    params: Record<string, string>;
  };
}) {
  return (
    <div className={gridClassName} style={grid.style}>
      {entries.map((entry) => {
        const posters = entry.posters.slice(0, 3);
        const target = link(entry);
        return (
          <Link
            key={entry.key}
            // Routes are typed per call site; the gallery only passes them through.
            to={target.to as "/tags/$tag"}
            params={target.params as { tag: string }}
            aria-label={`Open ${entry.label} tag`}
            className="group/tag grid min-w-0 content-start gap-3 rounded-sm"
          >
            {/* Headroom above the front poster for the stack, so every tile's front poster
                sits at the same height whether or not it has posters behind it. */}
            <span className="block pt-[13.5%]">
              {posters.length ? (
                <span className="relative block">
                  {posters.map((poster, index) => (
                    <span
                      key={poster.key}
                      className={cn(
                        "block transition-transform duration-slow ease-out",
                        DECK[index],
                      )}
                    >
                      <PosterImage
                        path={poster.posterPath}
                        title={poster.title}
                        rounded="sm"
                        className="bg-elevated shadow-md"
                      />
                    </span>
                  ))}
                </span>
              ) : (
                <span className="grid aspect-[2/3] place-items-center rounded-sm border border-line-strong">
                  <Tags className="size-6 text-fg-muted" strokeWidth={1.6} />
                </span>
              )}
            </span>
            <span className="truncate text-row-title text-fg">
              {entry.label}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

export function TagGallerySkeleton({ count = 8 }: { count?: number }) {
  return (
    <div aria-hidden="true" className={gridClassName} style={grid.style}>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="grid content-start gap-3">
          <span className="block pt-[13.5%]">
            <Skeleton className="aspect-[2/3] w-full rounded-sm" />
          </span>
          <Skeleton className="h-4 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}

/** Someone's public tags on their profile, opening their shared lists. */
export function PublicTagsSection({
  username,
  tags,
}: {
  username: string;
  tags: readonly {
    tag: string;
    posters: readonly { title: string; posterPath?: string }[];
  }[];
}) {
  if (!tags.length) return null;
  return (
    <section className="grid gap-5">
      <h2 className="text-section-title text-fg">Public tags</h2>
      <TagGallery
        entries={tags.map((tag) => ({
          key: tag.tag,
          label: tag.tag,
          posters: tag.posters.map((poster, index) => ({
            key: `${index}:${poster.posterPath ?? poster.title}`,
            title: poster.title,
            posterPath: poster.posterPath,
          })),
        }))}
        link={(entry) => ({
          to: "/u/$username/tags/$tag",
          params: { username, tag: entry.key },
        })}
      />
    </section>
  );
}

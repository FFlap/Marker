import { Link } from "@tanstack/react-router";
import { Tags } from "lucide-react";
import { PosterImage, Skeleton } from "@/components/ui/content";
import { cn } from "@/lib/utils";

export type TagGalleryEntry = {
  key: string;
  label: string;
  posters: { key: string; title: string; posterPath?: string }[];
};

/** Back posters fan out behind the first; hovering spreads them a little further. */
const FAN = [
  "z-[3] group-hover/tag:-translate-y-1.5",
  "z-[2] translate-x-[20%] rotate-[6deg] brightness-[0.65] group-hover/tag:translate-x-[25%] group-hover/tag:rotate-[7deg]",
  "z-[1] -translate-x-[20%] -rotate-[6deg] brightness-[0.65] group-hover/tag:-translate-x-[25%] group-hover/tag:-rotate-[7deg]",
] as const;

/**
 * Tags as tiles of fanned posters with the tag's name under them. The front poster is most of
 * its tile and the fan stays inside it, so a lone poster and a full stack read as the same size.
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
    <div className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-[repeat(auto-fill,minmax(theme(spacing.tag-tile),1fr))]">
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
            className="group/tag grid min-w-0 gap-3 rounded-lg"
          >
            {/* The front poster is just under two thirds of the tile, so the fanned ones behind
                it, corners and all, end at the tile's edges and line up with the content edge. */}
            <span className="relative flex aspect-[6/7] items-end justify-center">
              {posters.length ? (
                posters.map((poster, index) => (
                  <span
                    key={poster.key}
                    className={cn(
                      "absolute bottom-1 w-[62%] transition-transform duration-slow ease-out",
                      FAN[index],
                    )}
                  >
                    <PosterImage
                      path={poster.posterPath}
                      title={poster.title}
                      rounded="sm"
                      className="bg-elevated shadow-md"
                    />
                  </span>
                ))
              ) : (
                <span className="mb-10 grid size-16 place-items-center rounded-full border border-line-strong">
                  <Tags className="size-6 text-fg-muted" strokeWidth={1.6} />
                </span>
              )}
            </span>
            <span className="truncate text-center text-row-title text-fg">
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
    <div
      aria-hidden="true"
      className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-[repeat(auto-fill,minmax(theme(spacing.tag-tile),1fr))]"
    >
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className="grid justify-items-center gap-3">
          <span className="flex aspect-[6/7] w-full items-end justify-center">
            <Skeleton className="mb-1 aspect-[2/3] w-[62%] rounded-sm" />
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

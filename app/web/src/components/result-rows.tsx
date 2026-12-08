import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { FunctionReturnType } from "convex/server";
import { Tags } from "lucide-react";
import type { api } from "@marker/shared/api";
import { Button } from "@/components/ui/button";
import { Avatar, PosterImage, Skeleton } from "@/components/ui/content";
import type { SearchResult } from "@/lib/catalog";

type Person = FunctionReturnType<typeof api.profiles.search>[number];
type PublicTag = FunctionReturnType<typeof api.tags.searchPublic>[number];

const rowClass =
  "-mx-3 flex min-h-[76px] items-center gap-4 rounded-md px-3 py-2.5 transition-colors duration-fast hover:bg-surface";

/** A movie or show from search: opens your entry when it's in your library. */
export function MediaResultRow({
  item,
  itemId,
  onOpen,
}: {
  item: SearchResult;
  itemId?: string;
  onOpen?: () => void;
}) {
  const content = (
    <>
      <PosterImage
        path={item.posterPath}
        title={item.title}
        rounded="xs"
        className="w-12 shrink-0"
      />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="line-clamp-2 text-row-title text-fg">
          {item.title}
        </span>
        <span className="text-meta text-fg-muted">
          {[
            item.releaseDate?.slice(0, 4),
            item.mediaType === "movie" ? "Movie" : "TV show",
          ]
            .filter(Boolean)
            .join(" · ")}
          {itemId && <span className="text-fg-secondary"> · In library</span>}
        </span>
      </span>
    </>
  );
  return itemId ? (
    <Link
      to="/item/$itemId"
      params={{ itemId }}
      onClick={onOpen}
      className={rowClass}
    >
      {content}
    </Link>
  ) : (
    <Link
      to="/title/$mediaType/$tmdbId"
      params={{ mediaType: item.mediaType, tmdbId: String(item.id) }}
      search={{
        preview: JSON.stringify({
          id: item.id,
          mediaType: item.mediaType,
          title: item.title,
          posterPath: item.posterPath,
          overview: item.overview,
          releaseDate: item.releaseDate,
        }),
      }}
      onClick={onOpen}
      className={rowClass}
    >
      {content}
    </Link>
  );
}

export function followLabel(
  relationship: Person["relationship"],
  isPublic: boolean,
) {
  return relationship === "accepted"
    ? "Following"
    : relationship === "pending"
      ? "Requested"
      : isPublic
        ? "Follow"
        : "Request";
}

export function PersonResultRow({
  person,
  pending,
  onFollow,
  onOpen,
}: {
  person: Person;
  pending: boolean;
  onFollow: () => void;
  onOpen?: () => void;
}) {
  return (
    <div className={rowClass}>
      <Link
        to="/u/$username"
        params={{ username: person.username }}
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-4 rounded-md"
      >
        <Avatar username={person.username} url={person.avatarUrl} size={48} />
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="truncate text-row-title text-fg">
            @{person.username}
          </span>
          <span className="text-meta text-fg-muted">
            {person.followerCount.toLocaleString()}{" "}
            {person.followerCount === 1 ? "follower" : "followers"}
            {person.isPublic ? "" : " · Private"}
          </span>
        </span>
      </Link>
      {person.relationship !== "self" && (
        <Button
          size="sm"
          variant={person.relationship === "none" ? "primary" : "outline"}
          disabled={pending}
          onClick={onFollow}
        >
          {followLabel(person.relationship, person.isPublic)}
        </Button>
      )}
    </div>
  );
}

/** A few posters fanned, for a tag in a list. */
export function TagStack({
  posters,
}: {
  posters: { title: string; posterPath?: string }[];
}) {
  if (!posters.length)
    return (
      <span className="grid h-[60px] w-[72px] shrink-0 place-items-center">
        <span className="grid size-11 place-items-center rounded-full border border-line-strong">
          <Tags className="size-5 text-fg-muted" strokeWidth={1.7} />
        </span>
      </span>
    );
  return (
    <span className="relative h-[60px] w-[72px] shrink-0">
      {posters.slice(0, 3).map((poster, index) => (
        <span
          key={`${poster.title}:${poster.posterPath ?? ""}`}
          className="absolute top-0 w-10"
          style={{
            left: index * 16,
            zIndex: 3 - index,
            filter: index ? "brightness(0.7)" : undefined,
          }}
        >
          <PosterImage
            path={poster.posterPath}
            title={poster.title}
            rounded="xs"
            className="shadow-sm"
          />
        </span>
      ))}
    </span>
  );
}

export function TagResultRow({
  tag,
  onOpen,
}: {
  tag: PublicTag;
  onOpen?: () => void;
}) {
  return (
    <Link
      to="/tag/$tag"
      params={{ tag: tag.tag }}
      search={{ cursor: undefined }}
      onClick={onOpen}
      className={rowClass}
    >
      <TagStack posters={tag.posters} />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="truncate text-row-title text-fg">{tag.tag}</span>
        <span className="text-meta text-fg-muted">
          {tag.entryCount} {tag.entryCount === 1 ? "title" : "titles"} ·{" "}
          {tag.contributorCount}{" "}
          {tag.contributorCount === 1 ? "person" : "people"}
        </span>
      </span>
    </Link>
  );
}

/** Rows shaped like results while a search runs. */
export function ResultSkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="grid">
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className="flex min-h-[76px] items-center gap-4 py-2.5"
        >
          <Skeleton className="aspect-[2/3] w-12 rounded-xs" />
          <span className="grid flex-1 gap-2">
            <Skeleton
              className="h-4 rounded-full"
              style={{ width: `${56 - index * 6}%` }}
            />
            <Skeleton className="h-3 w-24 rounded-full" />
          </span>
        </div>
      ))}
    </div>
  );
}

export function ResultSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="grid gap-1">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 className="text-section-title text-fg">{title}</h2>
        {action}
      </div>
      <div className="grid">{children}</div>
    </section>
  );
}

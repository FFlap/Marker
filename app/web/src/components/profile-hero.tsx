import type { ReactNode } from "react";
import { Globe2, LockKeyhole } from "lucide-react";
import { Avatar, Skeleton } from "@/components/ui/content";

/** A profile's avatar, handle and follow counts, with its one action on the right. */
export function ProfileHero({
  username,
  avatarUrl,
  isPublic,
  followerCount,
  followingCount,
  action,
}: {
  username: string;
  avatarUrl?: string | null;
  /** Shown on your own profile, where it's a setting you control. */
  isPublic?: boolean;
  followerCount: number;
  followingCount: number;
  action?: ReactNode;
}) {
  const Visibility = isPublic ? Globe2 : LockKeyhole;
  return (
    <section className="flex items-center gap-4 pt-2 sm:gap-6">
      <Avatar username={username} url={avatarUrl} size={80} />
      <div className="grid min-w-0 flex-1 gap-1.5">
        <h2 className="truncate text-section-title-lg text-fg sm:text-screen-title">
          @{username}
        </h2>
        {isPublic !== undefined && (
          <span className="flex items-center gap-1.5 text-meta text-fg-muted">
            <Visibility className="size-3.5" strokeWidth={1.9} />
            {isPublic ? "Public" : "Private"}
          </span>
        )}
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-meta text-fg-muted">
          <span>
            <strong className="font-semibold tabular-nums text-fg">
              {followerCount.toLocaleString()}
            </strong>{" "}
            follower{followerCount === 1 ? "" : "s"}
          </span>
          <span>
            <strong className="font-semibold tabular-nums text-fg">
              {followingCount.toLocaleString()}
            </strong>{" "}
            following
          </span>
        </p>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </section>
  );
}

/** The profile while it loads: hero, tabs and a shelf of posters. */
export function ProfileSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="flex items-center gap-4 pt-2 sm:gap-6">
        <Skeleton className="size-20 rounded-full" />
        <div className="grid flex-1 gap-2.5">
          <Skeleton className="h-6 w-40 rounded-full" />
          <Skeleton className="h-3.5 w-28 rounded-full" />
        </div>
      </div>
      <Skeleton className="mt-8 h-[50px] rounded-md" />
      <div className="mt-8 grid gap-4">
        <Skeleton className="h-5 w-24 rounded-full" />
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 sm:gap-4 lg:grid-cols-6">
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton
              key={index}
              className="aspect-[2/3] rounded-sm max-sm:[&:nth-child(n+4)]:hidden"
            />
          ))}
        </div>
      </div>
    </div>
  );
}

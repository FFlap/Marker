import { Link } from "@tanstack/react-router";
import { Bell, Clock3, Eye, Settings, Star } from "lucide-react";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@marker/shared/api";
import { FollowRequestList } from "@/components/follow-request-list";
import { Page, PageHeader } from "@/components/page";
import { IconButton } from "@/components/ui/button";
import {
  Avatar,
  EmptyState,
  PosterImage,
  SectionHeading,
  Skeleton,
} from "@/components/ui/content";

type Activity = FunctionReturnType<typeof api.notifications.feed>[number];

function relativeTime(value: number) {
  const seconds = Math.max(1, Math.floor((Date.now() - value) / 1000));
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
}

function detail(entry: Activity) {
  if (entry.kind === "rating")
    return entry.rating === undefined
      ? `removed their rating for ${entry.title}`
      : `rated ${entry.title} ★ ${entry.rating.toFixed(1)}`;
  if (entry.kind === "status")
    return entry.status === "watching"
      ? `started watching ${entry.title}`
      : `moved ${entry.title} to ${entry.status ?? "another list"}`;
  if (entry.kind === "finished") return `finished ${entry.title}`;
  const episode =
    entry.season !== undefined && entry.episode !== undefined
      ? ` · S${entry.season} E${entry.episode}`
      : "";
  return `watched ${entry.title}${episode}`;
}

export function NotificationsPage() {
  const activity = useQuery(api.notifications.feed, {});
  const requests = useQuery(api.profiles.followRequests, {});
  // Rows keep to a reading width; with nothing to read, the empty state centres on the whole
  // page beneath the full-width header.
  const empty = activity?.length === 0 && !requests?.length;
  return (
    <>
      <PageHeader
        title="Notifications"
        back="phone"
        actions={
          <IconButton aria-label="Notification settings" edge="end" asChild>
            <Link to="/settings/$section" params={{ section: "notifications" }}>
              <Settings strokeWidth={1.9} />
            </Link>
          </IconButton>
        }
      />
      <Page width={empty ? "wide" : "reading"}>
        <FollowRequestList className="mb-8" />
        {!!requests?.length && (
          <SectionHeading title="Activity" className="mb-2" />
        )}
        {activity === undefined ? (
          <div aria-hidden="true" className="grid">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="flex min-h-[76px] items-center gap-3">
                <Skeleton className="size-10 rounded-full" />
                <div className="grid flex-1 gap-2">
                  <Skeleton className="h-3.5 w-3/5 rounded-full" />
                  <Skeleton className="h-3 w-10 rounded-full" />
                </div>
                <Skeleton className="aspect-[2/3] w-9 rounded-xs" />
              </div>
            ))}
          </div>
        ) : activity.length ? (
          <ul className="-mx-3 grid">
            {activity.map((entry) => {
              const Icon =
                entry.kind === "rating"
                  ? Star
                  : entry.kind === "status"
                    ? Eye
                    : Clock3;
              return (
                <li key={entry.id}>
                  <Link
                    to="/u/$username"
                    params={{ username: entry.actorUsername }}
                    className="flex min-h-[76px] items-center gap-3 rounded-md px-3 py-2 transition-colors duration-fast hover:bg-surface"
                  >
                    <Avatar
                      username={entry.actorUsername}
                      url={entry.avatarUrl}
                      size={40}
                    />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="text-body text-fg-secondary">
                        <strong className="font-semibold text-fg">
                          @{entry.actorUsername}
                        </strong>{" "}
                        {detail(entry)}
                      </span>
                      <time
                        dateTime={new Date(entry.occurredAt).toISOString()}
                        title={new Date(entry.occurredAt).toLocaleString()}
                        className="text-meta text-fg-muted"
                      >
                        {relativeTime(entry.occurredAt)}
                      </time>
                    </span>
                    {entry.posterPath ? (
                      <PosterImage
                        path={entry.posterPath}
                        title={entry.title}
                        rounded="xs"
                        className="w-9 shrink-0"
                      />
                    ) : (
                      <Icon
                        className="size-4 shrink-0 text-fg-muted"
                        strokeWidth={1.9}
                      />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            icon={Bell}
            title="Nothing new yet"
            detail="Activity from people you follow will appear here."
            fill
          />
        )}
      </Page>
    </>
  );
}

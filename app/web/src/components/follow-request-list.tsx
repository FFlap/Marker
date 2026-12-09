import { Effect } from "effect";
import { useRef } from "react";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { api } from "@marker/shared/api";
import { saveProfile } from "@marker/shared/clientEffects";
import { Button } from "@/components/ui/button";
import { Avatar, SectionHeading } from "@/components/ui/content";
import { useToast } from "@/components/ui/toast";
import { useOperation } from "@/hooks/use-operation";
import { usePendingTasks } from "@/hooks/use-pending-tasks";
import { cn } from "@/lib/utils";

/** People asking to follow a private profile, each with Decline and Accept. */
export function FollowRequestList({ className }: { className?: string }) {
  const runOperation = useOperation();
  const toast = useToast();
  const requests = useQuery(api.profiles.followRequests, {});
  const respond = useMutation(api.profiles.respondToFollow);
  const active = useRef(new Set<string>());
  const [pending, setPending] = usePendingTasks();

  const handle = async (username: string, accept: boolean) => {
    if (active.current.has(username)) return;
    active.current.add(username);
    setPending((current) => new Set(current).add(username));
    await runOperation.write(
      Effect.gen(function* () {
        yield* saveProfile(() => respond({ username, accept }));
      }),
      {
        success: () =>
          toast.show(
            accept ? `@${username} can now follow you` : "Request declined",
          ),
        failure: () => toast.show("Couldn’t update this request"),
        settled: () => {
          active.current.delete(username);
          setPending((current) => {
            const next = new Set(current);
            next.delete(username);
            return next;
          });
        },
      },
    );
  };

  // Nothing is shown while loading as well: requests are rare, so reserving room for them
  // would leave a gap on almost every visit.
  if (!requests?.length) return null;
  return (
    <section className={cn("grid gap-2", className)}>
      <SectionHeading title="Follow requests" count={requests.length} />
      <ul className="-mx-3 grid">
        {requests.map((request) => {
          const busy = pending.has(request.username);
          return (
            <li
              key={request.username}
              className="flex min-h-[68px] items-center gap-3 rounded-md px-3"
            >
              <Link
                to="/u/$username"
                params={{ username: request.username }}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-md"
              >
                <Avatar
                  username={request.username}
                  url={request.avatarUrl}
                  size={42}
                />
                <span className="grid min-w-0">
                  <span className="truncate text-row-title text-fg">
                    @{request.username}
                  </span>
                  <span className="text-meta text-fg-muted">
                    {request.followerCount.toLocaleString()} follower
                    {request.followerCount === 1 ? "" : "s"}
                  </span>
                </span>
              </Link>
              <Button
                variant="outline"
                size="sm"
                aria-label={`Decline @${request.username}`}
                disabled={busy}
                onClick={() => void handle(request.username, false)}
              >
                Decline
              </Button>
              <Button
                size="sm"
                aria-label={`Accept @${request.username}`}
                disabled={busy}
                onClick={() => void handle(request.username, true)}
              >
                Accept
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

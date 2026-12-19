import { Effect } from "effect";
import { useAuth } from "@clerk/react";
import { useState } from "react";
import { useParams } from "@tanstack/react-router";
import { LockKeyhole } from "lucide-react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@marker/shared/api";
import { saveProfile } from "@marker/shared/clientEffects";
import { Page, PageHeader } from "@/components/page";
import { ProfileHero, ProfileSkeleton } from "@/components/profile-hero";
import { ProfileCollection, ProfileMetrics } from "@/components/profile-stats";
import { PublicTagsSection } from "@/components/tag-gallery";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/content";
import { TabPanel, UnderlineTabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { useOperation } from "@/hooks/use-operation";
import { PROFILE_TABS, type ProfileTab } from "@/pages/profile";

export function PublicProfilePage() {
  const { sessionId } = useAuth();
  const { username } = useParams({ from: "/u/$username" });
  return (
    <PublicProfile
      key={`${sessionId ?? "anonymous"}:${username}`}
      username={username}
    />
  );
}

function PublicProfile({ username }: { username: string }) {
  const runOperation = useOperation();
  const toast = useToast();
  const result = useQuery(api.profiles.publicProfile, { username });
  const follow = useMutation(api.profiles.follow);
  const unfollow = useMutation(api.profiles.unfollow);
  const [pending, setPending] = useState(false);
  const [tab, setTab] = useState<ProfileTab>("collection");

  if (result === undefined || result === null) {
    return (
      <>
        <PageHeader title="Profile" back="always" backFallback="/explore" />
        <Page width="wide">
          {result === null ? (
            <EmptyState title="Profile not found" fill />
          ) : (
            <ProfileSkeleton />
          )}
        </Page>
      </>
    );
  }

  const stats = "stats" in result ? result.stats : undefined;
  const relationship = result.relationship;
  const followLabel =
    relationship === "accepted"
      ? "Following"
      : relationship === "pending"
        ? "Requested"
        : result.profile.isPublic
          ? "Follow"
          : "Request to follow";
  const requestHint =
    relationship === "pending"
      ? "Your follow request is waiting for approval."
      : "Follow this person to request access to their activity.";

  const updateFollow = async () => {
    if (!relationship || relationship === "self" || pending) return;
    setPending(true);
    await runOperation.write(
      Effect.gen(function* () {
        if (relationship === "none")
          yield* saveProfile(() =>
            follow({ username: result.profile.username }),
          );
        else
          yield* saveProfile(() =>
            unfollow({ username: result.profile.username }),
          );
      }),
      {
        failure: () => toast.show("Couldn’t update this follow"),
        settled: () => setPending(false),
      },
    );
  };

  const privateState = (title: string) => (
    <EmptyState
      icon={LockKeyhole}
      title={title}
      detail={requestHint}
      className="mt-6"
    />
  );

  return (
    <>
      <PageHeader
        title={`@${result.profile.username}`}
        back="always"
        backFallback="/explore"
      />
      <Page width="wide">
        <ProfileHero
          username={result.profile.username}
          avatarUrl={result.profile.avatarUrl}
          followerCount={result.profile.followerCount}
          followingCount={result.profile.followingCount}
          action={
            relationship && relationship !== "self" ? (
              <Button
                size="sm"
                variant={relationship === "none" ? "primary" : "outline"}
                disabled={pending}
                onClick={() => void updateFollow()}
              >
                {pending ? "Saving…" : followLabel}
              </Button>
            ) : undefined
          }
        />
        <UnderlineTabs
          label="Profile sections"
          idPrefix="public-profile"
          tabs={PROFILE_TABS}
          value={tab}
          onChange={setTab}
          className="mt-8"
        />
        <TabPanel
          key={tab}
          idPrefix="public-profile"
          value={tab}
          tabs={PROFILE_TABS}
          onChange={setTab}
          className="pt-8"
        >
          {tab === "collection" ? (
            stats ? (
              <div className="grid gap-12">
                <ProfileCollection stats={stats} interactive={false} />
                <PublicTagsSection
                  username={result.profile.username}
                  tags={result.publicTags}
                />
              </div>
            ) : result.publicTags.length ? (
              <div className="grid gap-8">
                <p className="text-body text-fg-muted">
                  Other profile activity is private.
                </p>
                <PublicTagsSection
                  username={result.profile.username}
                  tags={result.publicTags}
                />
              </div>
            ) : (
              privateState("This profile is private")
            )
          ) : stats ? (
            <ProfileMetrics stats={stats} />
          ) : (
            privateState("Stats are private")
          )}
        </TabPanel>
      </Page>
    </>
  );
}

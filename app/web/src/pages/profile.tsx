import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Pencil } from "lucide-react";
import { useQuery } from "convex/react";
import { api } from "@marker/shared/api";
import { FollowRequestList } from "@/components/follow-request-list";
import { Page, PageHeader } from "@/components/page";
import { ProfileHero, ProfileSkeleton } from "@/components/profile-hero";
import { ProfileCollection, ProfileMetrics } from "@/components/profile-stats";
import { PublicTagsSection } from "@/components/tag-gallery";
import { Button } from "@/components/ui/button";
import { TabPanel, UnderlineTabs } from "@/components/ui/tabs";
import { useLocalToday } from "@/hooks/use-local-today";
import { useSettings } from "@/hooks/use-settings";
import { isAlsoWatching } from "@/lib/library-filters";

export type ProfileTab = "collection" | "stats";
export const PROFILE_TABS = [
  { value: "collection", label: "Collection" },
  { value: "stats", label: "Stats" },
] as const;

export function ProfilePage() {
  const profile = useQuery(api.profiles.me, {});
  const stats = useQuery(api.stats.profile, {});
  const publicTags = useQuery(api.tags.myPublic, {});
  const items = useQuery(api.library.items.listItems, {});
  const settings = useSettings();
  const today = useLocalToday();
  const [tab, setTab] = useState<ProfileTab>("collection");
  const alsoWatching = (items ?? []).filter((item) =>
    isAlsoWatching(item, settings.current.airingInWatching !== false, today),
  ).length;

  return (
    <>
      <PageHeader title="Profile" back="phone" backFallback="/" />
      <Page width="wide">
        {!profile || !stats ? (
          <ProfileSkeleton />
        ) : (
          <>
            <ProfileHero
              username={profile.username ?? "profile"}
              avatarUrl={profile.avatarUrl}
              isPublic={profile.isPublic}
              followerCount={profile.followerCount}
              followingCount={profile.followingCount}
              action={
                <Button variant="outline" size="sm" asChild>
                  <Link to="/profile/edit" aria-label="Edit profile">
                    <Pencil strokeWidth={2} /> Edit
                  </Link>
                </Button>
              }
            />
            <FollowRequestList className="mt-8" />
            <UnderlineTabs
              label="Profile sections"
              idPrefix="profile"
              tabs={PROFILE_TABS}
              value={tab}
              onChange={setTab}
              className="mt-8"
            />
            <TabPanel
              key={tab}
              idPrefix="profile"
              value={tab}
              tabs={PROFILE_TABS}
              onChange={setTab}
              className="pt-8"
            >
              {tab === "collection" ? (
                <div className="grid gap-12">
                  <ProfileCollection stats={stats} items={items} />
                  {profile.username && (
                    <PublicTagsSection
                      username={profile.username}
                      tags={publicTags ?? []}
                    />
                  )}
                </div>
              ) : (
                <ProfileMetrics
                  stats={stats}
                  items={items}
                  alsoWatching={alsoWatching}
                />
              )}
            </TabPanel>
          </>
        )}
      </Page>
    </>
  );
}

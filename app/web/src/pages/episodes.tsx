import { useEffect, useMemo, useRef, useState } from "react";
import { Effect } from "effect";
import type { FunctionReturnType } from "convex/server";
import { useMutation, useQuery } from "convex/react";
import { api } from "@marker/shared/api";
import { saveLibrary, touchMetadata } from "@marker/shared/clientEffects";
import { TickedEpisodeDialog } from "@/components/episode-dialog";
import { FilterPanel, type FilterSection } from "@/components/filter-panel";
import { Page, PageHeader } from "@/components/page";
import {
  EpisodeCheck,
  EpisodeRow,
  EpisodeSkeletonRows,
} from "@/components/title-parts";
import { EmptyState } from "@/components/ui/content";
import { SearchField } from "@/components/ui/input";
import { TabPanel, UnderlineTabs } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { localDateKey, useLocalToday } from "@/hooks/use-local-today";
import { useOperation } from "@/hooks/use-operation";
import { usePendingTasks } from "@/hooks/use-pending-tasks";
import { displayEpisodeName } from "@/lib/text";

type Overview = FunctionReturnType<typeof api.episodeHub.overview>;
type HubEpisode = Overview["watching"][number];
type EpisodeTab = "watching" | "favorites";
type Filters = {
  search: string;
  shows: "all" | "anime" | "other";
  minimumRating: number;
  tag: string;
};

const NO_FILTERS: Filters = {
  search: "",
  shows: "all",
  minimumRating: 0,
  tag: "all",
};
const TABS = [
  { value: "watching", label: "Watching" },
  { value: "favorites", label: "Favorites" },
] as const;
const keyOf = (episode: HubEpisode) =>
  `${episode.itemId}:${episode.season}:${episode.episode}`;

/** Next episodes of everything you're watching, and your best-rated episodes. */
export function EpisodesPage() {
  const runOperation = useOperation();
  const toast = useToast();
  const today = useLocalToday();
  const overview = useQuery(api.episodeHub.overview, { today });
  const settings = useQuery(api.settings.getSettings, {});
  const setEpisode = useMutation(api.library.episodes.setEpisodeState);
  const refreshWatching = useMutation(api.episodeHub.refreshWatching);
  const [tab, setTab] = useState<EpisodeTab>("watching");
  // Each tab keeps its own search and filters.
  const [tabFilters, setTabFilters] = useState<Record<EpisodeTab, Filters>>({
    watching: NO_FILTERS,
    favorites: NO_FILTERS,
  });
  const filters = tabFilters[tab];
  const patch = (next: Partial<Filters>) =>
    setTabFilters((current) => ({
      ...current,
      [tab]: { ...current[tab], ...next },
    }));
  const [pending, setPending] = usePendingTasks();
  const [ticked, setTicked] = useState<{
    episode: HubEpisode;
    open: boolean;
  }>();
  const undoBatch = useRef<HubEpisode[]>([]);
  // Undo writes through this page, so its toast leaves with the page.
  useEffect(() => () => toast.hide("episode-undo"), [toast]);

  useEffect(() => {
    let active = true;
    void runOperation(
      touchMetadata(() => refreshWatching({})),
      {
        failure: () => {
          if (active) toast.show("Couldn’t refresh your episodes");
        },
      },
    );
    return () => {
      active = false;
    };
  }, [refreshWatching, runOperation, toast]);

  const favoriteTags = useMemo(
    () =>
      [
        ...new Map(
          (overview?.favorites ?? [])
            .flatMap((episode) => episode.tags)
            .map((tag) => [tag.toLocaleLowerCase(), tag] as const),
        ).values(),
      ].toSorted((left, right) => left.localeCompare(right)),
    [overview],
  );
  const list = useMemo(() => {
    const needle = filters.search.trim().toLocaleLowerCase();
    return (overview?.[tab] ?? []).filter(
      (episode) =>
        // The show, the episode, or both together ("Marker Pilot").
        (!needle ||
          `${episode.title} ${episode.name}`
            .toLocaleLowerCase()
            .includes(needle) ||
          episode.title.toLocaleLowerCase().includes(needle) ||
          episode.name.toLocaleLowerCase().includes(needle)) &&
        (filters.shows === "all" ||
          (filters.shows === "anime" ? episode.isAnime : !episode.isAnime)) &&
        (tab !== "favorites" ||
          (episode.rating ?? 0) >= filters.minimumRating) &&
        (tab !== "favorites" ||
          filters.tag === "all" ||
          episode.tags.some(
            (entry) => entry.toLocaleLowerCase() === filters.tag,
          )),
    );
  }, [overview, tab, filters]);
  const narrowed =
    Boolean(filters.search.trim()) ||
    filters.shows !== "all" ||
    (tab === "favorites" &&
      (filters.minimumRating > 0 || filters.tag !== "all"));

  const update = (
    episode: HubEpisode,
    watched: boolean,
    onSuccess?: () => void,
  ) => {
    const key = keyOf(episode);
    setPending((current) => new Set(current).add(key));
    void runOperation.write(
      Effect.gen(function* () {
        yield* saveLibrary(() =>
          setEpisode({
            itemId: episode.itemId,
            season: episode.season,
            episode: episode.episode,
            ...(episode.seasonName !== undefined && {
              seasonName: episode.seasonName,
            }),
            name: episode.name,
            ...(episode.overview !== undefined && {
              overview: episode.overview,
            }),
            ...(episode.runtime !== undefined && { runtime: episode.runtime }),
            ...(episode.imageUrl !== undefined && {
              imageUrl: episode.imageUrl,
            }),
            ...(episode.airDate !== undefined && { airDate: episode.airDate }),
            ...(watched && { activityDate: localDateKey() }),
            watched,
          }),
        );
      }),
      {
        success: onSuccess,
        failure: () => toast.show("Couldn’t update this episode"),
        settled: () =>
          setPending((current) => {
            const next = new Set(current);
            next.delete(key);
            return next;
          }),
      },
    );
  };

  // With "Rate after marking watched" on, the episode's dialog opens; otherwise an Undo toast
  // shows, and ticks made while it shows join it.
  const markWatched = (episode: HubEpisode) =>
    update(episode, true, () => {
      if (settings?.rateOnWatch !== false) {
        setTicked((current) =>
          current?.open ? current : { episode, open: true },
        );
        return;
      }
      const batch = undoBatch.current;
      batch.push(episode);
      const done = [...batch];
      toast.show(
        done.length === 1
          ? `${episode.title} · S${episode.season} E${episode.episode} marked watched`
          : `${done.length} episodes marked watched`,
        {
          key: "episode-undo",
          onHide: () => {
            if (undoBatch.current === batch) undoBatch.current = [];
          },
          action: {
            label: "Undo",
            onPress: () => {
              for (const entry of done) update(entry, false);
            },
          },
        },
      );
    });

  const sections: FilterSection[] = [
    {
      kind: "single",
      key: "shows",
      label: "Shows",
      options: [
        { value: "all", label: "All shows" },
        { value: "anime", label: "Anime" },
        { value: "other", label: "Other TV" },
      ],
      value: filters.shows,
      defaultValue: "all",
      onChange: (value) => patch({ shows: value as Filters["shows"] }),
    },
    ...(tab === "favorites"
      ? [
          {
            kind: "rating" as const,
            key: "rating",
            label: "Rating",
            value: filters.minimumRating,
            onChange: (minimumRating: number) => patch({ minimumRating }),
          },
          ...(favoriteTags.length
            ? [
                {
                  kind: "single" as const,
                  key: "tag",
                  label: "Tag",
                  options: [
                    { value: "all", label: "All tags" },
                    ...favoriteTags.map((tag) => ({
                      value: tag.toLocaleLowerCase(),
                      label: tag,
                    })),
                  ],
                  value: filters.tag,
                  defaultValue: "all",
                  onChange: (tag: string) => patch({ tag }),
                },
              ]
            : []),
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        tab
        title="Episodes"
        center={
          <SearchField
            aria-label={`Search ${tab} episodes`}
            placeholder={
              tab === "watching" ? "Search next episodes" : "Search favorites"
            }
            value={filters.search}
            onValueChange={(search) => patch({ search })}
            containerClassName="w-full md:max-w-search"
          />
        }
        actions={
          <FilterPanel
            key={tab}
            title="Filter episodes"
            label="Filter episodes"
            sections={sections}
            className="-mr-2.5"
          />
        }
      />
      {/* Rows of episodes: reading width, so the tick sits near its episode and the tabs end with them. */}
      <Page width="reading">
        <UnderlineTabs
          tabs={TABS}
          value={tab}
          onChange={setTab}
          label="Episodes"
          idPrefix="episodes"
        />
        <TabPanel
          key={tab}
          idPrefix="episodes"
          value={tab}
          tabs={TABS}
          onChange={setTab}
          className="pt-4"
        >
          {overview === undefined ? (
            <EpisodeSkeletonRows count={6} />
          ) : list.length ? (
            <div className="grid">
              {list.map((episode) => {
                const key = keyOf(episode);
                return (
                  <EpisodeRow
                    key={key}
                    to={{
                      itemId: String(episode.itemId),
                      season: episode.season,
                      episode: episode.episode,
                    }}
                    episode={episode.episode}
                    name={displayEpisodeName(episode.name)}
                    imageUrl={episode.imageUrl}
                    overview={episode.overview}
                    showName={`${episode.title} season ${episode.season}`}
                    kicker={
                      <>
                        <span className="font-semibold text-fg-secondary">
                          {episode.title}
                        </span>
                        {` · S${episode.season} E${episode.episode}`}
                      </>
                    }
                    trailing={
                      tab === "watching" ? (
                        <EpisodeCheck
                          watched={false}
                          label={`Mark ${episode.title} season ${episode.season} episode ${episode.episode} watched`}
                          disabled={pending.has(key)}
                          onToggle={() => markWatched(episode)}
                        />
                      ) : episode.rating !== undefined ? (
                        <span
                          aria-label={`Rated ${episode.rating} out of 5`}
                          className="shrink-0 px-2 text-label tabular-nums text-fg"
                        >
                          <span aria-hidden="true" className="text-fg-muted">
                            ★
                          </span>{" "}
                          {episode.rating.toFixed(1)}
                        </span>
                      ) : null
                    }
                  />
                );
              })}
            </div>
          ) : narrowed ? (
            <EmptyState
              fill
              title="No matches"
              detail="Try a different search or filter."
            />
          ) : tab === "watching" ? (
            <EmptyState
              fill
              title="You’re all caught up"
              detail="New episodes of the shows you’re watching appear here."
            />
          ) : (
            <EmptyState
              fill
              title="No favorite episodes yet"
              detail="Rate the episodes you watch and your best appear here."
            />
          )}
        </TabPanel>
      </Page>
      {ticked && (
        <TickedEpisodeDialog
          key={keyOf(ticked.episode)}
          open={ticked.open}
          itemId={ticked.episode.itemId}
          episode={ticked.episode}
          seasonName={ticked.episode.seasonName}
          showTitle={ticked.episode.title}
          onClose={() =>
            setTicked((current) => current && { ...current, open: false })
          }
        />
      )}
    </>
  );
}

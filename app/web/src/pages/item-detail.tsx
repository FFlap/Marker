import { useEffect, useMemo, useRef, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { useParams } from "@tanstack/react-router";
import {
  CheckCheck,
  ChevronDown,
  EyeOff,
  Pencil,
  RefreshCw,
} from "lucide-react";
import { api } from "@marker/shared/api";
import type { Id } from "@marker/shared/dataModel";
import { castForDisplay } from "@marker/shared/castPresentation";
import { saveLibrary, touchMetadata } from "@marker/shared/clientEffects";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EntryDialog } from "@/components/entry-dialog";
import { EpisodeEntryDialog } from "@/components/episode-dialog";
import { ExpandableOverview } from "@/components/expandable-overview";
import { Page, PageHeader } from "@/components/page";
import {
  CastSection,
  DetailSection,
  DetailSkeleton,
  EntrySummary,
  EpisodeCheck,
  EpisodeRow,
  EpisodeSkeletonRows,
} from "@/components/title-parts";
import { Button, PhoneActionBar, TextAction } from "@/components/ui/button";
import { EmptyState, PosterImage, TagList } from "@/components/ui/content";
import {
  Menu,
  MenuCheckItem,
  MenuContent,
  MenuTrigger,
} from "@/components/ui/menu";
import { useToast } from "@/components/ui/toast";
import {
  episodeTagSuggestions,
  useEpisodeEditor,
  type EpisodeFacts,
} from "@/hooks/use-episode-editor";
import { localDateKey, useLocalToday } from "@/hooks/use-local-today";
import { useOperation } from "@/hooks/use-operation";
import { useSeasonGuide } from "@/hooks/use-season-guide";
import { titleRuntime } from "@/lib/catalog";
import { isAlsoWatching } from "@/lib/library-filters";
import { libraryStatusLabels } from "@/lib/library-status";
import { displayEpisodeName, displayGenres } from "@/lib/text";
import { cn } from "@/lib/utils";
import { useMediaQuery } from "@/hooks/use-media-query";

/** A library title: what it is, your entry, its cast and (for shows) every episode. */
export function ItemDetailPage() {
  const wide = useMediaQuery("(min-width: 1024px)");
  const phone = useMediaQuery("(max-width: 639px)");
  const runOperation = useOperation();
  const toast = useToast();
  const { itemId } = useParams({ from: "/app/item/$itemId" });
  const id = itemId as Id<"items">;
  const touchItemView = useMutation(api.resolvedMetadata.touch.touchItemView);
  const setSeasonWatched = useAction(
    api.library.seasonWatched.setSeasonWatched,
  );
  const settings = useQuery(api.settings.getSettings, {});
  const itemView = useQuery(api.resolvedMetadata.reads.getItemView, {
    itemId: id,
  });
  const item = itemView?.item;
  const title = itemView?.title;
  const [touchError, setTouchError] = useState(false);
  const refreshGeneration = useRef(0);
  const guide = useSeasonGuide({
    mediaType: item?.mediaType,
    tmdbId: item?.tmdbId,
    title,
    refreshError: touchError,
  });
  const { seasons, season, setSeason, episodes, summary: seasonRow } = guide;
  const savedEpisodes = useQuery(
    api.library.episodes.listEpisodes,
    item?.mediaType === "tv"
      ? {
          itemId: item._id,
          season,
          pageCount: Math.max(1, guide.loadedPageCount),
        }
      : "skip",
  );
  const episodeProgress = useQuery(
    api.library.episodes.listEpisodeProgress,
    item?.mediaType === "tv" ? { itemId: item._id } : "skip",
  );
  const today = useLocalToday();
  const seasonUpcoming = useQuery(
    api.library.episodes.getSeasonUpcoming,
    item?.mediaType === "tv" ? { itemId: item._id, season, today } : "skip",
  );
  const titleRequestState = useQuery(
    api.resolvedMetadata.reads.getTitleRequestState,
    item?.tmdbId !== undefined
      ? { mediaType: item.mediaType, tmdbId: item.tmdbId }
      : "skip",
  );
  const savedByEpisode = useMemo(
    () => new Map((savedEpisodes ?? []).map((entry) => [entry.episode, entry])),
    [savedEpisodes],
  );
  const editor = useEpisodeEditor(id);
  const [ticked, setTicked] = useState<{
    episode: EpisodeFacts;
    open: boolean;
  }>();
  const seasonPicks = useRef(0);
  const [entryOpen, setEntryOpen] = useState(false);
  const [unwatchOpen, setUnwatchOpen] = useState(false);
  const [seasonPending, setSeasonPending] = useState(false);
  const touchItemId = item?._id;
  const touchMediaType = item?.mediaType;

  const refresh = (force = false) => {
    if (!touchItemId || !touchMediaType) return;
    const generation = ++refreshGeneration.current;
    setTouchError(false);
    void runOperation(
      touchMetadata(() =>
        touchItemView({
          itemId: touchItemId,
          ...(touchMediaType === "tv" && { season }),
          ...(force && { force: true }),
        }),
      ),
      {
        failure: () => {
          if (generation === refreshGeneration.current) setTouchError(true);
        },
      },
    );
  };

  useEffect(() => {
    refresh();
    return () => {
      refreshGeneration.current += 1;
    };
    // `refresh` reads only these values.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [
    itemId,
    season,
    touchItemId,
    touchItemView,
    touchMediaType,
    runOperation,
  ]);

  if (itemView === undefined)
    return (
      <>
        <PageHeader title="Details" titleHidden back="always" />
        <Page>
          <DetailSkeleton />
        </Page>
      </>
    );
  if (!item)
    return (
      <>
        <PageHeader title="Details" back="always" />
        <Page>
          <EmptyState
            title="Title not found"
            detail="It may have been removed from your library."
            className="py-24"
          />
        </Page>
      </>
    );

  const meta = {
    title: title?.title ?? item.title,
    posterPath: title?.posterPath ?? item.posterPath,
    overview: (title?.overview ?? item.overview)?.trim(),
    releaseDate: title?.releaseDate ?? title?.firstAirDate ?? item.releaseDate,
    genres: title?.genres ?? item.genres ?? [],
    cast: title?.cast ?? [],
  };
  const visibleCast = castForDisplay(meta.cast, meta.genres);
  const runtime = titleRuntime(title, item.runtime);
  const titleFailed =
    !title &&
    (touchError ||
      titleRequestState?.state === "failed" ||
      titleRequestState?.state === "notFound");
  const castLoading =
    (!title || titleRequestState?.state === "inFlight") &&
    titleRequestState?.state !== "failed" &&
    !touchError;

  const watchedSeasonCount =
    episodeProgress?.find((entry) => entry.season === season)
      ?.currentWatchedCount ?? 0;
  const totalCount = seasonRow?.totalCount ?? 0;
  const seasonFullyWatched = totalCount > 0 && watchedSeasonCount >= totalCount;
  // A season with episodes still to air: marking it covers the aired ones. Once those are all
  // watched it counts as done (offering "unwatched"); with none aired there is nothing to mark.
  const upcomingCount = seasonUpcoming?.upcoming ?? 0;
  const airedCount = totalCount - upcomingCount;
  const seasonOngoing = upcomingCount > 0;
  const seasonNothingAired = seasonOngoing && airedCount <= 0;
  const seasonDone =
    seasonFullyWatched ||
    (seasonOngoing &&
      airedCount > 0 &&
      watchedSeasonCount - (seasonUpcoming?.watchedUpcoming ?? 0) >=
        airedCount);
  const seasonNameFor = (number: number) =>
    seasons.find((entry) => entry.season === number)?.name ??
    (number === 0 ? "Specials" : `Season ${number}`);
  const progressReady =
    Boolean(seasonRow) &&
    episodeProgress !== undefined &&
    seasonUpcoming !== undefined;

  const applySeasonWatched = (watched: boolean) => {
    if (!seasonRow) return;
    setSeasonPending(true);
    void runOperation.write(
      saveLibrary(() =>
        setSeasonWatched({
          activityDate: localDateKey(),
          itemId: item._id,
          season,
          watched,
          orderEpoch: seasonRow.orderEpoch,
          metadataProvider: seasonRow.metadataProvider,
        }),
      ),
      {
        settled: () => {
          setSeasonPending(false);
          setUnwatchOpen(false);
        },
        failure: () => toast.show("Couldn’t update this season"),
        success: () =>
          toast.show(
            !watched
              ? "Season marked unwatched"
              : seasonOngoing
                ? "Aired episodes marked watched"
                : "Season marked watched",
          ),
      },
    );
  };

  const toggleEpisode = (episode: EpisodeFacts) => {
    if (savedEpisodes === undefined) return;
    const saved = savedByEpisode.get(episode.episode);
    const pick = seasonPicks.current;
    void editor.toggle(
      episode,
      saved,
      seasonNameFor(episode.season),
      // Ticking it watched opens its entry to rate or tag it, unless that's switched off.
      !saved?.watched && settings?.rateOnWatch !== false
        ? () => {
            if (seasonPicks.current !== pick) return;
            setTicked((current) =>
              current?.open ? current : { episode, open: true },
            );
          }
        : undefined,
    );
  };

  const alsoWatching = isAlsoWatching(
    item,
    settings?.airingInWatching !== false,
    today,
  );
  const year = meta.releaseDate?.slice(0, 4);
  const facts = [
    year,
    item.mediaType === "movie" ? "Movie" : "TV show",
    item.mediaType === "movie" && runtime ? `${runtime} min` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");

  const entry = (
    <DetailSection
      title="Your entry"
      action={
        phone ? undefined : (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setEntryOpen(true)}
            aria-label="Edit entry"
          >
            <Pencil strokeWidth={2} />
            Edit
          </Button>
        )
      }
    >
      <EntrySummary
        layout={wide ? "narrow" : "columns"}
        status={libraryStatusLabels[item.status]}
        statusNote={alsoWatching ? "Also in Watching" : undefined}
        rating={item.rating}
        timesWatched={item.timesWatched}
        tags={item.tags}
      />
    </DetailSection>
  );

  return (
    <>
      <PageHeader title={meta.title} revealAfter={200} back="always" />
      <Page className="pt-2">
        <div className="grid gap-10 lg:grid-cols-[theme(spacing.detail-aside)_minmax(0,1fr)] lg:gap-14">
          {wide && (
            <aside>
              <div className="sticky top-[calc(theme(spacing.header-md)+8px)] grid gap-8">
                <PosterImage
                  path={meta.posterPath}
                  title={meta.title}
                  rounded="md"
                  eager
                  className="shadow-lg"
                />
                {entry}
              </div>
            </aside>
          )}
          <div className="grid min-w-0 content-start gap-10">
            <header className="flex items-start gap-5 sm:gap-7">
              <PosterImage
                path={meta.posterPath}
                title={meta.title}
                rounded="sm"
                eager
                className="w-[118px] shrink-0 sm:w-[150px] lg:hidden"
              />
              <div className="grid min-w-0 gap-3">
                <h1 className="text-screen-title text-fg sm:text-detail-title">
                  {meta.title}
                </h1>
                {facts && <p className="text-body text-fg-muted">{facts}</p>}
                {meta.genres.length > 0 && (
                  <TagList tags={displayGenres(meta.genres)} className="mt-1" />
                )}
              </div>
            </header>

            {(meta.overview || titleFailed) && (
              <div className="-mt-2 grid gap-3">
                {meta.overview && (
                  <ExpandableOverview
                    key={meta.overview}
                    text={meta.overview}
                  />
                )}
                {titleFailed && (
                  <div className="flex items-center justify-between gap-4 rounded-md bg-surface px-4 py-3">
                    <p className="text-meta text-fg-secondary">
                      Title details couldn’t be loaded.
                    </p>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => refresh(true)}
                    >
                      <RefreshCw strokeWidth={2} /> Retry
                    </Button>
                  </div>
                )}
              </div>
            )}

            {!wide && entry}

            <CastSection members={visibleCast} loading={castLoading} />

            {item.mediaType === "tv" && (
              <DetailSection title="Episodes">
                {!title && !guide.loading ? (
                  <p className="text-body text-fg-muted">
                    Episode guide unavailable
                  </p>
                ) : seasons.length || guide.loading ? (
                  <>
                    {/* Like the app: the season picker and its action, then the season's progress. */}
                    <div className="grid gap-4">
                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                        {seasons.length > 0 && (
                          <Menu modal={false}>
                            <MenuTrigger asChild>
                              <Button
                                variant="outline"
                                size="sm"
                                className="max-w-full"
                                aria-label={`Season, ${seasonNameFor(season)}`}
                              >
                                <span className="truncate">
                                  {seasonNameFor(season)}
                                </span>
                                <ChevronDown strokeWidth={2} />
                              </Button>
                            </MenuTrigger>
                            <MenuContent
                              align="start"
                              className="max-h-[min(420px,60vh)] overflow-y-auto"
                            >
                              {seasons.map((option) => (
                                <MenuCheckItem
                                  key={option.season}
                                  checked={option.season === season}
                                  onSelect={() => {
                                    seasonPicks.current += 1;
                                    setTicked(undefined);
                                    setSeason(option.season);
                                  }}
                                >
                                  {option.name || `Season ${option.season}`}
                                </MenuCheckItem>
                              ))}
                            </MenuContent>
                          </Menu>
                        )}
                        {seasonNothingAired ? (
                          <span className="text-meta text-fg-muted">
                            No episodes aired yet
                          </span>
                        ) : (
                          <TextAction
                            disabled={
                              seasonPending ||
                              !progressReady ||
                              !episodes.length
                            }
                            onClick={() =>
                              seasonDone
                                ? setUnwatchOpen(true)
                                : applySeasonWatched(true)
                            }
                          >
                            {seasonDone ? (
                              <EyeOff strokeWidth={2.2} />
                            ) : (
                              <CheckCheck strokeWidth={2.2} />
                            )}
                            {seasonPending
                              ? "Saving…"
                              : seasonDone
                                ? "Mark season unwatched"
                                : "Mark season watched"}
                          </TextAction>
                        )}
                      </div>
                      <div
                        className={cn(
                          "flex items-center gap-3 transition-opacity duration-fast",
                          !progressReady && "opacity-0",
                        )}
                      >
                        {/* A native bar for assistive tech; the drawn one animates as episodes are ticked. */}
                        <progress
                          className="sr-only"
                          aria-label="Episodes watched this season"
                          max={Math.max(totalCount, 1)}
                          value={watchedSeasonCount}
                        />
                        <span
                          aria-hidden="true"
                          className="h-1.5 flex-1 overflow-hidden rounded-full bg-elevated"
                        >
                          <span
                            className="block h-full rounded-full bg-fg transition-[width] duration-slow ease-out"
                            style={{
                              width: totalCount
                                ? `${(watchedSeasonCount / totalCount) * 100}%`
                                : 0,
                            }}
                          />
                        </span>
                        <span className="shrink-0 text-meta tabular-nums text-fg-muted">
                          {totalCount > 0
                            ? `${watchedSeasonCount} of ${totalCount} watched`
                            : "No episodes"}
                        </span>
                      </div>
                    </div>
                    {guide.failed ? (
                      <div className="flex items-center justify-between gap-4 rounded-md bg-surface px-4 py-3">
                        <p className="text-meta text-fg-secondary">
                          Episodes couldn’t be loaded.
                        </p>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => refresh(true)}
                        >
                          <RefreshCw strokeWidth={2} /> Retry
                        </Button>
                      </div>
                    ) : guide.loading || !seasonRow ? (
                      <EpisodeSkeletonRows />
                    ) : episodes.length ? (
                      <div className="grid">
                        {episodes.map((episode) => {
                          const saved = savedByEpisode.get(episode.episode);
                          const name = episode.name
                            ? displayEpisodeName(episode.name)
                            : `Episode ${episode.episode}`;
                          return (
                            <EpisodeRow
                              key={`${episode.season}:${episode.episode}`}
                              to={{
                                itemId: String(item._id),
                                season: episode.season,
                                episode: episode.episode,
                              }}
                              episode={episode.episode}
                              name={name}
                              runtime={episode.runtime}
                              imageUrl={episode.imageUrl}
                              overview={episode.overview}
                              timesWatched={
                                saved?.watched
                                  ? (saved.timesWatched ?? 1)
                                  : undefined
                              }
                              trailing={
                                <EpisodeCheck
                                  watched={Boolean(saved?.watched)}
                                  label={`Mark episode ${episode.episode} ${saved?.watched ? "unwatched" : "watched"}`}
                                  disabled={editor.isPending(
                                    episode.season,
                                    episode.episode,
                                  )}
                                  loading={savedEpisodes === undefined}
                                  onToggle={() => toggleEpisode(episode)}
                                />
                              }
                            />
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-body text-fg-muted">
                        No episodes available
                      </p>
                    )}
                    {guide.canLoadMore && (
                      <Button
                        variant="outline"
                        size="md"
                        className="justify-self-center"
                        onClick={guide.loadMore}
                      >
                        Load more episodes
                      </Button>
                    )}
                  </>
                ) : (
                  <p className="text-body text-fg-muted">
                    No episodes available
                  </p>
                )}
                {title?.metadataProvider === "tvdb" && (
                  <p className="text-caption text-fg-faint">
                    Season and episode data by{" "}
                    <a
                      href="https://thetvdb.com"
                      target="_blank"
                      rel="noreferrer"
                      className="underline-offset-2 hover:text-fg-muted hover:underline"
                    >
                      TheTVDB
                    </a>
                    , artwork by TMDB where available
                  </p>
                )}
              </DetailSection>
            )}
          </div>
        </div>
      </Page>
      {phone && (
        <PhoneActionBar>
          <Button
            size="lg"
            className="w-full"
            onClick={() => setEntryOpen(true)}
          >
            <Pencil strokeWidth={2} />
            Edit entry
          </Button>
        </PhoneActionBar>
      )}

      <EntryDialog
        item={item}
        open={entryOpen}
        onOpenChange={setEntryOpen}
        offerAlsoWatching={settings?.airingInWatching === false}
        pageOperation={runOperation}
      />
      <ConfirmDialog
        open={unwatchOpen}
        title="Mark season unwatched?"
        message={`${
          seasonFullyWatched
            ? totalCount === 1
              ? "The episode"
              : `All ${totalCount} episodes`
            : watchedSeasonCount === 1
              ? "The watched episode"
              : `The ${watchedSeasonCount} watched episodes`
        } in ${seasonNameFor(season)} will be marked unwatched.`}
        confirmLabel="Mark unwatched"
        pendingLabel="Updating…"
        destructive
        pending={seasonPending}
        onCancel={() => setUnwatchOpen(false)}
        onConfirm={() => applySeasonWatched(false)}
      />
      {ticked?.episode.season === season && (
        <EpisodeEntryDialog
          key={`${ticked.episode.season}:${ticked.episode.episode}`}
          open={ticked.open}
          onOpenChange={(open) => {
            if (!open)
              setTicked((current) => current && { ...current, open: false });
          }}
          editor={editor}
          episode={ticked.episode}
          saved={savedByEpisode.get(ticked.episode.episode)}
          seasonName={seasonNameFor(ticked.episode.season)}
          tagSuggestions={episodeTagSuggestions(savedEpisodes)}
        />
      )}
    </>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import {
  Navigate,
  useNavigate,
  useParams,
  useSearch,
} from "@tanstack/react-router";
import { ChevronDown, Plus, RefreshCw } from "lucide-react";
import { api } from "@marker/shared/api";
import { castForDisplay } from "@marker/shared/castPresentation";
import { touchMetadata } from "@marker/shared/clientEffects";
import { ExpandableOverview } from "@/components/expandable-overview";
import { Page, PageHeader } from "@/components/page";
import {
  CastSection,
  DetailSection,
  DetailSkeleton,
  EpisodeRow,
  EpisodeSkeletonRows,
} from "@/components/title-parts";
import { AddTitleDialog } from "@/components/title-dialog";
import { Button, PhoneActionBar } from "@/components/ui/button";
import { EmptyState, PosterImage, TagList } from "@/components/ui/content";
import {
  Menu,
  MenuCheckItem,
  MenuContent,
  MenuTrigger,
} from "@/components/ui/menu";
import { useOperation } from "@/hooks/use-operation";
import { useSeasonGuide } from "@/hooks/use-season-guide";
import {
  parseTitlePreview,
  titleRuntime,
  type SearchResult,
} from "@/lib/catalog";
import { displayEpisodeName, displayGenres } from "@/lib/text";
import { useMediaQuery } from "@/hooks/use-media-query";

/** A title that isn't in your library yet: what it is, and adding it. */
export function TitleDetailPage() {
  const wide = useMediaQuery("(min-width: 1024px)");
  const phone = useMediaQuery("(max-width: 639px)");
  const runOperation = useOperation();
  const navigate = useNavigate();
  const { mediaType: rawMediaType, tmdbId: rawTmdbId } = useParams({
    from: "/app/title/$mediaType/$tmdbId",
  });
  const { preview: rawPreview } = useSearch({
    from: "/app/title/$mediaType/$tmdbId",
  });
  const mediaType: "movie" | "tv" | undefined =
    rawMediaType === "movie" || rawMediaType === "tv"
      ? rawMediaType
      : undefined;
  const tmdbId = Number(rawTmdbId);
  const valid = Boolean(mediaType && Number.isInteger(tmdbId) && tmdbId > 0);
  const preview = useMemo(() => {
    const parsed = parseTitlePreview(rawPreview);
    return parsed?.id === tmdbId && parsed.mediaType === mediaType
      ? parsed
      : undefined;
  }, [mediaType, rawPreview, tmdbId]);
  const args = mediaType && valid ? { mediaType, tmdbId } : "skip";
  const existing = useQuery(api.library.items.getOwnedItemByTmdb, args);
  const titleView = useQuery(api.resolvedMetadata.reads.getTitleView, args);
  const titleRequestState = useQuery(
    api.resolvedMetadata.reads.getTitleRequestState,
    args,
  );
  const touchTitle = useMutation(api.resolvedMetadata.touch.touchTitle);
  const detail = titleView?.title;
  const meta = detail ?? preview;
  const [touchError, setTouchError] = useState(false);
  const refreshGeneration = useRef(0);
  const [addOpen, setAddOpen] = useState(false);
  const guide = useSeasonGuide({
    mediaType,
    tmdbId: valid ? tmdbId : undefined,
    title: detail,
    refreshError: touchError,
  });
  const { seasons, season, setSeason, episodes } = guide;

  const refresh = (force = false) => {
    if (!mediaType || !valid) return;
    const generation = ++refreshGeneration.current;
    setTouchError(false);
    void runOperation(
      touchMetadata(() =>
        touchTitle({
          mediaType,
          tmdbId,
          ...(preview?.title && { title: preview.title }),
          ...(mediaType === "tv" && { season }),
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
    mediaType,
    preview?.title,
    season,
    tmdbId,
    touchTitle,
    valid,
    runOperation,
  ]);

  if (existing)
    return (
      <Navigate
        to="/item/$itemId"
        params={{ itemId: String(existing._id) }}
        replace
      />
    );
  if (!valid)
    return (
      <>
        <PageHeader title="Details" back="always" backFallback="/explore" />
        <Page>
          <EmptyState
            title="Title not found"
            detail="This title link is invalid."
            fill
          />
        </Page>
      </>
    );

  const titleFailed =
    !detail &&
    (touchError ||
      titleRequestState?.state === "failed" ||
      titleRequestState?.state === "notFound");
  if (!meta)
    return (
      <>
        <PageHeader
          title="Details"
          titleHidden
          back="always"
          backFallback="/explore"
        />
        <Page>
          {titleFailed ? (
            <EmptyState
              title="Title details couldn’t be loaded"
              action={
                <Button variant="outline" onClick={() => refresh(true)}>
                  <RefreshCw strokeWidth={2} /> Retry
                </Button>
              }
              className="py-24"
            />
          ) : (
            <DetailSkeleton />
          )}
        </Page>
      </>
    );

  const releaseDate =
    detail?.releaseDate ?? detail?.firstAirDate ?? preview?.releaseDate;
  const runtime = titleRuntime(detail, preview?.runtime);
  const genres = detail?.genres ?? preview?.genres ?? [];
  const visibleCast = castForDisplay(detail?.cast ?? [], genres);
  const castLoading = !detail && !titleFailed;
  const overview = meta.overview?.trim();
  const selection: SearchResult = {
    id: tmdbId,
    mediaType: mediaType!,
    title: meta.title,
    posterPath: meta.posterPath,
    overview: meta.overview,
    releaseDate: meta.releaseDate ?? detail?.firstAirDate,
    runtime,
    genres,
  };
  const facts = [
    releaseDate?.slice(0, 4),
    mediaType === "movie" ? "Movie" : "TV show",
    mediaType === "movie" && runtime ? `${runtime} min` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");
  const seasonName = (number: number) =>
    seasons.find((entry) => entry.season === number)?.name ||
    (number === 0 ? "Specials" : `Season ${number}`);
  const addButton = (
    <Button size="lg" className="w-full" onClick={() => setAddOpen(true)}>
      <Plus strokeWidth={2.2} />
      Add to library
    </Button>
  );

  return (
    <>
      <PageHeader
        title={meta.title}
        revealAfter={200}
        back="always"
        backFallback="/explore"
      />
      <Page className="pt-2">
        <div className="grid gap-10 lg:grid-cols-[theme(spacing.detail-aside)_minmax(0,1fr)] lg:gap-14">
          {wide && (
            <aside>
              <div className="sticky top-[calc(theme(spacing.header-md)+8px)] grid gap-6">
                <PosterImage
                  path={meta.posterPath}
                  title={meta.title}
                  rounded="md"
                  eager
                  className="shadow-lg"
                />
                {addButton}
              </div>
            </aside>
          )}
          <div className="grid min-w-0 content-start gap-10">
            <header className="grid gap-6">
              <div className="flex items-start gap-5 sm:gap-7">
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
                  {genres.length > 0 && (
                    <TagList tags={displayGenres(genres)} className="mt-1" />
                  )}
                </div>
              </div>
              {!wide && !phone && (
                <div className="max-w-[320px]">{addButton}</div>
              )}
            </header>
            {(overview || titleFailed) && (
              <div className="-mt-2 grid gap-3">
                {overview && (
                  <ExpandableOverview key={overview} text={overview} />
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
            <CastSection members={visibleCast} loading={castLoading} />
            {mediaType === "tv" && (
              <DetailSection title="Episodes">
                {seasons.length > 0 && (
                  <Menu modal={false}>
                    <MenuTrigger asChild>
                      <Button
                        variant="outline"
                        size="sm"
                        className="max-w-full justify-self-start"
                        aria-label={`Season, ${seasonName(season)}`}
                      >
                        <span className="truncate">{seasonName(season)}</span>
                        <ChevronDown strokeWidth={2} />
                      </Button>
                    </MenuTrigger>
                    <MenuContent
                      align="start"
                      className="max-h-[min(420px,60vh)] overflow-y-auto"
                    >
                      {seasons.map((entry) => (
                        <MenuCheckItem
                          key={entry.season}
                          checked={entry.season === season}
                          onSelect={() => setSeason(entry.season)}
                        >
                          {entry.name || `Season ${entry.season}`}
                        </MenuCheckItem>
                      ))}
                    </MenuContent>
                  </Menu>
                )}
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
                ) : guide.loading || !detail ? (
                  <EpisodeSkeletonRows count={3} />
                ) : episodes.length ? (
                  <div className="grid">
                    {episodes.map((episode) => (
                      <EpisodeRow
                        key={`${episode.season}:${episode.episode}`}
                        episode={episode.episode}
                        name={
                          episode.name
                            ? displayEpisodeName(episode.name)
                            : `Episode ${episode.episode}`
                        }
                        runtime={episode.runtime}
                        imageUrl={episode.imageUrl}
                        overview={episode.overview}
                      />
                    ))}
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
              </DetailSection>
            )}
          </div>
        </div>
      </Page>
      {phone && <PhoneActionBar>{addButton}</PhoneActionBar>}
      <AddTitleDialog
        initialSelection={selection}
        open={addOpen}
        onOpenChange={setAddOpen}
        onAdded={(itemId) =>
          void navigate({
            to: "/item/$itemId",
            params: { itemId },
            replace: true,
          })
        }
      />
    </>
  );
}

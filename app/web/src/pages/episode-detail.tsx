import { useCallback, useEffect, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { Link, useParams } from "@tanstack/react-router";
import { Pencil, Plus } from "lucide-react";
import { api } from "@marker/shared/api";
import type { Id } from "@marker/shared/dataModel";
import { castForDisplay } from "@marker/shared/castPresentation";
import { touchMetadata } from "@marker/shared/clientEffects";
import { formatActivityDate } from "@marker/shared/watchActivityStats";
import { EpisodeEntryDialog } from "@/components/episode-dialog";
import { ExpandableOverview } from "@/components/expandable-overview";
import { Page, PageHeader } from "@/components/page";
import {
  CastSection,
  DetailSection,
  DetailSkeleton,
  EntrySummary,
  EpisodeStill,
} from "@/components/title-parts";
import { Button, PhoneActionBar } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/content";
import {
  episodeTagSuggestions,
  useEpisodeEditor,
  type EpisodeEditor,
  type SavedEpisode,
} from "@/hooks/use-episode-editor";
import { useLocalToday } from "@/hooks/use-local-today";
import { useOperation } from "@/hooks/use-operation";
import { displayEpisodeName } from "@/lib/text";
import { useMediaQuery } from "@/hooks/use-media-query";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;

type CastMember = {
  name: string;
  character: string;
  profilePath?: string;
  characterImageUrl?: string;
};

export function EpisodeDetailPage() {
  const params = useParams({
    from: "/app/item/$itemId/episode/$season/$episode",
  });
  return (
    <EpisodeDetail
      key={`${params.itemId}:${params.season}:${params.episode}`}
      itemId={params.itemId as Id<"items">}
      season={Number(params.season)}
      episode={Number(params.episode)}
    />
  );
}

/** One episode of a library show: what it is, your entry for it, and who is in it. */
function EpisodeDetail({
  itemId,
  season,
  episode: number,
}: {
  itemId: Id<"items">;
  season: number;
  episode: number;
}) {
  const wide = useMediaQuery("(min-width: 1024px)");
  const phone = useMediaQuery("(max-width: 639px)");
  const today = useLocalToday();
  const runOperation = useOperation();
  const view = useQuery(api.resolvedMetadata.reads.getEpisodeView, {
    itemId,
    season,
    episode: number,
  });
  const show = useQuery(api.resolvedMetadata.reads.getItemView, { itemId });
  const savedEpisodes = useQuery(
    api.library.episodes.listEpisodes,
    view ? { itemId, season, pageCount: view.chunkIndex + 1 } : "skip",
  );
  const seasonRequest = useQuery(
    api.resolvedMetadata.reads.getSeasonRequestState,
    show ? { tmdbId: show.item.tmdbId, season } : "skip",
  );
  // Opened from anywhere, its season may not be stored yet: ask for it as the show's page
  // would, and the episode appears once it loads.
  const touchItem = useMutation(api.resolvedMetadata.touch.touchItemView);
  const [touched, setTouched] = useState(false);
  const [touchFailed, setTouchFailed] = useState(false);
  const touch = useCallback(
    (force: boolean) =>
      runOperation(
        touchMetadata(() =>
          touchItem({ itemId, season, ...(force && { force: true }) }),
        ),
        {
          success: () => setTouchFailed(false),
          failure: () => setTouchFailed(true),
          settled: () => setTouched(true),
        },
      ),
    [itemId, runOperation, season, touchItem],
  );
  useEffect(() => {
    void touch(false);
  }, [touch]);
  const castFor = view
    ? [
        view.metadataProvider,
        view.episode.providerEpisodeId,
        view.episode.airDate,
      ].join(":")
    : undefined;
  const loadCast = useAction(api.episodeCast.getEpisodeCast);
  const [loadedCast, setLoadedCast] = useState<{
    key: string;
    members: CastMember[];
  }>();
  useEffect(() => {
    if (castFor === undefined) return undefined;
    let current = true;
    loadCast({ itemId, season, episode: number }).then(
      (members) => current && setLoadedCast({ key: castFor, members }),
      () => current && setLoadedCast({ key: castFor, members: [] }),
    );
    return () => {
      current = false;
    };
  }, [castFor, number, itemId, loadCast, season]);
  const cast =
    castFor !== undefined && loadedCast?.key === castFor
      ? loadedCast.members
      : undefined;
  // A rated episode stays in Favorites after a catalog refresh drops it. Its saved card
  // still opens here, so it can be edited or unwatched as before. The page keeps the card
  // once found, as clearing the rating or unwatching takes it out of Favorites.
  const hub = useQuery(
    api.episodeHub.overview,
    view === null && show ? { today } : "skip",
  );
  const savedCard = hub?.favorites.find(
    (entry) =>
      entry.itemId === itemId &&
      entry.season === season &&
      entry.episode === number,
  );
  const [kept, setKept] = useState<{
    card: NonNullable<typeof savedCard>;
    saved: SavedEpisode;
  }>();
  if (savedCard && kept?.card !== savedCard)
    setKept({
      card: savedCard,
      saved: { watched: true, rating: savedCard.rating, tags: savedCard.tags },
    });
  const fallback = view ? undefined : kept;
  const remember = (change: Partial<SavedEpisode>) =>
    setKept(
      (current) =>
        current && { ...current, saved: { ...current.saved, ...change } },
    );
  const catalogEditor = useEpisodeEditor(itemId);
  // Without the catalog row nothing reloads the saved state, so the page records its own edits.
  const editor: EpisodeEditor = view
    ? catalogEditor
    : {
        ...catalogEditor,
        patch: (patchSeason, patchEpisode, field, value, onSaved) =>
          catalogEditor.patch(patchSeason, patchEpisode, field, value, () => {
            remember({ [field]: value });
            onSaved?.();
          }),
        toggle: (facts, current, name, onSaved) =>
          catalogEditor.toggle(facts, current, name, () => {
            remember({ watched: !current?.watched });
            onSaved?.();
          }),
      };
  const [editing, setEditing] = useState(false);
  const saved = view
    ? savedEpisodes?.find(
        (entry) => entry.season === season && entry.episode === number,
      )
    : fallback?.saved;
  const seasonPending =
    !touched ||
    seasonRequest === undefined ||
    seasonRequest?.state === "inFlight";

  if (
    view === undefined ||
    show === undefined ||
    (!view && show && !kept && (seasonPending || hub === undefined))
  )
    return (
      <>
        <PageHeader title="Episode" titleHidden back="always" />
        <Page>
          <DetailSkeleton landscape />
        </Page>
      </>
    );
  // The season couldn't be fetched (as opposed to the provider having no such season):
  // offer another try rather than claiming the episode doesn't exist.
  const loadFailed =
    touchFailed ||
    (seasonRequest?.state === "failed" &&
      seasonRequest.errorCode !== "season_not_found");
  if (!view && !fallback && show && loadFailed)
    return (
      <>
        <PageHeader title="Episode" back="always" />
        <Page>
          <EmptyState
            title="Couldn’t load this episode"
            fill
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setTouched(false);
                  setTouchFailed(false);
                  void touch(true);
                }}
              >
                Try again
              </Button>
            }
          />
        </Page>
      </>
    );
  const ep = view?.episode ?? fallback?.card;
  if (!ep || !show)
    return (
      <>
        <PageHeader title="Episode" back="always" />
        <Page>
          <EmptyState title="Episode not found" fill />
        </Page>
      </>
    );

  const name = ep.name ? displayEpisodeName(ep.name) : `Episode ${ep.episode}`;
  const watched = Boolean(saved?.watched);
  const draft = editor.draftFor(season, number, saved);
  const pending = editor.isPending(season, number);
  const genres = show.title?.genres ?? show.item.genres ?? [];
  const seasonName =
    show.title?.seasons.find((entry) => entry.season === season)?.name ??
    (season === 0 ? "Specials" : `Season ${season}`);
  const aired =
    ep.airDate &&
    `${ISO_DATE.test(ep.airDate) && ep.airDate > today ? "Airs" : "Aired"} ${
      ISO_DATE.test(ep.airDate) ? formatActivityDate(ep.airDate) : ep.airDate
    }`;
  const overview = ep.overview?.trim();
  const ready = !view || savedEpisodes !== undefined;
  const episodeFacts = {
    season,
    episode: number,
    name: ep.name,
    overview: ep.overview,
    runtime: ep.runtime,
    imageUrl: ep.imageUrl,
    airDate: ep.airDate,
  };

  const openEntry = () => {
    // Adding an entry marks the episode watched; once saved it opens for a rating.
    if (watched) setEditing(true);
    else
      void editor.toggle(episodeFacts, saved, seasonName, () =>
        setEditing(true),
      );
  };
  const entryIcon = watched ? (
    <Pencil strokeWidth={2} />
  ) : (
    <Plus strokeWidth={2.2} />
  );
  const entry = (
    <DetailSection
      title="Your entry"
      action={
        phone ? undefined : (
          <Button
            variant="outline"
            size="sm"
            disabled={!ready || pending}
            onClick={openEntry}
          >
            {entryIcon}
            {pending ? "Saving…" : watched ? "Edit" : "Add entry"}
          </Button>
        )
      }
    >
      <EntrySummary
        layout={wide ? "narrow" : "columns"}
        className={ready ? "animate-fade-in" : "opacity-0"}
        status={watched ? "Watched" : undefined}
        rating={draft.rating}
        timesWatched={!view ? undefined : watched ? draft.timesWatched : 0}
        tags={draft.tags}
        tagLinks={false}
      />
    </DetailSection>
  );

  const still = (
    <EpisodeStill
      url={ep.imageUrl}
      episode={ep.episode}
      size="lg"
      className="w-full"
    />
  );
  const heading = (
    <header className="grid min-w-0 gap-2">
      {/* Body size, as in the app: it outranks the runtime line under the title. Its leading
          is trimmed so the letters, not the line box, meet the top of the still. */}
      <p className="-mt-1 text-body font-semibold text-fg-secondary">
        {seasonName}
        {ep.name ? ` · Episode ${ep.episode}` : ""}
      </p>
      <h1 className="text-screen-title text-fg sm:text-detail-title">{name}</h1>
      {(Boolean(ep.runtime) || aired) && (
        <p className="mt-1 text-body text-fg-muted">
          {[ep.runtime ? `${ep.runtime} min` : undefined, aired]
            .filter(Boolean)
            .join(" · ")}
        </p>
      )}
    </header>
  );

  return (
    <>
      {/* As in the app, the show sits beside the back button and opens its page. */}
      <PageHeader
        heading={false}
        title={
          <Link
            to="/item/$itemId"
            params={{ itemId: String(itemId) }}
            // Full header size on phones, as in the app. Beside the still on wider screens,
            // it steps down so the episode's own title is the one top heading.
            className="rounded-xs underline-offset-4 hover:underline md:text-section-title-lg"
          >
            {show.item.title}
          </Link>
        }
        back="always"
        backFallback="/"
      />
      <Page className="pt-2">
        <div className="grid gap-10 lg:grid-cols-[theme(spacing.detail-aside-wide)_minmax(0,1fr)] lg:gap-14">
          {/* Tablets set the still beside the title, as the show page does with its poster. */}
          {(wide || phone) && (
            <div className="grid content-start gap-8">
              {still}
              {wide && entry}
            </div>
          )}
          <div className="grid min-w-0 content-start gap-10">
            {wide || phone ? (
              heading
            ) : (
              <div className="flex items-start gap-7">
                <div className="w-[45%] max-w-[320px] shrink-0">{still}</div>
                {heading}
              </div>
            )}
            {overview && (
              <ExpandableOverview
                key={overview}
                text={overview}
                className="-mt-4"
              />
            )}
            {!wide && entry}
            {view && (
              <CastSection
                members={castForDisplay(cast ?? [], genres)}
                loading={cast === undefined}
              />
            )}
          </div>
        </div>
      </Page>
      {phone && (
        <PhoneActionBar>
          <Button
            size="lg"
            className="w-full"
            disabled={!ready || pending}
            onClick={openEntry}
          >
            {entryIcon}
            {pending ? "Saving…" : watched ? "Edit entry" : "Add entry"}
          </Button>
        </PhoneActionBar>
      )}
      <EpisodeEntryDialog
        open={editing}
        onOpenChange={setEditing}
        editor={editor}
        episode={episodeFacts}
        saved={saved}
        seasonName={seasonName}
        showTitle={show.item.title}
        tagSuggestions={episodeTagSuggestions(savedEpisodes)}
        countKnown={Boolean(view)}
      />
    </>
  );
}

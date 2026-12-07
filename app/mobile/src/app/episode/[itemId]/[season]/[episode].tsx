import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useAction, useMutation, useQuery } from 'convex/react';
import Pencil from 'lucide-react-native/icons/pencil';
import Plus from 'lucide-react-native/icons/plus';
import { api } from '@marker/shared/api';
import type { Id } from '@marker/shared/dataModel';
import { castForDisplay } from '@marker/shared/castPresentation';
import { touchMetadata } from '@marker/shared/clientEffects';
import { formatActivityDate } from '@marker/shared/watchActivityStats';
import { SecondaryHeader } from '@/components/BackButton';
import { ExpandableOverview } from '@/components/ExpandableOverview';
import { EpisodeDetailSkeleton } from '@/components/PageSkeletons';
import { ScreenErrorBoundary } from '@/components/ScreenErrorBoundary';
import { ScreenView } from '@/components/ScreenLayout';
import { EmptyState } from '@/components/ui/primitives';
import { TagList } from '@/components/ui/TagList';
import { colors } from '@/constants/colors';
import { radius, typeRamp } from '@/constants/theme';
import { CastSection } from '@/features/title/components/CastSection';
import {
  EntryActionBar,
  useEntryActionBarLayout,
} from '@/features/title/components/EntryActionBar';
import {
  EpisodeEntrySheet,
  episodeTagSuggestions,
} from '@/features/title/components/EpisodeEntrySheet';
import { SectionHeader } from '@/features/title/components/SectionHeader';
import { useEpisodeEditor } from '@/features/title/hooks/useEpisodeEditor';
import { libraryItemScreenStyles as s } from '@/features/title/screens/LibraryItemScreen.styles';
import { useLocalToday } from '@/hooks/use-local-today';
import { useOperation } from '@/hooks/use-operation';
import { displayEpisodeName } from '@/lib/text';
import { createAppStyles } from '@/lib/typography';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export default function EpisodeScreen() {
  const params = useLocalSearchParams<{ itemId: string; season: string; episode: string }>();
  const season = Number(params.season);
  const episode = Number(params.episode);
  const key = `${params.itemId}:${params.season}:${params.episode}`;
  return (
    <ScreenErrorBoundary message="Couldn’t load this episode.">
      <EpisodeRoute
        key={key}
        itemId={params.itemId as Id<'items'>}
        season={season}
        episode={episode}
      />
    </ScreenErrorBoundary>
  );
}

type CastMember = {
  name: string;
  character: string;
  profilePath?: string;
  characterImageUrl?: string;
};

/** One episode of a library show: what it is, your entry for it, and who is in it. */
function EpisodeRoute({
  itemId,
  season,
  episode: episodeNumber,
}: {
  itemId: Id<'items'>;
  season: number;
  episode: number;
}) {
  const today = useLocalToday();
  const view = useQuery(api.resolvedMetadata.reads.getEpisodeView, {
    itemId,
    season,
    episode: episodeNumber,
  });
  const show = useQuery(api.resolvedMetadata.reads.getItemView, { itemId });
  const savedEpisodes = useQuery(
    api.library.episodes.listEpisodes,
    view ? { itemId, season, pageCount: view.chunkIndex + 1 } : 'skip',
  );
  const seasonRequest = useQuery(
    api.resolvedMetadata.reads.getSeasonRequestState,
    show ? { tmdbId: show.item.tmdbId, season } : 'skip',
  );
  // Opened from anywhere (a favorite, say), its season may not be stored or current yet: ask
  // for it as the show's page would, and the episode appears once it loads.
  const runOperation = useOperation();
  const touchItem = useMutation(api.resolvedMetadata.touch.touchItemView);
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    void runOperation(
      touchMetadata(() => touchItem({ itemId, season })),
      { failure: () => undefined, settled: () => setTouched(true) },
    );
  }, [itemId, runOperation, season, touchItem]);
  // The cast is looked up from the stored episode, so it waits for that, and loads again if a
  // refresh puts a different episode at this number.
  const castFor = view
    ? [view.metadataProvider, view.episode.providerEpisodeId, view.episode.airDate].join(':')
    : undefined;
  const loadCast = useAction(api.episodeCast.getEpisodeCast);
  const [loadedCast, setLoadedCast] = useState<{ key: string; members: CastMember[] }>();
  useEffect(() => {
    if (castFor === undefined) return;
    let current = true;
    loadCast({ itemId, season, episode: episodeNumber }).then(
      (members) => current && setLoadedCast({ key: castFor, members }),
      () => current && setLoadedCast({ key: castFor, members: [] }),
    );
    return () => {
      current = false;
    };
  }, [castFor, episodeNumber, itemId, loadCast, season]);
  const cast =
    castFor !== undefined && loadedCast?.key === castFor ? loadedCast.members : undefined;
  const editor = useEpisodeEditor(itemId);
  const [editing, setEditing] = useState(false);
  const entryBar = useEntryActionBarLayout();
  const saved = savedEpisodes?.find(
    (entry) => entry.season === season && entry.episode === episodeNumber,
  );

  // A missing episode may only be waiting on its season: the skeleton holds until asking for
  // it has settled and no request for it is running.
  const seasonPending =
    !touched || seasonRequest === undefined || seasonRequest?.state === 'inFlight';
  if (view === undefined || show === undefined || (!view && show && seasonPending))
    return (
      <ScreenView style={s.root}>
        <SecondaryHeader title="" maxWidth={760} />
        <EpisodeDetailSkeleton />
      </ScreenView>
    );
  if (!view || !show)
    return (
      <ScreenView style={s.root}>
        <SecondaryHeader title="Episode" maxWidth={760} />
        <View style={s.state}>
          <EmptyState title="Episode not found" />
        </View>
      </ScreenView>
    );

  const ep = view.episode;
  const name = ep.name ? displayEpisodeName(ep.name) : `Episode ${ep.episode}`;
  const watched = !!saved?.watched;
  const draft = editor.draftFor(season, episodeNumber, saved);
  const pending = editor.isPending(season, episodeNumber);
  const genres = show.title?.genres ?? show.item.genres ?? [];
  const seasonName =
    show.title?.seasons.find((entry) => entry.season === season)?.name ??
    (season === 0 ? 'Specials' : `Season ${season}`);
  const aired =
    ep.airDate &&
    `${ISO_DATE.test(ep.airDate) && ep.airDate > today ? 'Airs' : 'Aired'} ${
      ISO_DATE.test(ep.airDate) ? formatActivityDate(ep.airDate) : ep.airDate
    }`;
  const overview = ep.overview?.trim();
  const ready = savedEpisodes !== undefined;

  return (
    <ScreenView style={s.root}>
      {/* The show names the page, as on the show's own page; the episode leads the content. */}
      <SecondaryHeader title={show.item.title} maxWidth={760} />
      <ScrollView
        contentContainerStyle={[s.content, { paddingBottom: entryBar.contentPaddingBottom }]}
      >
        <View style={e.still}>
          {ep.imageUrl ? (
            <Image
              source={ep.imageUrl}
              accessibilityLabel={`Episode ${ep.episode} artwork`}
              contentFit="cover"
              transition={150}
              style={e.image}
            />
          ) : (
            <Text style={e.fallbackNumber}>{ep.episode.toString().padStart(2, '0')}</Text>
          )}
        </View>
        {/* Where it sits, what it's called, then when it aired: one fact per line. */}
        <View style={e.heading}>
          <Text style={e.kicker}>
            {/* A named season ("Romance Dawn & Orange Island") stands in for "Season 1". */}
            {ep.name ? `${seasonName}  ·  Episode ${ep.episode}` : seasonName}
          </Text>
          <Text accessibilityRole="header" style={s.title}>
            {name}
          </Text>
          {(!!ep.runtime || !!aired) && (
            <Text style={e.meta}>
              {[ep.runtime ? `${ep.runtime} min` : undefined, aired].filter(Boolean).join('  ·  ')}
            </Text>
          )}
        </View>
        {overview ? <ExpandableOverview key={overview} text={overview} style={s.overview} /> : null}

        <SectionHeader title="Your entry" />
        <View style={[s.entry, !ready && e.waiting]}>
          <View style={s.entrySummary}>
            <View style={s.entryStat}>
              <Text style={s.entryLabel}>Status</Text>
              <Text style={[s.entryValue, !watched && s.entryValueEmpty]}>
                {watched ? 'Watched' : 'None'}
              </Text>
            </View>
            <View style={s.entryStat}>
              <Text style={s.entryLabel}>Rating</Text>
              <Text style={[s.entryValue, draft.rating === undefined && s.entryValueEmpty]}>
                {draft.rating === undefined ? 'None' : `★ ${draft.rating.toFixed(1)}`}
              </Text>
            </View>
            <View style={s.entryStat}>
              <Text style={s.entryLabel}>Times watched</Text>
              {/* Unwatched, the count is simply 0, quiet like the empty values beside it. */}
              <Text style={[s.entryValue, !watched && s.entryValueEmpty]}>
                {watched ? draft.timesWatched : 0}
              </Text>
            </View>
          </View>
          <View>
            <Text style={s.entryLabel}>Tags</Text>
            {draft.tags.length ? (
              <View style={s.entryTagList}>
                <TagList tags={draft.tags} />
              </View>
            ) : (
              <Text style={[s.entryValue, s.entryValueEmpty]}>None</Text>
            )}
          </View>
        </View>

        <CastSection members={castForDisplay(cast ?? [], genres)} loading={cast === undefined} />
      </ScrollView>
      <EntryActionBar
        label={pending ? 'Saving…' : watched ? 'Edit entry' : 'Add entry'}
        disabled={!ready || pending}
        icon={
          pending ? undefined : watched ? (
            <Pencil size={18} color={colors.bg} strokeWidth={2.2} />
          ) : (
            <Plus size={19} color={colors.bg} strokeWidth={2.2} />
          )
        }
        onLayout={entryBar.onLayout}
        onPress={() => {
          // Adding an entry marks the episode watched; once that saves, it opens for a rating
          // or tags.
          if (watched) setEditing(true);
          else void editor.toggle(ep, saved, seasonName, () => setEditing(true));
        }}
      />
      <EpisodeEntrySheet
        open={editing}
        onOpenChange={setEditing}
        editor={editor}
        episode={ep}
        saved={saved}
        seasonName={seasonName}
        showTitle={show.item.title}
        tagSuggestions={episodeTagSuggestions(savedEpisodes)}
      />
    </ScreenView>
  );
}

const e = createAppStyles(
  {
    still: {
      width: '100%',
      aspectRatio: 16 / 9,
      overflow: 'hidden',
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    image: { width: '100%', height: '100%' },
    fallbackNumber: { color: colors.faint, fontSize: 40, fontWeight: '800' },
    heading: { marginTop: 20 },
    kicker: {
      color: colors.secondary,
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '600',
      marginBottom: 6,
    },
    meta: { ...typeRamp.meta, fontSize: 13, marginTop: 10 },
    waiting: { opacity: 0 },
  },
  ['fallbackNumber', 'kicker', 'meta'] as const,
);

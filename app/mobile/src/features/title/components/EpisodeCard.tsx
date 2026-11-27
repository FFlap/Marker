import { Image } from 'expo-image';
import Check from 'lucide-react-native/icons/check';
import Pencil from 'lucide-react-native/icons/pencil';
import { Pressable, Text, View } from 'react-native';
import { colors } from '@/constants/colors';
import { NativePressable } from '@/components/ui/NativePressable';
import { formatActivityDate } from '@marker/shared/watchActivityStats';
import { useLocalToday } from '@/hooks/use-local-today';
import type { Episode, EpisodeDraft } from '../libraryItemTypes';
import { libraryItemScreenStyles as s } from '../screens/LibraryItemScreen.styles';
import { EpisodeEditSheet } from './EpisodeEditSheet';
import { InlineAction } from './SectionHeader';
import { clipSynopsis, displayEpisodeName } from '@/lib/text';

type SavedEpisode = { watched: boolean; rating?: number; tags: string[] } | undefined;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The row shows the start of the synopsis; tapping it opens the rest, with the air date and
 * the way into the episode editor. The circle only ticks the episode.
 */
export function EpisodeCard({
  draft,
  editing,
  episode,
  expanded,
  pending,
  saved,
  onEditingChange,
  onExpand,
  onPatch,
  onToggle,
  tagSuggestions,
  editable = true,
}: {
  draft: EpisodeDraft;
  editing: boolean;
  episode: Episode;
  expanded: boolean;
  pending: boolean;
  saved: SavedEpisode;
  onEditingChange: (editing: boolean) => void;
  onExpand: () => void;
  onPatch: (field: keyof EpisodeDraft, value: number | undefined | string[]) => void;
  onToggle: () => void;
  tagSuggestions?: string[];
  /** The saved episode has loaded, so its sheet can edit it. */
  editable?: boolean;
}) {
  const today = useLocalToday();
  const episodeNumber = episode.episode.toString().padStart(2, '0');
  const watched = !!saved?.watched;
  const overview = episode.overview ? clipSynopsis(episode.overview) : undefined;
  const airDate = episode.airDate;
  return (
    <View style={s.episode}>
      <View style={s.epRow}>
        <NativePressable
          accessibilityRole="button"
          accessibilityLabel={`Episode ${episode.episode}, ${displayEpisodeName(episode.name)}`}
          accessibilityState={{ expanded }}
          style={s.epOpen}
          pressedStyle={s.epOpenPressed}
          onPress={onExpand}
        >
          <View style={s.episodeArtwork}>
            {episode.imageUrl ? (
              <Image
                source={episode.imageUrl}
                accessibilityLabel={`Episode ${episode.episode} artwork`}
                contentFit="cover"
                transition={150}
                recyclingKey={`${episode.season}:${episode.episode}`}
                style={s.episodeImage}
              />
            ) : (
              <View style={s.episodeImageFallback}>
                <Text style={s.episodeImageNumber}>{episodeNumber}</Text>
              </View>
            )}
          </View>
          <View style={s.epExpand}>
            <View style={s.epHeader}>
              <Text numberOfLines={1} style={s.epMeta}>
                <Text style={s.epNo}>E{episode.episode}</Text>
                {!!episode.runtime && ` · ${episode.runtime} min`}
                {watched && draft.timesWatched > 1 && (
                  <Text style={s.epTimes}> · Watched {draft.timesWatched}×</Text>
                )}
              </Text>
            </View>
            <Text numberOfLines={2} style={s.epName}>
              {displayEpisodeName(episode.name)}
            </Text>
            {!!overview && !expanded && (
              <Text numberOfLines={2} style={s.epOverview}>
                {overview}
              </Text>
            )}
          </View>
        </NativePressable>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={
            watched
              ? `Mark episode ${episode.episode} unwatched`
              : `Mark episode ${episode.episode} watched`
          }
          // Until the saved state loads the circle can't say watched or not, so it waits
          // (and screen readers skip it rather than hear "Mark watched").
          accessibilityElementsHidden={!editable}
          importantForAccessibility={editable ? 'auto' : 'no-hide-descendants'}
          accessibilityState={{ checked: editable && watched, disabled: pending || !editable }}
          disabled={pending || !editable}
          hitSlop={10}
          onPress={onToggle}
          style={[s.check, editable ? watched && s.checkOn : s.checkLoading]}
        >
          {editable && watched && <Check size={16} color={colors.bg} strokeWidth={2.6} />}
        </Pressable>
      </View>
      {expanded && (
        <View style={s.epDetails}>
          {!!overview && <Text style={s.epFullOverview}>{overview}</Text>}
          {!!airDate && (
            <Text style={s.epFact}>
              {ISO_DATE.test(airDate) && airDate > today ? 'Airs' : 'Aired'}{' '}
              {ISO_DATE.test(airDate) ? formatActivityDate(airDate) : airDate}
            </Text>
          )}
          <InlineAction
            label="Edit episode"
            icon={Pencil}
            accessibilityLabel={`Edit episode ${episode.episode}`}
            disabled={!editable}
            onPress={() => onEditingChange(true)}
          />
        </View>
      )}
      <EpisodeEditSheet
        open={editing}
        onOpenChange={onEditingChange}
        episode={episode}
        watched={watched}
        pending={pending}
        draft={draft}
        onToggleWatched={onToggle}
        onRatingChange={(value) => onPatch('rating', value)}
        onTagsChange={(value) => onPatch('tags', value)}
        onTimesWatchedChange={(value) => onPatch('timesWatched', value)}
        tagSuggestions={tagSuggestions}
      />
    </View>
  );
}

import { Image } from 'expo-image';
import Check from 'lucide-react-native/icons/check';
import { Pressable, Text, View } from 'react-native';
import { colors } from '@/constants/colors';
import { NativePressable } from '@/components/ui/NativePressable';
import type { Episode } from '../libraryItemTypes';
import { libraryItemScreenStyles as s } from '../screens/LibraryItemScreen.styles';
import { clipSynopsis, displayEpisodeName } from '@/lib/text';

type SavedEpisode = { watched: boolean; timesWatched?: number } | undefined;

/**
 * The row opens the episode's own page; the circle only ticks it. Every row is the still's
 * height: the code, a one-line name and up to two lines of synopsis fit beside it.
 */
export function EpisodeCard({
  episode,
  pending,
  saved,
  onOpen,
  onToggle,
  editable = true,
}: {
  episode: Episode;
  pending: boolean;
  saved: SavedEpisode;
  onOpen: () => void;
  onToggle: () => void;
  /** The saved episode has loaded, so the circle can show and change it. */
  editable?: boolean;
}) {
  const episodeNumber = episode.episode.toString().padStart(2, '0');
  const watched = !!saved?.watched;
  const timesWatched = saved?.timesWatched ?? 1;
  const overview = episode.overview ? clipSynopsis(episode.overview) : undefined;
  return (
    <View style={s.episode}>
      <View style={s.epRow}>
        <NativePressable
          accessibilityRole="button"
          accessibilityLabel={`Episode ${episode.episode}, ${displayEpisodeName(episode.name)}`}
          accessibilityHint="Opens the episode"
          style={s.epOpen}
          pressedStyle={s.epOpenPressed}
          onPress={onOpen}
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
          <View style={s.epCopy}>
            <Text numberOfLines={1} style={s.epMeta}>
              <Text style={s.epNo}>E{episode.episode}</Text>
              {!!episode.runtime && ` · ${episode.runtime} min`}
              {watched && timesWatched > 1 && (
                <Text style={s.epTimes}> · Watched {timesWatched}×</Text>
              )}
            </Text>
            <Text numberOfLines={1} style={s.epName}>
              {displayEpisodeName(episode.name)}
            </Text>
            {!!overview && (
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
    </View>
  );
}

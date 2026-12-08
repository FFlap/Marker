import { Text } from 'react-native';
import type { Episode } from '../libraryItemTypes';
import { libraryItemScreenStyles as s } from '../screens/LibraryItemScreen.styles';
import { displayEpisodeName } from '@/lib/text';
import { EpisodeCheck, EpisodeRow } from './EpisodeRow';

type SavedEpisode = { watched: boolean; timesWatched?: number } | undefined;

/** A show page's episode row: the row opens the episode's own page; the circle only ticks it. */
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
  const watched = !!saved?.watched;
  const timesWatched = saved?.timesWatched ?? 1;
  return (
    <EpisodeRow
      episode={episode}
      accessibilityLabel={`Episode ${episode.episode}, ${displayEpisodeName(episode.name)}`}
      onOpen={onOpen}
      kicker={
        <Text numberOfLines={1} style={s.epMeta}>
          <Text style={s.epNo}>E{episode.episode}</Text>
          {!!episode.runtime && ` · ${episode.runtime} min`}
          {watched && timesWatched > 1 && <Text style={s.epTimes}> · Watched {timesWatched}×</Text>}
        </Text>
      }
      trailing={
        <EpisodeCheck
          label={
            watched
              ? `Mark episode ${episode.episode} unwatched`
              : `Mark episode ${episode.episode} watched`
          }
          watched={watched}
          disabled={pending}
          loading={!editable}
          onPress={onToggle}
        />
      }
    />
  );
}

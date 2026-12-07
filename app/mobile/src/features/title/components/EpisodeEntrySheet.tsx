import { useQuery } from 'convex/react';
import { api } from '@marker/shared/api';
import type { Id } from '@marker/shared/dataModel';
import {
  useEpisodeEditor,
  type EpisodeEditor,
  type EpisodeFacts,
  type SavedEpisode,
} from '../hooks/useEpisodeEditor';
import { EpisodeEditSheet } from './EpisodeEditSheet';

/** Tags already used on a season's episodes, offered in the sheet. */
export function episodeTagSuggestions(saved: readonly { tags: string[] }[] | undefined) {
  if (!saved) return undefined;
  return [
    ...new Map(
      saved.flatMap((entry) => entry.tags).map((tag) => [tag.toLocaleLowerCase(), tag] as const),
    ).values(),
  ].sort((left, right) => left.localeCompare(right));
}

type EpisodeEntrySheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editor: EpisodeEditor;
  episode: EpisodeFacts;
  saved: SavedEpisode | undefined;
  seasonName?: string;
  /** Named in the sheet when it opens away from the show's page. */
  showTitle?: string;
  tagSuggestions?: string[];
};

/** The episode sheet (watched, rating, times watched, tags) wired to an episode editor. */
export function EpisodeEntrySheet({
  open,
  onOpenChange,
  editor,
  episode,
  saved,
  seasonName,
  showTitle,
  tagSuggestions,
}: EpisodeEntrySheetProps) {
  const { season, episode: number } = episode;
  return (
    <EpisodeEditSheet
      open={open}
      onOpenChange={onOpenChange}
      episode={{ ...episode, showTitle }}
      watched={!!saved?.watched}
      pending={editor.isPending(season, number)}
      draft={editor.draftFor(season, number, saved)}
      tagSuggestions={tagSuggestions}
      onToggleWatched={() => void editor.toggle(episode, saved, seasonName)}
      onRatingChange={(value) => editor.patch(season, number, 'rating', value)}
      onTagsChange={(value) => editor.patch(season, number, 'tags', value)}
      onTimesWatchedChange={(value) => editor.patch(season, number, 'timesWatched', value)}
    />
  );
}

/**
 * The sheet for an episode just ticked away from its show's page (the Episodes tab): it
 * loads the episode's saved state itself, and opens once that has loaded.
 */
export function TickedEpisodeSheet({
  open,
  itemId,
  episode,
  seasonName,
  showTitle,
  onClose,
}: {
  open: boolean;
  itemId: Id<'items'>;
  episode: EpisodeFacts;
  seasonName?: string;
  showTitle: string;
  onClose: () => void;
}) {
  const { season, episode: number } = episode;
  const view = useQuery(api.resolvedMetadata.reads.getEpisodeView, {
    itemId,
    season,
    episode: number,
  });
  const savedEpisodes = useQuery(
    api.library.episodes.listEpisodes,
    view === undefined ? 'skip' : { itemId, season, pageCount: (view?.chunkIndex ?? 0) + 1 },
  );
  const editor = useEpisodeEditor(itemId);
  if (!savedEpisodes) return null;
  return (
    <EpisodeEntrySheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      editor={editor}
      episode={episode}
      saved={savedEpisodes.find((entry) => entry.season === season && entry.episode === number)}
      seasonName={seasonName}
      showTitle={showTitle}
      tagSuggestions={episodeTagSuggestions(savedEpisodes)}
    />
  );
}

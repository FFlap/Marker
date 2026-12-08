import { useRef, useState } from 'react';
import { useMutation } from 'convex/react';
import { api } from '@marker/shared/api';
import type { Id } from '@marker/shared/dataModel';
import { saveLibrary } from '@marker/shared/clientEffects';
import { useOperation } from '@/hooks/use-operation';
import { usePendingTasks } from '@/hooks/use-pending-tasks';
import { localDateKey } from '@/hooks/use-local-today';
import { useToast } from '@/components/ui/Toast';
import { clipSynopsis } from '@/lib/text';
import type { Episode, EpisodeDraft } from '../libraryItemTypes';

type PendingEpisodeDraft = {
  [Field in keyof EpisodeDraft]?: { version: number; value: EpisodeDraft[Field] };
};
export type SavedEpisode = {
  watched: boolean;
  rating?: number;
  tags: string[];
  timesWatched?: number;
};
/** What a watched toggle records about the episode. */
export type EpisodeFacts = Pick<
  Episode,
  'season' | 'episode' | 'name' | 'overview' | 'runtime' | 'imageUrl' | 'airDate'
>;
export type EpisodeEditor = ReturnType<typeof useEpisodeEditor>;

const keyOf = (season: number, episode: number) => `${season}:${episode}`;

/**
 * Edits to a show's episodes: watched toggles and rating, tag and watch-count changes. An edit
 * shows at once and holds until its save is acknowledged, so a slower, older save can't
 * overwrite a newer one.
 */
export function useEpisodeEditor(itemId: Id<'items'>) {
  const runOperation = useOperation();
  const toast = useToast();
  const setEpisode = useMutation(api.library.episodes.setEpisodeState);
  const [drafts, setDrafts] = useState<Record<string, PendingEpisodeDraft>>({});
  const [pending, setPending] = usePendingTasks();
  const nextVersion = useRef(0);

  /** What an episode shows: its saved values with any unsaved edits on top. */
  const draftFor = (season: number, episode: number, saved: SavedEpisode | undefined) => {
    const draft = drafts[keyOf(season, episode)];
    return {
      rating: draft?.rating ? draft.rating.value : saved?.rating,
      tags: draft?.tags ? draft.tags.value : (saved?.tags ?? []),
      timesWatched: draft?.timesWatched ? draft.timesWatched.value : (saved?.timesWatched ?? 1),
    } satisfies EpisodeDraft;
  };

  const patch = (
    season: number,
    episode: number,
    field: keyof EpisodeDraft,
    value: number | undefined | string[],
  ) => {
    const key = keyOf(season, episode);
    const version = ++nextVersion.current;
    setDrafts((current) => ({
      ...current,
      [key]: { ...current[key], [field]: { version, value } },
    }));
    const release = () => {
      setDrafts((current) => {
        if (current[key]?.[field]?.version !== version) return current;
        const remaining = { ...current[key] };
        delete remaining[field];
        const next = { ...current };
        if (remaining.rating || remaining.tags || remaining.timesWatched) next[key] = remaining;
        else delete next[key];
        return next;
      });
    };
    const args =
      field === 'rating'
        ? value === undefined
          ? { clearRating: true }
          : { rating: value as number }
        : field === 'timesWatched'
          ? { timesWatched: value as number }
          : { tags: value as string[] };
    void runOperation.write(
      saveLibrary(() => setEpisode({ itemId, season, episode, ...args })),
      {
        success: release,
        failure: () => {
          release();
          toast.show('Couldn’t update this episode');
        },
      },
    );
  };

  /**
   * Marks an episode watched or unwatched; resolves once the save settles. `onSaved` runs
   * when the change is saved, so a sheet can open on the episode's new state.
   */
  const toggle = (
    ep: EpisodeFacts,
    saved: SavedEpisode | undefined,
    seasonName?: string,
    onSaved?: () => void,
  ) => {
    const key = keyOf(ep.season, ep.episode);
    if (pending.has(key)) return;
    setPending((current) => new Set(current).add(key));
    return runOperation.write(
      saveLibrary(() =>
        setEpisode({
          itemId,
          season: ep.season,
          episode: ep.episode,
          watched: !saved?.watched,
          ...(!saved?.watched && { activityDate: localDateKey() }),
          ...(seasonName !== undefined && { seasonName }),
          name: ep.name,
          ...(ep.overview !== undefined && { overview: clipSynopsis(ep.overview) }),
          ...(ep.runtime !== undefined && { runtime: ep.runtime }),
          ...(ep.imageUrl !== undefined && { imageUrl: ep.imageUrl }),
          ...(ep.airDate !== undefined && { airDate: ep.airDate }),
        }),
      ),
      {
        settled: () => {
          setPending((current) => {
            const next = new Set(current);
            next.delete(key);
            return next;
          });
        },
        success: onSaved,
        failure: () => toast.show('Couldn’t update this episode'),
      },
    );
  };

  return {
    draftFor,
    patch,
    toggle,
    isPending: (season: number, episode: number) => pending.has(keyOf(season, episode)),
  };
}

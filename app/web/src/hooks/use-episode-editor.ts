import { useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@marker/shared/api";
import type { Id } from "@marker/shared/dataModel";
import { saveLibrary } from "@marker/shared/clientEffects";
import { useToast } from "@/components/ui/toast";
import { localDateKey } from "@/hooks/use-local-today";
import { useOperation } from "@/hooks/use-operation";
import { usePendingTasks } from "@/hooks/use-pending-tasks";
import { clipSynopsis } from "@/lib/text";

export type EpisodeDraft = {
  rating?: number;
  tags: string[];
  timesWatched: number;
};

type PendingDraft = {
  [Field in keyof EpisodeDraft]?: {
    version: number;
    value: EpisodeDraft[Field];
  };
};

export type SavedEpisode = {
  watched: boolean;
  rating?: number;
  tags: string[];
  timesWatched?: number;
};

/** What a watched toggle records about the episode. */
export type EpisodeFacts = {
  season: number;
  episode: number;
  name: string;
  overview?: string;
  runtime?: number;
  imageUrl?: string;
  airDate?: string;
};

export type EpisodeEditor = ReturnType<typeof useEpisodeEditor>;

const keyOf = (season: number, episode: number) => `${season}:${episode}`;

/**
 * Edits to a show's episodes: watched toggles and rating, tag and watch-count changes. An edit
 * shows at once and holds until its save is acknowledged, so a slower, older save can't
 * overwrite a newer one.
 */
export function useEpisodeEditor(itemId: Id<"items">) {
  const runOperation = useOperation();
  const toast = useToast();
  const setEpisode = useMutation(api.library.episodes.setEpisodeState);
  const [drafts, setDrafts] = useState<Record<string, PendingDraft>>({});
  const [pending, setPending] = usePendingTasks();
  const nextVersion = useRef(0);

  const draftFor = (
    season: number,
    episode: number,
    saved: SavedEpisode | undefined,
  ): EpisodeDraft => {
    const draft = drafts[keyOf(season, episode)];
    return {
      rating: draft?.rating ? draft.rating.value : saved?.rating,
      tags: draft?.tags ? draft.tags.value : (saved?.tags ?? []),
      timesWatched: draft?.timesWatched
        ? draft.timesWatched.value
        : (saved?.timesWatched ?? 1),
    };
  };

  /** Saves one field of an episode. `onSaved` runs once the change is saved. */
  const patch = (
    season: number,
    episode: number,
    field: keyof EpisodeDraft,
    value: number | undefined | string[],
    onSaved?: () => void,
  ) => {
    const key = keyOf(season, episode);
    const version = ++nextVersion.current;
    setDrafts((current) => ({
      ...current,
      [key]: { ...current[key], [field]: { version, value } },
    }));
    const release = () =>
      setDrafts((current) => {
        if (current[key]?.[field]?.version !== version) return current;
        const remaining = { ...current[key] };
        delete remaining[field];
        const next = { ...current };
        if (remaining.rating || remaining.tags || remaining.timesWatched)
          next[key] = remaining;
        else delete next[key];
        return next;
      });
    const args =
      field === "rating"
        ? value === undefined
          ? { clearRating: true }
          : { rating: value as number }
        : field === "timesWatched"
          ? { timesWatched: value as number }
          : { tags: value as string[] };
    void runOperation.write(
      saveLibrary(() => setEpisode({ itemId, season, episode, ...args })),
      {
        success: () => {
          release();
          onSaved?.();
        },
        failure: () => {
          release();
          toast.show("Couldn’t update this episode");
        },
      },
    );
  };

  /** Marks an episode watched or unwatched. `onSaved` runs once the change is saved. */
  const toggle = (
    ep: EpisodeFacts,
    saved: SavedEpisode | undefined,
    seasonName?: string,
    onSaved?: () => void,
  ) => {
    const key = keyOf(ep.season, ep.episode);
    if (pending.has(key)) return undefined;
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
          ...(ep.overview !== undefined && {
            overview: clipSynopsis(ep.overview),
          }),
          ...(ep.runtime !== undefined && { runtime: ep.runtime }),
          ...(ep.imageUrl !== undefined && { imageUrl: ep.imageUrl }),
          ...(ep.airDate !== undefined && { airDate: ep.airDate }),
        }),
      ),
      {
        settled: () =>
          setPending((current) => {
            const next = new Set(current);
            next.delete(key);
            return next;
          }),
        success: onSaved,
        failure: () => toast.show("Couldn’t update this episode"),
      },
    );
  };

  return {
    draftFor,
    patch,
    toggle,
    isPending: (season: number, episode: number) =>
      pending.has(keyOf(season, episode)),
  };
}

/** Tags already used on a season's episodes, offered in the episode dialog. */
export function episodeTagSuggestions(
  saved: readonly { tags: string[] }[] | undefined,
) {
  if (!saved) return undefined;
  return [
    ...new Map(
      saved
        .flatMap((entry) => entry.tags)
        .map((tag) => [tag.toLocaleLowerCase(), tag] as const),
    ).values(),
  ].toSorted((left, right) => left.localeCompare(right));
}

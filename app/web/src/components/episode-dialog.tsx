import { useRef } from "react";
import { useQuery } from "convex/react";
import { api } from "@marker/shared/api";
import type { Id } from "@marker/shared/dataModel";
import { RatingControl, TagEditor } from "@/components/library-entry-controls";
import { EpisodeStill } from "@/components/title-parts";
import { Button } from "@/components/ui/button";
import { Stepper, SwitchRow } from "@/components/ui/controls";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  episodeTagSuggestions,
  useEpisodeEditor,
  type EpisodeEditor,
  type EpisodeFacts,
  type SavedEpisode,
} from "@/hooks/use-episode-editor";
import { displayEpisodeName } from "@/lib/text";

/** Text still typed in the tag field becomes a tag when the dialog closes. */
function withTypedTag(tags: string[], typed: string) {
  const tag = typed.trim().slice(0, 40);
  if (!tag || tags.length >= 20) return tags;
  if (
    tags.some((entry) => entry.toLocaleLowerCase() === tag.toLocaleLowerCase())
  )
    return tags;
  return [...tags, tag];
}

/**
 * An episode's entry: watched, times watched, rating and tags. Each change saves as it is
 * made, so "Done" only closes. Opens by itself after ticking an episode watched, unless
 * Settings → Preferences turns that off.
 */
export function EpisodeEntryDialog({
  open,
  onOpenChange,
  editor,
  episode,
  saved,
  seasonName,
  showTitle,
  tagSuggestions,
  countKnown = true,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editor: EpisodeEditor;
  episode: EpisodeFacts;
  saved: SavedEpisode | undefined;
  seasonName?: string;
  /** Named when the dialog opens away from the show's page. */
  showTitle?: string;
  tagSuggestions?: string[];
  /** False when the saved watch count isn't loaded, so the count can't be edited from a guess. */
  countKnown?: boolean;
}) {
  const { season, episode: number } = episode;
  const watched = Boolean(saved?.watched);
  const draft = editor.draftFor(season, number, saved);
  const typedTag = useRef("");
  const name = episode.name
    ? displayEpisodeName(episode.name)
    : `Episode ${number}`;
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          const tags = withTypedTag(draft.tags, typedTag.current);
          if (tags !== draft.tags) editor.patch(season, number, "tags", tags);
          typedTag.current = "";
        }
        onOpenChange(next);
      }}
    >
      <DialogContent size="md">
        <div className="flex items-center gap-4 px-6 pb-2 pr-14 pt-6">
          <EpisodeStill
            url={episode.imageUrl}
            episode={number}
            size="sm"
            className="w-24"
          />
          <div className="grid min-w-0 gap-0.5">
            <p className="truncate text-meta text-fg-muted">
              {showTitle && (
                <span className="font-semibold text-fg-secondary">
                  {showTitle} ·{" "}
                </span>
              )}
              {[
                `S${season} E${number}`,
                episode.runtime ? `${episode.runtime} min` : undefined,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <DialogTitle className="line-clamp-2 text-dialog-title text-fg">
              {name}
            </DialogTitle>
            <DialogDescription className="sr-only">
              Your entry for this episode
            </DialogDescription>
          </div>
        </div>
        <DialogBody className="gap-6">
          <div className="-mx-4 grid">
            <SwitchRow
              label="Watched"
              checked={watched}
              disabled={editor.isPending(season, number)}
              onCheckedChange={() =>
                void editor.toggle(episode, saved, seasonName)
              }
            />
            {watched && countKnown && (
              <div className="flex min-h-14 animate-fade-in items-center justify-between gap-3 px-4">
                <span className="text-row-title font-medium text-fg">
                  Times watched
                </span>
                <Stepper
                  label="Times watched"
                  value={draft.timesWatched}
                  min={1}
                  max={999}
                  // While Watched is switching, a count could land on an unwatched episode.
                  disabled={editor.isPending(season, number)}
                  onChange={(value) =>
                    editor.patch(season, number, "timesWatched", value)
                  }
                />
              </div>
            )}
          </div>
          <RatingControl
            value={draft.rating}
            onChange={(value) => editor.patch(season, number, "rating", value)}
          />
          <TagEditor
            tags={draft.tags}
            suggestions={tagSuggestions}
            onChange={(value) => editor.patch(season, number, "tags", value)}
            onInputChange={(value) => {
              typedTag.current = value;
            }}
          />
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button size="lg">Done</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The dialog for an episode ticked away from its show's page (the Episodes tab): it loads
 * the episode's saved state itself, and opens once that has loaded.
 */
export function TickedEpisodeDialog({
  open,
  itemId,
  episode,
  seasonName,
  showTitle,
  onClose,
}: {
  open: boolean;
  itemId: Id<"items">;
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
    view === undefined
      ? "skip"
      : { itemId, season, pageCount: (view?.chunkIndex ?? 0) + 1 },
  );
  const editor = useEpisodeEditor(itemId);
  if (!savedEpisodes) return null;
  return (
    <EpisodeEntryDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      editor={editor}
      episode={episode}
      saved={savedEpisodes.find(
        (entry) => entry.season === season && entry.episode === number,
      )}
      seasonName={seasonName}
      showTitle={showTitle}
      tagSuggestions={episodeTagSuggestions(savedEpisodes)}
    />
  );
}

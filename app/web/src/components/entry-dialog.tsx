import { useState } from "react";
import { Effect } from "effect";
import { useAction, useMutation, useQuery } from "convex/react";
import { useNavigate } from "@tanstack/react-router";
import { api } from "@marker/shared/api";
import { saveLibrary } from "@marker/shared/clientEffects";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  LibraryEntryControls,
  type EntryDraft,
} from "@/components/library-entry-controls";
import { Button } from "@/components/ui/button";
import { PosterImage } from "@/components/ui/content";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { localDateKey } from "@/hooks/use-local-today";
import { useOperation } from "@/hooks/use-operation";
import type { WebLibraryItem } from "@/types";

const draftOf = (item: WebLibraryItem): EntryDraft => ({
  status: item.status,
  rating: item.rating,
  timesWatched: item.timesWatched,
  tags: item.tags,
  alsoWatching: item.alsoWatching,
});

/**
 * Edit a library entry: status, rating, times watched and tags, and removing the title.
 * Small on purpose: the page behind it holds everything else.
 */
export function EntryDialog({
  item,
  open,
  onOpenChange,
  offerAlsoWatching,
  pageOperation,
}: {
  item: WebLibraryItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Airing shows aren't added to Watching automatically, so this one can be by hand. */
  offerAlsoWatching: boolean;
  /** A removal can unmount this dialog before it settles, so the page that outlives it owns that write. */
  pageOperation: ReturnType<typeof useOperation>;
}) {
  const runOperation = useOperation();
  const toast = useToast();
  const navigate = useNavigate();
  const update = useMutation(api.library.items.updateItem);
  const removeItem = useMutation(api.library.items.removeItem);
  const moveItemToWatched = useAction(
    api.library.seasonWatched.moveItemToWatched,
  );
  const [tagPrefix, setTagPrefix] = useState("");
  const suggestions = useQuery(
    api.library.items.listTagSuggestions,
    open ? { prefix: tagPrefix } : "skip",
  );
  const [draft, setDraft] = useState<EntryDraft>(() => draftOf(item));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState("");
  // Set once this opening has moved the show to Watched, so a retry after a later step fails
  // never repeats the move, even before the page's item catches up.
  const [movedToWatched, setMovedToWatched] = useState(false);
  // The page opens this dialog by itself, so every opening starts from the saved entry,
  // never from an edit that was dismissed.
  const [shownOpen, setShownOpen] = useState(open);
  if (open !== shownOpen) {
    setShownOpen(open);
    if (open) {
      setDraft(draftOf(item));
      setTagPrefix("");
      setError("");
      setMovedToWatched(false);
    }
  }

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError("");
    // Only a show newly moved to Watched marks its released episodes; editing an already
    // watched (maybe airing) show must not tick a newly aired episode.
    const becameWatchedShow =
      item.mediaType === "tv" &&
      draft.status === "watched" &&
      item.status !== "watched" &&
      !movedToWatched;
    // The fields save first, so a rejected edit never leaves the show half moved; marking
    // the episodes watched comes after. A retry saves the fields again (the same values, so
    // that's harmless) and never repeats a move that already succeeded.
    let step: "fields" | "move" | "alsoWatching" = "fields";
    await runOperation.write(
      Effect.gen(function* () {
        yield* saveLibrary(() =>
          update({
            itemId: item._id,
            ...(!becameWatchedShow && { status: draft.status }),
            ...(draft.rating === undefined
              ? { clearRating: true }
              : { rating: draft.rating }),
            timesWatched: draft.timesWatched,
            ...(draft.status === "watched" &&
              item.mediaType === "tv" &&
              !becameWatchedShow && {
                alsoWatching: Boolean(draft.alsoWatching),
              }),
            tags: draft.tags,
          }),
        );
        step = "move";
        if (becameWatchedShow) {
          yield* saveLibrary(() =>
            moveItemToWatched({
              itemId: item._id,
              activityDate: localDateKey(),
            }),
          );
          setMovedToWatched(true);
          step = "alsoWatching";
          // "Also in Watching" only applies once the show is Watched.
          if (draft.alsoWatching)
            yield* saveLibrary(() =>
              update({ itemId: item._id, alsoWatching: true }),
            );
        }
      }),
      {
        success: () => {
          onOpenChange(false);
          toast.show("Entry updated");
        },
        failure: () =>
          setError(
            step === "fields"
              ? "Couldn’t save your changes. Try again."
              : step === "move"
                ? "Your changes saved, but marking it watched didn’t. Try again."
                : "Marked watched, but keeping it in Watching didn’t save. Try again.",
          ),
        settled: () => setSaving(false),
      },
    );
  };

  const remove = async () => {
    setRemoving(true);
    setRemoveError("");
    await pageOperation.write(
      saveLibrary(() => removeItem({ itemId: item._id })),
      {
        success: () => {
          toast.show(`${item.title} removed`);
          void navigate({ to: "/" });
        },
        failure: () => setRemoveError("Couldn’t remove this title. Try again."),
        settled: () => setRemoving(false),
      },
    );
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (saving && !next) return;
          onOpenChange(next);
        }}
      >
        <DialogContent size="md">
          <DialogHeader title="Edit entry" />
          <DialogBody className="gap-7">
            <div className="flex items-center gap-4">
              <PosterImage
                path={item.posterPath}
                title={item.title}
                rounded="xs"
                className="w-12 shrink-0"
              />
              <div className="min-w-0">
                <p className="line-clamp-2 text-row-title text-fg">
                  {item.title}
                </p>
                <p className="mt-0.5 text-meta text-fg-muted">
                  {[
                    item.releaseDate?.slice(0, 4),
                    item.mediaType === "movie" ? "Movie" : "TV show",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </div>
            <LibraryEntryControls
              mode="update"
              value={draft}
              onChange={setDraft}
              suggestions={suggestions ?? []}
              onTagInputChange={setTagPrefix}
              initialStatus={item.status}
              offerAlsoWatching={offerAlsoWatching && item.mediaType === "tv"}
              watchedHint={
                item.mediaType === "tv" && item.status !== "watched"
                  ? "All released episodes will be marked watched."
                  : undefined
              }
            />
            {error && (
              <p role="alert" className="text-meta text-danger">
                {error}
              </p>
            )}
          </DialogBody>
          {/* As in the app and every other dialog: the full-width action, with Remove under it. */}
          <DialogFooter className="pt-4">
            <Button size="lg" disabled={saving} onClick={() => void save()}>
              {saving ? "Saving…" : "Save"}
            </Button>
            <Button
              variant="ghost"
              size="md"
              className="justify-self-center text-danger hover:bg-danger/10"
              disabled={saving}
              onClick={() => setRemoveOpen(true)}
            >
              Remove from library
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={removeOpen}
        title="Remove title?"
        message={`Remove ${item.title} and its episode history from your library?`}
        confirmLabel="Remove"
        pendingLabel="Removing…"
        destructive
        pending={removing}
        error={removeError}
        onCancel={() => setRemoveOpen(false)}
        onConfirm={() => void remove()}
      />
    </>
  );
}

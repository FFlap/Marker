import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { PosterImage } from "@/components/ui/content";
import { SwitchRow } from "@/components/ui/controls";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";

type ConfirmItem = {
  title: string;
  posterPath?: string;
  mediaType: "movie" | "tv";
};

/**
 * Asks before moving a title to Watched by dragging or from its menu. "Don't ask again"
 * turns the question off; Settings → Preferences turns it back on.
 */
export function WatchedConfirmDialog<T extends ConfirmItem>({
  item,
  pending,
  onCancel,
  onConfirm,
}: {
  item: T | undefined;
  pending: boolean;
  onCancel: () => void;
  onConfirm: (item: T, options: { dontAskAgain: boolean }) => void;
}) {
  const [dontAskAgain, setDontAskAgain] = useState(false);
  // Keep the last title on screen while the dialog animates closed.
  const [shown, setShown] = useState(item);
  useEffect(() => {
    if (item) {
      setShown(item);
      setDontAskAgain(false);
    }
  }, [item]);
  return (
    <Dialog
      open={Boolean(item)}
      onOpenChange={(open) => !open && !pending && onCancel()}
    >
      <DialogContent size="sm" hideClose aria-describedby={undefined}>
        {shown && (
          <>
            <div className="flex items-center gap-4 px-6 pt-6">
              <PosterImage
                path={shown.posterPath}
                title={shown.title}
                rounded="xs"
                className="w-14 shrink-0"
              />
              <div className="grid min-w-0 gap-1">
                <DialogTitle className="text-dialog-title text-fg">
                  Mark as watched?
                </DialogTitle>
                <p className="line-clamp-2 text-body text-fg-secondary">
                  {shown.title}
                </p>
              </div>
            </div>
            <DialogBody className="gap-3 pt-4">
              {shown.mediaType === "tv" && (
                <p className="text-body text-fg-secondary">
                  All released episodes will be marked watched.
                </p>
              )}
              <div className="-mx-4">
                <SwitchRow
                  label="Don’t ask again"
                  detail="You can turn this back on in Settings"
                  checked={dontAskAgain}
                  onCheckedChange={setDontAskAgain}
                  // The choice was sent with "Mark watched"; changing it now wouldn't save.
                  disabled={pending}
                />
              </div>
            </DialogBody>
            <DialogFooter className="grid-cols-2 pt-3">
              <Button
                variant="secondary"
                size="lg"
                disabled={pending}
                onClick={onCancel}
              >
                Cancel
              </Button>
              <Button
                size="lg"
                disabled={pending}
                onClick={() => item && onConfirm(item, { dontAskAgain })}
              >
                {pending ? "Marking…" : "Mark watched"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

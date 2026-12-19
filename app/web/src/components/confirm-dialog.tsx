import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog";

/** A titled confirmation with the main action first and a way back. */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  pendingLabel,
  pending = false,
  destructive = false,
  error,
  children,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  pendingLabel?: string;
  pending?: boolean;
  destructive?: boolean;
  error?: string;
  /** Extra controls under the message, such as "Don't ask again". */
  children?: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && !pending && onCancel()}
    >
      <DialogContent size="sm" hideClose>
        <DialogHeader title={title} description={message} />
        {(children || error) && (
          <DialogBody className="gap-2 py-2">
            {children}
            {error && (
              <p role="alert" className="text-meta text-danger">
                {error}
              </p>
            )}
          </DialogBody>
        )}
        <DialogFooter className="grid-cols-2 pt-5">
          <Button
            variant="secondary"
            size="lg"
            disabled={pending}
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button
            variant={destructive ? "danger" : "primary"}
            size="lg"
            disabled={pending}
            onClick={onConfirm}
          >
            {pending ? (pendingLabel ?? confirmLabel) : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

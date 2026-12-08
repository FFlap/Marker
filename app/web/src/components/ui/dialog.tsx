import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
/** For dialogs that lay out their own title (see `DialogHeader` for the usual one). */
export const DialogTitle = DialogPrimitive.Title;
export const DialogDescription = DialogPrimitive.Description;

/**
 * A centered dialog that fades and scales in, and out again when it closes. Used for every
 * editing form and confirmation on the web; the mobile app's bottom sheets become these.
 * On phones, forms hang from just under the header, like the sort and filter popover, so a
 * search field stays put when the keyboard opens and results load; confirmations stay centred.
 */
export const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & {
    size?: "sm" | "md" | "lg";
    /** Hide the corner close button (confirmations close with their own buttons). */
    hideClose?: boolean;
  }
>(
  (
    {
      className,
      children,
      size = "md",
      hideClose = false,
      onOpenAutoFocus,
      onCloseAutoFocus,
      ...props
    },
    ref,
  ) => {
    // Radix returns focus only to a DialogTrigger. Dialogs a page opens itself (confirmations,
    // forms opened from a page's own button) hand focus back to whatever had it.
    const opener = React.useRef<HTMLElement | null>(null);
    return (
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-scrim backdrop-blur-[2px] data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
        <DialogPrimitive.Content
          ref={ref}
          className={cn(
            "fixed left-1/2 top-1/2 z-50 flex max-h-[min(760px,calc(100dvh-32px))] w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden raised-surface rounded-xl border border-line bg-surface shadow-lg focus:outline-none data-[state=closed]:animate-dialog-out data-[state=open]:animate-dialog-in",
            size === "sm" && "max-w-[400px]",
            size === "md" && "max-w-dialog",
            size === "lg" && "max-w-dialog-wide",
            // Forms hang from near the top, so they grow downward as results load and a search
            // field stays put when a phone keyboard opens; confirmations stay centred.
            size !== "sm" &&
              "top-[max(64px,10dvh)] max-h-[calc(100dvh_-_max(64px,10dvh)_-_16px)] translate-y-0 data-[state=closed]:animate-dialog-top-out data-[state=open]:animate-dialog-top-in max-sm:top-16 max-sm:max-h-[calc(100dvh-80px)]",
            className,
          )}
          onOpenAutoFocus={(event) => {
            opener.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            onOpenAutoFocus?.(event);
          }}
          onCloseAutoFocus={(event) => {
            onCloseAutoFocus?.(event);
            const target = opener.current;
            if (event.defaultPrevented || !target?.isConnected) return;
            if (target === document.body) return;
            event.preventDefault();
            target.focus();
          }}
          {...props}
        >
          {children}
          {!hideClose && (
            <DialogPrimitive.Close
              aria-label="Close"
              className="absolute right-3 top-3 grid size-icon-md place-items-center rounded-full text-fg-muted transition-colors duration-fast hover:bg-elevated hover:text-fg"
            >
              <X className="size-[18px]" strokeWidth={1.9} />
            </DialogPrimitive.Close>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    );
  },
);
DialogContent.displayName = "DialogContent";

/** Title (and an optional line under it) at the top of a dialog. */
export function DialogHeader({
  title,
  description,
  className,
  align = "start",
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  className?: string;
  align?: "start" | "center";
}) {
  return (
    <div
      className={cn(
        "grid gap-1.5 px-6 pb-2 pt-6",
        align === "center" && "text-center",
        align === "start" && "pr-14",
        className,
      )}
    >
      <DialogPrimitive.Title className="text-dialog-title text-fg">
        {title}
      </DialogPrimitive.Title>
      {description ? (
        <DialogPrimitive.Description className="text-body text-fg-secondary">
          {description}
        </DialogPrimitive.Description>
      ) : (
        <DialogPrimitive.Description className="sr-only">
          {title}
        </DialogPrimitive.Description>
      )}
    </div>
  );
}

/** The scrolling middle of a dialog. */
/**
 * The dialog's scrolling middle. A hairline marks its foot only while more of it sits under
 * the footer, as the app's sheets do; when everything fits there is no line.
 */
export function DialogBody({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [more, setMore] = React.useState(false);
  const measure = React.useCallback(() => {
    const element = ref.current;
    if (element)
      setMore(
        element.scrollTop + element.clientHeight < element.scrollHeight - 1,
      );
  }, []);
  React.useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    element.addEventListener("scroll", measure, { passive: true });
    const observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(measure);
    observer?.observe(element);
    return () => {
      element.removeEventListener("scroll", measure);
      observer?.disconnect();
    };
  }, [measure]);
  // The content can grow without the body resizing (a field appears), so check on every render.
  React.useLayoutEffect(measure);
  return (
    <div
      ref={ref}
      className={cn(
        "grid min-h-0 flex-1 gap-6 overflow-y-auto border-b px-6 py-4 transition-colors duration-fast",
        more ? "border-line" : "border-transparent",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Actions at the bottom of a dialog; the main one is the largest. */
export function DialogFooter({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("grid gap-2 px-6 pb-6 pt-3", className)}>{children}</div>
  );
}

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * The one button. Fully rounded; its size says how important it is: `lg` for the main
 * action on a page or dialog, `md` for ordinary actions, `sm` for inline ones.
 */
const buttonVariants = cva(
  "inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-full border font-semibold transition-[background-color,border-color,color,opacity,transform] duration-fast ease-out active:scale-[0.98] disabled:pointer-events-none disabled:opacity-45 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        /** The main action: solid white. */
        primary: "border-transparent bg-fg text-bg hover:bg-fg/90",
        /** An ordinary action with a quiet fill. */
        secondary:
          "border-line-strong bg-elevated text-fg hover:border-control hover:bg-elevated/70",
        /** A secondary action that should still read as a button (Edit, Cancel). */
        outline:
          "border-line-strong bg-transparent text-fg hover:border-control hover:bg-surface",
        /** Text-only action. */
        ghost: "border-transparent bg-transparent text-fg hover:bg-surface",
        /** Destructive actions only. */
        danger:
          "border-transparent bg-danger/[.12] text-danger hover:bg-danger/20",
      },
      size: {
        sm: "h-control-sm px-3.5 text-meta font-semibold [&_svg]:size-4",
        md: "h-control-md px-5 text-label [&_svg]:size-[18px]",
        lg: "h-control-lg px-6 text-row-title [&_svg]:size-5",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant, size, asChild, type, disabled, onClick, ...props },
    ref,
  ) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
        {...(asChild
          ? {
              "aria-disabled": disabled || undefined,
              tabIndex: disabled ? -1 : props.tabIndex,
              onClick: disabled
                ? (event: React.MouseEvent<HTMLElement>) => {
                    event.preventDefault();
                    event.stopPropagation();
                  }
                : onClick,
            }
          : { type: type ?? "button", disabled, onClick })}
      />
    );
  },
);
Button.displayName = "Button";

/**
 * Round, icon-only control. Transparent until hovered or pressed, so every icon button
 * looks the same on any surface.
 */
const iconButtonVariants = cva(
  "relative inline-grid shrink-0 select-none place-items-center rounded-full bg-transparent text-fg transition-[background-color,color,transform] duration-fast ease-out hover:bg-elevated active:scale-95 disabled:pointer-events-none disabled:text-fg-faint data-[state=open]:bg-elevated [&_svg]:shrink-0",
  {
    variants: {
      size: {
        sm: "size-icon-sm [&_svg]:size-4",
        md: "size-icon-md [&_svg]:size-[19px]",
        lg: "size-icon-lg [&_svg]:size-[22px]",
      },
      tone: {
        default: "text-fg",
        muted: "text-fg-muted hover:text-fg",
      },
      /**
       * `end`: the last control of a header row. It pulls in by its padding so the glyph, not the
       * hit area, meets the content edge, like the edge of a text button beside it.
       */
      edge: { none: "", end: "" },
    },
    compoundVariants: [
      { edge: "end", size: "sm", className: "-mr-2" },
      { edge: "end", size: "md", className: "-mr-2.5" },
      { edge: "end", size: "lg", className: "-mr-3" },
    ],
    defaultVariants: { size: "md", tone: "default", edge: "none" },
  },
);

export interface IconButtonProps
  extends
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof iconButtonVariants> {
  /** Every icon-only button is named for screen readers. */
  "aria-label": string;
  asChild?: boolean;
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ className, size, tone, edge, asChild, type, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        ref={ref}
        className={cn(iconButtonVariants({ size, tone, edge }), className)}
        {...(asChild ? {} : { type: type ?? "button" })}
        {...props}
      />
    );
  },
);
IconButton.displayName = "IconButton";

/** A text-only action beside a heading ("Clear", "See all", "Reset"). */
export const TextAction = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean }
>(({ className, asChild, type, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      ref={ref}
      className={cn(
        "inline-flex min-h-8 items-center gap-1 rounded-full text-meta font-semibold text-fg transition-opacity duration-fast hover:opacity-70 disabled:opacity-45 [&_svg]:size-3.5",
        className,
      )}
      {...(asChild ? {} : { type: type ?? "button" })}
      {...props}
    />
  );
});
TextAction.displayName = "TextAction";

/**
 * The page's main "add" action on phones: a round white button floating bottom-right, above
 * the bottom tabs. Wider screens put the action in the page header instead, clear of content.
 */
export const Fab = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & { "aria-label": string }
>(({ className, type, ...props }, ref) => (
  <button
    ref={ref}
    type={type ?? "button"}
    className={cn(
      "fixed bottom-[calc(theme(spacing.bottom-nav)+16px+env(safe-area-inset-bottom))] right-[max(20px,env(safe-area-inset-right))] z-30 grid size-14 animate-pop-in place-items-center rounded-full bg-fg text-bg shadow-md transition-[transform,background-color] duration-fast ease-out hover:bg-fg/90 active:scale-95 md:hidden [&_svg]:size-6",
      className,
    )}
    {...props}
  />
));
Fab.displayName = "Fab";

/**
 * A detail page's main action in a footer pinned to the bottom of a phone screen, like the
 * app's "Edit entry". The footer is solid, with a short fade above it, so the button never
 * sits on top of text.
 */
export function PhoneActionBar({ children }: { children: React.ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 animate-rise-in bg-bg px-5 pb-[calc(12px+env(safe-area-inset-bottom))] pt-2">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-full h-6 bg-gradient-to-t from-bg to-transparent"
      />
      {children}
    </div>
  );
}

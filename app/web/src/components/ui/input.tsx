import * as React from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** A quiet filled field with no outline; focus brightens the fill instead. */
const fieldClass =
  "w-full rounded-md border border-transparent bg-field px-4 text-body text-fg outline-none transition-[background-color,border-color] duration-fast placeholder:text-fg-muted hover:bg-field-focus/60 focus:bg-field-focus focus-visible:ring-0 focus-visible:ring-offset-0 disabled:opacity-50 aria-[invalid=true]:border-danger/70";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.ComponentProps<"input">
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(fieldClass, "h-control-lg", className)}
    {...props}
  />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.ComponentProps<"textarea">
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      fieldClass,
      "min-h-28 resize-none py-3.5 leading-6",
      className,
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

/** A labelled field: the label sits above, a hint or error below. */
export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  hint?: React.ReactNode;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-2", className)}>
      <label htmlFor={htmlFor} className="text-label text-fg">
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-meta text-fg-muted">{hint}</p>
      ) : null}
    </div>
  );
}

type SearchFieldProps = Omit<
  React.ComponentProps<"input">,
  "size" | "onChange"
> & {
  value: string;
  onValueChange: (value: string) => void;
  /** Leading icon; a magnifier unless a screen needs another (a tag, a calendar). */
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  containerClassName?: string;
};

/** The one search field: a pill with a leading icon that brightens while typing. */
export const SearchField = React.forwardRef<HTMLInputElement, SearchFieldProps>(
  (
    {
      className,
      containerClassName,
      value,
      onValueChange,
      onKeyDown,
      icon: Icon = Search,
      ...props
    },
    ref,
  ) => (
    <div
      className={cn(
        "group relative flex h-control-md min-w-0 items-center gap-2.5 rounded-full bg-field pl-4 pr-1.5 transition-colors duration-fast focus-within:bg-field-focus hover:bg-field-focus/60",
        containerClassName,
      )}
    >
      <Icon
        className="size-[17px] shrink-0 text-fg-muted transition-colors duration-fast group-focus-within:text-fg"
        strokeWidth={1.9}
      />
      <input
        ref={ref}
        type="search"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.preventDefault();
            onValueChange("");
          }
          onKeyDown?.(event);
        }}
        className={cn(
          "h-full min-w-0 flex-1 bg-transparent text-body text-fg outline-none placeholder:text-fg-muted focus-visible:ring-0 focus-visible:ring-offset-0 [&::-webkit-search-cancel-button]:hidden",
          className,
        )}
        {...props}
      />
      {value ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onValueChange("")}
          className="grid size-8 shrink-0 animate-fade-in place-items-center rounded-full text-fg-muted transition-colors duration-fast hover:bg-line hover:text-fg"
        >
          <X className="size-[15px]" strokeWidth={2.2} />
        </button>
      ) : (
        <span className="size-8 shrink-0" aria-hidden="true" />
      )}
    </div>
  ),
);
SearchField.displayName = "SearchField";

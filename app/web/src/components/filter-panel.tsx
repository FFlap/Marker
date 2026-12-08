import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  SlidersHorizontal,
  Star,
} from "lucide-react";
import { Button, IconButton, TextAction } from "@/components/ui/button";
import { CheckOption, Radio, RadioOption } from "@/components/ui/controls";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/menu";
import type { LibraryFilters } from "@/lib/library-filters";
import { useMediaQuery } from "@/hooks/use-media-query";
import { libraryStatusLabels, libraryStatuses } from "@/lib/library-status";
import { cn } from "@/lib/utils";

type Option = { value: string; label: string };

export type FilterSection =
  | {
      kind: "single";
      key: string;
      label: string;
      options: readonly Option[];
      value: string;
      defaultValue: string;
      onChange: (value: string) => void;
    }
  | {
      kind: "multi";
      key: string;
      label: string;
      options: readonly Option[];
      values: readonly string[];
      onChange: (values: string[]) => void;
    }
  | {
      kind: "rating";
      key: string;
      label: string;
      value: number;
      onChange: (value: number) => void;
    };

export const NO_FILTERS: LibraryFilters = {
  media: "all",
  minimum: 0,
  status: "all",
  tags: [],
};

/** Type, Status and Rating: the filters every list of titles offers. */
export function titleFilterSections(
  filters: LibraryFilters,
  setFilters: (update: (current: LibraryFilters) => LibraryFilters) => void,
): FilterSection[] {
  return [
    {
      kind: "single",
      key: "media",
      label: "Type",
      options: [
        { value: "all", label: "All types" },
        { value: "movie", label: "Movies" },
        { value: "tv", label: "TV shows" },
        { value: "anime", label: "Anime" },
      ],
      value: filters.media,
      defaultValue: "all",
      onChange: (value) =>
        setFilters((current) => ({
          ...current,
          media: value as LibraryFilters["media"],
        })),
    },
    {
      kind: "single",
      key: "status",
      label: "Status",
      options: [
        { value: "all", label: "All statuses" },
        ...libraryStatuses.map((value) => ({
          value,
          label: libraryStatusLabels[value],
        })),
      ],
      value: filters.status,
      defaultValue: "all",
      onChange: (value) =>
        setFilters((current) => ({
          ...current,
          status: value as LibraryFilters["status"],
        })),
    },
    {
      kind: "rating",
      key: "rating",
      label: "Rating",
      value: filters.minimum,
      onChange: (minimum) => setFilters((current) => ({ ...current, minimum })),
    },
  ];
}

export const ratingLabel = (value: number) =>
  value ? (value === 5 ? "5★ only" : `${value}★ & up`) : "Any rating";

function isDefault(section: FilterSection) {
  if (section.kind === "single") return section.value === section.defaultValue;
  if (section.kind === "multi") return section.values.length === 0;
  return section.value === 0;
}

function summary(section: FilterSection) {
  if (section.kind === "single")
    return (
      section.options.find((option) => option.value === section.value)?.label ??
      ""
    );
  if (section.kind === "multi")
    return section.values.length
      ? section.values.join(", ")
      : `Any ${section.label.toLowerCase().replace(/s$/u, "")}`;
  return ratingLabel(section.value);
}

function reset(section: FilterSection) {
  if (section.kind === "single") section.onChange(section.defaultValue);
  else if (section.kind === "multi") section.onChange([]);
  else section.onChange(0);
}

const optionRowClass =
  "flex min-h-12 w-full items-center gap-3 rounded-md px-3 text-left text-body font-medium text-fg transition-colors duration-fast hover:bg-line";

function OptionPage({ section }: { section: FilterSection }) {
  if (section.kind === "rating")
    return (
      <div
        role="radiogroup"
        aria-label={section.label}
        className="grid gap-0.5"
      >
        {[0, 1, 2, 3, 4, 5].map((rating) => (
          <RadioOption
            key={rating}
            name={`filter-${section.key}`}
            checked={section.value === rating}
            ariaLabel={ratingLabel(rating)}
            onSelect={() => section.onChange(rating)}
            className={optionRowClass}
          >
            <span className="flex flex-1 items-center gap-1">
              {rating
                ? [1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      aria-hidden="true"
                      className={cn(
                        "size-4",
                        star <= rating ? "text-fg" : "text-fg-faint",
                      )}
                      fill={star <= rating ? "currentColor" : "none"}
                      strokeWidth={1.6}
                    />
                  ))
                : "Any rating"}
              {rating > 0 && rating < 5 && (
                <span className="ml-1.5 text-meta text-fg-muted">& up</span>
              )}
            </span>
            <Radio selected={section.value === rating} />
          </RadioOption>
        ))}
      </div>
    );
  if (section.kind === "single")
    return (
      <div
        role="radiogroup"
        aria-label={section.label}
        className="grid gap-0.5"
      >
        {section.options.map((option) => (
          <RadioOption
            key={option.value}
            name={`filter-${section.key}`}
            checked={section.value === option.value}
            onSelect={() => section.onChange(option.value)}
            className={optionRowClass}
          >
            <span className="flex-1 truncate">{option.label}</span>
            <Radio selected={section.value === option.value} />
          </RadioOption>
        ))}
      </div>
    );
  const selected = new Set(section.values.map((value) => value.toLowerCase()));
  return (
    <fieldset className="grid gap-0.5">
      <legend className="sr-only">{section.label}</legend>
      {section.options.map((option) => {
        const on = selected.has(option.value.toLowerCase());
        return (
          <CheckOption
            key={option.value}
            checked={on}
            onToggle={() =>
              section.onChange(
                on
                  ? section.values.filter(
                      (value) =>
                        value.toLowerCase() !== option.value.toLowerCase(),
                    )
                  : [...section.values, option.value],
              )
            }
            className={optionRowClass}
          >
            <span className="flex-1 truncate">{option.label}</span>
            <span
              aria-hidden="true"
              className={cn(
                "grid size-[22px] place-items-center rounded-full border-1.5 transition-colors duration-fast",
                on ? "border-fg bg-fg text-bg" : "border-control",
              )}
            >
              {on && <Check className="size-3.5" strokeWidth={3} />}
            </span>
          </CheckOption>
        );
      })}
    </fieldset>
  );
}

/**
 * Sort and filter in a popover: a row per filter showing its current value, which slides
 * into its options. "Done" closes it; "Reset" appears only when something is set.
 */
export function FilterPanel({
  title,
  sections,
  label,
  className,
}: {
  title: string;
  sections: FilterSection[];
  /** The trigger's accessible name. */
  label: string;
  /** For the trigger, such as pulling it to a header's edge. */
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<string>();
  // Wider than a phone, the panel is a popover rather than a dialog.
  const popover = useMediaQuery("(min-width: 640px)");
  const current = sections.find((section) => section.key === page);
  const active = sections.some((section) => !isDefault(section));
  const canReset = current ? !isDefault(current) : active;
  const views = useRef<HTMLDivElement>(null);
  // Opening a section or going back removes the focused button, so focus moves with the view:
  // into the section's first option, or back to the row it was opened from.
  const goTo = (next: string | undefined) => {
    const from = page;
    setPage(next);
    window.requestAnimationFrame(() => {
      const root = views.current;
      const target =
        next === undefined
          ? from !== undefined
            ? root?.querySelector<HTMLElement>(
                `[data-filter-section="${CSS.escape(from)}"]`,
              )
            : undefined
          : root?.querySelector<HTMLElement>("input, button");
      target?.focus();
    });
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setPage(undefined);
      }}
    >
      <PopoverTrigger asChild>
        <IconButton
          aria-label={active ? `${label}, filters on` : label}
          className={className}
        >
          <SlidersHorizontal strokeWidth={1.9} />
          {active && (
            <span
              aria-hidden="true"
              className="absolute right-2 top-2 size-1.5 rounded-full bg-fg"
            />
          )}
        </IconButton>
      </PopoverTrigger>
      <PopoverContent
        aria-label={title}
        className="flex max-h-[min(560px,calc(100dvh-120px))] flex-col"
      >
        <div className="flex min-h-14 items-center gap-1 px-3 pt-1">
          {current ? (
            <IconButton
              size="sm"
              aria-label="Back to all filters"
              onClick={() => goTo(undefined)}
            >
              <ArrowLeft strokeWidth={2} />
            </IconButton>
          ) : null}
          <h2
            className={cn(
              "flex-1 truncate text-dialog-title text-fg",
              !current && "pl-2",
            )}
          >
            {current?.label ?? title}
          </h2>
          {canReset && (
            <TextAction
              className="animate-fade-in px-2"
              onClick={() =>
                current ? reset(current) : sections.forEach(reset)
              }
            >
              {current ? "Reset" : "Reset all"}
            </TextAction>
          )}
        </div>
        <div
          ref={views}
          className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1.5"
        >
          {current ? (
            <div key={current.key} className="animate-slide-in-right">
              <OptionPage section={current} />
            </div>
          ) : (
            <div
              key="rows"
              className={cn(
                "grid gap-0.5",
                page === undefined && "animate-slide-in-left",
              )}
            >
              {sections.map((section) => (
                <button
                  key={section.key}
                  type="button"
                  data-filter-section={section.key}
                  onClick={() => goTo(section.key)}
                  className="group flex min-h-14 w-full items-center gap-3 rounded-md px-3 text-left transition-colors duration-fast hover:bg-line"
                >
                  <span className="grid min-w-0 flex-1 gap-0.5">
                    <span className="text-body font-medium text-fg">
                      {section.label}
                    </span>
                    <span
                      className={cn(
                        "truncate text-meta",
                        isDefault(section)
                          ? "text-fg-muted"
                          : "text-fg-secondary",
                      )}
                    >
                      {summary(section)}
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-[18px] text-fg-muted transition-transform duration-fast group-hover:translate-x-0.5"
                    strokeWidth={1.8}
                  />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="p-3">
          {/* Choices apply as they're made, so Done only closes. In the phone dialog it is the
              main action; in a popover, which a click outside also closes, it stays quiet. */}
          <PopoverClose asChild>
            <Button
              size="md"
              variant={popover ? "outline" : "primary"}
              className="w-full"
            >
              Done
            </Button>
          </PopoverClose>
        </div>
      </PopoverContent>
      {/* Phones dim the page behind the panel, like a dialog's backdrop. It lives on the body,
          as the header's blur would otherwise hold a fixed layer inside the header. */}
      {typeof document !== "undefined" &&
        createPortal(
          <div
            aria-hidden="true"
            className={cn(
              "fixed inset-0 z-40 bg-scrim backdrop-blur-[2px] transition-[opacity,visibility] duration-base ease-out sm:hidden",
              open
                ? "visible opacity-100"
                : "pointer-events-none invisible opacity-0",
            )}
          />,
          document.body,
        )}
    </Popover>
  );
}

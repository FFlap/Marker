import { useState, type ReactNode } from "react";
import { Ban, Bookmark, Clock3, Eye, Tag, X } from "lucide-react";
import { Chip } from "@/components/ui/content";
import {
  Segmented,
  StarRating,
  Stepper,
  SwitchRow,
} from "@/components/ui/controls";
import { normalizeTag } from "@/lib/library-filters";
import type { WebLibraryItem } from "@/types";

export type EntryDraft = {
  status: WebLibraryItem["status"];
  rating?: number;
  timesWatched: number;
  tags: string[];
  /** A watched show also listed under Watching (manual mode only). */
  alsoWatching?: boolean;
};
const emptySuggestions: string[] = [];

export const ENTRY_STATUS_OPTIONS = [
  { value: "watched", label: "Watched", icon: Eye },
  { value: "watching", label: "Watching", icon: Clock3 },
  { value: "watchlist", label: "Watchlist", icon: Bookmark },
  { value: "dropped", label: "Dropped", icon: Ban },
] as const satisfies readonly {
  value: WebLibraryItem["status"];
  label: string;
  icon: unknown;
}[];

/** A labelled block in an editing dialog. */
export function ControlSection({
  label,
  children,
  trailing,
}: {
  label: string;
  children?: ReactNode;
  trailing?: ReactNode;
}) {
  return (
    <section className="grid gap-3">
      <div className="flex min-h-control-sm items-center justify-between gap-3">
        <h3 className="text-row-title text-fg">{label}</h3>
        {trailing}
      </div>
      {children}
    </section>
  );
}

export function RatingControl({
  value,
  onChange,
}: {
  value?: number;
  onChange: (value?: number) => void;
}) {
  return (
    <ControlSection label="Rating">
      <StarRating value={value} onChange={onChange} size="lg" />
    </ControlSection>
  );
}

/** Tags: a filled field (Enter adds), chosen tags as outlined chips, then suggestions. */
export function TagEditor({
  tags,
  suggestions = emptySuggestions,
  onChange,
  onInputChange,
}: {
  tags: string[];
  suggestions?: string[];
  onChange: (tags: string[]) => void;
  onInputChange?: (value: string) => void;
}) {
  const [tagText, setTagText] = useState("");
  const selected = new Set(tags.map(normalizeTag));
  const typed = normalizeTag(tagText);
  // An entry holds at most 20 tags, as the server allows; a full one offers nothing to add.
  const full = tags.length >= 20;
  const offered = (full ? [] : suggestions)
    .filter((tag) => !selected.has(normalizeTag(tag)))
    .filter((tag) => !typed || normalizeTag(tag).includes(typed))
    .slice(0, 6);
  const setText = (value: string) => {
    setTagText(value);
    onInputChange?.(value);
  };
  const addTag = (value = tagText) => {
    if (full) return;
    const tag = value.trim();
    if (tag && !selected.has(normalizeTag(tag))) onChange([...tags, tag]);
    setText("");
  };
  return (
    <ControlSection label="Tags">
      <div className="group flex h-control-md items-center gap-2.5 rounded-full bg-field pl-4 pr-2 transition-colors duration-fast focus-within:bg-field-focus hover:bg-field-focus/60">
        <Tag
          className="size-4 shrink-0 text-fg-muted group-focus-within:text-fg"
          strokeWidth={1.9}
        />
        <input
          aria-label="Add a tag"
          value={tagText}
          maxLength={40}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            // Enter adds the tag; a comma is part of it, as the server allows.
            if (event.key === "Enter") {
              event.preventDefault();
              addTag();
            }
            if (event.key === "Backspace" && !tagText && tags.length)
              onChange(tags.slice(0, -1));
          }}
          placeholder="Add a tag"
          className="h-full min-w-0 flex-1 bg-transparent text-body text-fg outline-none placeholder:text-fg-muted focus-visible:ring-0 focus-visible:ring-offset-0"
        />
        {tagText.trim() && !full && (
          <button
            type="button"
            onClick={() => addTag()}
            className="h-8 animate-fade-in rounded-full px-3 text-meta font-semibold text-fg transition-colors duration-fast hover:bg-line"
          >
            Add
          </button>
        )}
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <button
              type="button"
              key={tag}
              aria-label={`Remove ${tag} tag`}
              onClick={() =>
                onChange(tags.filter((candidate) => candidate !== tag))
              }
              className="inline-flex h-[30px] animate-fade-in items-center gap-1.5 rounded-full border border-line-strong pl-3 pr-2 text-meta font-medium text-fg transition-colors duration-fast hover:border-control"
            >
              {tag}
              <X className="size-3.5 text-fg-muted" strokeWidth={2.2} />
            </button>
          ))}
        </div>
      )}
      {full && (
        <p className="text-meta text-fg-muted">
          An entry can have up to 20 tags. Remove one to add another.
        </p>
      )}
      {offered.length > 0 && (
        <div className="grid gap-2">
          <span className="text-meta text-fg-muted">Suggested</span>
          <div className="flex flex-wrap gap-1.5">
            {offered.map((tag) => (
              <Chip
                key={tag}
                variant="suggestion"
                onClick={() => addTag(tag)}
                aria-label={`Add ${tag} tag`}
              >
                {tag}
              </Chip>
            ))}
          </div>
        </div>
      )}
    </ControlSection>
  );
}

export function LibraryEntryControls({
  value,
  suggestions = emptySuggestions,
  onChange,
  onTagInputChange,
  mode = "update",
  initialStatus,
  offerAlsoWatching = false,
  watchedHint,
}: {
  value: EntryDraft;
  suggestions?: string[];
  onChange: (value: EntryDraft) => void;
  onTagInputChange?: (value: string) => void;
  mode?: "add" | "update";
  /** The saved status, so the hint only shows when changing to Watched. */
  initialStatus?: EntryDraft["status"];
  offerAlsoWatching?: boolean;
  watchedHint?: string;
}) {
  const updateStatus = (status: EntryDraft["status"]) =>
    onChange({
      ...value,
      status,
      alsoWatching: status === "watched" ? value.alsoWatching : undefined,
      timesWatched:
        status === "watched"
          ? Math.max(1, value.timesWatched)
          : mode === "add" && (status === "watchlist" || status === "dropped")
            ? 0
            : value.timesWatched,
    });

  return (
    // A little tighter on phones, so the whole form fits above the dialog's footer.
    <div className="grid gap-5 sm:gap-7">
      <ControlSection label="Status">
        <Segmented
          label="Status"
          options={ENTRY_STATUS_OPTIONS}
          value={value.status}
          onChange={updateStatus}
        />
        {value.status === "watched" &&
          initialStatus !== "watched" &&
          watchedHint && (
            <p className="animate-fade-in text-meta text-fg-muted">
              {watchedHint}
            </p>
          )}
      </ControlSection>
      {value.status === "watched" && (
        <div className="-mt-2 grid animate-rise-in gap-1 sm:-mt-3">
          {offerAlsoWatching && (
            <div className="-mx-4">
              <SwitchRow
                label="Also in Watching"
                detail="Turn off when you’re caught up"
                checked={Boolean(value.alsoWatching)}
                onCheckedChange={(alsoWatching) =>
                  onChange({
                    ...value,
                    alsoWatching: alsoWatching || undefined,
                  })
                }
              />
            </div>
          )}
          <div className="flex min-h-control-md items-center justify-between gap-3">
            <h3 className="text-row-title text-fg">Times watched</h3>
            <Stepper
              label="Times watched"
              value={value.timesWatched}
              min={1}
              max={99}
              onChange={(timesWatched) => onChange({ ...value, timesWatched })}
            />
          </div>
        </div>
      )}
      <RatingControl
        value={value.rating}
        onChange={(rating) => onChange({ ...value, rating })}
      />
      <TagEditor
        tags={value.tags}
        suggestions={suggestions}
        onInputChange={onTagInputChange}
        onChange={(tags) => onChange({ ...value, tags })}
      />
    </div>
  );
}

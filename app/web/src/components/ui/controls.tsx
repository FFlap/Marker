import * as React from "react";
import { Link, type LinkProps } from "@tanstack/react-router";
import { ChevronRight, Minus, Plus, Star } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * One choice of a radio group: a native radio, visually hidden, inside the row or segment
 * that shows it. Arrow keys move between the choices of one `name`.
 */
export function RadioOption({
  name,
  checked,
  onSelect,
  disabled,
  ariaLabel,
  className,
  children,
}: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        "cursor-pointer has-[:disabled]:cursor-default has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-fg/70",
        className,
      )}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={onSelect}
        className="sr-only"
      />
      {children}
    </label>
  );
}

/** One option of a set that can each be on or off: a native checkbox inside its row. */
export function CheckOption({
  checked,
  onToggle,
  disabled,
  ariaLabel,
  className,
  children,
}: {
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        "cursor-pointer has-[:disabled]:cursor-default has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-fg/70",
        className,
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={onToggle}
        className="sr-only"
      />
      {children}
    </label>
  );
}

/**
 * A segmented control whose white thumb slides to the selection. Labels never change size
 * or weight when selected; only their color does.
 */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  label,
  disabled = false,
  className,
}: {
  options: readonly {
    value: T;
    label: string;
    ariaLabel?: string;
    icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }[];
  value: T;
  onChange: (value: T) => void;
  /** Names the group for screen readers. */
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  const index = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const stacked = options.some((option) => option.icon);
  const name = React.useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "relative grid bg-field p-1",
        stacked ? "rounded-lg" : "rounded-full",
        disabled && "opacity-45",
        className,
      )}
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
      }}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute bottom-1 left-1 top-1 bg-fg transition-transform duration-base ease-out",
          stacked ? "rounded-md" : "rounded-full",
        )}
        style={{
          width: `calc((100% - 8px) / ${options.length})`,
          transform: `translateX(${index * 100}%)`,
        }}
      />
      {options.map((option) => {
        const selected = option.value === value;
        const Icon = option.icon;
        return (
          <RadioOption
            key={String(option.value)}
            name={name}
            checked={selected}
            ariaLabel={option.ariaLabel}
            disabled={disabled}
            onSelect={() => onChange(option.value)}
            className={cn(
              "relative z-10 flex min-w-0 items-center justify-center rounded-full px-2 text-meta font-semibold transition-colors duration-base ease-out",
              stacked
                ? "min-h-[60px] flex-col gap-1.5 rounded-md"
                : "min-h-control-sm",
              selected ? "text-bg" : "text-fg-secondary hover:text-fg",
            )}
          >
            {Icon && (
              <Icon
                aria-hidden="true"
                className="size-[18px]"
                strokeWidth={1.9}
              />
            )}
            <span className="truncate">{option.label}</span>
          </RadioOption>
        );
      })}
    </div>
  );
}

/**
 * The on/off switch. Off is an outlined, still-active control; on is solid white. The thumb
 * slides between them.
 */
export function Switch({
  checked,
  onCheckedChange,
  label,
  disabled,
  loading,
  className,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  /** The saved value hasn't loaded: the switch keeps its place but shows no state. */
  loading?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={loading ? undefined : checked}
      aria-label={label}
      disabled={disabled || loading}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex h-[26px] w-[46px] shrink-0 items-center rounded-full border-1.5 p-[1.5px] transition-colors duration-base ease-out disabled:cursor-default",
        checked ? "border-fg bg-fg" : "border-control bg-transparent",
        loading && "opacity-0",
        disabled && !loading && "opacity-45",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-5 rounded-full transition-[transform,background-color] duration-base ease-out",
          checked ? "translate-x-5 bg-bg" : "translate-x-0 bg-fg-secondary",
        )}
      />
    </button>
  );
}

const rowClass =
  "group flex min-h-14 w-full items-center gap-3.5 rounded-md px-4 py-3 text-left transition-colors duration-fast";

function RowCopy({
  label,
  detail,
  quiet = false,
}: {
  label: string;
  detail?: React.ReactNode;
  /** A row that isn't the selected one, in a list that selects. */
  quiet?: boolean;
}) {
  return (
    <span className="grid min-w-0 flex-1 gap-0.5">
      <span
        className={cn(
          "truncate text-row-title font-medium transition-colors duration-fast",
          quiet ? "text-fg-secondary group-hover:text-fg" : "text-fg",
        )}
      >
        {label}
      </span>
      {detail ? (
        <span className="text-meta text-fg-muted">{detail}</span>
      ) : null}
    </span>
  );
}

function RowIcon({
  icon: Icon,
  tone = "default",
}: {
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  tone?: "default" | "danger" | "selected";
}) {
  if (!Icon) return null;
  return (
    <Icon
      className={cn(
        "size-5 shrink-0 transition-colors duration-fast",
        tone === "danger" && "text-danger",
        tone === "selected" && "text-fg",
        tone === "default" && "text-fg-secondary",
      )}
      strokeWidth={1.8}
    />
  );
}

/** A row with a switch; the whole row toggles it. */
export function SwitchRow({
  label,
  detail,
  checked,
  onCheckedChange,
  icon,
  disabled,
  loading,
}: {
  label: string;
  detail?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  disabled?: boolean;
  loading?: boolean;
}) {
  const id = React.useId();
  return (
    // A label: clicking anywhere on the row presses the switch inside it.
    <label
      className={cn(
        rowClass,
        !disabled && !loading && "cursor-pointer hover:bg-surface",
      )}
    >
      <RowIcon icon={icon} />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span id={id} className="text-row-title font-medium text-fg">
          {label}
        </span>
        {detail ? (
          <span className="text-meta text-fg-muted">{detail}</span>
        ) : null}
      </span>
      <Switch
        checked={checked}
        onCheckedChange={onCheckedChange}
        label={label}
        disabled={disabled}
        loading={loading}
      />
    </label>
  );
}

/** A row that leads to another page, its current setting summarised under it. */
export function ListRowLink({
  label,
  detail,
  icon,
  className,
  chevron = true,
  selected,
  ...link
}: LinkProps & {
  label: string;
  detail?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  className?: string;
  /** Off where the row selects a pane beside the list instead of opening a page. */
  chevron?: boolean;
  /**
   * Set where the list selects a pane beside it: the open row takes the soft pill that marks
   * the current page in the navigation, and the others step back.
   */
  selected?: boolean;
}) {
  return (
    <Link
      {...link}
      className={cn(
        rowClass,
        selected ? "bg-elevated" : "hover:bg-surface",
        className,
      )}
    >
      <RowIcon icon={icon} tone={selected ? "selected" : "default"} />
      <RowCopy label={label} detail={detail} quiet={selected === false} />
      {chevron && (
        <ChevronRight
          className="size-[18px] shrink-0 text-fg-muted transition-transform duration-fast group-hover:translate-x-0.5"
          strokeWidth={1.8}
        />
      )}
    </Link>
  );
}

/** A row that runs an action (Sign out, Remove). */
export function ListRowButton({
  label,
  detail,
  icon,
  tone = "default",
  onClick,
  disabled,
}: {
  label: string;
  detail?: string;
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  tone?: "default" | "danger";
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(rowClass, "hover:bg-surface disabled:opacity-45")}
    >
      <RowIcon icon={icon} tone={tone} />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span
          className={cn(
            "truncate text-row-title font-medium",
            tone === "danger" ? "text-danger" : "text-fg",
          )}
        >
          {label}
        </span>
        {detail ? (
          <span className="text-meta text-fg-muted">{detail}</span>
        ) : null}
      </span>
    </button>
  );
}

/** A plain run of rows: no card and no dividers, just spacing. */
export function ListGroup({
  title,
  children,
  className,
}: {
  title?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("grid gap-1.5", className)}>
      {title ? <h2 className="text-section-title text-fg">{title}</h2> : null}
      {/* Rows' hover fills reach past the column so their icons and text line up with it. */}
      <div className="-mx-4 grid">{children}</div>
    </section>
  );
}

/** The one radio mark: a ring that gains a dot. The row around it carries the role. */
export function Radio({ selected }: { selected: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-[22px] shrink-0 place-items-center rounded-full border-1.5 transition-colors duration-fast",
        selected ? "border-2 border-fg" : "border-control",
      )}
    >
      <span
        className={cn(
          "size-2.5 rounded-full bg-fg transition-transform duration-base ease-out",
          selected ? "scale-100" : "scale-0",
        )}
      />
    </span>
  );
}

/** − count + for small whole numbers (times watched). */
export function Stepper({
  value,
  onChange,
  min = 0,
  max = 999,
  label,
  disabled,
}: {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  label: string;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="flex items-center gap-1">
      <legend className="sr-only">{label}</legend>
      <button
        type="button"
        aria-label={`Decrease ${label.toLowerCase()}`}
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
        className="grid size-icon-md place-items-center rounded-full text-fg transition-colors duration-fast hover:bg-elevated disabled:text-fg-faint disabled:hover:bg-transparent"
      >
        <Minus className="size-[18px]" strokeWidth={1.9} />
      </button>
      <output
        aria-live="polite"
        className={cn(
          "w-8 text-center text-row-title tabular-nums",
          value === 0 ? "text-fg-muted" : "text-fg",
        )}
      >
        {value}
      </output>
      <button
        type="button"
        aria-label={`Increase ${label.toLowerCase()}`}
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
        className="grid size-icon-md place-items-center rounded-full text-fg transition-colors duration-fast hover:bg-elevated disabled:text-fg-faint disabled:hover:bg-transparent"
      >
        <Plus className="size-[18px]" strokeWidth={1.9} />
      </button>
    </fieldset>
  );
}

/**
 * Five stars in half steps. Hovering previews a value; clicking the left half of a star
 * gives a half star. Clicking the current value clears it.
 */
export function StarRating({
  value,
  onChange,
  size = "md",
}: {
  value: number | undefined;
  onChange: (value: number | undefined) => void;
  size?: "md" | "lg";
}) {
  const [hover, setHover] = React.useState<number>();
  const shown = hover ?? value ?? 0;
  const starClass = size === "lg" ? "size-9" : "size-7";
  return (
    // Stars sit centred like the app's; the readout hangs off their right edge so it never
    // shifts them.
    <fieldset className="flex justify-center">
      <legend className="sr-only">Rating</legend>
      <span
        className="relative flex items-center gap-2"
        onPointerLeave={() => setHover(undefined)}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const full = shown >= star;
          const half = !full && shown >= star - 0.5;
          return (
            <span key={star} className={cn("relative", starClass)}>
              {/* A half star is two halves of one glyph, cut down the middle: the filled star on
                  the left, the grey outline of an empty star on the right, with no overlap. */}
              <Star
                aria-hidden="true"
                className={cn(
                  "absolute inset-0 size-full text-control",
                  full && "text-fg",
                  half && "[clip-path:inset(0_0_0_50%)]",
                )}
                strokeWidth={1.4}
                fill={full ? "currentColor" : "none"}
              />
              {half && (
                <Star
                  aria-hidden="true"
                  className="absolute inset-0 size-full text-fg [clip-path:inset(0_50%_0_0)]"
                  strokeWidth={1.4}
                  fill="currentColor"
                />
              )}
              {[star - 0.5, star].map((candidate) => (
                <button
                  key={candidate}
                  type="button"
                  aria-pressed={value === candidate}
                  aria-label={`${candidate} ${candidate === 1 ? "star" : "stars"}`}
                  onPointerEnter={() => setHover(candidate)}
                  onFocus={() => setHover(candidate)}
                  onBlur={() => setHover(undefined)}
                  onClick={() =>
                    onChange(value === candidate ? undefined : candidate)
                  }
                  className={cn(
                    "absolute inset-y-0 w-1/2 rounded-full",
                    candidate === star ? "right-0" : "left-0",
                  )}
                />
              ))}
            </span>
          );
        })}
        <span
          className="absolute left-full ml-3 text-label tabular-nums text-fg-secondary"
          aria-hidden="true"
        >
          {shown ? shown.toFixed(1) : ""}
        </span>
      </span>
    </fieldset>
  );
}

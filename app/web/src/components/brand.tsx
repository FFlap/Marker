import { cn } from "@/lib/utils";

/** The Marker mark (a white rounded square with an underlined "m") and, unless compact, the name. */
export function Brand({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  return (
    <span className={cn("flex items-center gap-3", className)}>
      <span className="relative grid size-9 shrink-0 place-items-center rounded-sm bg-fg text-bg">
        <span
          aria-hidden="true"
          className="-translate-y-px text-section-title-lg leading-none"
        >
          m
        </span>
        <span
          aria-hidden="true"
          className="absolute bottom-1.5 h-0.5 w-3 rounded-full bg-bg"
        />
      </span>
      {!compact && (
        <span className="text-row-title font-bold tracking-[-0.03em] text-fg">
          Marker
        </span>
      )}
    </span>
  );
}

import marker from "@/assets/marker.svg";
import { cn } from "@/lib/utils";

/**
 * The Marker wordmark. `compact` clips it to the square mark at its start; the clip
 * animates, so a collapsing sidebar trims the name away without moving the mark.
 */
export function Brand({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn("flex h-9 items-center", className)}>
      <div
        className={cn(
          "overflow-hidden transition-[width] duration-slow ease-out",
          compact ? "w-7" : "w-wordmark",
        )}
      >
        <img src={marker} alt="Marker" className="h-7 w-auto max-w-none" />
      </div>
    </div>
  );
}

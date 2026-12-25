import { useRef, useState } from "react";
import * as SliderPrimitive from "@radix-ui/react-slider";
import { cn } from "@/lib/utils";

/**
 * A discrete slider with a label under each stop; the current one is white. Dragging shows a
 * preview (through `onPreview`) and commits once on release.
 */
export function StepSlider({
  stops,
  index,
  onChange,
  onPreview,
  label,
  className,
}: {
  stops: readonly string[];
  index: number;
  onChange: (index: number) => void;
  onPreview?: (index: number | undefined) => void;
  label: string;
  className?: string;
}) {
  // The stop being dragged to. Radix commits on release only once its own value has moved, so
  // the thumb follows this during a pointer drag. Keys commit straight away and don't use it.
  const [dragged, setDragged] = useState<number>();
  const pointerDown = useRef(false);
  const shown = dragged ?? index;
  const settle = () => {
    pointerDown.current = false;
    setDragged(undefined);
    onPreview?.(undefined);
  };
  return (
    // Inset from the section's edges, as in the app, so an end stop's thumb isn't lost on the
    // track's rounded cap.
    <div className={cn("grid gap-3 px-3", className)}>
      <SliderPrimitive.Root
        min={0}
        max={stops.length - 1}
        step={1}
        value={[shown]}
        onPointerDown={() => {
          pointerDown.current = true;
        }}
        onValueChange={([next]) => {
          if (!pointerDown.current) return;
          setDragged(next);
          onPreview?.(next);
        }}
        onValueCommit={([next]) => {
          settle();
          if (next !== index) onChange(next);
        }}
        // A drag that ends where it started commits nothing, so release always settles.
        onPointerUp={settle}
        onPointerCancel={settle}
        className="relative flex h-control-md touch-none select-none items-center"
      >
        <SliderPrimitive.Track className="relative h-4 flex-1 overflow-hidden rounded-full border border-line-strong bg-surface">
          <SliderPrimitive.Range className="absolute h-full rounded-full bg-fg transition-[width] duration-fast" />
          {stops.map((stop, stopIndex) =>
            stopIndex === 0 || stopIndex === stops.length - 1 ? null : (
              <span
                key={stop}
                aria-hidden="true"
                className="absolute top-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-control"
                style={{ left: `${(stopIndex / (stops.length - 1)) * 100}%` }}
              />
            ),
          )}
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          // Radix gives the focusable thumb the slider role, so it carries the name.
          aria-label={label}
          aria-valuetext={stops[shown]}
          className="block h-7 w-2.5 cursor-grab rounded-full border-3 border-bg bg-fg transition-transform duration-fast hover:scale-110 active:cursor-grabbing"
        />
      </SliderPrimitive.Root>
      <div
        aria-hidden="true"
        className="grid px-0.5"
        style={{
          gridTemplateColumns: `repeat(${stops.length}, minmax(0, 1fr))`,
        }}
      >
        {stops.map((stop, stopIndex) => (
          <button
            key={stop}
            type="button"
            tabIndex={-1}
            onClick={() => stopIndex !== index && onChange(stopIndex)}
            className={cn(
              "text-meta font-medium transition-colors duration-base",
              stopIndex === 0
                ? "text-left"
                : stopIndex === stops.length - 1
                  ? "text-right"
                  : "text-center",
              stopIndex === shown
                ? "text-fg"
                : "text-fg-muted hover:text-fg-secondary",
            )}
          >
            {stop}
          </button>
        ))}
      </div>
    </div>
  );
}

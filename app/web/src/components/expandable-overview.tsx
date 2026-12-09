import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A synopsis clamped to a few lines, ending in an ellipsis. The whole block expands
 * and collapses it; nothing happens when it already fits.
 */
export function ExpandableOverview({
  text,
  lines = 4,
  className,
}: {
  text: string;
  lines?: number;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  // Becoming expandable moves the text into a button, which mounts a new paragraph; tracking the
  // element itself (not a ref) re-measures that one instead of the detached old one.
  const [element, setElement] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!element) return undefined;
    const measure = () => {
      if (expanded) return;
      setOverflows(element.scrollHeight > element.clientHeight + 1);
    };
    measure();
    document.fonts?.addEventListener("loadingdone", measure);
    const observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(measure);
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      document.fonts?.removeEventListener("loadingdone", measure);
    };
  }, [element, text, expanded]);

  // Inside the expand button the text is phrasing content, so a block span rather than a <p>.
  const interactive = overflows || expanded;
  const Text = interactive ? "span" : "p";
  const body = (
    <Text
      ref={setElement}
      className={cn(
        "block whitespace-pre-line text-body text-fg-secondary",
        !expanded && "overflow-hidden",
      )}
      style={
        expanded
          ? undefined
          : {
              display: "-webkit-box",
              WebkitBoxOrient: "vertical",
              WebkitLineClamp: lines,
            }
      }
    >
      {text}
    </Text>
  );
  if (!interactive) return <div className={className}>{body}</div>;
  // No aria-label: the button is named by its own text, the synopsis and "Read more", so a
  // screen reader still reads the synopsis.
  return (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}
      className={cn(
        "-mx-2 block w-[calc(100%+16px)] rounded-md px-2 py-1 text-left transition-colors duration-fast hover:bg-surface",
        className,
      )}
    >
      {body}
      <span className="mt-1.5 flex items-center gap-1 text-meta font-semibold text-fg">
        {expanded ? "Read less" : "Read more"}
        <ChevronDown
          aria-hidden="true"
          strokeWidth={2.4}
          className={cn(
            "size-3.5 transition-transform duration-base ease-out",
            expanded && "rotate-180",
          )}
        />
      </span>
    </button>
  );
}

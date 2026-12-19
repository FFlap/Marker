import { useEffect, useState, type RefObject } from "react";

export type ScrollEdges = { start: boolean; end: boolean };

/** Whether a sideways scroller is at its start and at its end, kept current as it scrolls. */
export function useScrollEdges(
  ref: RefObject<HTMLElement | null>,
  deps: readonly unknown[] = [],
) {
  const [edges, setEdges] = useState<ScrollEdges>({ start: true, end: true });
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const update = () =>
      setEdges({
        start: element.scrollLeft <= 2,
        end:
          element.scrollLeft + element.clientWidth >= element.scrollWidth - 2,
      });
    update();
    element.addEventListener("scroll", update, { passive: true });
    const observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(update);
    observer?.observe(element);
    return () => {
      element.removeEventListener("scroll", update);
      observer?.disconnect();
    };
    // The caller lists what changes the scroller's content.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, ...deps]);
  return edges;
}

/** Fades whichever edge has more to scroll to, so a cut-off item reads as "there's more". */
export const scrollFade = ({ start, end }: ScrollEdges) =>
  start && end
    ? undefined
    : `linear-gradient(to right, ${start ? "black" : "transparent"}, black 32px, black calc(100% - 48px), ${end ? "black" : "transparent"})`;

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEventHandler,
  type PointerEventHandler,
} from "react";

export type SortableLocation = {
  group: string;
  id: string;
  index: number;
};

type ActiveDrag = {
  pointerId: number;
  source: SortableLocation;
  target: SortableLocation;
  x: number;
  y: number;
};

type PendingDrag = {
  pointerId: number;
  source: SortableLocation;
  startX: number;
  startY: number;
};

const itemSelector = "[data-pointer-sortable-item]";
const groupSelector = "[data-pointer-sortable-group]";
/** How far a mouse moves before a press becomes a drag (shorter is still a click). */
const DRAG_THRESHOLD = 6;

function locationFromElement(
  element: Element | null,
): SortableLocation | undefined {
  const item = element?.closest<HTMLElement>(itemSelector);
  if (!item) return undefined;
  const {
    sortableGroup: group,
    sortableId: id,
    sortableIndex: index,
  } = item.dataset;
  const numericIndex = Number(index);
  if (!group || !id || !Number.isInteger(numericIndex)) return undefined;
  return { group, id, index: numericIndex };
}

function locationAtPoint(x: number, y: number): SortableLocation | undefined {
  const elements = document.elementsFromPoint(x, y);
  const direct = elements
    .map((element) => locationFromElement(element))
    .find((location) => location !== undefined);
  if (direct) return direct;

  const group = elements
    .map((element) => element.closest<HTMLElement>(groupSelector))
    .find((element) => element !== null);
  if (!group?.dataset.pointerSortableGroup) return undefined;
  const items = group.querySelectorAll<HTMLElement>(itemSelector);
  const last = items.item(items.length - 1);
  // Over a section's empty space: the end of that section.
  return last
    ? {
        ...locationFromElement(last)!,
        id: "",
        index: Number(last.dataset.sortableIndex) + 1,
      }
    : { group: group.dataset.pointerSortableGroup, id: "", index: 0 };
}

/**
 * Drag to reorder with a mouse or pen: press anywhere on an item and move a few pixels.
 * A short press stays a click. Touch keeps scrolling; touch screens reorder from each item's
 * menu instead.
 */
export function usePointerSortable({
  onMove,
}: {
  onMove: (source: SortableLocation, target: SortableLocation) => void;
}) {
  const drag = useRef<
    | { state: "idle" }
    | { state: "pending"; session: PendingDrag }
    | { state: "dragging"; session: ActiveDrag }
  >({ state: "idle" });
  const suppressClick = useRef(false);
  const autoScrollFrame = useRef<number | undefined>(undefined);
  const listenerAbort = useRef<AbortController | undefined>(undefined);
  const onMoveRef = useRef(onMove);
  const [activeId, setActiveId] = useState<string>();
  const [overId, setOverId] = useState<string>();
  const [overGroup, setOverGroup] = useState<string>();
  const [sourceGroup, setSourceGroup] = useState<string>();
  const [sourceIndex, setSourceIndex] = useState<number>();
  useLayoutEffect(() => {
    onMoveRef.current = onMove;
  }, [onMove]);

  const currentDrag = () =>
    drag.current.state === "dragging" ? drag.current.session : undefined;

  const stopAutoScroll = () => {
    if (autoScrollFrame.current !== undefined) {
      window.cancelAnimationFrame(autoScrollFrame.current);
      autoScrollFrame.current = undefined;
    }
  };

  const track = (location: SortableLocation) => {
    setOverId(location.id || undefined);
    setOverGroup(location.group);
  };

  const finish = (cancelled: boolean) => {
    const current = currentDrag();
    drag.current = { state: "idle" };
    listenerAbort.current?.abort();
    listenerAbort.current = undefined;
    stopAutoScroll();
    document.documentElement.classList.remove("pointer-sorting");
    setActiveId(undefined);
    setOverId(undefined);
    setOverGroup(undefined);
    setSourceGroup(undefined);
    setSourceIndex(undefined);
    if (!current) return;
    suppressClick.current = true;
    window.setTimeout(() => {
      suppressClick.current = false;
    }, 0);
    if (
      !cancelled &&
      (current.source.group !== current.target.group ||
        current.source.index !== current.target.index)
    ) {
      onMoveRef.current(current.source, current.target);
    }
  };

  const autoScroll = () => {
    autoScrollFrame.current = undefined;
    const current = currentDrag();
    if (!current) return;
    const edge = Math.min(96, window.innerHeight * 0.18);
    let speed = 0;
    if (current.y < edge) speed = -18 * (1 - Math.max(0, current.y) / edge);
    else if (current.y > window.innerHeight - edge) {
      speed = 18 * (1 - Math.max(0, window.innerHeight - current.y) / edge);
    }
    if (speed) {
      window.scrollBy({ top: speed, behavior: "instant" });
      const next = locationAtPoint(current.x, current.y);
      if (next) {
        current.target = next;
        track(next);
      }
      autoScrollFrame.current = window.requestAnimationFrame(autoScroll);
    }
  };

  useEffect(
    () => () => {
      stopAutoScroll();
      listenerAbort.current?.abort();
      document.documentElement.classList.remove("pointer-sorting");
    },
    [],
  );

  const begin = (pending: PendingDrag, x: number, y: number) => {
    drag.current = {
      state: "dragging",
      session: {
        pointerId: pending.pointerId,
        source: pending.source,
        target: pending.source,
        x,
        y,
      },
    };
    document.documentElement.classList.add("pointer-sorting");
    window.getSelection()?.removeAllRanges();
    setActiveId(pending.source.id);
    setSourceGroup(pending.source.group);
    setSourceIndex(pending.source.index);
    track(pending.source);
  };

  const dragProps = (
    location: SortableLocation,
    disabled: boolean,
  ): {
    onPointerDown: PointerEventHandler<HTMLElement>;
    onClickCapture: MouseEventHandler<HTMLElement>;
    onDragStart: (event: { preventDefault: () => void }) => void;
  } => ({
    onDragStart: (event) => event.preventDefault(),
    onClickCapture: (event) => {
      if (!suppressClick.current) return;
      event.preventDefault();
      event.stopPropagation();
    },
    onPointerDown: (event) => {
      if (disabled || event.button !== 0 || event.pointerType === "touch")
        return;
      if (drag.current.state !== "idle") return;
      // Menus and other controls inside the item keep their own clicks.
      if ((event.target as HTMLElement).closest("[data-no-drag]")) return;
      drag.current = {
        state: "pending",
        session: {
          pointerId: event.pointerId,
          source: location,
          startX: event.clientX,
          startY: event.clientY,
        },
      };
      const listeners = new AbortController();
      listenerAbort.current = listeners;
      const move = (pointerEvent: PointerEvent) => {
        if (drag.current.state === "pending") {
          const pending = drag.current.session;
          if (pointerEvent.pointerId !== pending.pointerId) return;
          const distance = Math.hypot(
            pointerEvent.clientX - pending.startX,
            pointerEvent.clientY - pending.startY,
          );
          if (distance < DRAG_THRESHOLD) return;
          begin(pending, pointerEvent.clientX, pointerEvent.clientY);
        }
        const current = currentDrag();
        if (!current || pointerEvent.pointerId !== current.pointerId) return;
        if (pointerEvent.cancelable) pointerEvent.preventDefault();
        current.x = pointerEvent.clientX;
        current.y = pointerEvent.clientY;
        const next = locationAtPoint(
          pointerEvent.clientX,
          pointerEvent.clientY,
        );
        if (next) {
          current.target = next;
          track(next);
        }
        if (autoScrollFrame.current === undefined) {
          autoScrollFrame.current = window.requestAnimationFrame(autoScroll);
        }
      };
      // Only the pointer that started the press can end or cancel it; Escape always can.
      const ownPointer = (pointerEvent: PointerEvent) =>
        pointerEvent.pointerId ===
        (drag.current.state === "pending"
          ? drag.current.session.pointerId
          : currentDrag()?.pointerId);
      const stop = (cancelled: boolean) => {
        if (drag.current.state === "pending") {
          drag.current = { state: "idle" };
          listeners.abort();
          return;
        }
        finish(cancelled);
      };
      const end = (pointerEvent: PointerEvent) => {
        if (ownPointer(pointerEvent)) stop(false);
      };
      const cancel = (pointerEvent: PointerEvent) => {
        if (ownPointer(pointerEvent)) stop(true);
      };
      const key = (keyEvent: KeyboardEvent) => {
        if (keyEvent.key === "Escape") stop(true);
      };
      window.addEventListener("pointermove", move, {
        passive: false,
        signal: listeners.signal,
      });
      window.addEventListener("pointerup", end, { signal: listeners.signal });
      window.addEventListener("pointercancel", cancel, {
        signal: listeners.signal,
      });
      window.addEventListener("keydown", key, { signal: listeners.signal });
    },
  });

  const groupProps = (group: string) => ({
    "data-pointer-sortable-group": group,
    "data-sortable-group-over":
      overGroup === group && sourceGroup !== undefined && sourceGroup !== group
        ? "true"
        : undefined,
  });

  const itemProps = (location: SortableLocation) => ({
    "data-pointer-sortable-item": "",
    "data-sortable-active": activeId === location.id ? "true" : undefined,
    "data-sortable-group": location.group,
    "data-sortable-id": location.id,
    "data-sortable-index": String(location.index),
    "data-sortable-over":
      overId === location.id && activeId !== location.id ? "true" : undefined,
    // Moving forward within a section lands after the title it is over, so the line goes there.
    "data-sortable-after":
      overId === location.id &&
      sourceGroup === location.group &&
      sourceIndex !== undefined &&
      sourceIndex < location.index
        ? "true"
        : undefined,
  });

  return {
    groupProps,
    dragProps,
    itemProps,
    dragging: activeId !== undefined,
    /** The section a dragged item is over, when it isn't the item's own. */
    dropGroup: overGroup !== sourceGroup ? overGroup : undefined,
  };
}

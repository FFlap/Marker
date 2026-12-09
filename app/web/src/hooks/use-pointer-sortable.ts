import {
  createElement,
  startTransition,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEventHandler,
  type PointerEventHandler,
  type ReactNode,
} from "react";
import { motion } from "@/lib/tokens";

/** A title that can be dragged: its section, its id, and its place in that section. */
export type SortableLocation = {
  group: string;
  id: string;
  index: number;
};

/** Where a dragged title lands: a section, and its place there once it has moved. */
export type SortableTarget = {
  group: string;
  index: number;
};

type Session = {
  pointerId: number;
  touch: boolean;
  source: SortableLocation;
  element: HTMLElement;
  startX: number;
  startY: number;
  x: number;
  y: number;
  /** Whether a finger moved past the slop since the press, which tells a drag from a hold. */
  moved: boolean;
  target: SortableTarget;
  /** Where the pointer was when the target was last worked out. */
  placed: { x: number; y: number };
  /** The height of the place the title takes, held open where it would land. */
  height: number;
  /** Each section's titles when the drag began, to tell whether another device changed them. */
  contents: Map<string, { element: HTMLElement; titles: Element[] }>;
  ghost?: HTMLElement;
};

type Phase =
  | { state: "idle" }
  | { state: "pressing"; session: Session; timer?: number }
  | { state: "dragging"; session: Session };

type Slot = { x: number; y: number; width: number; height: number };

/** A section's titles and where each sits, relative to the section, in the page's layout. */
type Geometry = {
  element: HTMLElement;
  items: HTMLElement[];
  /** The titles' places, then the gap's when the section holds one. */
  slots: Slot[];
  fixed: Slot[];
};

type Positions = Map<HTMLElement, { x: number; y: number }>;

const itemSelector = "[data-pointer-sortable-item]";
const fixedSelector = "[data-sortable-fixed]";
const gapSelector = "[data-sortable-gap]";
const groupSelector = "[data-pointer-sortable-group]";
/** How far a mouse moves before a press becomes a drag (shorter is still a click). */
const DRAG_THRESHOLD = 6;
/** How long a finger holds a title before it lifts, as in the app. */
const LONG_PRESS_MS = 260;
/** A finger that moves this far before the title lifts is scrolling instead. */
const TOUCH_SLOP = 10;
/** The lifted copy's padding and border around the title, as in the app. */
const GHOST_INSET = 5;
const GHOST_SCALE = 1.025;

const reducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Where an element sits in the layout, without the transform that may be sliding it there. */
function layoutRect(element: Element) {
  const rect = element.getBoundingClientRect();
  const { transform } = window.getComputedStyle(element);
  if (
    !transform ||
    transform === "none" ||
    typeof DOMMatrixReadOnly === "undefined"
  )
    return rect;
  const matrix = new DOMMatrixReadOnly(transform);
  return new DOMRect(
    rect.x - matrix.m41,
    rect.y - matrix.m42,
    rect.width,
    rect.height,
  );
}

function measureGroup(element: HTMLElement): Geometry {
  const origin = element.getBoundingClientRect();
  const relative = (child: Element): Slot => {
    const rect = layoutRect(child);
    return {
      x: rect.left - origin.left,
      y: rect.top - origin.top,
      width: rect.width,
      height: rect.height,
    };
  };
  const items = Array.from(element.querySelectorAll<HTMLElement>(itemSelector));
  const gap = element.querySelector(gapSelector);
  return {
    element,
    items,
    slots: [...items, ...(gap ? [gap] : [])].map(relative),
    fixed: Array.from(element.querySelectorAll(fixedSelector), relative),
  };
}

/** A section's titles in order, those that can't move included. */
const titlesIn = (group: HTMLElement) =>
  Array.from(group.querySelectorAll(`${itemSelector}, ${fixedSelector}`));

function measureGroups() {
  const groups = new Map<string, Geometry>();
  for (const element of document.querySelectorAll<HTMLElement>(groupSelector)) {
    const group = element.dataset.pointerSortableGroup;
    if (group) groups.set(group, measureGroup(element));
  }
  return groups;
}

/** Where every title near the window is drawn, in page coordinates. */
function positionsNow(): Positions {
  const positions: Positions = new Map();
  const margin = window.innerHeight;
  for (const element of document.querySelectorAll<HTMLElement>(
    `${itemSelector}, ${fixedSelector}`,
  )) {
    const rect = element.getBoundingClientRect();
    if (rect.bottom < -margin || rect.top > window.innerHeight + margin)
      continue;
    positions.set(element, {
      x: rect.left + window.scrollX,
      y: rect.top + window.scrollY,
    });
  }
  return positions;
}

/**
 * Titles the layout just moved slide there from where they were drawn. The slide adds to any
 * slide already under way, so a title never jumps.
 */
function slideFrom(positions: Positions) {
  const moves: [HTMLElement, number, number][] = [];
  for (const [element, from] of positions) {
    if (!element.isConnected || element.dataset.sortableActive === "true")
      continue;
    const rect = element.getBoundingClientRect();
    const dx = from.x - rect.left - window.scrollX;
    const dy = from.y - rect.top - window.scrollY;
    if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) moves.push([element, dx, dy]);
  }
  if (reducedMotion()) return;
  for (const [element, dx, dy] of moves) {
    if (typeof element.animate !== "function") continue;
    element.animate(
      [
        { transform: `translate(${dx}px, ${dy}px)` },
        { transform: "translate(0px, 0px)" },
      ],
      {
        duration: motion.duration.base,
        easing: motion.easing.out,
        composite: "add",
      },
    );
  }
}

/** The section under the pointer. */
function groupAt(x: number, y: number) {
  for (const element of document.querySelectorAll<HTMLElement>(groupSelector)) {
    const group = element.dataset.pointerSortableGroup;
    const rect = element.getBoundingClientRect();
    if (
      group &&
      x >= rect.left &&
      x <= rect.right &&
      y >= rect.top &&
      y <= rect.bottom
    )
      return group;
  }
  return undefined;
}

/**
 * The place in a section nearest the pointer. The places are where the section's titles sit in
 * the layout, which doesn't change while they slide, so the place under the pointer stays put.
 * `own` says the section is the title's own, which already holds its place.
 */
function indexAt(geometry: Geometry, x: number, y: number, own: boolean) {
  const origin = geometry.element.getBoundingClientRect();
  const px = x - origin.left;
  const py = y - origin.top;
  const inside = (slot: Slot) =>
    px >= slot.x &&
    px <= slot.x + slot.width &&
    py >= slot.y &&
    py <= slot.y + slot.height;
  // Titles that can't move lead their section; dropping on one goes to the top.
  if (geometry.fixed.some(inside)) return 0;
  const { slots } = geometry;
  if (!slots.length) return 0;
  let nearest = 0;
  let nearestDistance = Number.POSITIVE_INFINITY;
  slots.forEach((slot, index) => {
    const distance = Math.hypot(
      px - (slot.x + slot.width / 2),
      py - (slot.y + slot.height / 2),
    );
    if (distance < nearestDistance) {
      nearest = index;
      nearestDistance = distance;
    }
  });
  // In another section, the title goes after the last one once the pointer passes that title's
  // edge, whether or not the gap after it has opened yet.
  const count = geometry.items.length;
  const last = slots[count - 1];
  if (
    !own &&
    last &&
    nearest >= count - 1 &&
    (py > last.y + last.height || (px > last.x + last.width && py >= last.y))
  )
    return count;
  return nearest;
}

/** A lifted copy of the title that follows the pointer, as in the app. */
function createGhost(element: HTMLElement, rect: DOMRect) {
  const ghost = document.createElement("div");
  ghost.className = "sortable-ghost";
  ghost.setAttribute("aria-hidden", "true");
  ghost.inert = true;
  const copy = element.cloneNode(true) as HTMLElement;
  for (const node of [copy, ...copy.querySelectorAll("*")]) {
    node.removeAttribute("id");
    for (const { name } of Array.from(node.attributes)) {
      if (name.startsWith("data-sortable") || name.startsWith("data-pointer"))
        node.removeAttribute(name);
    }
  }
  copy.style.width = `${rect.width}px`;
  copy.style.height = `${rect.height}px`;
  copy.style.transform = "";
  ghost.append(copy);
  ghost.style.left = `${rect.left - GHOST_INSET}px`;
  ghost.style.top = `${rect.top - GHOST_INSET}px`;
  document.body.append(ghost);
  return ghost;
}

function placeGhost(session: Session) {
  if (!session.ghost) return;
  session.ghost.style.transform = `translate3d(${session.x - session.startX}px, ${session.y - session.startY}px, 0)`;
}

/** Where a title at `index` shows while one is dragged from `from` (or into a gap) to `to`. */
function shownAt(index: number, from: number, to: number, gap: boolean) {
  if (from < 0) return gap && index >= to ? index + 1 : index;
  if (index === from) return to;
  if (from < to && index > from && index <= to) return index - 1;
  if (from > to && index >= to && index < from) return index + 1;
  return index;
}

const groupProps = (group: string) => ({
  "data-pointer-sortable-group": group,
});

/** A title that leads its section and can't be dragged; one dropped on it goes to the top. */
const fixedProps = () => ({ "data-sortable-fixed": "" });

/**
 * Drag to reorder, as in the app. With a mouse or pen, press a title and move a few pixels; on
 * a touch screen, hold it until it lifts (holding and letting go opens its actions instead).
 * The title lifts and follows the pointer, and the titles around it slide apart to open the
 * place where it will land, in its own section or another. Escape puts it back.
 *
 * While a title is dragged the page doesn't re-render: the titles slide on transforms between
 * places measured when the drag began, as the app's grid does. Only reaching another section
 * renders, to give it a gap.
 */
export function usePointerSortable({
  onMove,
  crossGroups = true,
}: {
  onMove: (source: SortableLocation, target: SortableTarget) => void;
  /** Whether a title can be dragged into another section. */
  crossGroups?: boolean;
}) {
  const phase = useRef<Phase>({ state: "idle" });
  const listeners = useRef<AbortController | undefined>(undefined);
  const frame = useRef<number | undefined>(undefined);
  const suppressClick = useRef(false);
  const suppressTimer = useRef<number | undefined>(undefined);
  const onMoveRef = useRef(onMove);
  const crossGroupsRef = useRef(crossGroups);
  const geometries = useRef(new Map<string, Geometry>());
  /** Each slid title's current offset, so an unchanged one isn't written again. */
  const offsets = useRef(new Map<HTMLElement, string>());
  /** Where titles were drawn just before the layout changed, to slide them from there. */
  const shift = useRef<Positions | undefined>(undefined);
  const drop = useRef<Positions | undefined>(undefined);
  const drops = useRef(0);
  const landingGhost = useRef<HTMLElement | undefined>(undefined);
  const [active, setActive] = useState<string>();
  /** The section, other than the title's own, holding a gap for it. */
  const [gapGroup, setGapGroup] = useState<{ group: string; height: number }>();
  /** The title whose lifted copy is settling into its place after a drop. */
  const [landing, setLanding] = useState<{ id: string; drop: number }>();
  useLayoutEffect(() => {
    onMoveRef.current = onMove;
    crossGroupsRef.current = crossGroups;
  }, [onMove, crossGroups]);

  const applyOffsets = (session: Session) => {
    const { source, target } = session;
    for (const [group, { items, slots }] of geometries.current) {
      const from = group === source.group ? items.indexOf(session.element) : -1;
      const gap = slots.length > items.length;
      items.forEach((element, index) => {
        const to =
          group === target.group
            ? shownAt(index, from, target.index, gap)
            : index;
        const start = slots[index];
        const end = slots[to] ?? start;
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const offset = dx || dy ? `translate(${dx}px, ${dy}px)` : "";
        if ((offsets.current.get(element) ?? "") === offset) return;
        element.style.transform = offset;
        if (offset) offsets.current.set(element, offset);
        else offsets.current.delete(element);
      });
    }
  };

  // A gap opened or closed in a section: measure the places again, slide whatever the layout
  // moved, then set every title in its place.
  useLayoutEffect(() => {
    const current = phase.current;
    if (current.state !== "dragging") return;
    const positions = shift.current;
    shift.current = undefined;
    geometries.current = measureGroups();
    if (positions) slideFrom(positions);
    applyOffsets(current.session);
  }, [gapGroup]);

  // After a drop, the titles take their places in the page, sliding there from where they were
  // drawn; then the lifted copy settles into the title's place and the title shows again.
  useLayoutEffect(() => {
    const positions = drop.current;
    drop.current = undefined;
    if (positions) {
      for (const element of offsets.current.keys()) {
        element.style.transition = "none";
        element.style.transform = "";
      }
      document.documentElement.classList.remove("pointer-sorting");
      delete document.documentElement.dataset.sortingPointer;
      slideFrom(positions);
      for (const element of offsets.current.keys())
        element.style.transition = "";
      offsets.current.clear();
    }
    const ghost = landingGhost.current;
    if (!ghost) return;
    if (landing === undefined) {
      ghost.remove();
      landingGhost.current = undefined;
      return;
    }
    const reveal = () => {
      if (landingGhost.current === ghost) setLanding(undefined);
    };
    const element = Array.from(
      document.querySelectorAll<HTMLElement>(itemSelector),
    ).find((candidate) => candidate.dataset.sortableId === landing.id);
    if (!element || reducedMotion() || typeof ghost.animate !== "function") {
      reveal();
      return;
    }
    const place = element.getBoundingClientRect();
    const dx = place.left - GHOST_INSET - parseFloat(ghost.style.left);
    const dy = place.top - GHOST_INSET - parseFloat(ghost.style.top);
    const settle = ghost.animate(
      [
        {
          transform: ghost.style.transform || "none",
          scale: String(GHOST_SCALE),
        },
        {
          transform: `translate3d(${dx}px, ${dy}px, 0)`,
          scale: "1",
          backgroundColor: "transparent",
          borderColor: "transparent",
          boxShadow: "none",
        },
      ],
      {
        duration: motion.duration.base,
        easing: motion.easing.out,
        fill: "forwards",
      },
    );
    settle.addEventListener("finish", reveal);
    settle.addEventListener("cancel", reveal);
  }, [landing]);

  useEffect(
    () => () => {
      if (frame.current !== undefined)
        window.cancelAnimationFrame(frame.current);
      window.clearTimeout(suppressTimer.current);
      const current = phase.current;
      if (current.state === "pressing") window.clearTimeout(current.timer);
      if (current.state === "dragging") current.session.ghost?.remove();
      phase.current = { state: "idle" };
      listeners.current?.abort();
      landingGhost.current?.remove();
      for (const element of offsets.current.keys())
        element.style.transform = "";
      offsets.current.clear();
      document.documentElement.classList.remove("pointer-sorting");
      delete document.documentElement.dataset.sortingPointer;
    },
    [],
  );

  const retarget = (session: Session) => {
    session.placed = { x: session.x, y: session.y };
    const group = groupAt(session.x, session.y);
    // Between sections, the title keeps the place it last had.
    if (!group) return;
    const { source } = session;
    // Over a section it can't move to, the title goes back to its own place.
    if (!crossGroupsRef.current && group !== source.group) {
      if (session.target.index === source.index) return;
      session.target = { group: source.group, index: source.index };
      applyOffsets(session);
      return;
    }
    const geometry = geometries.current.get(group);
    if (!geometry) return;
    const own = group === source.group;
    const index = indexAt(geometry, session.x, session.y, own);
    const previous = session.target;
    if (previous.group === group && previous.index === index) return;
    session.target = { group, index };
    if (previous.group === group) {
      applyOffsets(session);
      return;
    }
    // Another section: it renders with a gap, and the titles move once the gap is in place.
    shift.current = positionsNow();
    setGapGroup(own ? undefined : { group, height: session.height });
  };

  const tick = () => {
    frame.current = undefined;
    const current = phase.current;
    if (current.state !== "dragging") return;
    const { session } = current;
    // Near the top or bottom of the window, the page scrolls under the title.
    const edge = Math.min(96, window.innerHeight * 0.18);
    let speed = 0;
    if (session.y < edge) speed = -18 * (1 - Math.max(0, session.y) / edge);
    else if (session.y > window.innerHeight - edge)
      speed = 18 * (1 - Math.max(0, window.innerHeight - session.y) / edge);
    if (speed) window.scrollBy({ top: speed, behavior: "instant" });
    retarget(session);
    if (speed) frame.current = window.requestAnimationFrame(tick);
  };

  const schedule = () => {
    if (frame.current === undefined)
      frame.current = window.requestAnimationFrame(tick);
  };

  const begin = (session: Session) => {
    // A title still settling from the last drop takes its place at once.
    landingGhost.current?.remove();
    landingGhost.current = undefined;
    setLanding(undefined);
    // Measure everything before the page changes.
    geometries.current = measureGroups();
    session.contents = new Map(
      Array.from(geometries.current, ([group, { element }]) => [
        group,
        { element, titles: titlesIn(element) },
      ]),
    );
    // The title's place is where it sits now, in case its section changed since the press.
    const from =
      geometries.current
        .get(session.source.group)
        ?.items.indexOf(session.element) ?? -1;
    if (from >= 0) {
      session.source = { ...session.source, index: from };
      session.target = { group: session.source.group, index: from };
    }
    const rect = session.element.getBoundingClientRect();
    session.height = rect.height;
    const ghost = createGhost(session.element, rect);
    session.ghost = ghost;
    phase.current = { state: "dragging", session };
    document.documentElement.classList.add("pointer-sorting");
    document.documentElement.dataset.sortingPointer = session.touch
      ? "touch"
      : "mouse";
    window.getSelection()?.removeAllRanges();
    placeGhost(session);
    if (!reducedMotion() && typeof ghost.animate === "function")
      ghost.animate(
        [
          { scale: "1", opacity: 0.85 },
          { scale: String(GHOST_SCALE), opacity: 1 },
        ],
        { duration: motion.duration.fast, easing: motion.easing.out },
      );
    if (session.touch) navigator.vibrate?.(8);
    // The title hides at once; the page catches up without holding up the drag.
    session.element.dataset.sortableActive = "true";
    startTransition(() => setActive(session.source.id));
  };

  const finish = (cancelled: boolean) => {
    const current = phase.current;
    phase.current = { state: "idle" };
    listeners.current?.abort();
    listeners.current = undefined;
    if (frame.current !== undefined) {
      window.cancelAnimationFrame(frame.current);
      frame.current = undefined;
    }
    if (current.state === "pressing") {
      window.clearTimeout(current.timer);
      return;
    }
    if (current.state !== "dragging") return;
    const { session } = current;
    // The press that ended the drag isn't also a click on the title.
    suppressClick.current = true;
    window.clearTimeout(suppressTimer.current);
    suppressTimer.current = window.setTimeout(() => {
      suppressClick.current = false;
    }, 500);
    drop.current = positionsNow();
    shift.current = undefined;
    landingGhost.current = session.ghost;
    drops.current += 1;
    setActive(undefined);
    setGapGroup(undefined);
    setLanding({ id: session.source.id, drop: drops.current });
    const { source, target } = session;
    // When a section's titles changed during the drag (an edit on another device), the places
    // measured at the start no longer match them, so the title goes back instead.
    const changed = [source.group, target.group].some((group) => {
      const start = session.contents.get(group);
      if (!start?.element.isConnected) return true;
      const titles = titlesIn(start.element);
      return (
        titles.length !== start.titles.length ||
        start.titles.some((title, index) => titles[index] !== title)
      );
    });
    geometries.current = new Map();
    if (
      !cancelled &&
      !changed &&
      (source.group !== target.group || source.index !== target.index)
    )
      onMoveRef.current(source, target);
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
      // Only the click a drag's own press makes; a key or assistive technology opening a title
      // (a click with no detail) still opens it.
      if (!suppressClick.current || event.detail === 0) return;
      event.preventDefault();
      event.stopPropagation();
    },
    onPointerDown: (event) => {
      suppressClick.current = false;
      const touch = event.pointerType === "touch";
      if (disabled || !event.isPrimary || (!touch && event.button !== 0))
        return;
      if (phase.current.state !== "idle") return;
      // Menus and other controls inside the title keep their own clicks.
      if ((event.target as HTMLElement).closest("[data-no-drag]")) return;
      // Holding a title lifts it; its actions open when it's let go without moving, so the
      // menu's own long press stays shut.
      if (touch) event.preventDefault();
      const session: Session = {
        pointerId: event.pointerId,
        touch,
        source: location,
        element: event.currentTarget,
        startX: event.clientX,
        startY: event.clientY,
        x: event.clientX,
        y: event.clientY,
        moved: false,
        target: { group: location.group, index: location.index },
        placed: { x: event.clientX, y: event.clientY },
        height: 0,
        contents: new Map(),
      };
      phase.current = {
        state: "pressing",
        session,
        timer: touch
          ? window.setTimeout(() => {
              const current = phase.current;
              if (current.state === "pressing" && current.session === session)
                begin(session);
            }, LONG_PRESS_MS)
          : undefined,
      };
      const controller = new AbortController();
      listeners.current = controller;
      const { signal } = controller;
      const move = (pointerEvent: PointerEvent) => {
        if (pointerEvent.pointerId !== session.pointerId) return;
        const distance = Math.hypot(
          pointerEvent.clientX - session.startX,
          pointerEvent.clientY - session.startY,
        );
        if (phase.current.state === "pressing") {
          if (touch) {
            if (distance > TOUCH_SLOP) finish(true);
            return;
          }
          if (distance < DRAG_THRESHOLD) return;
          begin(session);
        }
        if (phase.current.state !== "dragging") return;
        if (pointerEvent.cancelable) pointerEvent.preventDefault();
        session.x = pointerEvent.clientX;
        session.y = pointerEvent.clientY;
        if (distance > TOUCH_SLOP) session.moved = true;
        placeGhost(session);
        schedule();
      };
      const end = (pointerEvent: PointerEvent) => {
        if (pointerEvent.pointerId !== session.pointerId) return;
        const dragging = phase.current.state === "dragging";
        const held =
          touch &&
          dragging &&
          !session.moved &&
          Math.hypot(
            pointerEvent.clientX - session.startX,
            pointerEvent.clientY - session.startY,
          ) <= TOUCH_SLOP;
        // The title lands where it's let go, even before the next frame has moved it there. A
        // pointer still where the target was worked out keeps it, so a section that the page
        // shifted under it isn't chosen instead of the one shown.
        if (
          dragging &&
          !held &&
          (pointerEvent.clientX !== session.placed.x ||
            pointerEvent.clientY !== session.placed.y)
        ) {
          session.x = pointerEvent.clientX;
          session.y = pointerEvent.clientY;
          retarget(session);
        }
        finish(held);
        if (held)
          session.element.dispatchEvent(
            new MouseEvent("contextmenu", {
              bubbles: true,
              cancelable: true,
              clientX: pointerEvent.clientX,
              clientY: pointerEvent.clientY,
            }),
          );
      };
      const cancel = (pointerEvent: PointerEvent) => {
        if (pointerEvent.pointerId === session.pointerId) finish(true);
      };
      window.addEventListener("pointermove", move, { passive: false, signal });
      window.addEventListener("pointerup", end, { signal });
      window.addEventListener("pointercancel", cancel, { signal });
      // A window that changes size can rearrange the grid, so the places are measured again.
      window.addEventListener(
        "resize",
        () => {
          if (phase.current.state !== "dragging") return;
          geometries.current = measureGroups();
          applyOffsets(session);
          schedule();
        },
        { signal },
      );
      window.addEventListener(
        "keydown",
        (keyEvent) => {
          if (keyEvent.key === "Escape") finish(true);
        },
        { signal },
      );
      if (touch) {
        // While a finger holds a title the page stays still under it, and the browser's own
        // long-press menu stays shut.
        window.addEventListener(
          "touchmove",
          (touchEvent) => {
            if (phase.current.state === "dragging" && touchEvent.cancelable)
              touchEvent.preventDefault();
          },
          { passive: false, signal },
        );
        window.addEventListener(
          "contextmenu",
          (menuEvent) => {
            if (!menuEvent.isTrusted) return;
            menuEvent.preventDefault();
            menuEvent.stopPropagation();
          },
          { capture: true, signal },
        );
      }
    },
  });

  const itemProps = (location: SortableLocation) => ({
    "data-pointer-sortable-item": "",
    "data-sortable-id": location.id,
    // Hidden while its lifted copy stands in for it.
    "data-sortable-active":
      active === location.id || landing?.id === location.id
        ? "true"
        : undefined,
  });

  /** The gap a section holds for a title dragged in from another, after its titles. */
  const gap = (group: string): ReactNode => {
    if (gapGroup?.group !== group) return null;
    const props = {
      key: "sortable-gap",
      "aria-hidden": true,
      "data-sortable-gap": "",
      style: { height: gapGroup.height },
    };
    return createElement("div", props);
  };

  return {
    groupProps,
    dragProps,
    itemProps,
    fixedProps,
    gap,
    dragging: active !== undefined,
    /** The section a dragged title is over, when it isn't the title's own. */
    dropGroup: gapGroup?.group,
  };
}

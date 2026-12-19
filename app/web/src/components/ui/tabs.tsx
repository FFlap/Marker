import * as React from "react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { cn } from "@/lib/utils";

/**
 * Tabs over a hairline, with a white bar that slides to the selection. Phones split the width
 * equally, like the app, or spread more than three tabs across it by their labels; wider
 * screens keep each tab to its label so two tabs don't stretch across the page. Labels keep
 * their size and weight; only their color changes. Arrow keys move between tabs.
 */
export function UnderlineTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  className,
  idPrefix,
}: {
  tabs: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  className?: string;
  /** Ties each tab to its panel (`${idPrefix}-panel-${value}`). */
  idPrefix: string;
}) {
  const index = Math.max(
    0,
    tabs.findIndex((tab) => tab.value === value),
  );
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const list = React.useRef<HTMLDivElement>(null);
  const roomy = useMediaQuery("(min-width: 768px)");
  const many = tabs.length > 3;
  const [bar, setBar] = React.useState<{ left: number; width: number }>();
  React.useLayoutEffect(() => {
    const tab = refs.current[index];
    if (!list.current || !tab) return undefined;
    const measure = () => {
      const width = roomy || many ? tab.offsetWidth : tab.offsetWidth * 0.6;
      setBar({ left: tab.offsetLeft + (tab.offsetWidth - width) / 2, width });
    };
    measure();
    const observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(measure);
    observer?.observe(list.current);
    return () => observer?.disconnect();
  }, [index, roomy, many]);
  return (
    <div
      ref={list}
      role="tablist"
      aria-label={label}
      tabIndex={-1}
      className={cn(
        "relative border-b border-line md:flex md:justify-start md:gap-8",
        many ? "flex justify-between" : "grid",
        className,
      )}
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
      onKeyDown={(event) => {
        const step =
          event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        const next = (index + step + tabs.length) % tabs.length;
        onChange(tabs[next].value);
        refs.current[next]?.focus();
      }}
    >
      {tabs.map((tab, tabIndex) => {
        const selected = tab.value === value;
        return (
          <button
            key={tab.value}
            ref={(element) => {
              refs.current[tabIndex] = element;
            }}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${tab.value}`}
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel-${tab.value}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.value)}
            className={cn(
              // Body size, like the app's tabs, so they read as navigation over the rows below.
              "flex min-h-[50px] min-w-0 items-center justify-center text-body font-semibold transition-colors duration-base ease-out",
              selected ? "text-fg" : "text-fg-muted hover:text-fg-secondary",
            )}
          >
            <span className="truncate">{tab.label}</span>
          </button>
        );
      })}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-px left-0 h-[3px] rounded-full bg-fg transition-[transform,width] duration-slow ease-out"
        style={
          bar
            ? { width: bar.width, transform: `translateX(${bar.left}px)` }
            : { opacity: 0 }
        }
      />
    </div>
  );
}

/** Whether a touch began inside something that scrolls sideways (a cast row, the heatmap). */
function startsInScroller(target: EventTarget, panel: HTMLElement) {
  for (
    let node = target instanceof Element ? target : null;
    node && node !== panel;
    node = node.parentElement
  ) {
    const overflow = getComputedStyle(node).overflowX;
    if (
      (overflow === "auto" || overflow === "scroll") &&
      node.scrollWidth > node.clientWidth
    )
      return true;
  }
  return false;
}

/** How far a finger must travel sideways, and how much more sideways than down, to switch tabs. */
const SWIPE_DISTANCE = 64;
const SWIPE_SLOPE = 1.5;

/**
 * The panel a tab controls. It fades in when its tab is chosen, and on touch screens a
 * sideways swipe moves to the neighbouring tab.
 */
export function TabPanel<T extends string>({
  idPrefix,
  value,
  tabs,
  onChange,
  children,
  className,
}: {
  idPrefix: string;
  value: T;
  tabs: readonly { value: T }[];
  onChange: (value: T) => void;
  children: React.ReactNode;
  className?: string;
}) {
  const start = React.useRef<{ x: number; y: number } | null>(null);
  return (
    <div
      role="tabpanel"
      id={`${idPrefix}-panel-${value}`}
      aria-labelledby={`${idPrefix}-tab-${value}`}
      className={cn("animate-rise-in", className)}
      onTouchStart={(event) => {
        const touch = event.touches[0];
        start.current =
          event.touches.length === 1 &&
          touch &&
          !startsInScroller(event.target, event.currentTarget)
            ? { x: touch.clientX, y: touch.clientY }
            : null;
      }}
      onTouchEnd={(event) => {
        const from = start.current;
        const touch = event.changedTouches[0];
        start.current = null;
        if (!from || !touch) return;
        const dx = touch.clientX - from.x;
        const dy = touch.clientY - from.y;
        if (
          Math.abs(dx) < SWIPE_DISTANCE ||
          Math.abs(dx) < Math.abs(dy) * SWIPE_SLOPE
        )
          return;
        const index = tabs.findIndex((tab) => tab.value === value);
        const next = tabs[index + (dx < 0 ? 1 : -1)];
        if (next) onChange(next.value);
      }}
    >
      {children}
    </div>
  );
}

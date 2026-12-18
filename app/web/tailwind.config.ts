import type { Config } from "tailwindcss";
import forms from "@tailwindcss/forms";
import { motion, sizes, typeScale } from "./src/lib/tokens";

/**
 * Marker's one visual system, shared in spirit with the mobile app (`app/mobile/src/constants`).
 * Every color, text style, radius, control size and timing is named here by its role; pages
 * never invent their own. The defaults Tailwind ships for radii, font sizes and colors are
 * replaced, not extended, so a value outside the system simply doesn't exist.
 */
const color = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  // Touch screens keep no stuck hover fills after a tap.
  future: { hoverOnlyWhenSupported: true },
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    colors: {
      transparent: "transparent",
      current: "currentColor",
      black: "#000",
      white: "#fff",
      /** The page. */
      bg: color("bg"),
      /** Filled fields, stat tiles, cards: something that really is a separate object. */
      surface: color("surface"),
      /** Hover and pressed states, popovers and dialogs. */
      elevated: color("elevated"),
      line: { DEFAULT: color("line"), strong: color("line-strong") },
      /** Text fields and segmented tracks; a step lighter inside dialogs. */
      field: { DEFAULT: color("field"), focus: color("field-focus") },
      /** Outline of unchecked switches and radios; 3:1 against the page. */
      control: color("control"),
      /**
       * Text by importance: `fg` for titles, headings and values people scan for,
       * `fg-secondary` for supporting copy, `fg-muted` for metadata and counts, and
       * `fg-faint` only for placeholders and unavailable controls.
       */
      fg: {
        DEFAULT: color("fg"),
        secondary: color("fg-secondary"),
        muted: color("fg-muted"),
        faint: color("fg-faint"),
      },
      /** Destructive actions only. */
      danger: color("danger"),
      /**
       * Charts in one hue: `fg` marks the value that matters (the peak, the largest row);
       * `chart-soft` the rest. The `chart-2`/`chart-3` shades tell parts of a whole apart.
       */
      chart: {
        soft: color("chart-soft"),
        2: color("chart-2"),
        3: color("chart-3"),
      },
      scrim: "rgb(0 0 0 / 0.74)",
    },
    borderRadius: {
      none: "0",
      /** Tiny marks: heatmap cells, calendar chips. */
      "2xs": "4px",
      /** Episode stills, small thumbnails. */
      xs: "8px",
      /** Poster artwork. */
      sm: "10px",
      /** Rows, inputs, menu items. */
      md: "14px",
      /** Cards, stat tiles, popovers. */
      lg: "20px",
      /** Dialogs. */
      xl: "28px",
      /** A phone's screen on the landing page. */
      device: "44px",
      /** Buttons, chips, search fields, segmented controls. */
      full: "9999px",
    },
    /** Elevation: how far something floats above the page. */
    boxShadow: {
      none: "none",
      /** Thumbnails and small raised marks. */
      sm: "0 4px 14px rgb(0 0 0 / 0.45)",
      /** Floating controls: the add button, toasts, stacked tag posters. */
      md: "0 12px 32px rgb(0 0 0 / 0.45)",
      /** Dialogs, menus, popovers and detail artwork: a close shadow to lift the edge off dark art, and a wide one. */
      lg: "0 8px 24px rgb(0 0 0 / 0.55), 0 32px 80px rgb(0 0 0 / 0.7)",
      /** A phone popover dims the page behind it, and the dim moves with the popover. */
      dim: "0 0 0 100vmax rgb(0 0 0 / 0.62)",
    },
    fontFamily: { sans: ["Albert Sans", "system-ui", "sans-serif"] },
    fontSize: typeScale,
    extend: {
      spacing: sizes,
      /** Outlines of radios, checkboxes and selection rings; the slider thumb's halo. */
      borderWidth: { "1.5": "1.5px", 3: "3px" },
      maxWidth: {
        content: "1120px",
        reading: "720px",
        /** A header's search field, the same on every page. */
        search: "320px",
        /** A settings pane beside the settings list on wide screens, and the widest a switch or slider gets. */
        pane: "480px",
        dialog: "480px",
        "dialog-wide": "560px",
        /** The landing page's large app screenshot, a step wider than its text. */
        showcase: "1200px",
        /** The drifting poster rows: wider screens fade them out at this width, before they run out. */
        marquee: "1920px",
      },
      transitionTimingFunction: motion.easing,
      transitionDuration: {
        fast: `${motion.duration.fast}ms`,
        base: `${motion.duration.base}ms`,
        slow: `${motion.duration.slow}ms`,
        reveal: `${motion.duration.reveal}ms`,
      },
      keyframes: {
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "fade-out": { from: { opacity: "1" }, to: { opacity: "0" } },
        "dialog-in": {
          from: {
            opacity: "0",
            transform: "translate(-50%, -48%) scale(0.96)",
          },
          to: { opacity: "1", transform: "translate(-50%, -50%) scale(1)" },
        },
        "dialog-out": {
          from: { opacity: "1", transform: "translate(-50%, -50%) scale(1)" },
          to: { opacity: "0", transform: "translate(-50%, -48%) scale(0.97)" },
        },
        /** Phone dialogs hang from the top, so they settle downward instead of from the centre. */
        "dialog-top-in": {
          from: {
            opacity: "0",
            transform: "translate(-50%, -8px) scale(0.98)",
          },
          to: { opacity: "1", transform: "translate(-50%, 0) scale(1)" },
        },
        "dialog-top-out": {
          from: { opacity: "1", transform: "translate(-50%, 0) scale(1)" },
          to: { opacity: "0", transform: "translate(-50%, -8px) scale(0.98)" },
        },
        "pop-in": {
          from: { opacity: "0", transform: "translateY(-4px) scale(0.97)" },
          to: { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        "pop-out": {
          from: { opacity: "1", transform: "scale(1)" },
          to: { opacity: "0", transform: "scale(0.97)" },
        },
        "slide-in-right": {
          from: { opacity: "0", transform: "translateX(24px)" },
          to: { opacity: "1", transform: "translateX(0)" },
        },
        "slide-in-left": {
          from: { opacity: "0", transform: "translateX(-24px)" },
          to: { opacity: "1", transform: "translateX(0)" },
        },
        "toast-in": {
          from: { opacity: "0", transform: "translateY(12px) scale(0.98)" },
          to: { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        "rise-in": {
          from: { opacity: "0", transform: "translateY(6px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        shimmer: {
          from: { backgroundPosition: "200% 0" },
          to: { backgroundPosition: "-200% 0" },
        },
        /** The landing headline and its first screen arriving out of a soft blur. */
        "landing-in": {
          from: {
            opacity: "0",
            transform: "translateY(20px)",
            filter: "blur(8px)",
          },
          // `none`, not zero values, so nothing is left holding a layer once it has arrived.
          to: { opacity: "1", transform: "none", filter: "none" },
        },
        /** The hero's screenshot rising into place; no blur, which is costly on an image that size. */
        "landing-rise": {
          from: { opacity: "0", transform: "translateY(24px)" },
          to: { opacity: "1", transform: "none" },
        },
        /** A row of posters drifting sideways; the row holds two copies, so half a turn loops. */
        marquee: {
          from: { transform: "translateX(0)" },
          to: { transform: "translateX(-50%)" },
        },
      },
      animation: {
        "fade-in": "fade-in 220ms cubic-bezier(0.22, 1, 0.36, 1)",
        "fade-out": "fade-out 160ms cubic-bezier(0.4, 0, 1, 1)",
        "dialog-in": "dialog-in 260ms cubic-bezier(0.22, 1, 0.36, 1)",
        "dialog-out": "dialog-out 160ms cubic-bezier(0.4, 0, 1, 1)",
        "dialog-top-in": "dialog-top-in 260ms cubic-bezier(0.22, 1, 0.36, 1)",
        "dialog-top-out": "dialog-top-out 160ms cubic-bezier(0.4, 0, 1, 1)",
        "pop-in": "pop-in 180ms cubic-bezier(0.22, 1, 0.36, 1)",
        "pop-out": "pop-out 120ms cubic-bezier(0.4, 0, 1, 1)",
        "slide-in-right": "slide-in-right 240ms cubic-bezier(0.22, 1, 0.36, 1)",
        "slide-in-left": "slide-in-left 240ms cubic-bezier(0.22, 1, 0.36, 1)",
        "toast-in": "toast-in 260ms cubic-bezier(0.22, 1, 0.36, 1)",
        "rise-in": "rise-in 320ms cubic-bezier(0.22, 1, 0.36, 1) both",
        shimmer: "shimmer 1.6s linear infinite",
        "landing-in": "landing-in 900ms cubic-bezier(0.22, 1, 0.36, 1) both",
        "landing-rise":
          "landing-rise 700ms cubic-bezier(0.22, 1, 0.36, 1) both",
        marquee: "marquee 90s linear infinite",
      },
    },
  },
  plugins: [forms({ strategy: "class" })],
} satisfies Config;

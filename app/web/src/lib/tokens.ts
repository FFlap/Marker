/**
 * Tokens Tailwind turns into utilities and `cn` needs by name: without them tailwind-merge
 * reads `text-screen-title text-fg` as two text colors and drops the size, and can't tell
 * that `h-control-sm` replaces `h-control-md`.
 */

/** Every piece of text uses one of these named styles. */
export const typeScale = {
  /** The landing page's headline on wide screens. */
  hero: [
    "80px",
    { lineHeight: "80px", letterSpacing: "-3.2px", fontWeight: "700" },
  ],
  /** The login hero, and the landing headline on tablets. */
  display: [
    "64px",
    { lineHeight: "64px", letterSpacing: "-2.4px", fontWeight: "700" },
  ],
  /** Landing section headlines on wide screens, and its headline on phones. */
  headline: [
    "44px",
    { lineHeight: "48px", letterSpacing: "-1.6px", fontWeight: "700" },
  ],
  /** The landing page's introductory copy. */
  lead: ["19px", { lineHeight: "28px" }],
  "screen-title": [
    "28px",
    { lineHeight: "34px", letterSpacing: "-0.6px", fontWeight: "700" },
  ],
  /** Title of a detail page (a show, an episode, a profile). */
  "detail-title": [
    "32px",
    { lineHeight: "38px", letterSpacing: "-0.8px", fontWeight: "700" },
  ],
  "dialog-title": ["18px", { lineHeight: "24px", fontWeight: "700" }],
  "section-title": [
    "17px",
    { lineHeight: "23px", letterSpacing: "-0.1px", fontWeight: "700" },
  ],
  /** A heading over other section headings, and section headings over large list text. */
  "section-title-lg": [
    "21px",
    { lineHeight: "28px", letterSpacing: "-0.2px", fontWeight: "700" },
  ],
  "row-title": ["16px", { lineHeight: "22px", fontWeight: "600" }],
  body: ["15px", { lineHeight: "22px" }],
  label: ["14px", { lineHeight: "20px", fontWeight: "600" }],
  meta: ["13px", { lineHeight: "18px" }],
  caption: ["12px", { lineHeight: "16px" }],
  /** Library rows follow the person's text size setting (small, medium, large). */
  "list-sm": ["13px", { lineHeight: "18px" }],
  "list-md": ["16px", { lineHeight: "22px" }],
  "list-lg": ["19px", { lineHeight: "26px" }],
  /** Bottom tab labels. */
  "nav-label": ["11px", { lineHeight: "14px", fontWeight: "600" }],
  /** Stat values. */
  stat: [
    "26px",
    { lineHeight: "30px", letterSpacing: "-0.4px", fontWeight: "700" },
  ],
  "stat-hero": [
    "44px",
    { lineHeight: "48px", letterSpacing: "-1.2px", fontWeight: "700" },
  ],
} satisfies Record<
  string,
  [string, { lineHeight: string; letterSpacing?: string; fontWeight?: string }]
>;

/** Control heights, icon button diameters and the navigation widths. */
export const sizes = {
  /** Control heights: small, medium, large. */
  "control-sm": "36px",
  "control-md": "44px",
  "control-lg": "52px",
  /** Icon button diameters. */
  "icon-sm": "32px",
  "icon-md": "40px",
  "icon-lg": "48px",
  sidebar: "248px",
  /** The page header's height: phones, then tablets and desktops, which get more room above. */
  header: "72px",
  "header-md": "82px",
  /** The left column of show, movie and episode pages on wide screens. */
  "detail-aside": "280px",
  /** An episode's left column: its still is landscape, so it takes more width than a poster. */
  "detail-aside-wide": "360px",
  /** The narrowest tag tile on wider screens; the gallery fits as many as this allows. */
  "tag-tile": "200px",
  /** The narrowest list row worth putting beside another; wider pages fit two to a line. */
  "row-tile": "420px",
  /** The same for a library list set to two columns, whose rows are only a title and rating. */
  "row-tile-sm": "280px",
  rail: "76px",
  "bottom-nav": "64px",
  /** The wordmark's width at its 28px height; `size-7` clips it to the square mark. */
  wordmark: "107px",
};

/** Every animation's timing: how long it takes, and how it starts and stops. */
export const motion = {
  /** `reveal`: landing sections settling in as they scroll into view. */
  duration: { fast: 140, base: 220, slow: 320, reveal: 800 },
  easing: {
    /** Everything that enters or settles. */
    out: "cubic-bezier(0.22, 1, 0.36, 1)",
    /** Everything that leaves. */
    in: "cubic-bezier(0.4, 0, 1, 1)",
  },
} as const;

export type GridColumns = 3 | 4 | 5;
export type ListColumns = 1 | 2;
export type ListTextSize = 'small' | 'medium' | 'large';
/** The room between titles in the list view. */
export type ListSpacing = 'compact' | 'standard' | 'relaxed';
/** Where a poster's rank goes: before its title, on the artwork, or nowhere (posters only). */
export type PosterLabels = 'beside' | 'onPoster' | 'hidden';

export const DEFAULT_DISPLAY_PREFERENCES = {
  gridColumns: 3 as GridColumns,
  listColumns: 1 as ListColumns,
  listTextSize: 'medium' as ListTextSize,
  listSpacing: 'standard' as ListSpacing,
  posterLabels: 'beside' as PosterLabels,
};

export function stepGridColumns(columns: GridColumns, direction: 'in' | 'out'): GridColumns {
  if (direction === 'out') return Math.min(5, columns + 1) as GridColumns;
  return Math.max(3, columns - 1) as GridColumns;
}

const GRID_GAP_RATIO = 0.035;

/**
 * Percentage widths that add up to exactly 100% can round a few pixels over and push
 * the last cell of every row onto the next line on some screen widths.
 */
export function gridMetrics(width: number, columns: number, pixelRatio: number) {
  const floorToPixel = (value: number) => Math.floor(value * pixelRatio) / pixelRatio;
  const gap = floorToPixel(width * GRID_GAP_RATIO);
  return { gap, itemWidth: floorToPixel((width - gap * (columns - 1)) / columns) };
}

/**
 * A list row's type and height. Standard rows are a comfortable tap tall; compact ones are
 * little more than their line of text, relaxed ones leave more room. Two-column rows pad
 * each title instead.
 */
export function listTypography(size: ListTextSize, spacing: ListSpacing = 'standard') {
  const type =
    size === 'small'
      ? { fontSize: 13, lineHeight: 18, minHeight: 44 }
      : size === 'large'
        ? { fontSize: 19, lineHeight: 26, minHeight: 52 }
        : { fontSize: 16, lineHeight: 22, minHeight: 44 };
  return {
    fontSize: type.fontSize,
    lineHeight: type.lineHeight,
    minHeight:
      spacing === 'compact'
        ? type.lineHeight + 2
        : spacing === 'relaxed'
          ? type.minHeight + 12
          : type.minHeight,
    padding: spacing === 'compact' ? 1 : spacing === 'relaxed' ? 12 : 8,
  };
}

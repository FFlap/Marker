import { describe, expect, it } from 'vitest';
import { gridMetrics, listTypography } from '../../src/lib/displayPreferences';

describe('display preferences', () => {
  it('fits every grid row on any screen width and density', () => {
    for (const pixelRatio of [2, 2.625, 2.75, 3, 3.5]) {
      for (let width = 280; width <= 880; width += 0.5) {
        for (const columns of [3, 4, 5]) {
          const { gap, itemWidth } = gridMetrics(width, columns, pixelRatio);
          const px = (value: number) => Math.round(value * pixelRatio * 1e6) / 1e6;
          expect(Number.isInteger(px(itemWidth))).toBe(true);
          expect(Number.isInteger(px(gap))).toBe(true);
          const rowPixels = px(itemWidth) * columns + px(gap) * (columns - 1);
          expect(rowPixels).toBeLessThanOrEqual(Math.floor(px(width)));
          expect(px(width) - rowPixels).toBeLessThan(columns + 1);
        }
      }
    }
  });

  it('spaces list rows closer or further apart, keeping standard rows as they were', () => {
    expect(listTypography('small').minHeight).toBe(44);
    expect(listTypography('medium').minHeight).toBe(44);
    expect(listTypography('large').minHeight).toBe(52);
    for (const size of ['small', 'medium', 'large'] as const) {
      const compact = listTypography(size, 'compact');
      const standard = listTypography(size, 'standard');
      const relaxed = listTypography(size, 'relaxed');
      expect(compact.minHeight).toBeLessThan(standard.minHeight);
      expect(relaxed.minHeight).toBeGreaterThan(standard.minHeight);
      // Compact rows still leave room around the title's line.
      expect(compact.minHeight).toBeGreaterThan(compact.lineHeight);
      expect(compact.padding).toBeLessThan(standard.padding);
      expect(relaxed.padding).toBeGreaterThan(standard.padding);
      // Spacing moves rows apart, never resizes their text.
      for (const spaced of [compact, relaxed]) {
        expect(spaced.fontSize).toBe(standard.fontSize);
        expect(spaced.lineHeight).toBe(standard.lineHeight);
      }
    }
  });
});

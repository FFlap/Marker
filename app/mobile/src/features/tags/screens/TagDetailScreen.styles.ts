import { colors } from '@/constants/colors';
import { TAG_HEADER_HEIGHT } from '../tagDragConfig';
import { radius, typeRamp } from '@/constants/theme';
import { createAppStyles } from '@/lib/typography';

export const tagDetailStyles = createAppStyles(
  {
    root: { flex: 1, backgroundColor: colors.bg },
    toolbar: {
      position: 'absolute',
      top: 72,
      left: 0,
      right: 0,
      zIndex: 9,
      width: '100%',
      maxWidth: 880,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingLeft: 20,
      // The filter glyph ends on the 20dp gutter, under the header icons.
      paddingRight: 10,
      paddingTop: 8,
      paddingBottom: 8,
      backgroundColor: colors.bg,
    },
    // Flat rows like the filter sheet's option pages: no card, no dividers.
    visibilityOptions: { gap: 4 },
    visibilityOption: {
      minHeight: 64,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
    },
    visibilityIcon: { width: 24, alignItems: 'center', justifyContent: 'center' },
    visibilityCopy: { flex: 1, minWidth: 0, gap: 2 },
    visibilityLabel: { ...typeRamp.rowTitle },
    visibilityLabelPlain: { fontWeight: '400' },
    visibilityDetail: { ...typeRamp.meta },
    content: {
      width: '100%',
      maxWidth: 880,
      alignSelf: 'center',
      padding: 20,
      paddingTop: TAG_HEADER_HEIGHT,
      // Clears the floating add button.
      paddingBottom: 104,
    },
    // The same rhythm as the library's sections.
    section: { marginTop: 28 },
    categoryDropActive: { backgroundColor: colors.surface, borderRadius: radius.lg },
    sectionHead: { marginBottom: 12 },
    emptySection: {
      height: 56,
      borderRadius: radius.md,
      borderWidth: 1,
      borderStyle: 'dashed',
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptySectionText: { color: colors.muted, fontSize: 13 },
    emptyLine: { color: colors.muted, fontSize: 13, paddingVertical: 4 },
    grid: { paddingTop: 4, paddingBottom: 4 },
    pressed: { opacity: 0.72 },
    headerActions: { flexDirection: 'row', alignItems: 'center' },
  },
  [
    'visibilityLabel',
    'visibilityLabelPlain',
    'visibilityDetail',
    'emptySectionText',
    'emptyLine',
  ] as const,
);

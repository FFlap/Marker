import { colors } from '@/constants/colors';
import { radius, typeRamp } from '@/constants/theme';
import { createAppStyles } from '@/lib/typography';

export const libraryItemScreenStyles = createAppStyles(
  {
    root: { flex: 1, backgroundColor: colors.bg },
    state: {
      flex: 1,
      width: '100%',
      maxWidth: 760,
      alignSelf: 'center',
      paddingHorizontal: 20,
      paddingTop: 96,
    },
    content: {
      width: '100%',
      maxWidth: 760,
      alignSelf: 'center',
      paddingHorizontal: 20,
      paddingTop: 96,
      paddingBottom: 70,
    },
    hero: { flexDirection: 'row', gap: 18 },
    title: { ...typeRamp.screenTitle, fontSize: 26, lineHeight: 31 },
    meta: { color: colors.muted, fontSize: 13, marginTop: 8 },
    genres: { marginTop: 12 },
    overview: { color: colors.secondary, fontSize: 14, lineHeight: 22, marginTop: 22 },
    // Plain text on the page, like the overview above it: no card.
    entry: { gap: 18 },
    entrySummary: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
    entryLabel: { color: colors.muted, fontSize: 12, fontWeight: '500' },
    entryValue: { color: colors.text, fontSize: 16, fontWeight: '700', marginTop: 4 },
    // An empty value reads as one: muted, not white like real data.
    entryValueEmpty: { color: colors.muted, fontWeight: '500' },
    // Same words as Settings and Edit entry; small enough for the status column.
    entryNote: { color: colors.muted, fontSize: 11, marginTop: 2 },
    entryStat: { flex: 1, minWidth: 0 },
    // An empty value ("None") sits under its label like the stats above; chips need more room.
    entryTagList: { marginTop: 8 },
    // No dividers: the stills and spacing separate rows, as in Up next.
    episode: { paddingVertical: 8 },
    // The check is centred on the still, which sets every row's height.
    epRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    episodeArtwork: {
      width: 128,
      height: 72,
      overflow: 'hidden',
      borderRadius: radius.xs,
      backgroundColor: colors.surface,
    },
    episodeImage: { width: '100%', height: '100%' },
    episodeImageFallback: {
      position: 'relative',
      overflow: 'hidden',
      width: '100%',
      height: '100%',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.xs,
    },
    episodeImageNumber: {
      color: colors.border,
      fontSize: 26,
      fontWeight: '800',
      fontVariant: ['tabular-nums'],
    },
    epOpen: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    epOpenPressed: { opacity: 0.64 },
    // Starts level with the top of the still, so each row's lines sit in the same place.
    epCopy: { flex: 1, minWidth: 0, gap: 2 },
    check: {
      width: 32,
      height: 32,
      borderRadius: radius.pill,
      borderWidth: 1.5,
      borderColor: colors.control,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // The same selected mark as other checkboxes: a white disc with a dark check.
    checkOn: { backgroundColor: colors.text, borderColor: colors.text },
    checkLoading: { opacity: 0.35 },

    // One rule for episode codes: where a name leads the row, the code is quiet (muted, 600).
    epNo: {
      color: colors.muted,
      fontVariant: ['tabular-nums'],
      fontSize: 11,
      fontWeight: '600',
    },
    epName: { color: colors.text, fontSize: 15, fontWeight: '600', lineHeight: 19 },
    epOverview: { color: colors.muted, fontSize: 12, lineHeight: 16 },
    epTimes: { color: colors.text, fontSize: 11, fontWeight: '700' },
    epMeta: { color: colors.muted, fontSize: 11, lineHeight: 15 },
    inlineError: {
      marginTop: 14,
      padding: 14,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    errorText: { color: colors.muted, fontSize: 13, flex: 1 },
    metadataLoading: {
      minHeight: 92,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
    },
    metadataLoadingText: { color: colors.muted, fontSize: 12 },
    metadataHint: { color: colors.muted, fontSize: 11, marginTop: 8 },
  },
  [
    'title',
    'meta',
    'overview',
    'entryLabel',
    'entryValue',
    'entryNote',
    'episodeImageNumber',
    'epNo',
    'epName',
    'epOverview',
    'epTimes',
    'epMeta',
    'errorText',
    'metadataLoadingText',
    'metadataHint',
    'entryValueEmpty',
  ] as const,
);

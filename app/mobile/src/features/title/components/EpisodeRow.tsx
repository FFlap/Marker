import { Image } from 'expo-image';
import Check from 'lucide-react-native/icons/check';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { NativePressable } from '@/components/ui/NativePressable';
import { colors } from '@/constants/colors';
import { radius } from '@/constants/theme';
import { clipSynopsis, displayEpisodeName } from '@/lib/text';
import { createAppStyles } from '@/lib/typography';

/**
 * One episode row, on a show's page and on the Episodes tab. The row opens the episode's own
 * page; `trailing` (a check or a rating) sits beside it. Every row is the still's height: the
 * kicker, a one-line name and up to two lines of synopsis fit beside it.
 */
export function EpisodeRow({
  episode,
  kicker,
  accessibilityLabel,
  onOpen,
  trailing,
}: {
  episode: { episode: number; name: string; overview?: string; imageUrl?: string };
  kicker: ReactNode;
  accessibilityLabel: string;
  onOpen: () => void;
  trailing?: ReactNode;
}) {
  return (
    <View style={s.row}>
      <NativePressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint="Opens the episode"
        style={s.open}
        pressedStyle={s.openPressed}
        onPress={onOpen}
      >
        <View style={s.artwork}>
          {episode.imageUrl ? (
            <Image
              source={episode.imageUrl}
              accessibilityLabel={`Episode ${episode.episode} artwork`}
              contentFit="cover"
              transition={150}
              // A row reused for another episode clears the old still before the new one loads.
              recyclingKey={episode.imageUrl}
              style={s.image}
            />
          ) : (
            // No still: a quiet episode number.
            <View style={s.imageFallback}>
              <Text style={s.imageNumber}>{episode.episode.toString().padStart(2, '0')}</Text>
            </View>
          )}
        </View>
        {/* Starts level with the top of the still, so each row's lines sit in the same place. */}
        <View style={s.copy}>
          {kicker}
          <Text numberOfLines={1} style={s.name}>
            {displayEpisodeName(episode.name)}
          </Text>
          {!!episode.overview && (
            <Text numberOfLines={2} style={s.overview}>
              {clipSynopsis(episode.overview)}
            </Text>
          )}
        </View>
      </NativePressable>
      {trailing}
    </View>
  );
}

/** The round watched check beside an episode row. */
export function EpisodeCheck({
  label,
  watched,
  disabled = false,
  loading = false,
  onPress,
}: {
  label: string;
  watched: boolean;
  disabled?: boolean;
  /** The saved state hasn't loaded, so the check can't say watched or not yet. */
  loading?: boolean;
  onPress: () => void;
}) {
  return (
    <NativePressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      // Screen readers skip a loading check rather than hear "Mark watched".
      accessibilityElementsHidden={loading}
      importantForAccessibility={loading ? 'no-hide-descendants' : 'auto'}
      accessibilityState={{ checked: !loading && watched, disabled: disabled || loading }}
      disabled={disabled || loading}
      hitSlop={10}
      onPress={onPress}
      style={[s.check, loading ? s.checkLoading : watched && s.checkOn]}
      pressedStyle={s.checkPressed}
    >
      {!loading && watched && <Check size={16} color={colors.bg} strokeWidth={2.6} />}
    </NativePressable>
  );
}

const s = createAppStyles(
  {
    // The check is centred on the still, which sets every row's height.
    row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    open: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 12,
      paddingVertical: 8,
    },
    openPressed: { opacity: 0.64 },
    artwork: {
      width: 128,
      height: 72,
      overflow: 'hidden',
      borderRadius: radius.xs,
      backgroundColor: colors.surface,
    },
    image: { width: '100%', height: '100%' },
    imageFallback: {
      width: '100%',
      height: '100%',
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.xs,
    },
    imageNumber: {
      color: colors.border,
      fontSize: 26,
      fontWeight: '800',
      fontVariant: ['tabular-nums'],
    },
    copy: { flex: 1, minWidth: 0, gap: 2 },
    name: { color: colors.text, fontSize: 15, lineHeight: 19, fontWeight: '600' },
    overview: { color: colors.muted, fontSize: 12, lineHeight: 16 },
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
    checkPressed: { opacity: 0.7 },
  },
  ['imageNumber', 'name', 'overview'] as const,
);

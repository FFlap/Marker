import { Text, View } from 'react-native';
import { NativePressable } from '@/components/ui/NativePressable';
import { colors } from '@/constants/colors';
import { radius } from '@/constants/theme';
import { createAppStyles } from '@/lib/typography';

/** Genres as one quiet line ("Action · Comedy · Anime"): facts about the title, not controls. */
export function GenreList({ genres }: { genres: readonly string[] }) {
  return <Text style={styles.genres}>{[...new Set(genres)].join('  ·  ')}</Text>;
}

/** Tags as a wrapping row of outlined chips (no fill). With `onPress`, each one opens. */
export function TagList({
  tags,
  onPress,
}: {
  tags: readonly string[];
  onPress?: (tag: string) => void;
}) {
  return (
    <View style={styles.list}>
      {[...new Set(tags)].map((tag) =>
        onPress ? (
          <NativePressable
            key={tag}
            accessibilityRole="button"
            accessibilityLabel={`Open ${tag} tag`}
            hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
            onPress={() => onPress(tag)}
            style={styles.tag}
            pressedStyle={styles.pressed}
          >
            <Text numberOfLines={1} style={styles.tagText}>
              {tag}
            </Text>
          </NativePressable>
        ) : (
          <View key={tag} style={styles.tag}>
            <Text numberOfLines={1} style={styles.tagText}>
              {tag}
            </Text>
          </View>
        ),
      )}
    </View>
  );
}

const styles = createAppStyles(
  {
    list: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    tag: {
      height: 32,
      maxWidth: '100%',
      paddingHorizontal: 13,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.borderStrong,
      justifyContent: 'center',
    },
    pressed: { backgroundColor: colors.surface },
    tagText: { color: colors.text, fontSize: 13, fontWeight: '500' },
    genres: { color: colors.secondary, fontSize: 13, lineHeight: 19 },
  },
  ['tagText', 'genres'] as const,
);

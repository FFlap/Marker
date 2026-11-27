import { Text, View } from 'react-native';
import { NativePressable } from '@/components/ui/NativePressable';
import { colors } from '@/constants/colors';
import { createAppStyles } from '@/lib/typography';

/** Genres as one quiet line ("Action · Comedy · Anime"): facts about the title, not controls. */
export function GenreList({ genres }: { genres: readonly string[] }) {
  return <Text style={styles.genres}>{[...new Set(genres)].join('  ·  ')}</Text>;
}

/** A tag as text ("#Cozy"), with no box around it. */
export function TagLabel({ tag }: { tag: string }) {
  return (
    <Text numberOfLines={1} style={styles.tag}>
      <Text style={styles.hash}>#</Text>
      {tag}
    </Text>
  );
}

/** Tags as a wrapping run of hashtags. With `onPress`, each one opens. */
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
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            onPress={() => onPress(tag)}
            style={styles.item}
            pressedStyle={styles.pressed}
          >
            <TagLabel tag={tag} />
          </NativePressable>
        ) : (
          <View key={tag} style={styles.item}>
            <TagLabel tag={tag} />
          </View>
        ),
      )}
    </View>
  );
}

const styles = createAppStyles(
  {
    list: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 6 },
    item: { maxWidth: '100%' },
    pressed: { opacity: 0.6 },
    tag: { color: colors.text, fontSize: 15, lineHeight: 22, fontWeight: '500' },
    hash: { color: colors.muted },
    genres: { color: colors.secondary, fontSize: 13, lineHeight: 19 },
  },
  ['tag', 'genres'] as const,
);

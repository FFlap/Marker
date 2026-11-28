import { Text, View } from 'react-native';
import { NativePressable } from '@/components/ui/NativePressable';
import { colors } from '@/constants/colors';
import { radius } from '@/constants/theme';
import { createAppStyles } from '@/lib/typography';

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
            hitSlop={{ top: 9, bottom: 9, left: 3, right: 3 }}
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
    list: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    tag: {
      height: 26,
      maxWidth: '100%',
      paddingHorizontal: 10,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.borderStrong,
      justifyContent: 'center',
    },
    pressed: { backgroundColor: colors.surface },
    tagText: { color: colors.secondary, fontSize: 12, fontWeight: '500' },
  },
  ['tagText'] as const,
);

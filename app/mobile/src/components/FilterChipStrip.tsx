import { useCallback, useEffect, useRef } from 'react';
import {
  Pressable,
  ScrollView,
  Text,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { colors } from '@/constants/colors';
import { radius } from '@/constants/theme';
import { createAppStyles } from '@/lib/typography';

/** The search screens' filter chips (All, Movies, TV shows…). The chosen chip stays in view. */
export function FilterChipStrip<T extends string>({
  options,
  value,
  onChange,
  style,
  onLayout,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const chipStrip = useChipInView(value);
  return (
    <ScrollView
      {...chipStrip.stripProps}
      onLayout={(event) => {
        onLayout?.(event);
        chipStrip.stripProps.onLayout(event);
      }}
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      style={[s.shell, style]}
      contentContainerStyle={s.chips}
    >
      {options.map((entry) => {
        const selected = value === entry.value;
        return (
          <Pressable
            key={entry.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(entry.value)}
            hitSlop={{ top: 4, bottom: 4 }}
            onLayout={chipStrip.onChipLayout(entry.value)}
            style={[s.chip, selected && s.chipSelected]}
          >
            <Text style={[s.chipText, selected && s.chipTextSelected]}>{entry.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/**
 * For a horizontal strip of filter chips: whenever the selection changes (a tap, a swipe of
 * the results, or "See all"), scroll the strip so the selected chip is in view.
 */
function useChipInView<T extends string>(selected: T) {
  const stripRef = useRef<ScrollView>(null);
  const chips = useRef(new Map<T, { x: number; width: number }>());
  const viewport = useRef(0);
  const offset = useRef(0);

  const reveal = useCallback((key: T, animated: boolean) => {
    const chip = chips.current.get(key);
    if (!chip || !viewport.current) return;
    // Leave a little room on that side, so the neighbouring chip peeks in.
    const margin = 24;
    if (chip.x - margin < offset.current)
      stripRef.current?.scrollTo({ x: Math.max(0, chip.x - margin), animated });
    else if (chip.x + chip.width + margin > offset.current + viewport.current)
      stripRef.current?.scrollTo({
        x: chip.x + chip.width + margin - viewport.current,
        animated,
      });
  }, []);

  useEffect(() => {
    reveal(selected, true);
  }, [reveal, selected]);

  /** Put on the strip's ScrollView. */
  const stripProps = {
    ref: stripRef,
    onLayout: (event: LayoutChangeEvent) => {
      viewport.current = event.nativeEvent.layout.width;
      // A narrower strip (or one laid out after its chips) can leave the selection outside.
      reveal(selected, false);
    },
    onScroll: (event: { nativeEvent: { contentOffset: { x: number } } }) => {
      offset.current = event.nativeEvent.contentOffset.x;
    },
    scrollEventThrottle: 32,
  };
  /** Put on each chip, keyed by its value. */
  const onChipLayout = (key: T) => (event: LayoutChangeEvent) => {
    const { x, width } = event.nativeEvent.layout;
    chips.current.set(key, { x, width });
    // A selection made before the chips were measured (opening on "See all").
    if (key === selected) reveal(key, false);
  };
  return { stripProps, onChipLayout };
}

const s = createAppStyles(
  {
    // 4dp above and below the 36dp chips gives each a 44dp touch area inside the strip.
    shell: { marginTop: 10, marginHorizontal: -20 },
    chips: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingVertical: 4 },
    chip: {
      height: 36,
      paddingHorizontal: 13,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.surface,
    },
    chipSelected: { backgroundColor: colors.text },
    chipText: { color: colors.secondary, fontSize: 13, fontWeight: '600' },
    chipTextSelected: { color: colors.bg },
  },
  ['chipText', 'chipTextSelected'] as const,
);

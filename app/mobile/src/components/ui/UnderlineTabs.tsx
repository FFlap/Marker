import { useState } from 'react';
import { Text, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { NativePressable } from '@/components/ui/NativePressable';
import { colors } from '@/constants/colors';
import { createAppStyles } from '@/lib/typography';

/** Equal-width tabs whose indicator follows a pager's swipes 1:1. */
export function UnderlineTabs<T extends string>({
  tabs,
  value,
  onChange,
  position,
}: {
  tabs: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** The pager's fractional position. */
  position: SharedValue<number>;
}) {
  const [width, setWidth] = useState(0);
  const tabWidth = width / tabs.length;
  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: position.get() * tabWidth }],
  }));
  return (
    <View
      accessibilityRole="tablist"
      style={s.tabs}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {tabWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[s.indicatorTrack, { width: tabWidth }, indicatorStyle]}
        >
          <View style={s.indicator} />
        </Animated.View>
      )}
      {tabs.map((tab) => {
        const selected = tab.value === value;
        return (
          <NativePressable
            key={tab.value}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(tab.value)}
            style={s.tab}
            pressedStyle={s.pressed}
          >
            <Text style={[s.label, selected && s.labelSelected]}>{tab.label}</Text>
          </NativePressable>
        );
      })}
    </View>
  );
}

const s = createAppStyles(
  {
    tabs: { flexDirection: 'row', borderBottomWidth: 1, borderColor: colors.border },
    tab: { flex: 1, minWidth: 0, minHeight: 50, alignItems: 'center', justifyContent: 'center' },
    label: { color: colors.muted, fontSize: 14, fontWeight: '600' },
    labelSelected: { color: colors.text },
    indicatorTrack: { position: 'absolute', left: 0, bottom: -1, alignItems: 'center' },
    indicator: { width: '60%', height: 3, borderRadius: 2, backgroundColor: colors.text },
    pressed: { opacity: 0.62 },
  },
  ['label', 'labelSelected'] as const,
);

import Plus from 'lucide-react-native/icons/plus';
import type { StyleProp, ViewStyle } from 'react-native';
import { Animated } from 'react-native';
import { NativePressable } from '@/components/ui/NativePressable';
import { colors } from '@/constants/colors';
import { radius } from '@/constants/theme';
import { createAppStyles } from '@/lib/typography';

export const ADD_FAB_SIZE = 56;

/** The round white "+" in the bottom-right corner of a screen. */
export function AddFab({
  accessibilityLabel,
  accessibilityHint,
  onPress,
  disabled = false,
  hidden = false,
  bottom,
  style,
  testID,
}: {
  accessibilityLabel: string;
  accessibilityHint?: string;
  onPress: () => void;
  disabled?: boolean;
  /** Faded out by `style`: it then takes no touches and screen readers skip it. */
  hidden?: boolean;
  /** Distance from the bottom of the screen, above any bottom navigation. */
  bottom: number;
  /** Animated styles, such as hiding with a toolbar while scrolling. */
  style?: Animated.WithAnimatedValue<StyleProp<ViewStyle>>;
  testID?: string;
}) {
  return (
    <Animated.View
      testID={testID}
      pointerEvents={hidden ? 'none' : 'auto'}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
      style={[s.shell, { bottom }, style]}
    >
      <NativePressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onPress}
        style={s.button}
        pressedStyle={s.pressed}
      >
        <Plus size={24} color={colors.bg} strokeWidth={2} />
      </NativePressable>
    </Animated.View>
  );
}

const s = createAppStyles(
  {
    shell: {
      position: 'absolute',
      right: 20,
      width: ADD_FAB_SIZE,
      height: ADD_FAB_SIZE,
      borderRadius: radius.pill,
      elevation: 6,
      zIndex: 5,
    },
    button: {
      width: ADD_FAB_SIZE,
      height: ADD_FAB_SIZE,
      borderRadius: radius.pill,
      backgroundColor: colors.text,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: { opacity: 0.8, transform: [{ scale: 0.96 }] },
  },
  [] as const,
);

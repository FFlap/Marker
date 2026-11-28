import { useId, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { NativePressable } from '@/components/ui/NativePressable';
import { colors } from '@/constants/colors';
import { createAppStyles } from '@/lib/typography';

const LINES = 3;

/**
 * A description clamped to three lines that fade out. Once it overflows, the whole block,
 * text and the "Read more" row beneath it, is one target that expands or collapses it.
 */
export function ExpandableOverview({
  text,
  style,
  testID,
}: {
  text: string;
  style: StyleProp<TextStyle>;
  testID?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const fadeId = `overviewFade${useId().replace(/[^A-Za-z0-9]/g, '')}`;
  // The fade covers the last line and a little of the one above it.
  const fadeHeight = Math.round((StyleSheet.flatten(style)?.lineHeight ?? 22) * 1.5);
  const collapsed = truncated && !expanded;

  return (
    <View>
      <NativePressable
        testID={testID && `${testID}-toggle`}
        accessible={truncated}
        accessibilityRole={truncated ? 'button' : undefined}
        accessibilityState={truncated ? { expanded } : undefined}
        accessibilityHint={
          truncated ? (expanded ? 'Shows less' : 'Shows the full description') : undefined
        }
        disabled={!truncated}
        onPress={() => setExpanded(!expanded)}
        pressedStyle={styles.pressed}
      >
        <View>
          <Text testID={testID} style={style} numberOfLines={expanded ? undefined : LINES}>
            {text}
          </Text>
          {collapsed && (
            <Svg
              width="100%"
              height={fadeHeight}
              style={styles.fade}
              pointerEvents="none"
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              <Defs>
                <LinearGradient id={fadeId} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={colors.bg} stopOpacity={0} />
                  <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height={fadeHeight} fill={`url(#${fadeId})`} />
            </Svg>
          )}
        </View>
        {truncated && (
          <View style={styles.toggle}>
            <Text style={styles.toggleText}>{expanded ? 'Read less' : 'Read more'}</Text>
          </View>
        )}
      </NativePressable>
      {/* Measure the full text because native platforms can report only the clamped lines. */}
      <View
        style={styles.measurement}
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text
          testID={testID && `${testID}-measure`}
          style={style}
          onTextLayout={(event) => setTruncated(event.nativeEvent.lines.length > LINES)}
        >
          {text}
        </Text>
      </View>
    </View>
  );
}

const styles = createAppStyles(
  {
    measurement: { position: 'absolute', top: 0, left: 0, right: 0, opacity: 0 },
    fade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    toggle: { minHeight: 44, justifyContent: 'center' },
    // Grey, a step quieter than the description, so it reads as an action and not a heading.
    toggleText: { color: colors.muted, fontSize: 13, fontWeight: '600' },
    pressed: { opacity: 0.7 },
  },
  ['toggleText'] as const,
);

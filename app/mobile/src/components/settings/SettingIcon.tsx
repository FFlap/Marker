import type { ReactNode } from 'react';
import { View } from 'react-native';
import { createAppStyles } from '@/lib/typography';

/** Leading icon for a settings row: the glyph alone, in a fixed width so labels line up. */
export function SettingIcon({ children }: { children: ReactNode }) {
  return <View style={s.icon}>{children}</View>;
}

const s = createAppStyles(
  {
    icon: { width: 24, alignItems: 'center', justifyContent: 'center' },
  },
  [] as const,
);

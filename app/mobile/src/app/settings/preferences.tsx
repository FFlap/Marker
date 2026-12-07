import { ScrollView } from 'react-native';
import Clock3 from 'lucide-react-native/icons/clock-3';
import Eye from 'lucide-react-native/icons/eye';
import Star from 'lucide-react-native/icons/star';
import { SecondaryHeader } from '@/components/BackButton';
import { ScreenView } from '@/components/ScreenLayout';
import { SettingIcon } from '@/components/settings/SettingIcon';
import { ListGroup, SwitchRow } from '@/components/ui/primitives';
import { colors } from '@/constants/colors';
import { useLocalToday } from '@/hooks/use-local-today';
import { useSettings } from '@/hooks/use-settings';
import { createAppStyles } from '@/lib/typography';

/** How the library behaves: the optional switches, together. */
export default function PreferenceSettings() {
  const { current, loaded, pending, update } = useSettings();
  const today = useLocalToday();
  return (
    <ScreenView style={s.root}>
      <SecondaryHeader
        title="Preferences"
        backLabel="Back to settings"
        fallback="/(tabs)/settings"
        maxWidth={680}
      />
      <ScrollView contentContainerStyle={s.content}>
        <ListGroup>
          <SwitchRow
            label="Ask before marking watched"
            detail="When you drag a title to Watched"
            value={current.confirmWatchedMove}
            loading={!loaded}
            disabled={pending.has('confirmWatchedMove')}
            onChange={(value) => void update('confirmWatchedMove', value)}
            icon={
              <SettingIcon>
                <Eye size={20} color={colors.text} strokeWidth={1.8} />
              </SettingIcon>
            }
          />
          <SwitchRow
            label="Automatically add to Watching"
            detail={
              !loaded
                ? undefined
                : current.airingInWatching
                  ? 'Watched shows with new episodes'
                  : 'Use “Also in Watching” in Edit entry'
            }
            value={current.airingInWatching}
            loading={!loaded}
            disabled={pending.has('airingInWatching')}
            onChange={(value) => void update('airingInWatching', value, { today })}
            icon={
              <SettingIcon>
                <Clock3 size={20} color={colors.text} strokeWidth={1.8} />
              </SettingIcon>
            }
          />
          <SwitchRow
            label="Rate after marking watched"
            detail="Open an episode’s rating and tags when you tick it"
            value={current.rateOnWatch}
            loading={!loaded}
            disabled={pending.has('rateOnWatch')}
            onChange={(value) => void update('rateOnWatch', value)}
            icon={
              <SettingIcon>
                <Star size={20} color={colors.text} strokeWidth={1.8} />
              </SettingIcon>
            }
          />
        </ListGroup>
      </ScrollView>
    </ScreenView>
  );
}

const s = createAppStyles(
  {
    root: { flex: 1, backgroundColor: colors.bg },
    content: {
      width: '100%',
      maxWidth: 680,
      alignSelf: 'center',
      paddingHorizontal: 20,
      paddingTop: 88,
      paddingBottom: 56,
    },
  },
  [] as const,
);

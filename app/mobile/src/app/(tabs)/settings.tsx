import ChevronRight from 'lucide-react-native/icons/chevron-right';
import { ScreenView } from '@/components/ScreenLayout';
import { startupSnapshotStore } from '@/lib/startupSnapshotStorage';
import * as Effect from 'effect/Effect';
import { saveProfile } from '@marker/shared/clientEffects';
import { useOperation } from '@/hooks/use-operation';
import { usePendingTasks } from '@/hooks/use-pending-tasks';
import { ScrollView, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { useClerk } from '@clerk/expo';
import Bell from 'lucide-react-native/icons/bell';
import Info from 'lucide-react-native/icons/info';
import LogOut from 'lucide-react-native/icons/log-out';
import SlidersVertical from 'lucide-react-native/icons/sliders-vertical';
import LayoutGrid from 'lucide-react-native/icons/layout-grid';
import { useStartupQuery as useQuery } from '@/hooks/useStartupQuery';
import { useAccountLoading } from '@/hooks/useAccountLoading';
import { api } from '@marker/shared/api';
import { ListGroup, ListRow } from '@/components/ui/primitives';
import { NativePressable } from '@/components/ui/NativePressable';
import { ProfileAvatar } from '@/components/ProfileAvatar';
import { useToast } from '@/components/ui/Toast';
import { colors } from '@/constants/colors';
import { radius, typeRamp } from '@/constants/theme';
import { SecondaryHeader } from '@/components/BackButton';
import { createAppStyles } from '@/lib/typography';
import { useSettings } from '@/hooks/use-settings';
import { SettingIcon } from '@/components/settings/SettingIcon';
import { clearRecentSearches } from '@/lib/recentSearches';

const textSizeLabel = { small: 'Small text', medium: 'Standard text', large: 'Large text' };

export default function Settings() {
  const runOperation = useOperation();
  const { current, loaded, pending } = useSettings();
  const { profileReady } = useAccountLoading();
  const profile = useQuery(api.profiles.me, profileReady ? {} : 'skip');
  const clerk = useClerk();
  const { signOut } = clerk;
  const toast = useToast();
  const [signingOut, setSigningOut] = usePendingTasks();

  const handleSignOut = async () => {
    setSigningOut((existing) => new Set(existing).add('signout'));
    await runOperation(
      Effect.gen(function* () {
        yield* saveProfile(async () => {
          await startupSnapshotStore.clear();
          clearRecentSearches(clerk.user?.id);
          await signOut();
          await startupSnapshotStore.clear();
        });
      }),
      {
        failure: () => {
          toast.show('Couldn’t sign out');
        },
        settled: () => {
          setSigningOut(new Set());
        },
      },
    );
  };

  const notificationsOn = [
    current.activityRatings,
    current.activityWatching,
    current.activityWatched,
  ].filter(Boolean).length;
  const appearance =
    current.defaultView === 'posters'
      ? `Posters · ${current.gridColumns} per row`
      : `List · ${textSizeLabel[current.listTextSize]}`;

  return (
    <ScreenView style={s.root}>
      <SecondaryHeader title="Settings" maxWidth={680} />
      <ScrollView contentContainerStyle={s.content}>
        {profile && (
          <NativePressable
            accessibilityRole="button"
            accessibilityLabel={`Edit profile, @${profile.username}`}
            onPress={() => router.push('/profile-edit')}
            style={s.profile}
            pressedStyle={s.profilePressed}
          >
            <ProfileAvatar username={profile.username} avatarUrl={profile.avatarUrl} size={48} />
            <View style={s.profileCopy}>
              <Text numberOfLines={1} style={s.profileName}>
                @{profile.username}
              </Text>
              <Text style={s.profileDetail}>Edit profile</Text>
            </View>
            <ChevronRight size={18} color={colors.muted} strokeWidth={1.8} />
          </NativePressable>
        )}

        <ListGroup>
          <ListRow
            label="Appearance"
            detail={loaded ? appearance : undefined}
            icon={
              <SettingIcon>
                <LayoutGrid size={20} color={colors.text} strokeWidth={1.8} />
              </SettingIcon>
            }
            onPress={() => router.push('/settings/appearance' as Href)}
          />
          <ListRow
            label="Preferences"
            detail="Watching and drag to Watched"
            icon={
              <SettingIcon>
                <SlidersVertical size={20} color={colors.text} strokeWidth={1.8} />
              </SettingIcon>
            }
            onPress={() => router.push('/settings/preferences' as Href)}
          />
          <ListRow
            label="Notifications"
            detail={
              // Says what is on: activity from people you follow (once the settings load).
              !loaded
                ? undefined
                : notificationsOn === 3
                  ? 'Following activity · All on'
                  : notificationsOn
                    ? `Following activity · ${notificationsOn} of 3 on`
                    : 'Following activity · Off'
            }
            icon={
              <SettingIcon>
                <Bell size={20} color={colors.text} strokeWidth={1.8} />
              </SettingIcon>
            }
            onPress={() => router.push('/settings/notifications' as Href)}
          />
          <ListRow
            label="About"
            detail="Chrome extension and data sources"
            icon={
              <SettingIcon>
                <Info size={20} color={colors.text} strokeWidth={1.8} />
              </SettingIcon>
            }
            onPress={() => router.push('/settings/about' as Href)}
          />
        </ListGroup>

        <ListGroup>
          <NativePressable
            accessibilityRole="button"
            accessibilityLabel={signingOut.size ? 'Signing out' : 'Sign out'}
            accessibilityState={{ disabled: signingOut.size > 0 || pending.size > 0 }}
            disabled={signingOut.size > 0 || pending.size > 0}
            onPress={handleSignOut}
            style={s.signOut}
            pressedStyle={s.signOutPressed}
          >
            <SettingIcon>
              <LogOut size={20} color={colors.danger} strokeWidth={1.8} />
            </SettingIcon>
            <Text style={s.signOutText}>{signingOut.size ? 'Signing out…' : 'Sign out'}</Text>
          </NativePressable>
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
      gap: 28,
    },
    // A row like the ones below: no card, content on the page gutter.
    profile: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      marginHorizontal: -16,
      paddingVertical: 12,
      paddingHorizontal: 16,
      borderRadius: radius.md,
    },
    profilePressed: { backgroundColor: colors.elevated },
    profileCopy: { flex: 1, minWidth: 0, gap: 3 },
    profileName: { ...typeRamp.rowTitle, fontSize: 17, fontWeight: '700' },
    profileDetail: { ...typeRamp.meta },
    signOut: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 14,
      paddingHorizontal: 16,
      borderRadius: radius.md,
    },
    signOutPressed: { backgroundColor: colors.elevated },
    signOutText: { ...typeRamp.rowTitle, fontWeight: '500', color: colors.danger },
  },
  ['profileName', 'profileDetail', 'signOutText'] as const,
);

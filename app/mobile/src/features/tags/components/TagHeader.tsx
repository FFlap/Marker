import EllipsisVertical from 'lucide-react-native/icons/ellipsis-vertical';
import Globe2 from 'lucide-react-native/icons/earth';
import LockKeyhole from 'lucide-react-native/icons/lock-keyhole';
import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { SecondaryHeader } from '@/components/BackButton';
import { LibraryFiltersDrawer } from '@/components/LibraryFiltersDrawer';
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer';
import { NativePressable } from '@/components/ui/NativePressable';
import { IconButton, Radio, SearchField } from '@/components/ui/primitives';
import { colors } from '@/constants/colors';
import type { MediaTypeFilter, StatusFilter } from '@/lib/libraryFilters';
import { tagDetailStyles as s } from '../screens/TagDetailScreen.styles';

export function TagHeader({
  filters,
  isPublic,
  onVisibilityChange,
  setFilters,
  tag,
  visibilityPending,
}: {
  filters: {
    mediaType: MediaTypeFilter;
    minimumRating: number;
    search: string;
    status: StatusFilter;
  };
  isPublic: boolean;
  onVisibilityChange: (isPublic: boolean) => void;
  setFilters: {
    minimumRating: (rating: number) => void;
    search: (search: string) => void;
    status: (status: StatusFilter) => void;
    type: (type: MediaTypeFilter) => void;
  };
  tag: string;
  visibilityPending: boolean;
}) {
  return (
    <>
      <SecondaryHeader
        title={tag || 'Tag'}
        backLabel="Back to tags"
        fallback="/tags"
        maxWidth={880}
        right={
          <View style={s.headerActions}>
            <Drawer>
              <DrawerTrigger asChild>
                <IconButton
                  icon={EllipsisVertical}
                  accessibilityLabel="Tag visibility"
                  accessibilityHint={
                    isPublic ? 'Public. Change who can see it' : 'Private. Change who can see it'
                  }
                />
              </DrawerTrigger>
              <DrawerContent className="max-w-md">
                <DrawerHeader>
                  <DrawerTitle numberOfLines={1}>{`Who can see ${tag}`}</DrawerTitle>
                </DrawerHeader>
                <View
                  accessibilityRole="radiogroup"
                  accessibilityLabel="Choose tag visibility"
                  style={s.visibilityOptions}
                >
                  <VisibilityOption
                    label="Public"
                    detail="On your profile and in Explore"
                    selected={isPublic}
                    disabled={visibilityPending}
                    icon={<Globe2 size={19} color={colors.text} strokeWidth={1.7} />}
                    onPress={() => onVisibilityChange(true)}
                  />
                  <VisibilityOption
                    label="Private"
                    detail="Only you"
                    selected={!isPublic}
                    disabled={visibilityPending}
                    icon={<LockKeyhole size={19} color={colors.text} strokeWidth={1.7} />}
                    onPress={() => onVisibilityChange(false)}
                  />
                </View>
              </DrawerContent>
            </Drawer>
          </View>
        }
      />
      <View style={s.toolbar}>
        <SearchField
          accessibilityLabel={`Search titles in ${tag}`}
          testID="tag-title-search"
          value={filters.search}
          onChangeText={setFilters.search}
          placeholder={`Search ${tag}`}
        />
        <LibraryFiltersDrawer
          mediaType={filters.mediaType}
          status={filters.status}
          minimumRating={filters.minimumRating}
          onMediaTypeChange={setFilters.type}
          onStatusChange={setFilters.status}
          onMinimumRatingChange={setFilters.minimumRating}
        />
      </View>
    </>
  );
}

function VisibilityOption({
  label,
  detail,
  selected,
  disabled,
  icon,
  onPress,
}: {
  label: string;
  detail: string;
  selected: boolean;
  disabled: boolean;
  icon: ReactNode;
  onPress: () => void;
}) {
  return (
    <NativePressable
      accessibilityRole="radio"
      accessibilityLabel={`${label} tag`}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={s.visibilityOption}
      pressedStyle={s.pressed}
    >
      <View style={s.visibilityIcon}>{icon}</View>
      <View style={s.visibilityCopy}>
        {/* Like other single-choice lists: the pick is semibold, the rest regular. */}
        <Text style={[s.visibilityLabel, !selected && s.visibilityLabelPlain]}>{label}</Text>
        <Text style={s.visibilityDetail}>{detail}</Text>
      </View>
      <Radio selected={selected} />
    </NativePressable>
  );
}

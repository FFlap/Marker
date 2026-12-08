import { Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { TagList } from '@/components/ui/TagList';
import { libraryItemScreenStyles as s } from '../screens/LibraryItemScreen.styles';

/** "Your entry" on a title or episode page: status, rating, times watched and tags. */
export function EntrySummary({
  status,
  statusNote,
  rating,
  timesWatched,
  tags,
  onTagPress,
  style,
}: {
  /** Unset shows a quiet "None". */
  status?: string;
  statusNote?: string;
  rating?: number;
  timesWatched: number;
  tags: string[];
  onTagPress?: (tag: string) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[s.entry, style]}>
      <View style={s.entrySummary}>
        <View style={s.entryStat}>
          <Text style={s.entryLabel}>Status</Text>
          <Text style={[s.entryValue, !status && s.entryValueEmpty]}>{status ?? 'None'}</Text>
          {!!statusNote && <Text style={s.entryNote}>{statusNote}</Text>}
        </View>
        <View style={s.entryStat}>
          <Text style={s.entryLabel}>Rating</Text>
          <Text style={[s.entryValue, rating === undefined && s.entryValueEmpty]}>
            {rating === undefined ? 'None' : `★ ${rating.toFixed(1)}`}
          </Text>
        </View>
        <View style={s.entryStat}>
          <Text style={s.entryLabel}>Times watched</Text>
          {/* A count of 0 is quiet, like the empty values beside it. */}
          <Text style={[s.entryValue, !timesWatched && s.entryValueEmpty]}>{timesWatched}</Text>
        </View>
      </View>
      <View>
        <Text style={s.entryLabel}>Tags</Text>
        {tags.length ? (
          <View style={s.entryTagList}>
            <TagList tags={tags} onPress={onTagPress} />
          </View>
        ) : (
          <Text style={[s.entryValue, s.entryValueEmpty]}>None</Text>
        )}
      </View>
    </View>
  );
}

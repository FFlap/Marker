import { Image } from 'expo-image';
import { Text, View } from 'react-native';
import { useRef } from 'react';
import {
  RatingControl,
  Stepper,
  TagEditor,
  withPendingTag,
} from '@/components/ui/library-controls';
import { Drawer, DrawerClose, DrawerContent } from '@/components/ui/drawer';
import { Button, SwitchRow } from '@/components/ui/primitives';
import { colors } from '@/constants/colors';
import { radius, typeRamp } from '@/constants/theme';
import { createAppStyles } from '@/lib/typography';
import { displayEpisodeName } from '@/lib/text';

export type EditableEpisode = {
  episode: number;
  season: number;
  name?: string;
  runtime?: number;
  imageUrl?: string;
  /** Series title, shown when the sheet opens outside the series page. */
  showTitle?: string;
};

export type EpisodeEditDraft = { rating?: number; tags: string[]; timesWatched: number };

/** One editor for an episode, used from the series page and from the Episodes tab. */
export function EpisodeEditSheet({
  open,
  onOpenChange,
  episode,
  watched,
  pending,
  draft,
  tagSuggestions,
  onToggleWatched,
  onRatingChange,
  onTagsChange,
  onTimesWatchedChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  episode: EditableEpisode;
  watched: boolean;
  pending: boolean;
  draft: EpisodeEditDraft;
  tagSuggestions?: string[];
  onToggleWatched: () => void;
  onRatingChange: (rating: number | undefined) => void;
  onTagsChange: (tags: string[]) => void;
  onTimesWatchedChange: (times: number) => void;
}) {
  // Text still typed in the tag field, kept as a tag when the sheet closes.
  const pendingTag = useRef('');
  const number = episode.episode.toString().padStart(2, '0');
  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        // A tag still typed in the field is kept when the sheet closes.
        if (!next) {
          const tags = withPendingTag(draft.tags, pendingTag.current, tagSuggestions);
          if (tags !== draft.tags) onTagsChange(tags);
          pendingTag.current = '';
        }
        onOpenChange(next);
      }}
    >
      {
        <DrawerContent className="max-w-lg">
          {/* Which episode, kept small: the sheet is for editing, the row holds the synopsis. */}
          <View style={s.hero}>
            <View style={s.artwork}>
              {episode.imageUrl ? (
                <Image
                  source={episode.imageUrl}
                  accessibilityLabel={`Episode ${episode.episode} artwork`}
                  contentFit="cover"
                  transition={150}
                  style={s.image}
                />
              ) : (
                <Text style={s.fallbackNumber}>{number}</Text>
              )}
            </View>
            <View style={s.heroCopy}>
              <Text numberOfLines={1} style={s.kicker}>
                {episode.showTitle ? `${episode.showTitle} · ` : ''}
                <Text style={s.kickerQuiet}>
                  {[
                    `S${episode.season} E${episode.episode}`,
                    episode.runtime ? `${episode.runtime} min` : undefined,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </Text>
              <Text accessibilityRole="header" numberOfLines={2} style={s.title}>
                {episode.name ? displayEpisodeName(episode.name) : `Episode ${episode.episode}`}
              </Text>
            </View>
          </View>
          <View style={s.content}>
            <View style={s.rows}>
              <SwitchRow
                label="Watched"
                value={watched}
                disabled={pending}
                onChange={onToggleWatched}
              />
              {watched && (
                <View style={s.stepper}>
                  <Stepper
                    label="Times watched"
                    value={draft.timesWatched}
                    min={1}
                    max={999}
                    onChange={onTimesWatchedChange}
                  />
                </View>
              )}
            </View>
            <RatingControl value={draft.rating} onChange={onRatingChange} />
            <TagEditor
              tags={draft.tags}
              suggestions={tagSuggestions}
              onChange={onTagsChange}
              onInputChange={(value) => {
                pendingTag.current = value;
              }}
            />
            <DrawerClose asChild>
              <Button size="lg" title="Done" onPress={() => undefined} />
            </DrawerClose>
          </View>
        </DrawerContent>
      }
    </Drawer>
  );
}

const s = createAppStyles(
  {
    hero: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    artwork: {
      width: 80,
      height: 45,
      overflow: 'hidden',
      borderRadius: radius.xs,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    image: { width: '100%', height: '100%' },
    fallbackNumber: { color: colors.faint, fontSize: 18, fontWeight: '800' },
    heroCopy: { flex: 1, minWidth: 0, gap: 2 },
    kicker: { color: colors.secondary, fontSize: 12, fontWeight: '600' },
    kickerQuiet: { color: colors.muted },
    title: { ...typeRamp.rowTitle, fontSize: 16, lineHeight: 21, fontWeight: '700' },
    content: { gap: 20 },
    // Plain rows, no card: the switch row's 16dp press padding is pulled out so its text
    // and switch line up with the controls below.
    rows: { marginHorizontal: -16 },
    stepper: { paddingHorizontal: 16 },
  },
  ['fallbackNumber', 'kicker', 'kickerQuiet', 'title'] as const,
);

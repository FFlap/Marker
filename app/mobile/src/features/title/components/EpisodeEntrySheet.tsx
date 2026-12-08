import { useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { useRef } from 'react';
import { Text, View } from 'react-native';
import { api } from '@marker/shared/api';
import type { Id } from '@marker/shared/dataModel';
import { Drawer, DrawerClose, DrawerContent } from '@/components/ui/drawer';
import {
  RatingControl,
  Stepper,
  TagEditor,
  withPendingTag,
} from '@/components/ui/library-controls';
import { Button, SwitchRow } from '@/components/ui/primitives';
import { colors } from '@/constants/colors';
import { radius, typeRamp } from '@/constants/theme';
import { displayEpisodeName } from '@/lib/text';
import { createAppStyles } from '@/lib/typography';
import {
  useEpisodeEditor,
  type EpisodeEditor,
  type EpisodeFacts,
  type SavedEpisode,
} from '../hooks/useEpisodeEditor';

/** Tags already used on a season's episodes, offered in the sheet. */
export function episodeTagSuggestions(saved: readonly { tags: string[] }[] | undefined) {
  if (!saved) return undefined;
  return [
    ...new Map(
      saved.flatMap((entry) => entry.tags).map((tag) => [tag.toLocaleLowerCase(), tag] as const),
    ).values(),
  ].sort((left, right) => left.localeCompare(right));
}

type EpisodeEntrySheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editor: EpisodeEditor;
  episode: EpisodeFacts;
  saved: SavedEpisode | undefined;
  seasonName?: string;
  /** Named in the sheet when it opens away from the show's page. */
  showTitle?: string;
  tagSuggestions?: string[];
};

/** The episode sheet (watched, rating, times watched, tags) wired to an episode editor. */
export function EpisodeEntrySheet({
  open,
  onOpenChange,
  editor,
  episode,
  saved,
  seasonName,
  showTitle,
  tagSuggestions,
}: EpisodeEntrySheetProps) {
  const { season, episode: number } = episode;
  const watched = !!saved?.watched;
  const draft = editor.draftFor(season, number, saved);
  // Text still typed in the tag field, kept as a tag when the sheet closes.
  const pendingTag = useRef('');
  return (
    <Drawer
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          const tags = withPendingTag(draft.tags, pendingTag.current, tagSuggestions);
          if (tags !== draft.tags) editor.patch(season, number, 'tags', tags);
          pendingTag.current = '';
        }
        onOpenChange(next);
      }}
    >
      <DrawerContent className="max-w-lg">
        {/* Which episode, kept small: the sheet is for editing, the row holds the synopsis. */}
        <View style={s.hero}>
          <View style={s.artwork}>
            {episode.imageUrl ? (
              <Image
                source={episode.imageUrl}
                accessibilityLabel={`Episode ${number} artwork`}
                contentFit="cover"
                transition={150}
                style={s.image}
              />
            ) : (
              <Text style={s.fallbackNumber}>{number.toString().padStart(2, '0')}</Text>
            )}
          </View>
          <View style={s.heroCopy}>
            <Text numberOfLines={1} style={s.kicker}>
              {showTitle ? `${showTitle} · ` : ''}
              <Text style={s.kickerQuiet}>
                {[`S${season} E${number}`, episode.runtime ? `${episode.runtime} min` : undefined]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </Text>
            <Text accessibilityRole="header" numberOfLines={2} style={s.title}>
              {episode.name ? displayEpisodeName(episode.name) : `Episode ${number}`}
            </Text>
          </View>
        </View>
        <View style={s.content}>
          <View style={s.rows}>
            <SwitchRow
              label="Watched"
              value={watched}
              disabled={editor.isPending(season, number)}
              onChange={() => void editor.toggle(episode, saved, seasonName)}
            />
            {watched && (
              <View style={s.stepper}>
                <Stepper
                  label="Times watched"
                  value={draft.timesWatched}
                  min={1}
                  max={999}
                  onChange={(value) => editor.patch(season, number, 'timesWatched', value)}
                />
              </View>
            )}
          </View>
          <RatingControl
            value={draft.rating}
            onChange={(value) => editor.patch(season, number, 'rating', value)}
          />
          <TagEditor
            tags={draft.tags}
            suggestions={tagSuggestions}
            onChange={(value) => editor.patch(season, number, 'tags', value)}
            onInputChange={(value) => {
              pendingTag.current = value;
            }}
          />
          <DrawerClose asChild>
            <Button size="lg" title="Done" onPress={() => undefined} />
          </DrawerClose>
        </View>
      </DrawerContent>
    </Drawer>
  );
}

/**
 * The sheet for an episode just ticked away from its show's page (the Episodes tab): it
 * loads the episode's saved state itself, and opens once that has loaded.
 */
export function TickedEpisodeSheet({
  open,
  itemId,
  episode,
  seasonName,
  showTitle,
  onClose,
}: {
  open: boolean;
  itemId: Id<'items'>;
  episode: EpisodeFacts;
  seasonName?: string;
  showTitle: string;
  onClose: () => void;
}) {
  const { season, episode: number } = episode;
  const view = useQuery(api.resolvedMetadata.reads.getEpisodeView, {
    itemId,
    season,
    episode: number,
  });
  const savedEpisodes = useQuery(
    api.library.episodes.listEpisodes,
    view === undefined ? 'skip' : { itemId, season, pageCount: (view?.chunkIndex ?? 0) + 1 },
  );
  const editor = useEpisodeEditor(itemId);
  if (!savedEpisodes) return null;
  return (
    <EpisodeEntrySheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      editor={editor}
      episode={episode}
      saved={savedEpisodes.find((entry) => entry.season === season && entry.episode === number)}
      seasonName={seasonName}
      showTitle={showTitle}
      tagSuggestions={episodeTagSuggestions(savedEpisodes)}
    />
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

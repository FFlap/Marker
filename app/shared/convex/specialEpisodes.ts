// Match explicit bonus-feature labels. A plot that mentions a movie or an
// interview is still an episode.
export function isBonusFeature(name: string, overview: string) {
  return (
    /(?:^|[\s:–—-])(?:editing movie|advance special program|(?:english |dub )?bloopers)$/iu.test(
      name.trim(),
    ) ||
    /^a look back (?:at|to) the (?:series|season)\b/iu.test(overview.trim()) ||
    /^the (?:\w+ )?cast members\b[^.!?]*\b(?:talk|discuss|look back)\b/iu.test(overview.trim())
  );
}

/** Older snapshots and their durable fallbacks can predate bonus-feature filtering. */
export const keepCatalogEpisode = (episode: { season: number; name: string; overview?: string }) =>
  episode.season !== 0 || !isBonusFeature(episode.name, episode.overview ?? '');

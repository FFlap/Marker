import evidence from '../lib/catalog/specialEvidence.json';

const movieEpisodes = new Set(evidence.movie);
const recapMovies = new Set(evidence.recapMovies);
const fullLengthOvas = new Set(evidence.fullLengthOvas);
const specialReleases = new Set(evidence.special);
const allowedCategories = new Set(['ovas', 'episodic special', 'season recaps']);

/** Categories describe the programme itself. A movie catalogue can also list a genuine OVA. */
export function includeTvdbSpecial(episodeId: number, categoryNames: string[], movie = false) {
  const categories = categoryNames
    .map((name) => name.trim().toLowerCase())
    .filter((name) => name && name !== 'uncategorized');
  // A full-length disc OVA can share TVDB's broad shorts category.
  if (categories.length && categories.every((name) => name === 'webisodes and shorts'))
    return fullLengthOvas.has(episodeId);
  if (categories.some((name) => !allowedCategories.has(name))) return false;
  if (categories.includes('ovas')) return true;
  if (movie) return categories.length === 0 && fullLengthOvas.has(episodeId);
  // TV recaps may later receive a theatrical screening. Require independent
  // movie-format confirmation to discard the explicitly tagged recap.
  if (categories.includes('season recaps')) return !recapMovies.has(episodeId);
  if (movieEpisodes.has(episodeId)) return false;
  return categories.length > 0 || specialReleases.has(episodeId);
}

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

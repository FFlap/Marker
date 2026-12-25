import type { AnimeEpisode } from './tvdbParsing';

export type TmdbSpecialSummary = {
  airDate?: string;
  runtime?: number;
};

export type SpecialCandidate = {
  id: number;
  updated: string;
  movie: boolean;
  hasName: boolean;
  airDate?: string;
  runtime?: number;
  categories: string[];
};

export type SpecialClassificationContext = {
  minRuntime: number;
  fullRuntime: number;
  hasTvdbMovie: boolean;
  tmdbSpecials: TmdbSpecialSummary[];
  tmdbState: 'loaded' | 'unavailable';
};

export type SpecialDecision = 'include' | 'exclude' | 'pending';

const EXCLUDED_SPECIAL_CATEGORIES = new Set([
  'Movies',
  'Cast Interviews',
  'Behind the Scenes/ Makings Of',
  'Deleted Scenes',
  'Bloopers',
]);

const MS_PER_DAY = 86_400_000;

export function typicalSeriesRuntime(episodes: Pick<AnimeEpisode, 'season' | 'runtime'>[]): number {
  const runtimes = episodes
    .filter((ep) => ep.season > 0 && ep.runtime !== undefined && ep.runtime > 0)
    .map((ep) => ep.runtime!)
    .sort((a, b) => a - b);
  if (!runtimes.length) return 24;
  return runtimes[Math.floor(runtimes.length / 2)]!;
}

export function runtimeThresholds(avgRuntime: number) {
  const minRuntime = Math.min(10, Math.max(1, Math.floor(avgRuntime * 0.45)));
  const fullRuntime = Math.max(minRuntime, Math.floor(avgRuntime * 0.75));
  return { minRuntime, fullRuntime };
}

/** Cached seasons and alternate orders can include shorts outside the TVDB specials pass. */
export function isAnimeShort(
  item: { isAnime: boolean; runtime?: number },
  episode: { season: number; runtime?: number },
) {
  if (!item.isAnime || !episode.runtime) return false;
  // Without a series baseline, don't discard regular episodes of short-form shows.
  if (!item.runtime && episode.season !== 0) return false;
  return episode.runtime < runtimeThresholds(item.runtime || 24).minRuntime;
}

/** Skip empty slots, micro-shorts, and feature-length movie records before TVDB detail lookups. */
export function shouldSkipSpecialLookup(
  ep: Pick<SpecialCandidate, 'airDate' | 'hasName' | 'runtime' | 'movie'>,
  minRuntime: number,
): boolean {
  if (!ep.airDate && !ep.hasName) return true;
  if (ep.runtime !== undefined && ep.runtime < minRuntime) return true;
  if (ep.movie && ep.runtime !== undefined && ep.runtime >= 60) return true;
  return false;
}

export function needsTmdbSpecials(
  candidates: SpecialCandidate[],
  fullRuntime: number,
  hasTvdbMovie: boolean,
): boolean {
  return candidates.some((ep) => {
    if (ep.movie) return false;
    const cats = new Set(ep.categories);
    if ([...cats].some((c) => EXCLUDED_SPECIAL_CATEGORIES.has(c))) return false;
    if (cats.has('OVAs') || cats.has('Season Recaps')) return false;
    if (cats.has('Episodic Special')) return hasTvdbMovie;
    return ep.runtime === undefined || ep.runtime >= fullRuntime;
  });
}

function parseIsoDay(value?: string): number | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return undefined;
  const ms = Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(ms) ? undefined : Math.floor(ms / MS_PER_DAY);
}

function runtimesCompatible(a: number | undefined, b: number | undefined, minRuntime: number) {
  if (a === undefined || b === undefined) return true;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return lo >= minRuntime && hi <= lo * 2.2 + 5;
}

type TmdbMatch = { state: 'none' | 'short' | 'mismatch' } | { state: 'match'; runtime?: number };

function matchTmdbSpecial(
  ep: Pick<SpecialCandidate, 'airDate' | 'runtime'>,
  tmdbSpecials: TmdbSpecialSummary[],
  minRuntime: number,
): TmdbMatch {
  const day = parseIsoDay(ep.airDate);
  if (day === undefined || !tmdbSpecials.length) return { state: 'none' };
  const nearby = tmdbSpecials.filter((item) => {
    const itemDay = parseIsoDay(item.airDate);
    return itemDay !== undefined && Math.abs(day - itemDay) <= 7;
  });
  if (!nearby.length) return { state: 'none' };
  const matched = nearby.find(
    (item) =>
      (item.runtime === undefined || item.runtime >= minRuntime) &&
      runtimesCompatible(ep.runtime, item.runtime, minRuntime),
  );
  if (matched) return { state: 'match', runtime: matched.runtime };
  if (nearby.every((item) => item.runtime !== undefined && item.runtime < minRuntime))
    return { state: 'short' };
  return { state: 'mismatch' };
}

export function classifySpecial(
  ctx: SpecialClassificationContext,
  ep: SpecialCandidate,
): SpecialDecision {
  if (shouldSkipSpecialLookup(ep, ctx.minRuntime)) return 'exclude';
  const cats = new Set(ep.categories);
  if ([...cats].some((c) => EXCLUDED_SPECIAL_CATEGORIES.has(c))) return 'exclude';

  if (cats.has('OVAs')) return 'include';
  if (cats.has('Season Recaps')) return ep.movie ? 'exclude' : 'include';

  const tmdbUnavailable = ctx.tmdbState === 'unavailable';
  const hasTmdbSeason0 = ctx.tmdbSpecials.length > 0;
  const tmdb = matchTmdbSpecial(ep, ctx.tmdbSpecials, ctx.minRuntime);

  if (cats.has('Episodic Special')) {
    if (ep.movie) return 'exclude';
    if (ctx.hasTvdbMovie) {
      if (tmdbUnavailable) return 'pending';
      // TVDB occasionally tags multi-part TV broadcasts of theatrical movies as Episodic Special.
      // TMDB Season 0 excludes theatrical movie recuts.
      if (hasTmdbSeason0 && tmdb.state !== 'match') return 'exclude';
    }
    return 'include';
  }

  if (ep.movie) return 'exclude';
  const runtime = ep.runtime ?? (tmdb.state === 'match' ? tmdb.runtime : undefined);

  if (cats.has('Webisodes and Shorts')) {
    if (ep.runtime !== undefined && ep.runtime < ctx.fullRuntime) return 'exclude';
    if (tmdbUnavailable) return 'pending';
    if (runtime === undefined || runtime < ctx.fullRuntime) return 'exclude';
    // Rescue full-length OVAs filed alongside a short series of the same name.
    return !hasTmdbSeason0 || tmdb.state === 'match' ? 'include' : 'exclude';
  }

  // Untagged on TVDB (common for older anime): require full episode length and exclude movies/shorts.
  if (ep.runtime !== undefined && ep.runtime < ctx.fullRuntime) return 'exclude';
  if (tmdbUnavailable) return 'pending';
  if (tmdb.state === 'short') return 'exclude';
  if (runtime === undefined || runtime < ctx.fullRuntime) return 'exclude';
  return (hasTmdbSeason0 ? tmdb.state === 'match' : runtime < 75) ? 'include' : 'exclude';
}

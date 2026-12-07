import { v } from 'convex/values';
import { action } from './_generated/server';
import { api, internal } from './_generated/api';
import { requireUser } from './clerkAuth';
import { withCharacterArtwork, type CharacterArtwork } from './characterArtwork';
import { putNonFatal, SNAPSHOT_TTL_MS } from './providerSnapshots';
import { castMemberValidator } from './publicValidators';
import { loadTmdbEpisodeCast } from './tmdb';
import { loadTvdbEpisodeCast } from './tvdb';

type CastMember = {
  name: string;
  character: string;
  profilePath?: string;
  characterImageUrl?: string;
};

/**
 * The people credited on one episode of a library show, from the provider its season comes
 * from. Roles that appear in the series cast keep the series' character artwork.
 */
export const getEpisodeCast = action({
  args: { itemId: v.id('items'), season: v.number(), episode: v.number() },
  returns: v.array(castMemberValidator),
  handler: async (ctx, args): Promise<CastMember[]> => {
    const userId = await requireUser(ctx);
    const view = await ctx.runQuery(api.resolvedMetadata.reads.getEpisodeView, args);
    if (!view) return [];
    // TVDB can number a season differently from TMDB, so for a TVDB season TMDB's credits
    // count only for the episode that aired the same day; undated, there is nothing to match.
    const tvdbSeason = view.metadataProvider === 'tvdb';
    const tvdbEpisode = tvdbSeason ? view.episode.providerEpisodeId : undefined;
    const airDate = tvdbSeason ? view.episode.airDate : undefined;
    if (tvdbSeason && !tvdbEpisode && !airDate) return [];
    const coordinate = `${view.tmdbId}:${args.season}:${args.episode}`;
    const key = tvdbEpisode
      ? `episode-cast:v2:tvdb:${tvdbEpisode}`
      : tvdbSeason
        ? `episode-cast:v2:tmdb-aired:${coordinate}:${airDate}`
        : `episode-cast:v2:tmdb:${coordinate}`;
    const stored = await ctx.runQuery(internal.providerSnapshots.get, { key });
    let cast: CastMember[];
    if (stored?.kind === 'episodeCast' && stored.refreshedAt > Date.now() - SNAPSHOT_TTL_MS)
      cast = stored.value;
    else {
      const allowed = await ctx.runMutation(internal.providerRateLimits.consumeThrottle, {
        key: `tmdb:${userId}`,
      });
      if (!allowed) throw new Error('Too many requests — try again shortly');
      cast = tvdbEpisode ? await loadTvdbEpisodeCast(ctx, tvdbEpisode) : [];
      // TVDB often credits no one on an episode (anime especially): TMDB's credits for the
      // same episode stand in, once its air date confirms it is the same episode.
      if (!cast.length && (!tvdbSeason || airDate))
        cast = await loadTmdbEpisodeCast(ctx, view.tmdbId, args.season, args.episode, airDate);
      await putNonFatal(ctx, { key, value: cast, metricKey: 'episode-cast' });
    }
    const itemView = await ctx.runQuery(api.resolvedMetadata.reads.getItemView, {
      itemId: args.itemId,
    });
    const characters: CharacterArtwork[] = (itemView?.title?.cast ?? []).flatMap((member) =>
      member.characterImageUrl
        ? [{ name: member.character, imageUrl: member.characterImageUrl, personName: member.name }]
        : [],
    );
    return withCharacterArtwork(cast, characters);
  },
});

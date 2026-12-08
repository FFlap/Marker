import type { FunctionReturnType } from 'convex/server';
import type { api } from '@marker/shared/api';

type SeasonPage = FunctionReturnType<
  typeof api.resolvedMetadata.reads.getSeasonView
>['page'][number];
export type Episode = SeasonPage['episodes'][number];
export type SeasonRow = Omit<SeasonPage, 'episodes' | 'chunkIndex'>;
export type EpisodeDraft = { rating?: number; tags: string[]; timesWatched: number };

export function isStaleSeasonError(error: unknown) {
  const data =
    typeof error === 'object' && error !== null && 'data' in error
      ? (error as { data?: { code?: unknown } }).data
      : undefined;
  const message = error instanceof Error ? error.message : String(error);
  return (
    data?.code === 'stale_epoch' ||
    /stale.?epoch/i.test(message) ||
    /season metadata changed/i.test(message)
  );
}

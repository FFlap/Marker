import type { FunctionReturnType } from "convex/server";
import type { api } from "@marker/shared/api";
import { Effect, Option, Schema } from "effect";

type SearchResponse = FunctionReturnType<typeof api.tmdb.searchMulti>[number];
export type SearchResult = Pick<SearchResponse, "id" | "title" | "mediaType"> &
  Partial<SearchResponse> & {
    runtime?: number;
    genres?: string[];
  };
export type TitleDetail = NonNullable<
  FunctionReturnType<typeof api.resolvedMetadata.reads.getTitle>
>;
export type SeasonPage = FunctionReturnType<
  typeof api.resolvedMetadata.reads.getSeasonView
>["page"][number];
export const TITLE_SEARCH_MAX_LENGTH = 100;

const previewField = <S extends Schema.Constraint>(schema: S) =>
  Schema.catchDecoding<Schema.optional<S>>(() => Effect.succeed(Option.none()))(
    Schema.optional(schema),
  );
const TitlePreview = Schema.fromJsonString(
  Schema.Struct({
    id: Schema.Int.check(Schema.isGreaterThan(0)),
    title: Schema.String,
    mediaType: Schema.Literals(["movie", "tv"]),
    posterPath: previewField(Schema.String),
    overview: previewField(Schema.String),
    releaseDate: previewField(Schema.String),
    runtime: previewField(Schema.Finite),
    genres: previewField(Schema.mutable(Schema.Array(Schema.String))),
  }),
);

export const parseTitlePreview = (
  value: string | undefined,
): SearchResult | undefined =>
  Option.getOrUndefined(Schema.decodeUnknownOption(TitlePreview)(value));

export function titleRuntime(
  title: Pick<TitleDetail, "episodeRunTime"> | null | undefined,
  fallback?: number,
) {
  return title?.episodeRunTime.find((value) => value > 0) ?? fallback;
}

const comparable = (text: string) =>
  text.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** How closely a title matches a search: 3 exact, 2 starts with it, 1 contains it, 0 neither. */
export function titleMatchRank(title: string, query: string) {
  const target = comparable(title);
  const wanted = comparable(query);
  if (!wanted) return 0;
  if (target === wanted) return 3;
  if (target.startsWith(wanted)) return 2;
  return target.includes(wanted) ? 1 : 0;
}

/** Closest title matches first; otherwise the search's own order is kept. */
export function byTitleMatch<T extends { title: string }>(
  results: readonly T[],
  query: string,
): T[] {
  return results
    .map((result) => ({ result, rank: titleMatchRank(result.title, query) }))
    .toSorted((a, b) => b.rank - a.rank)
    .map(({ result }) => result);
}

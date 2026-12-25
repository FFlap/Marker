import { transitionAsync, type AsyncState } from "@marker/shared/lifecycle";
import { runClientEffect } from "@marker/shared/clientOperations";
import { Effect } from "effect";
import { searchTitles } from "@marker/shared/clientEffects";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAction } from "convex/react";
import { api } from "@marker/shared/api";
import { TITLE_SEARCH_MAX_LENGTH, type SearchResult } from "@/lib/catalog";

type SearchState = {
  /** Which search these results belong to; each first page starts a new one. */
  search: number;
  /** The category and query these results are for. */
  key: string;
  request: AsyncState<SearchResult[]>;
  page: number;
  /** A category search has a later page ("Load more"). */
  hasMore: boolean;
  loadingMore: boolean;
  loadMoreFailed: boolean;
};

const resultKey = (result: SearchResult) => `${result.mediaType}:${result.id}`;

/**
 * Searches titles. With a `type`, only movies or only TV shows are searched, a page at a
 * time, so a category's list isn't limited to the titles on the mixed first page.
 */
export function useTitleSearch(
  query: string,
  enabled = true,
  type?: "movie" | "tv",
) {
  const searchAll = useAction(api.tmdb.searchMulti);
  const searchCategory = useAction(api.tmdb.searchCategory);
  const normalized = query.trim();
  const activeQuery =
    enabled &&
    normalized.length >= 2 &&
    normalized.length <= TITLE_SEARCH_MAX_LENGTH
      ? normalized
      : "";
  const key = `${type ?? "all"}:${activeQuery}`;
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((current) => current + 1), []);
  const searches = useRef(0);
  const [state, setState] = useState<SearchState>({
    search: 0,
    key: "",
    request: { state: "idle" },
    page: 1,
    hasMore: false,
    loadingMore: false,
    loadMoreFailed: false,
  });

  useEffect(() => {
    if (!activeQuery) return undefined;
    const controller = new AbortController();
    const searchKey = `${type ?? "all"}:${activeQuery}`;
    const search = ++searches.current;
    setState({
      search,
      key: searchKey,
      request: { state: "pending", version: attempt },
      page: 1,
      hasMore: false,
      loadingMore: false,
      loadMoreFailed: false,
    });
    const firstPage = () =>
      type
        ? searchCategory({ query: activeQuery, type, page: 1 })
        : searchAll({ query: activeQuery }).then((results) => ({
            results,
            hasMore: false,
          }));
    void runClientEffect(
      searchTitles(firstPage).pipe(
        Effect.match({
          onSuccess: ({ results, hasMore }) =>
            setState((current) => ({
              ...current,
              key: searchKey,
              hasMore,
              request: transitionAsync(current.request, {
                type: "succeed",
                version: attempt,
                value: results,
              }),
            })),
          onFailure: () =>
            setState((current) => ({
              ...current,
              key: searchKey,
              request: transitionAsync(current.request, {
                type: "fail",
                version: attempt,
                error: "Search is unavailable right now.",
              }),
            })),
        }),
      ),
      { signal: controller.signal },
    );
    return () => controller.abort();
  }, [activeQuery, attempt, searchAll, searchCategory, type]);

  /** The category's next page, added below what is shown. */
  const loadMore = () => {
    if (
      !type ||
      state.key !== key ||
      state.request.state !== "succeeded" ||
      !state.hasMore ||
      state.loadingMore
    )
      return;
    const next = state.page + 1;
    // A page for an older search (even of the same query) must not touch a newer one.
    const search = state.search;
    setState((current) => ({
      ...current,
      loadingMore: true,
      loadMoreFailed: false,
    }));
    void runClientEffect(
      searchTitles(() =>
        searchCategory({ query: activeQuery, type, page: next }),
      ).pipe(
        Effect.match({
          onSuccess: ({ results, hasMore }) =>
            setState((current) => {
              // A newer search, or this page already added: nothing to do.
              if (
                current.search !== search ||
                current.page !== next - 1 ||
                current.request.state !== "succeeded"
              )
                return current;
              const seen = new Set(current.request.value.map(resultKey));
              return {
                ...current,
                page: next,
                hasMore,
                loadingMore: false,
                request: {
                  ...current.request,
                  value: [
                    ...current.request.value,
                    ...results.filter((result) => !seen.has(resultKey(result))),
                  ],
                },
              };
            }),
          onFailure: () =>
            setState((current) =>
              current.search === search
                ? { ...current, loadingMore: false, loadMoreFailed: true }
                : current,
            ),
        }),
      ),
    );
  };

  const idle = {
    retry,
    loadMore,
    hasMore: false,
    loadingMore: false,
    loadMoreFailed: false,
  };
  if (enabled && normalized.length > TITLE_SEARCH_MAX_LENGTH)
    return {
      ...idle,
      results: [],
      loading: false,
      error: `Search must be ${TITLE_SEARCH_MAX_LENGTH} characters or fewer.`,
    };
  if (!activeQuery) return { ...idle, results: [], loading: false, error: "" };
  if (state.key !== key)
    return { ...idle, results: [], loading: true, error: "" };
  return {
    retry,
    loadMore,
    results: state.request.state === "succeeded" ? state.request.value : [],
    loading: state.request.state === "pending",
    error: state.request.state === "failed" ? state.request.error : "",
    hasMore: state.request.state === "succeeded" && state.hasMore,
    loadingMore: state.loadingMore,
    loadMoreFailed: state.loadMoreFailed,
  };
}

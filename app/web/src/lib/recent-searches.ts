/** Recent Explore searches, kept per account in this browser. */
export const RECENT_SEARCH_LIMIT = 8;

const key = (userId: string) => `marker-recent-searches:${userId}`;

export function readRecentSearches(
  userId: string | null | undefined,
): string[] {
  if (!userId) return [];
  try {
    const value = JSON.parse(
      window.localStorage.getItem(key(userId)) ?? "[]",
    ) as unknown;
    return Array.isArray(value)
      ? value
          .filter((entry): entry is string => typeof entry === "string")
          .slice(0, RECENT_SEARCH_LIMIT)
      : [];
  } catch {
    return [];
  }
}

export function writeRecentSearches(
  userId: string | null | undefined,
  searches: string[],
) {
  if (!userId) return;
  try {
    window.localStorage.setItem(key(userId), JSON.stringify(searches));
  } catch {
    // A convenience; failing to save isn't worth interrupting.
  }
}

/** Newest first, one entry per query regardless of case, capped. */
export function withRecentSearch(searches: readonly string[], query: string) {
  const value = query.trim().replace(/\s+/gu, " ");
  if (value.length < 2) return [...searches];
  const lower = value.toLocaleLowerCase();
  return [
    value,
    ...searches.filter((entry) => entry.toLocaleLowerCase() !== lower),
  ].slice(0, RECENT_SEARCH_LIMIT);
}

/** Brings back cleared searches behind any made since. */
export function restoredRecentSearches(
  current: readonly string[],
  cleared: readonly string[],
) {
  const seen = new Set(current.map((entry) => entry.toLocaleLowerCase()));
  return [
    ...current,
    ...cleared.filter((entry) => {
      const lower = entry.toLocaleLowerCase();
      if (seen.has(lower)) return false;
      seen.add(lower);
      return true;
    }),
  ].slice(0, RECENT_SEARCH_LIMIT);
}

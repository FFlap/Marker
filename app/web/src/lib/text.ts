import { cutAtWord } from "@marker/shared/text";

const SYNOPSIS_LIMIT = 400;

/**
 * Synopses are stored with a length limit. Cut long ones at a whole word, and tidy ones that
 * were stored cut mid-word, so they end with an ellipsis instead of half a word.
 */
export function clipSynopsis(value: string, maximum = SYNOPSIS_LIMIT) {
  const text = value.trim();
  if (text.length > maximum) return cutAtWord(text, maximum);
  if (text.length >= maximum - 1 && !/[.!?…"”')\]]$/u.test(text))
    return cutAtWord(text, text.length);
  return text;
}

const SMALL_WORDS = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "but",
  "by",
  "for",
  "in",
  "of",
  "on",
  "or",
  "the",
  "to",
  "vs",
]);

/** Episode names stored in capitals ("SECURE A WIFE") read in title case; others are left alone. */
export function displayEpisodeName(name: string) {
  const letters = name.replace(/[^A-Za-z]/gu, "");
  if (letters.length < 4 || letters !== letters.toUpperCase()) return name;
  const parts = name.toLocaleLowerCase().split(/([\s\-–—/]+)/u);
  const wordIndexes = parts.flatMap((part, index) =>
    index % 2 === 0 && part ? [index] : [],
  );
  const firstIndex = wordIndexes[0];
  const lastIndex = wordIndexes.at(-1);
  return parts
    .map((part, index) =>
      index % 2 === 1 ||
      (SMALL_WORDS.has(part) && index !== firstIndex && index !== lastIndex)
        ? part
        : part.replace(/\p{L}/u, (letter) => letter.toLocaleUpperCase()),
    )
    .join("");
}

/** One name for a genre that providers spell two ways (TV "Sci-Fi", movie "Science Fiction"). */
const GENRE_ALIASES: Record<string, string> = { "science fiction": "Sci-Fi" };

/**
 * TMDB lists paired TV genres ("Action & Adventure") next to single ones. Split the pairs,
 * merge other spellings, drop repeats, and drop "Animation" when "Anime" already says it.
 */
export function displayGenres(genres: readonly string[] = []) {
  const seen = new Map<string, string>();
  for (const genre of genres)
    for (const part of genre.split(/\s*&\s*/u)) {
      const trimmed = part.trim();
      const key = trimmed.toLocaleLowerCase();
      // Own keys only, so a genre such as "constructor" can't match Object's.
      const name = Object.hasOwn(GENRE_ALIASES, key)
        ? GENRE_ALIASES[key]!
        : trimmed;
      if (name && !seen.has(name.toLocaleLowerCase()))
        seen.set(name.toLocaleLowerCase(), name);
    }
  if (seen.has("anime")) seen.delete("animation");
  return [...seen.values()];
}

/** "Nov 24, 1999" from a YYYY-MM-DD date, without time-zone drift. */
export function formatDate(
  value: string | undefined,
  options: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    year: "numeric",
  },
) {
  if (!value) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month) return value;
  return new Date(year, month - 1, day || 1).toLocaleDateString(
    undefined,
    options,
  );
}

import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";
import { sizes, typeScale } from "./tokens";

const twMerge = extendTailwindMerge({
  extend: {
    theme: { text: Object.keys(typeScale), spacing: Object.keys(sizes) },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const posterUrl = (path?: string, size: "w342" | "w500" = "w500") =>
  path && /^\/[A-Za-z0-9._/-]+$/u.test(path)
    ? `https://image.tmdb.org/t/p/${size}${path}`
    : undefined;

export const safeInternalPath = (value: string | undefined) => {
  const hasControlCharacter = value
    ? Array.from(value).some((character) => {
        const code = character.charCodeAt(0);
        return code <= 0x1f || code === 0x7f;
      })
    : false;
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    hasControlCharacter
  )
    return "/";
  try {
    const pathname = decodeURIComponent(
      new URL(value, "https://marker.invalid").pathname,
    )
      .replace(/\/+$/u, "")
      .toLowerCase();
    return pathname === "/login" || pathname === "/setup" ? "/" : value;
  } catch {
    return "/";
  }
};

export const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,24}$/u;

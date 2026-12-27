import type { Genre } from "./supabase";

// Colours offered to new genres. Red and blue are left out on purpose:
// on the public page red means "last hour" and blue means "confirmed".
export const PALETTE = [
  "#cbd5e1", "#fbbf24", "#f472b6", "#34d399", "#a78bfa", "#2dd4bf", "#fb923c",
  "#e879f9", "#a3e635", "#f0abfc", "#fcd34d", "#5eead4", "#fdba74", "#d8b4fe",
];

/** A steady colour for a genre name that has no row in the genres table. */
export function fallbackColor(name: string): string {
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

/** The first palette colour that no existing genre is using yet. */
export function nextPaletteColor(used: string[]): string {
  const taken = new Set(used.map((c) => c.toLowerCase()));
  return PALETTE.find((c) => !taken.has(c)) ?? PALETTE[used.length % PALETTE.length];
}

export function genreColor(name: string, genres: Genre[]): string {
  const g = genres.find((x) => x.name.toLowerCase() === name.toLowerCase());
  return g?.color ?? fallbackColor(name);
}

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

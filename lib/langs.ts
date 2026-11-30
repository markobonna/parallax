export const MAJOR_LANGS = [
  "en",
  "fr",
  "de",
  "es",
  "it",
  "pt",
  "ja",
  "zh",
  "ru",
  "ar",
];

/**
 * Default edition picks: walk MAJOR_LANGS, skip the source and anything
 * missing from the article's langlinks. Never fills with leftovers, so
 * small editions are not preselected.
 */
export function defaultEditionLangs(
  available: Iterable<string>,
  sourceLang: string,
  limit: number
): string[] {
  const set = new Set(available);
  const out: string[] = [];
  for (const lang of MAJOR_LANGS) {
    if (out.length >= limit) break;
    if (lang === sourceLang || !set.has(lang)) continue;
    out.push(lang);
  }
  return out;
}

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

export const LABELS: Record<string, string> = {
  en: "English",
  fr: "French",
  de: "German",
  es: "Spanish",
  it: "Italian",
  pt: "Portuguese",
  ja: "Japanese",
  zh: "Chinese",
  ru: "Russian",
  ar: "Arabic",
  nl: "Dutch",
  pl: "Polish",
  uk: "Ukrainian",
  sv: "Swedish",
  ca: "Catalan",
  no: "Norwegian",
  fi: "Finnish",
  da: "Danish",
  hu: "Hungarian",
  cs: "Czech",
  ro: "Romanian",
  el: "Greek",
  he: "Hebrew",
  hi: "Hindi",
  ko: "Korean",
  th: "Thai",
  vi: "Vietnamese",
  id: "Indonesian",
  ms: "Malay",
  tr: "Turkish",
  fa: "Persian",
  ur: "Urdu",
  bn: "Bengali",
  ta: "Tamil",
  te: "Telugu",
  mr: "Marathi",
  sw: "Swahili",
  simple: "Simple English",
  eo: "Esperanto",
  la: "Latin",
};

export function languageLabel(code: string, autonym?: string): string {
  if (autonym) return autonym;
  return LABELS[code] ?? code;
}

export function languageBadge(code: string): string {
  return code.toUpperCase();
}

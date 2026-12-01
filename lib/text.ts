/**
 * Shared text helpers: cue groups (same-language mock and overlap only),
 * content tokens, and year/number extraction.
 */

export const CUE_GROUPS: string[][] = [
  ["born", "birth"],
  ["died", "death", "killed"],
  ["founded", "established", "incorporated"],
  ["population", "inhabitants", "residents"],
  ["height", "elevation"],
  ["capital"],
  ["reign", "ruled", "throne"],
  ["casualties", "casualty", "wounded"],
  ["gdp"],
  ["headquarters", "headquartered"],
  ["discovered", "invented"],
  ["temperature"],
  ["mass"],
  ["diameter", "radius"],
  ["orbit"],
  ["moons"],
  ["married", "marriage", "spouse"],
  ["elected", "inaugurated"],
];

export const STOPWORDS = new Set(
  (
    "a about above after again against all also always am an and any are around " +
    "as at away be became because become been before being below between both but by " +
    "came can cannot come could did does doing down during each either even every few " +
    "first for from further get gets going had has have having here however into " +
    "itself just last later least less like made make many more most much must never " +
    "often once only other over same second shall should since some such than that " +
    "the their them then there these they third this those though through under until " +
    "very want were what when where which while with within without would year years"
  ).split(" ")
);

export function wordTokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Rough token estimate (chars / 4) for holds, ceilings, and mock usage. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/** Content tokens: length >= 4, not stopwords, not all digits. */
export function contentTokens(text: string): string[] {
  return wordTokens(text).filter(
    (t) => t.length >= 4 && !/^\d+$/.test(t) && !STOPWORDS.has(t)
  );
}

const YEAR_RE = /\b(1\d{3}|20\d{2})\b/g;
const NUMBER_RE = /\b\d[\d.,]*\b/g;

export function extractYears(text: string): Set<string> {
  return new Set(text.match(YEAR_RE) ?? []);
}

/** Salient numbers: digit runs worth at least two characters once normalized. */
export function extractNumbers(text: string): Set<string> {
  const out = new Set<string>();
  for (const raw of text.match(NUMBER_RE) ?? []) {
    const norm = raw.replace(/,/g, "").replace(/\.$/, "");
    if (norm.replace(".", "").length >= 2) out.add(norm);
  }
  return out;
}

export function sharedCueGroup(a: string, b: string): boolean {
  const aTerms = new Set(wordTokens(a));
  const bTerms = new Set(wordTokens(b));
  return CUE_GROUPS.some(
    (group) =>
      group.some((t) => aTerms.has(t)) && group.some((t) => bTerms.has(t))
  );
}

/**
 * Normalize a quote (or page) for verbatim comparison: compatibility fold,
 * unify quotes and dashes, strip Arabic diacritics/tatweel, unify alefs,
 * collapse whitespace, lowercase.
 */
export function normalizeQuote(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201F\u2033]/g, '"')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2212]/g, "-")
    .replace(/\u00A0/g, " ")
    .replace(/\u0640/g, "")
    .replace(/[\u064B-\u0652\u0670]/g, "")
    .replace(/[\u0622\u0623\u0625]/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

const DENSE_SCRIPT_RE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Arabic}\p{Script=Cyrillic}]/u;

/**
 * True when the normalized quote appears verbatim in the normalized page.
 * CJK/Arabic/Cyrillic-dense quotes need 8+ characters, others 24+.
 */
export function quoteAppears(quote: string, page: string): boolean {
  const q = normalizeQuote(quote);
  const chars = [...q].filter((c) => c !== " ");
  const dense =
    chars.length > 0 &&
    chars.filter((c) => DENSE_SCRIPT_RE.test(c)).length / chars.length >= 0.5;
  if (q.length < (dense ? 8 : 24)) return false;
  return normalizeQuote(page).includes(q);
}

/**
 * A short answer is displayable only when it is a verbatim slice of its
 * quote: same normalization as quotes, but no minimum length (answers are
 * short by design) and a maximum so a copied sentence never poses as one.
 */
export function answerAppears(answer: string, quote: string): boolean {
  const a = normalizeQuote(answer);
  if (a.length === 0 || a.length > 80) return false;
  return normalizeQuote(quote).includes(a);
}

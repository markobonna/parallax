/**
 * The clash finder. Plain code, no model: it lines up sentences about the
 * same thing on two pages and pulls out the values that disagree (a year, a
 * date, a number, a place in a ranking). Each value is a verbatim slice of its
 * sentence, so a card's two answers are always copied from Wikipedia, the
 * same kind of thing, and at the same level of detail.
 *
 * Muse Ember is then asked one small question per clash (lib/model.ts
 * refereeClash): do these two values answer the same question?
 */
import { CUE_GROUPS, contentTokens, sharedCueGroup, STOPWORDS } from "./text";
import type { Article } from "./wikipedia";

export type ValueKind = "year" | "month" | "day" | "number" | "ordinal";

export type ClashValue = {
  /** Verbatim slice of the sentence. */
  text: string;
  kind: ValueKind;
  /** Numeric value used for comparison (the year for dates). */
  num: number;
  /** Normalized form used for equality ("25 august 1856"). */
  norm: string;
  /** Content words right around the value ("place", "married"). */
  context: string[];
};

export type ClashSentence = {
  text: string;
  /** Section heading, for a link straight to the right part of the page. */
  section: string;
  /** Index into the list of other pages, or -1 for the article itself. */
  page: number;
  /** This sentence plus the next few in its section: the passage around it. */
  context?: string;
};

export type Clash = {
  a: ClashSentence;
  b: ClashSentence;
  valueA: ClashValue;
  valueB: ClashValue;
  score: number;
};

const MONTHS =
  "January|February|March|April|May|June|July|August|September|October|November|December";
const DAY_DMY = new RegExp(`\\b(\\d{1,2}) (${MONTHS}),? (\\d{4})\\b`, "g");
const DAY_MDY = new RegExp(`\\b(${MONTHS}) (\\d{1,2}),? (\\d{4})\\b`, "g");
const MONTH_Y = new RegExp(`\\b(${MONTHS}),? (\\d{4})\\b`, "g");
const MONTH_WORDS = new Set(MONTHS.toLowerCase().split("|"));
// A four-digit number followed by a unit is a count, not a year.
const UNIT_AFTER =
  /^\s?(?:km|kilometres|kilometers|miles|mi|metres|meters|m|ft|feet|people|persons|inhabitants|residents|troops|men|soldiers|students|copies|votes|units|tons|tonnes|hectares|acres|seats|members|employees|%|percent)\b/i;
const YEAR_RE = /\b(1[0-9]{3}|20[0-9]{2})\b/g;
const ORDINAL_RE = /\b(\d{1,3})(st|nd|rd|th)\b/g;
const NUMBER_RE = /\b\d{1,3}(?:,\d{3})+(?:\.\d+)?\b|\b\d+(?:\.\d+)?\b/g;
const ABBREV_END =
  /\b(?:St|Mr|Mrs|Ms|Dr|Jr|Sr|No|Nos|Vol|Gen|Col|Lt|Capt|Sgt|Rev|Prof|Inc|Ltd|Co|Corp|vs|ca|c|approx|Mt|Ft|U\.S|U\.K|e\.g|i\.e|al)\.$/;

const GENERIC_NAMES = new Set([
  ...MONTH_WORDS,
  "the", "he", "she", "it", "they", "his", "her", "its", "their", "in", "on", "at",
  "after", "before", "during", "since", "from", "following", "according", "although",
  "however", "when", "while", "this", "that", "these", "those", "there", "a", "an",
  "kingdom", "united", "states", "city", "county", "river", "lake", "mount", "north",
  "south", "east", "west", "central", "new", "great", "world", "saint", "war", "century",
  "university", "national", "international", "royal", "american", "british", "english",
]);

/** Sentences of passage sent to Ember around a same-event match. */
const CONTEXT_SENTENCES = 5;

/** Sentences worth comparing: prose, not tables; long enough to stand alone. */
export function sentencesOf(text: string): string[] {
  const parts = text.replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=["“(\[]?[A-Z0-9])/);
  const out: string[] = [];
  for (const part of parts) {
    const prev = out[out.length - 1];
    if (prev && (ABBREV_END.test(prev) || /\b[A-Z]\.$/.test(prev))) out[out.length - 1] = `${prev} ${part}`;
    else out.push(part);
  }
  return out
    .map((s) => s.trim())
    .filter((s) => s.length >= 30 && s.length <= 400 && (s.match(/\|/g)?.length ?? 0) <= 2);
}

/** Every comparable sentence of an article, with its section. */
export function articleSentences(article: Pick<Article, "sections">, page: number): ClashSentence[] {
  const out: ClashSentence[] = [];
  for (const section of article.sections) {
    const inSection = section.paragraphs.flatMap((paragraph) => sentencesOf(paragraph));
    inSection.forEach((text, i) =>
      out.push({ text, section: section.heading, page, context: inSection.slice(i, i + CONTEXT_SENTENCES).join(" ") })
    );
  }
  return out;
}

function singular(word: string): string {
  return word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
}

function contextAround(sentence: string, start: number, end: number): string[] {
  const before = sentence
    .slice(0, start)
    .toLowerCase()
    .match(/[a-z]+/g) ?? [];
  const after = sentence
    .slice(end)
    .toLowerCase()
    .match(/[a-z]+/g) ?? [];
  const keep = (w: string) => w.length > 2 && !STOPWORDS.has(w) && !MONTH_WORDS.has(w);
  return [...before.filter(keep).slice(-2), ...after.filter(keep).slice(0, 2)].map(singular);
}

/** The values in a sentence, each a verbatim slice. Dates win over bare years. */
export function valuesOf(sentence: string): ClashValue[] {
  const taken: [number, number][] = [];
  const overlaps = (s: number, e: number) => taken.some(([ts, te]) => s < te && e > ts);
  const out: ClashValue[] = [];
  const add = (text: string, kind: ValueKind, num: number, norm: string, s: number) => {
    const e = s + text.length;
    if (overlaps(s, e)) return;
    taken.push([s, e]);
    out.push({ text, kind, num, norm, context: contextAround(sentence, s, e) });
  };
  // A lifespan "(4 June 1743 – 25 September 1829)" is birth and death, not an event.
  for (const m of sentence.matchAll(/\([^()]*\d{4}[^()]*[–—-][^()]*\d{4}[^()]*\)/g)) {
    taken.push([m.index, m.index + m[0].length]);
  }
  for (const m of sentence.matchAll(DAY_DMY)) {
    add(m[0], "day", Number(m[3]), `${Number(m[1])} ${m[2].toLowerCase()} ${m[3]}`, m.index);
  }
  for (const m of sentence.matchAll(DAY_MDY)) {
    add(m[0], "day", Number(m[3]), `${Number(m[2])} ${m[1].toLowerCase()} ${m[3]}`, m.index);
  }
  for (const m of sentence.matchAll(MONTH_Y)) {
    add(m[0], "month", Number(m[2]), `${m[1].toLowerCase()} ${m[2]}`, m.index);
  }
  for (const m of sentence.matchAll(YEAR_RE)) {
    const s = m.index;
    const e = s + m[0].length;
    if (overlaps(s, e)) continue;
    const prev = sentence.slice(Math.max(0, s - 2), s);
    const next = sentence.slice(e, e + 2);
    // Part of a bigger number (1,500 or 15000): leave it to the number pass.
    if (/[\d.$£€]$/.test(prev) || /,\d$/.test(sentence.slice(0, s)) || /^(?:,\d|\d)/.test(next)) continue;
    if (UNIT_AFTER.test(sentence.slice(e))) {
      add(m[0], "number", Number(m[0]), m[0], s);
      continue;
    }
    // Ranges (1802–1817, from 1964 to 1987, between 1986 and 1990) and
    // decades (1990s) are not one date: mark them taken and move on.
    const isRange =
      /[–—-]$/.test(prev) ||
      /^[–—-]\d/.test(next) ||
      /^s\b/.test(next) ||
      /\b(?:from|between)\s+(?:\w+\s+){0,2}$/i.test(sentence.slice(Math.max(0, s - 24), s)) ||
      /^\s*(?:to|and|until|till)\s+(?:\w+\s+){0,2}\d{4}/i.test(sentence.slice(e, e + 24));
    if (isRange) {
      taken.push([s, e]);
      continue;
    }
    add(m[0], "year", Number(m[0]), m[0], s);
  }
  for (const m of sentence.matchAll(ORDINAL_RE)) {
    add(m[0], "ordinal", Number(m[1]), m[0].toLowerCase(), m.index);
  }
  for (const m of sentence.matchAll(NUMBER_RE)) {
    const s = m.index;
    const e = s + m[0].length;
    const next = sentence.slice(e, e + 1);
    if (/[–—-]/.test(sentence.slice(Math.max(0, s - 1), s)) || /[–—-]/.test(next)) continue;
    const num = Number(m[0].replace(/,/g, ""));
    if (!Number.isFinite(num)) continue;
    if (/^(1\d{3}|20\d{2})$/.test(m[0])) continue;
    add(m[0], "number", num, String(num), s);
  }
  return out;
}

/** Capitalized names in a sentence, minus generic words and sentence-start filler. */
export function namesOf(sentence: string): Set<string> {
  const out = new Set<string>();
  for (const raw of sentence.match(/\b[A-Z][A-Za-z'’-]+\b/g) ?? []) {
    const name = raw.replace(/['’][sS]$/, "").toLowerCase();
    if (name.length < 3 || GENERIC_NAMES.has(name) || STOPWORDS.has(name)) continue;
    out.add(name);
  }
  return out;
}

function containsWord(haystack: string, needle: string): boolean {
  const escaped = needle.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "u").test(haystack.toLowerCase());
}

type Prepared = {
  s: ClashSentence;
  values: ClashValue[];
  names: Set<string>;
  content: Set<string>;
};

function prepare(s: ClashSentence): Prepared {
  return {
    s,
    values: valuesOf(s.text),
    names: namesOf(s.text),
    content: new Set(contentTokens(s.text).filter((t) => !/\d/.test(t))),
  };
}

function overlap<T>(a: Set<T> | T[], b: Set<T> | T[]): number {
  const bs = b instanceof Set ? b : new Set(b);
  let n = 0;
  for (const x of a) if (bs.has(x)) n++;
  return n;
}

/** The best clashing value pair for two sentences, or null. */
function bestPair(a: Prepared, b: Prepared): { valueA: ClashValue; valueB: ClashValue; bonus: number } | null {
  let best: { valueA: ClashValue; valueB: ClashValue; bonus: number } | null = null;
  for (const va of a.values) {
    // A sentence listing many values of one kind is a list, not a fact.
    if (a.values.filter((v) => v.kind === va.kind).length > 3) continue;
    for (const vb of b.values) {
      if (va.kind !== vb.kind || va.norm === vb.norm) continue;
      if (b.values.filter((v) => v.kind === vb.kind).length > 3) continue;
      // If either sentence also states the other value, they don't disagree on it.
      if (containsWord(b.s.text, va.text) || containsWord(a.s.text, vb.text)) continue;
      const ctx = overlap(va.context, vb.context);
      let bonus = ctx * 3;
      if (va.kind === "year" || va.kind === "month" || va.kind === "day") {
        const diff = Math.abs(va.num - vb.num);
        if (diff > 30) continue;
        // Two dates only clash when they date the same kind of event.
        if (ctx === 0 && !sharedCueGroup(a.s.text, b.s.text)) continue;
        bonus += (30 - diff) / 10;
      } else if (va.kind === "number") {
        const lo = Math.min(va.num, vb.num);
        const hi = Math.max(va.num, vb.num);
        if (lo <= 0 || hi / lo > 10) continue;
        // A bare count only clashes with a count of the same thing.
        if (ctx === 0) continue;
      } else if (va.kind === "ordinal") {
        if (Math.abs(va.num - vb.num) > 50) continue;
        if (ctx === 0 && !sharedCueGroup(a.s.text, b.s.text)) continue;
      }
      if (!best || bonus > best.bonus) best = { valueA: va, valueB: vb, bonus };
    }
  }
  return best;
}

export type ClashStats = {
  /** Sentences on each side that hold at least one value. */
  aWithValues: number;
  bWithValues: number;
  /** Every suspect found, before the limit. */
  found: number;
};

export type FindOptions = {
  /** Most clashes to return. */
  limit: number;
  /** Filled in with counts, for the stage trace. */
  stats?: ClashStats;
  /** Most clashes from any one other page. */
  perPage?: number;
  /** Most clashes for any one sentence of the article. */
  perSentence?: number;
};

/**
 * Sentence pairs from `aSide` and `bSide` that talk about the same named
 * thing and give it different values, best first.
 */
export function findClashes(aSide: ClashSentence[], bSide: ClashSentence[], opts: FindOptions): Clash[] {
  const as = aSide.map(prepare).filter((p) => p.values.length > 0);
  const bs = bSide.map(prepare).filter((p) => p.values.length > 0);
  // Index the other side by name, so only sentences sharing a name are compared.
  const byName = new Map<string, Prepared[]>();
  for (const p of bs) {
    for (const n of p.names) {
      const list = byName.get(n);
      if (list) list.push(p);
      else byName.set(n, [p]);
    }
  }
  const found: Clash[] = [];
  for (const a of as) {
    const seen = new Set<Prepared>();
    for (const n of a.names) {
      for (const b of byName.get(n) ?? []) {
        if (seen.has(b)) continue;
        seen.add(b);
        if (b.s.text === a.s.text) continue;
        const names = overlap(a.names, b.names);
        const content = overlap(a.content, b.content);
        if (names < 1 || content < 2) continue;
        const pair = bestPair(a, b);
        if (!pair) continue;
        const cue = sharedCueGroup(a.s.text, b.s.text) ? 4 : 0;
        found.push({
          a: a.s,
          b: b.s,
          valueA: pair.valueA,
          valueB: pair.valueB,
          score: names * 3 + content + cue + pair.bonus,
        });
      }
    }
  }
  found.sort((x, y) => y.score - x.score);
  if (opts.stats) {
    opts.stats.aWithValues = as.length;
    opts.stats.bWithValues = bs.length;
    opts.stats.found = found.length;
  }
  const perPage = new Map<number, number>();
  const perSentence = new Map<string, number>();
  const out: Clash[] = [];
  const seenPairs = new Set<string>();
  for (const c of found) {
    if (out.length >= opts.limit) break;
    const key = `${c.a.text}||${c.b.text}`;
    if (seenPairs.has(key)) continue;
    if ((perPage.get(c.b.page) ?? 0) >= (opts.perPage ?? 2)) continue;
    if ((perSentence.get(c.a.text) ?? 0) >= (opts.perSentence ?? 2)) continue;
    seenPairs.add(key);
    perPage.set(c.b.page, (perPage.get(c.b.page) ?? 0) + 1);
    perSentence.set(c.a.text, (perSentence.get(c.a.text) ?? 0) + 1);
    out.push(c);
  }
  return out;
}

/** The card's answer kind for a clash value. */
export function answerKindFor(kind: ValueKind): "year" | "date" | "number" {
  return kind === "year" ? "year" : kind === "number" || kind === "ordinal" ? "number" : "date";
}

export type SameEvent = {
  a: ClashSentence;
  b: ClashSentence;
  /** The exact date both sentences give. */
  date: ClashValue;
  score: number;
};

/**
 * Sentence pairs that give the SAME specific date (a day or a month) and
 * share a name: both pages are describing the same event. Their accounts may
 * still disagree on what happened, which only a reader can judge, so these
 * go to Ember with the passage around each sentence.
 */
export function findSameEvents(
  aSide: ClashSentence[],
  bSide: ClashSentence[],
  opts: { limit: number; stats?: { found: number } }
): SameEvent[] {
  const precise = (v: ClashValue) => v.kind === "day" || v.kind === "month";
  const as = aSide.map(prepare).filter((p) => p.values.some(precise));
  const byDate = new Map<string, Prepared[]>();
  for (const p of bSide.map(prepare)) {
    for (const v of p.values.filter(precise)) {
      const list = byDate.get(v.norm);
      if (list) list.push(p);
      else byDate.set(v.norm, [p]);
    }
  }
  const found: SameEvent[] = [];
  for (const a of as) {
    for (const date of a.values.filter(precise)) {
      for (const b of byDate.get(date.norm) ?? []) {
        if (b.s.text === a.s.text) continue;
        const names = overlap(a.names, b.names);
        if (names < 1) continue;
        found.push({ a: a.s, b: b.s, date, score: names * 3 + overlap(a.content, b.content) });
      }
    }
  }
  found.sort((x, y) => y.score - x.score);
  if (opts.stats) opts.stats.found = found.length;
  // One match per page and per date: the same event needs reading once.
  const seen = new Set<string>();
  const out: SameEvent[] = [];
  for (const e of found) {
    if (out.length >= opts.limit) break;
    const key = `${e.b.page}|${e.date.norm}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(e);
  }
  return out;
}

/** Words that never carry the meaning of a hunch ("who attacked him" → "attacked"). */
const HINT_FILLER = new Set(
  "who whom whose what which when where why how him her his hers its their them they she he it was were did does is are the a an of in on at to for and or about".split(" ")
);

/** Crude stem so "attacked", "attack" and "attacks" match. */
function stem(word: string): string {
  return word.replace(/(ing|ed|es|s)$/u, "").slice(0, 12);
}

/** Words of a user's hunch worth matching, widened with their cue group (birth → born). */
export function hintTerms(hint: string): string[] {
  const words = (hint.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(
    (w) => w.length >= 3 && !STOPWORDS.has(w) && !HINT_FILLER.has(w)
  );
  const out = new Set(words);
  for (const group of CUE_GROUPS) if (group.some((t) => out.has(t))) for (const t of group) out.add(t);
  return [...new Set([...out].map(stem))];
}

function hits(text: string, terms: string[]): number {
  const words = new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map(stem));
  return terms.filter((t) => words.has(t)).length;
}

/**
 * Sentence pairs about what the user suspects: article sentences that match
 * the hunch, paired with sentences on linked pages that share a name with
 * them and also match it. Values need not differ: Ember reads both.
 */
export function findHintPairs(
  hint: string,
  aSide: ClashSentence[],
  bSide: ClashSentence[],
  opts: { limit: number }
): { a: ClashSentence; b: ClashSentence; score: number }[] {
  const terms = hintTerms(hint);
  if (terms.length === 0) return [];
  const as = aSide
    .map((s) => ({ p: prepare(s), h: hits(s.text, terms) }))
    .filter((x) => x.h > 0)
    .sort((x, y) => y.h - x.h)
    .slice(0, 3);
  const bs = bSide.map((s) => ({ p: prepare(s), h: hits(s.text, terms) })).filter((x) => x.h > 0);
  const found: { a: ClashSentence; b: ClashSentence; score: number }[] = [];
  for (const a of as) {
    for (const b of bs) {
      const names = overlap(a.p.names, b.p.names);
      if (names < 1) continue;
      found.push({ a: a.p.s, b: b.p.s, score: names * 3 + b.h * 2 + a.h * 2 + overlap(a.p.content, b.p.content) });
    }
  }
  found.sort((x, y) => y.score - x.score);
  const seen = new Set<number>();
  const out: typeof found = [];
  for (const f of found) {
    if (out.length >= opts.limit) break;
    if (seen.has(f.b.page)) continue;
    seen.add(f.b.page);
    out.push(f);
  }
  return out;
}

/**
 * Evidence retrieval, the way Stanford's CLAIRE does it: for each fact,
 * search ALL of Wikipedia (outside the fact's own article) and keep the
 * passages most relevant to that fact. Plain code and Wikipedia's own search;
 * no model involved.
 */
import { sentencesOf } from "./clash";
import { STOPWORDS, contentTokens } from "./text";
import { fetchPages, searchTitles, type Article } from "./wikipedia";

export type Passage = {
  /** 1-based number shown to Ember. */
  n: number;
  title: string;
  url: string;
  section: string;
  text: string;
  revid: number;
};

export type EvidenceStats = {
  searches: number;
  searchFailures: number;
  pagesFetched: number;
  pageFailures: string[];
};

/** Passages sent to Ember per fact. Stanford used 15 (CLAIRE) to 20 (baseline). */
export const PASSAGES_PER_FACT = 15;
/** Search results kept per fact. */
const PAGES_PER_FACT = 5;
/** Most distinct pages read for one check. */
const MAX_PAGES = 60;
/** Sentences per passage. */
const PASSAGE_SENTENCES = 3;
/** A passage from a page this fact's own search found gets a small lift. */
const OWN_SEARCH_BONUS = 1;
/** Wikipedia searches in flight at once. */
const SEARCH_CONCURRENCY = 5;

/** A tiny limiter so dozens of searches never hit Wikipedia all at once. */
function limiter(size: number) {
  let active = 0;
  const queue: (() => void)[] = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (active >= size) await new Promise<void>((resolve) => queue.push(resolve));
    active += 1;
    try {
      return await fn();
    } finally {
      active -= 1;
      queue.shift()?.();
    }
  };
}

/**
 * Backup search when Ember wrote none: the fact's names and key words.
 * Ember's own searches (written per fact, as CLAIRE's agent writes its own
 * queries) always come first.
 */
export function searchQueryFor(fact: string): string {
  const words = fact
    .replace(/[“”"()[\]]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter((w) => w.length > 1 && !STOPWORDS.has(w.toLowerCase()));
  return [...new Set(words)].slice(0, 8).join(" ");
}

/** Every passage of a page: runs of a few sentences, with their section. */
function passagesOf(page: Article): { section: string; text: string }[] {
  const out: { section: string; text: string }[] = [];
  for (const section of page.sections) {
    const sentences = section.paragraphs.flatMap((p) => sentencesOf(p));
    for (let i = 0; i < sentences.length; i += PASSAGE_SENTENCES - 1) {
      out.push({ section: section.heading, text: sentences.slice(i, i + PASSAGE_SENTENCES).join(" ") });
      if (i + PASSAGE_SENTENCES >= sentences.length) break;
    }
  }
  return out;
}

/** BM25-style score of a passage for a fact: shared rare words count most. */
function rank(fact: string, candidates: { title: string; text: string }[]): number[] {
  const terms = [...new Set(contentTokens(fact))];
  const docs = candidates.map((c) => new Set(contentTokens(`${c.title} ${c.text}`)));
  const df = new Map<string, number>();
  for (const t of terms) df.set(t, docs.filter((d) => d.has(t)).length);
  const n = Math.max(1, docs.length);
  return docs.map((d) =>
    terms.reduce((s, t) => (d.has(t) ? s + Math.log(1 + (n - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5)) : s), 0)
  );
}

/**
 * For each fact, the most relevant passages from other Wikipedia articles.
 * Searches run in parallel; every page is fetched once per check.
 */
export async function retrieveEvidence(
  facts: { text: string; searches?: string[] }[],
  article: Pick<Article, "lang" | "title">,
  opts: { signal?: AbortSignal } = {}
): Promise<{ perFact: Passage[][]; pages: Map<string, Article>; stats: EvidenceStats }> {
  const stats: EvidenceStats = { searches: 0, searchFailures: 0, pagesFetched: 0, pageFailures: [] };
  const searchSlot = limiter(SEARCH_CONCURRENCY);
  const own = article.title.toLowerCase();

  // 1. Ember's searches for each fact (or the backup), a few at a time.
  const titlesPerFact = await Promise.all(
    facts.map(async (fact) => {
      if (opts.signal?.aborted) return [];
      const queries = (fact.searches ?? []).filter(Boolean).slice(0, 2);
      if (queries.length === 0) queries.push(searchQueryFor(fact.text));
      const results = await Promise.all(
        queries.map((q) =>
          searchSlot(async () => {
            stats.searches += 1;
            try {
              return await searchTitles(article.lang, q, PAGES_PER_FACT + 1);
            } catch {
              stats.searchFailures += 1;
              return [];
            }
          })
        )
      );
      // Nothing at all: one short search, the fact's first few names.
      if (results.every((r) => r.filter((t) => t.toLowerCase() !== own).length === 0)) {
        const short = fact.text
          .split(/\s+/)
          .filter((w) => /^\p{Lu}/u.test(w))
          .map((w) => w.replace(/[^\p{L}\p{N}.-]+$/gu, ""))
          .slice(0, 3)
          .join(" ");
        if (short) {
          stats.searches += 1;
          results.push(
            await searchSlot(() => searchTitles(article.lang, short, PAGES_PER_FACT + 1).catch(() => [] as string[]))
          );
        }
      }
      // Interleave: best of each search first, never the fact's own article.
      const merged: string[] = [];
      for (let i = 0; i < PAGES_PER_FACT + 1; i++) {
        for (const r of results) if (r[i] && !merged.includes(r[i])) merged.push(r[i]);
      }
      return merged.filter((t) => t.toLowerCase() !== own).slice(0, PAGES_PER_FACT);
    })
  );

  // 2. Fetch each distinct page once, best-ranked pages first.
  const weight = new Map<string, number>();
  titlesPerFact.forEach((titles) => titles.forEach((t, i) => weight.set(t, (weight.get(t) ?? 0) + 1 / (i + 1))));
  const wanted = [...weight.entries()].sort((a, b) => b[1] - a[1]).slice(0, MAX_PAGES).map(([t]) => t);
  const { pages, failed } = await fetchPages(article.lang, wanted, opts.signal);
  stats.pagesFetched = pages.size;
  stats.pageFailures = failed;

  // 3. For each fact, the best passages across EVERY page read in this check,
  //    not just its own search results: a page found for one fact often holds
  //    the conflicting sentence for another (one shared index, as Stanford had).
  const pool = [...pages.values()].flatMap((page) =>
    passagesOf(page).map((p) => ({ ...p, title: page.title, url: page.url, revid: page.revid }))
  );
  const perFact = facts.map(({ text: fact }, i) => {
    const own = new Set(titlesPerFact[i]);
    const scores = rank(fact, pool);
    return pool
      .map((c, k) => ({ c, s: scores[k] + (own.has(c.title) ? OWN_SEARCH_BONUS : 0) }))
      .filter((x) => x.s > OWN_SEARCH_BONUS / 2)
      .sort((a, b) => b.s - a.s)
      .slice(0, PASSAGES_PER_FACT)
      .map((x, k) => ({ n: k + 1, ...x.c }));
  });
  return { perFact, pages, stats };
}

/**
 * Evidence from a fixed set of pages instead of a live search (tests and
 * offline runs): the same passage ranking, over the given pages.
 */
export function retrieveFromPages(
  facts: { text: string }[],
  pageList: Article[]
): { perFact: Passage[][]; pages: Map<string, Article>; stats: EvidenceStats } {
  const pages = new Map(pageList.map((p) => [p.title, p]));
  const candidates = pageList.flatMap((page) =>
    passagesOf(page).map((p) => ({ ...p, title: page.title, url: page.url, revid: page.revid }))
  );
  const perFact = facts.map(({ text }) => {
    const scores = rank(text, candidates);
    return candidates
      .map((c, k) => ({ c, s: scores[k] }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, PASSAGES_PER_FACT)
      .map((x, k) => ({ n: k + 1, ...x.c }));
  });
  return { perFact, pages, stats: { searches: 0, searchFailures: 0, pagesFetched: pageList.length, pageFailures: [] } };
}

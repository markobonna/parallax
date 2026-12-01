import {
  contentTokens,
  extractNumbers,
  extractYears,
  sharedCueGroup,
} from "./text";
import {
  articleForModel,
  type Article,
  type ArticleSection,
} from "./wikipedia";

function disjoint<T>(a: Set<T>, b: Set<T>): boolean {
  for (const x of a) if (b.has(x)) return false;
  return true;
}

/**
 * Lexical overlap between a claim and a candidate paragraph.
 * Returns 0 when the pair does not qualify for judging.
 */
export function overlapScore(claimText: string, paragraphText: string): number {
  const aContent = new Set(contentTokens(claimText));
  const bContent = new Set(contentTokens(paragraphText));
  let shared = 0;
  for (const t of aContent) if (bContent.has(t)) shared++;

  const yearsA = extractYears(claimText);
  const yearsB = extractYears(paragraphText);
  const numsA = extractNumbers(claimText);
  const numsB = extractNumbers(paragraphText);
  const sharedYearOrNumber =
    [...yearsA].some((y) => yearsB.has(y)) ||
    [...numsA].some((n) => numsB.has(n));

  if (!((shared >= 2 || sharedYearOrNumber) && shared >= 1)) return 0;

  let score = shared;
  if (sharedYearOrNumber) score += 2;
  if (sharedCueGroup(claimText, paragraphText)) score += 3;
  const yearsDiffer =
    yearsA.size > 0 && yearsB.size > 0 && disjoint(yearsA, yearsB);
  const numsDiffer =
    numsA.size > 0 && numsB.size > 0 && disjoint(numsA, numsB);
  if (yearsDiffer || numsDiffer) score += 4;
  return score;
}

export type LinkedPairCandidate = {
  claimIndex: number;
  pageIndex: number;
  section: string;
  passage: string;
  score: number;
};

function countChar(text: string, ch: string): number {
  let n = 0;
  for (const c of text) if (c === ch) n++;
  return n;
}

export function selectLinkedPairs(
  claims: { text: string }[],
  pages: { sections: ArticleSection[] }[],
  maxPairs: number
): LinkedPairCandidate[] {
  const candidates: LinkedPairCandidate[] = [];
  claims.forEach((claim, claimIndex) => {
    pages.forEach((page, pageIndex) => {
      for (const section of page.sections) {
        for (const passage of section.paragraphs) {
          if (countChar(passage, "|") > 4) continue;
          const score = overlapScore(claim.text, passage);
          if (score <= 0) continue;
          candidates.push({
            claimIndex,
            pageIndex,
            section: section.heading,
            passage,
            score,
          });
        }
      }
    });
  });
  candidates.sort((a, b) => b.score - a.score);
  const perClaim = new Map<number, number>();
  const perPage = new Map<number, number>();
  const out: LinkedPairCandidate[] = [];
  for (const c of candidates) {
    if (out.length >= maxPairs) break;
    if ((perClaim.get(c.claimIndex) ?? 0) >= 3) continue;
    if ((perPage.get(c.pageIndex) ?? 0) >= 2) continue;
    perClaim.set(c.claimIndex, (perClaim.get(c.claimIndex) ?? 0) + 1);
    perPage.set(c.pageIndex, (perPage.get(c.pageIndex) ?? 0) + 1);
    out.push(c);
  }
  return out;
}

const EDITION_KEYWORD_RE = /population|inhabitant|capital|founded|born/i;

export type RankableClaim = {
  text: string;
  dates: string[];
  numbers: string[];
};

/** Checkability score: dated, numbered, topic-ful claims first. */
export function claimCheckScore(claim: RankableClaim): number {
  return (
    claim.dates.length +
    claim.numbers.length +
    (EDITION_KEYWORD_RE.test(claim.text) ? 2 : 0)
  );
}

export function rankClaimsByCheckability<T extends RankableClaim>(claims: T[]): T[] {
  return [...claims].sort((a, b) => claimCheckScore(b) - claimCheckScore(a));
}

export type EditionClaimInput = {
  text: string;
  dates: string[];
  numbers: string[];
};

export type EditionPairCandidate = {
  claimIndex: number;
  editionIndex: number;
  passage: string;
  score: number;
};

export function selectEditionPairs(
  claims: EditionClaimInput[],
  editions: Article[],
  maxPairs = 16
): EditionPairCandidate[] {
  const passages = editions.map((edition) =>
    (edition.extract || articleForModel(edition))
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 3_500)
  );
  const valid = passages
    .map((passage, editionIndex) => ({ passage, editionIndex }))
    .filter((p) => p.passage.length >= 40);
  if (valid.length === 0 || claims.length === 0 || maxPairs <= 0) return [];

  const ranked = claims
    .map((claim, claimIndex) => ({
      claimIndex,
      score: claimCheckScore(claim),
    }))
    .sort((a, b) => b.score - a.score);

  const pageCount = editions.length;
  const wave = Math.max(
    1,
    Math.min(ranked.length, Math.floor(maxPairs / pageCount))
  );
  const out: EditionPairCandidate[] = [];
  const used = new Set<string>();
  const take = (claimOrder: number, editionOrder: number): void => {
    if (out.length >= maxPairs) return;
    const claim = ranked[claimOrder % ranked.length];
    const edition = valid[editionOrder % valid.length];
    const key = `${claim.claimIndex}:${edition.editionIndex}`;
    if (used.has(key)) return;
    used.add(key);
    out.push({
      claimIndex: claim.claimIndex,
      editionIndex: edition.editionIndex,
      passage: edition.passage,
      score: claim.score,
    });
  };
  for (let w = 0; w < wave; w++) {
    for (let e = 0; e < valid.length; e++) take(w, e);
  }
  for (let w = wave; out.length < maxPairs; w++) {
    const before = out.length;
    for (let e = 0; e < valid.length; e++) take(w, e + w);
    if (out.length === before) break;
  }
  return out;
}

import type { EmberUsage } from "./ember";
import { PAIR_MAX_OUTPUT, type AtomicClaim, type EventVerdict, type FactVerdict, type PairVerdict, type RefereeVerdict } from "./model";
import {
  extractPrompt,
  pairPrompt,
  refereePrompt,
  eventPrompt,
  verifyPrompt,
  type VerifyInput,
  stableArticlePrefix,
  type EventInput,
  type RefereeInput,
  type PairClaim,
  type PairPassage,
  type PromptArticle,
} from "./prompts";
import {
  CUE_GROUPS,
  STOPWORDS,
  contentTokens,
  estimateTokens,
  extractNumbers,
  sharedCueGroup,
  wordTokens,
} from "./text";

export { estimateTokens };
import type { CheckMode } from "./types";
import type { ArticleSection } from "./wikipedia";

export function resolveMode(): CheckMode {
  const raw = process.env.PARALLAX_MODE ?? "auto";
  if (raw === "mock") return "mock";
  if (raw === "live") return "live";
  if (raw === "auto") return (process.env.MODEL_API_KEY ?? "") !== "" ? "live" : "mock";
  throw new Error("PARALLAX_MODE must be auto, mock, or live.");
}

export function mockDelayMs(): number {
  const raw = process.env.PARALLAX_MOCK_DELAY_MS;
  if (raw === undefined) return 30;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return 30;
  return Math.min(5000, Math.max(0, n));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const seenPrefixes = new Set<string>();

export function resetMockCache(): void {
  seenPrefixes.clear();
}

export function usageForPrompt(
  prompt: string,
  outputJson: string,
  opts: { prefix?: string; maxOutput?: number } = {}
): EmberUsage {
  const inputTokens = estimateTokens(prompt);
  let cachedTokens = 0;
  if (opts.prefix) {
    if (seenPrefixes.has(opts.prefix) && prompt.startsWith(opts.prefix)) {
      cachedTokens = estimateTokens(opts.prefix);
    }
    seenPrefixes.add(opts.prefix);
  }
  let outputTokens = Math.max(24, estimateTokens(outputJson));
  if (opts.maxOutput !== undefined) {
    outputTokens = Math.min(outputTokens, opts.maxOutput);
  }
  return {
    inputTokens,
    outputTokens,
    cachedTokens,
    reasoningTokens: Math.round(outputTokens * 0.35),
  };
}

export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

const GENERIC_NAMES = new Set([
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
  "kingdom",
  "england",
  "united",
  "city",
  "states",
  "republic",
  "county",
  "river",
  "lake",
  "mount",
  "mountain",
  "north",
  "south",
  "east",
  "west",
  "central",
  "new",
  "great",
  "world",
  "saint",
  "war",
  "century",
]);

const NAME_RE = /\b[A-Z][A-Za-z'’]*\b/g;

export function properNames(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.match(NAME_RE) ?? []) {
    const name = raw.replace(/['’][sS]$/, "");
    if (name.length < 3) continue;
    const lower = name.toLowerCase();
    if (STOPWORDS.has(lower)) continue;
    if (GENERIC_NAMES.has(lower)) continue;
    out.push(name);
  }
  return out;
}

const MOCK_YEAR_RE = /(?<!\d)(?:1[5-9]\d{2}|20\d{2})(?!\d)/g;

export function mockYears(text: string): Set<string> {
  return new Set(text.match(MOCK_YEAR_RE) ?? []);
}

const MOCK_CLAIM_CAP = 40;

export async function mockExtractClaims(
  article: PromptArticle,
  sections: ArticleSection[]
): Promise<{ claims: AtomicClaim[]; usage: EmberUsage }> {
  await sleep(mockDelayMs());
  const prompt = extractPrompt(article);
  const claims: AtomicClaim[] = [];
  for (const section of sections) {
    for (const paragraph of section.paragraphs) {
      for (const sentence of splitSentences(paragraph)) {
        if (claims.length >= MOCK_CLAIM_CAP) break;
        const text = sentence.replace(/\s+/g, " ").trim();
        if (text.length < 40) continue;
        const years = mockYears(text);
        const numbers = extractNumbers(text);
        const terms = new Set(wordTokens(text));
        const hasCue = CUE_GROUPS.some((group) =>
          group.some((term) => terms.has(term))
        );
        if (years.size === 0 && numbers.size === 0 && !hasCue) continue;
        claims.push({
          text,
          quote: text,
          section: section.heading,
          entities: properNames(text),
          dates: [...years],
          numbers: [...numbers],
        });
      }
    }
  }
  const usage = usageForPrompt(prompt, JSON.stringify({ claims }));
  return { claims, usage };
}

function missVerdict(explanation: string): PairVerdict {
  return {
    contradicts: false,
    confidence: 0,
    explanation,
    question: "",
    answerA: "",
    answerB: "",
    answerKind: "other",
    quoteA: "",
    quoteB: "",
    quoteBTranslation: "",
    inconsistencyType: "none",
  };
}

export function heuristicJudgment(claimText: string, sentence: string): PairVerdict {
  if (!sharedCueGroup(claimText, sentence)) {
    return missVerdict(
      "Lexical mock check, not a Muse Ember judgment: no shared cue group."
    );
  }
  const names = properNames(claimText).slice(0, 2);
  const lowered = sentence.toLowerCase();
  if (names.length < 2 || !names.every((n) => lowered.includes(n.toLowerCase()))) {
    return missVerdict(
      "Lexical mock check, not a Muse Ember judgment: subjects do not match."
    );
  }
  const yearsA = mockYears(claimText);
  const yearsB = mockYears(sentence);
  const numsA = extractNumbers(claimText);
  const numsB = extractNumbers(sentence);
  const yearClash =
    yearsA.size === 1 &&
    yearsB.size === 1 &&
    ![...yearsA].some((y) => yearsB.has(y));
  const numClash =
    numsA.size === 1 &&
    numsB.size === 1 &&
    ![...numsA].some((n) => numsB.has(n));
  if (!yearClash && !numClash) {
    return missVerdict(
      "Lexical mock check, not a Muse Ember judgment: no single differing year or number."
    );
  }
  const aContent = new Set(contentTokens(claimText));
  const overlap = contentTokens(sentence).filter((t) => aContent.has(t)).length;
  const confidence = Math.min(0.74, 0.62 + (overlap >= 2 ? 0.06 : 0));
  const clash = yearClash
    ? { kind: "year", a: [...yearsA][0], b: [...yearsB][0] }
    : { kind: "number", a: [...numsA][0], b: [...numsB][0] };
  return {
    contradicts: true,
    confidence,
    explanation:
      `Lexical mock check, not a Muse Ember judgment: ${names.join(" & ")} ` +
      `has a conflicting ${clash.kind} (${clash.a} vs ${clash.b}).`,
    quoteA: "",
    quoteB: "",
    quoteBTranslation: "",
    question: "",
    answerA: clash.a,
    answerB: clash.b,
    answerKind: clash.kind === "year" ? "year" : "number",
    inconsistencyType: yearClash ? "Temporal" : "Numerical",
  };
}

export type MockCrossInput = {
  articleLang: string;
  articleTitle: string;
  sourceExtract: string;
  claimText: string;
  claimQuote: string;
  targetLang: string;
  targetExtract: string;
};

/**
 * Mock mode never invents a cross-language finding. Comparing editions needs a
 * real Muse Ember judgment, so without one the answer is always "no finding".
 */
export function mockCrossJudgment(input: MockCrossInput): PairVerdict | null {
  void input;
  return null;
}

export type MockPairInput = {
  article: PromptArticle;
  claim: PairClaim;
  passage: PairPassage;
  crossLingual: boolean;
  otherLang: string;
  sourceExtract: string;
  targetExtract: string;
};

export async function mockJudgePair(
  input: MockPairInput
): Promise<{ verdict: PairVerdict; usage: EmberUsage }> {
  await sleep(mockDelayMs());
  const prompt = pairPrompt(
    input.article,
    { crossLingual: input.crossLingual },
    input.claim,
    input.passage
  );
  const prefix = stableArticlePrefix(input.article, {
    crossLingual: input.crossLingual,
  });
  let verdict: PairVerdict;
  if (input.crossLingual) {
    verdict =
      mockCrossJudgment({
        articleLang: input.article.lang,
        articleTitle: input.article.title,
        sourceExtract: input.sourceExtract,
        claimText: input.claim.text,
        claimQuote: input.claim.quote,
        targetLang: input.otherLang,
        targetExtract: input.targetExtract,
      }) ??
      missVerdict("Mock check, not a Muse Ember judgment: mock mode never reports cross-language findings.");
  } else {
    verdict = missVerdict(
      "Lexical mock check, not a Muse Ember judgment: no conflicting pair found."
    );
    for (const sentence of splitSentences(input.passage.text)) {
      const hit = heuristicJudgment(input.claim.text, sentence);
      if (hit.contradicts) {
        verdict = { ...hit, quoteA: input.claim.quote, quoteB: sentence };
        break;
      }
    }
  }
  const usage = usageForPrompt(prompt, JSON.stringify(verdict), {
    prefix,
    maxOutput: PAIR_MAX_OUTPUT,
  });
  return { verdict, usage };
}

/**
 * Mock referee for tests and keyless runs: the same lexical heuristic as the
 * mock pair judge, never a Muse Ember judgment.
 */
export async function mockRefereeClash(
  input: RefereeInput
): Promise<{ verdict: RefereeVerdict; usage: EmberUsage }> {
  await sleep(mockDelayMs());
  const judged = heuristicJudgment(input.sentenceA, input.sentenceB);
  const verdict: RefereeVerdict = judged.contradicts
    ? { sameQuestion: true, question: "Which value is right?", confidence: judged.confidence }
    : { sameQuestion: false, question: "", confidence: 0 };
  return { verdict, usage: usageForPrompt(refereePrompt(input), JSON.stringify(verdict)) };
}

/** Mock same-event check: never invents a disagreement in wording. */
export async function mockJudgeEvent(input: EventInput): Promise<{ verdict: EventVerdict; usage: EmberUsage }> {
  await sleep(mockDelayMs());
  const verdict: EventVerdict = { disagree: false, question: "", answerA: "", answerB: "", quoteA: "", quoteB: "", confidence: 0 };
  return { verdict, usage: usageForPrompt(eventPrompt(input), JSON.stringify(verdict)) };
}

/**
 * Mock verifier for tests and keyless runs: the lexical heuristic, applied to
 * each passage sentence. Never a Muse Ember judgment.
 */
export async function mockVerifyFact(input: VerifyInput): Promise<{ verdict: FactVerdict; usage: EmberUsage }> {
  await sleep(mockDelayMs());
  let verdict: FactVerdict = {
    factInContext: input.fact,
    analysis: "Lexical mock check, not a Muse Ember judgment.",
    score: 0,
    passage: 0,
    quoteB: "",
    question: "",
    answerA: "",
    answerB: "",
  };
  outer: for (const p of input.passages) {
    for (const sentence of splitSentences(p.text)) {
      const j = heuristicJudgment(input.sentence, sentence);
      if (j.contradicts) {
        verdict = {
          ...verdict,
          score: 0.7,
          passage: p.n,
          quoteB: sentence,
          question: "Which value is right?",
          answerA: j.answerA,
          answerB: j.answerB,
        };
        break outer;
      }
    }
  }
  return { verdict, usage: usageForPrompt(verifyPrompt(input), JSON.stringify(verdict)) };
}

import {
  ANSWER_KINDS,
  MAX_ANSWER_WORDS,
  MAX_QUESTION_WORDS,
  REPAIR_MAX_OUTPUT,
  REPAIR_SCHEMA,
  repairPrompt,
  type CardDraft,
} from "./card";
import { callEmber, type EmberUsage } from "./ember";
import {
  extractPrompt,
  pairPrompt,
  type PairClaim,
  type PairPassage,
  type PromptArticle,
} from "./prompts";

export const EXTRACT_MAX_OUTPUT = 1600;
export const PAIR_MAX_OUTPUT = 700;

export const PAIR_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    contradicts: {
      type: "boolean",
      description: "True only when the two quotes cannot both be true.",
    },
    confidence: {
      type: "number",
      description: "Confidence in the verdict, from 0 to 1.",
    },
    question: {
      type: "string",
      description:
        `The one question both quotes answer differently, at most ${MAX_QUESTION_WORDS} words, or empty when there is no clean two-value conflict.`,
    },
    answer_a: {
      type: "string",
      description:
        `The conflicting value from quote_a, copied verbatim, at most ${MAX_ANSWER_WORDS} words, or empty.`,
    },
    answer_b: {
      type: "string",
      description:
        `The conflicting value from quote_b, copied verbatim, at most ${MAX_ANSWER_WORDS} words, the same kind as answer_a, or empty.`,
    },
    answer_kind: {
      type: "string",
      enum: [...ANSWER_KINDS],
      description: "The kind both answers are.",
    },
    quote_a: {
      type: "string",
      description: "Verbatim quote from the claim article, or empty.",
    },
    quote_b: {
      type: "string",
      description: "Verbatim quote from the other passage, or empty.",
    },
    inconsistency_type: {
      type: "string",
      enum: [
        "none",
        "Numerical",
        "Temporal",
        "NamedEntity",
        "Spatial",
        "Categorical",
        "Definition",
        "Other",
      ],
    },
  },
  required: [
    "contradicts",
    "confidence",
    "question",
    "answer_a",
    "answer_b",
    "answer_kind",
    "quote_a",
    "quote_b",
    "inconsistency_type",
  ],
  additionalProperties: false,
};

export const CROSS_PAIR_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    ...(PAIR_SCHEMA.properties as Record<string, unknown>),
    quote_b_en: {
      type: "string",
      description:
        "English translation of quote_b when the passage is not English, else empty.",
    },
  },
  required: [
    "contradicts",
    "confidence",
    "question",
    "answer_a",
    "answer_b",
    "answer_kind",
    "quote_a",
    "quote_b",
    "quote_b_en",
    "inconsistency_type",
  ],
  additionalProperties: false,
};

export const EXTRACT_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    claims: {
      type: "array",
      items: {
        type: "object",
        properties: {
          text: { type: "string" },
          quote: { type: "string" },
          section: { type: "string" },
          entities: { type: "array", items: { type: "string" } },
          dates: { type: "array", items: { type: "string" } },
          numbers: { type: "array", items: { type: "string" } },
        },
        required: ["text", "quote", "section", "entities", "dates", "numbers"],
        additionalProperties: false,
      },
    },
  },
  required: ["claims"],
  additionalProperties: false,
};

export type AtomicClaim = {
  text: string;
  quote: string;
  section: string;
  entities: string[];
  dates: string[];
  numbers: string[];
};

export type ExtractResult = {
  claims: AtomicClaim[];
  usage: EmberUsage;
};

export async function extractClaims(
  article: PromptArticle,
  cacheKey: string
): Promise<ExtractResult> {
  const { data, usage } = await callEmber<{ claims: AtomicClaim[] }>({
    input: extractPrompt(article),
    schemaName: "atomic_claims",
    schema: EXTRACT_SCHEMA,
    effort: process.env.PARALLAX_EXTRACT_EFFORT ?? "low",
    maxOutputTokens: EXTRACT_MAX_OUTPUT,
    cacheKey,
  });
  return { claims: Array.isArray(data?.claims) ? data.claims : [], usage };
}

export type PairVerdict = {
  contradicts: boolean;
  confidence: number;
  explanation: string;
  question: string;
  answerA: string;
  answerB: string;
  answerKind: string;
  quoteA: string;
  quoteB: string;
  quoteBTranslation: string;
  inconsistencyType: string;
};

export type JudgePairOptions = {
  article: PromptArticle;
  claim: PairClaim;
  passage: PairPassage;
  crossLingual: boolean;
  otherLang: string;
  cacheKey: string;
};

export async function judgePair(
  opts: JudgePairOptions
): Promise<{ verdict: PairVerdict; usage: EmberUsage }> {
  const { data, usage } = await callEmber<Record<string, unknown>>({
    input: pairPrompt(
      opts.article,
      { crossLingual: opts.crossLingual },
      opts.claim,
      opts.passage
    ),
    schemaName: opts.crossLingual ? "cross_language_check" : "pairwise_check",
    schema: opts.crossLingual ? CROSS_PAIR_SCHEMA : PAIR_SCHEMA,
    effort: process.env.PARALLAX_REASONING_EFFORT ?? "minimal",
    maxOutputTokens: PAIR_MAX_OUTPUT,
    cacheKey: opts.cacheKey,
  });
  const verdict: PairVerdict = {
    contradicts: data.contradicts === true,
    confidence: typeof data.confidence === "number" ? data.confidence : 0,
    explanation: typeof data.explanation === "string" ? data.explanation : "",
    question: typeof data.question === "string" ? data.question : "",
    answerA: typeof data.answer_a === "string" ? data.answer_a : "",
    answerB: typeof data.answer_b === "string" ? data.answer_b : "",
    answerKind: typeof data.answer_kind === "string" ? data.answer_kind : "other",
    quoteA: typeof data.quote_a === "string" ? data.quote_a : "",
    quoteB: typeof data.quote_b === "string" ? data.quote_b : "",
    quoteBTranslation: typeof data.quote_b_en === "string" ? data.quote_b_en : "",
    inconsistencyType:
      typeof data.inconsistency_type === "string" ? data.inconsistency_type : "none",
  };
  if (!opts.crossLingual || opts.otherLang === "en") {
    verdict.quoteBTranslation = "";
  }
  return { verdict, usage };
}

export { REPAIR_MAX_OUTPUT };

/** The single retry a card gets after failing the gate in lib/card.ts. */
export async function repairCard(opts: {
  titleA: string;
  quoteA: string;
  titleB: string;
  quoteB: string;
  draft: CardDraft;
  problems: string[];
  cacheKey: string;
}): Promise<{ draft: CardDraft; usage: EmberUsage }> {
  const { data, usage } = await callEmber<Record<string, unknown>>({
    input: repairPrompt(opts),
    schemaName: "share_card",
    schema: REPAIR_SCHEMA,
    effort: process.env.PARALLAX_REASONING_EFFORT ?? "minimal",
    maxOutputTokens: REPAIR_MAX_OUTPUT,
    cacheKey: opts.cacheKey,
  });
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    draft: {
      question: str(data?.question),
      answerA: str(data?.answer_a),
      answerB: str(data?.answer_b),
      answerKind: str(data?.answer_kind),
    },
    usage,
  };
}

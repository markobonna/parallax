import {
  ANSWER_KINDS,
  MAX_ANSWER_WORDS,
  MAX_QUESTION_WORDS,
} from "./card";
import { callEmber, type EmberUsage } from "./ember";
import {
  extractPrompt,
  pairPrompt,
  refereePrompt,
  eventPrompt,
  type EventInput,
  type RefereeInput,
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

export const REFEREE_MAX_OUTPUT = 300;
/** Reasoning effort for the second look Ember takes at every "yes". */
export const CONFIRM_EFFORT = "low";

export const REFEREE_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    a_value_is: {
      type: "string",
      description: "What value A measures or dates, in at most 10 words (e.g. 'year the armistice was signed').",
    },
    b_value_is: {
      type: "string",
      description: "What value B measures or dates, in at most 10 words.",
    },
    same_question: {
      type: "boolean",
      description: "True only when a_value_is and b_value_is are the same thing.",
    },
    question: {
      type: "string",
      description: `That question, at most ${MAX_QUESTION_WORDS} words, without either value, or empty.`,
    },
    confidence: { type: "number", description: "Confidence from 0 to 1." },
  },
  required: ["a_value_is", "b_value_is", "same_question", "question", "confidence"],
  additionalProperties: false,
};

export type RefereeVerdict = {
  sameQuestion: boolean;
  question: string;
  confidence: number;
  /** What Ember says each value refers to, written before it decides. */
  aIs?: string;
  bIs?: string;
};

/** Ember's one job on a code-found clash: same question? If so, write it. */
export async function refereeClash(
  input: RefereeInput & { cacheKey: string; effort?: string }
): Promise<{ verdict: RefereeVerdict; usage: EmberUsage }> {
  const { data, usage } = await callEmber<Record<string, unknown>>({
    input: refereePrompt(input),
    schemaName: "clash_referee",
    schema: REFEREE_SCHEMA,
    effort: input.effort ?? process.env.PARALLAX_REASONING_EFFORT ?? "minimal",
    // Reasoning tokens count against the output limit; a careful pass needs room.
    maxOutputTokens: input.effort ? REFEREE_MAX_OUTPUT * 4 : REFEREE_MAX_OUTPUT,
    cacheKey: input.cacheKey,
  });
  return {
    verdict: {
      sameQuestion: data.same_question === true,
      question: typeof data.question === "string" ? data.question : "",
      confidence: typeof data.confidence === "number" ? data.confidence : 0,
      aIs: typeof data.a_value_is === "string" ? data.a_value_is : "",
      bIs: typeof data.b_value_is === "string" ? data.b_value_is : "",
    },
    usage,
  };
}

export const EVENT_MAX_OUTPUT = 500;

export const EVENT_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    disagree: { type: "boolean", description: "True only when the two accounts cannot both be true." },
    question: { type: "string", description: `At most ${MAX_QUESTION_WORDS} words, without either answer, or empty.` },
    answer_a: { type: "string", description: `From passage A, word for word, at most ${MAX_ANSWER_WORDS} words, or empty.` },
    answer_b: { type: "string", description: `From passage B, word for word, at most ${MAX_ANSWER_WORDS} words, or empty.` },
    quote_a: { type: "string", description: "The sentence in passage A holding answer_a, word for word, or empty." },
    quote_b: { type: "string", description: "The sentence in passage B holding answer_b, word for word, or empty." },
    confidence: { type: "number", description: "Confidence from 0 to 1." },
  },
  required: ["disagree", "question", "answer_a", "answer_b", "quote_a", "quote_b", "confidence"],
  additionalProperties: false,
};

export type EventVerdict = {
  disagree: boolean;
  question: string;
  answerA: string;
  answerB: string;
  quoteA: string;
  quoteB: string;
  confidence: number;
};

/** Ember reads two accounts of the same event and says whether they conflict. */
export async function judgeEvent(
  input: EventInput & { cacheKey: string; effort?: string }
): Promise<{ verdict: EventVerdict; usage: EmberUsage }> {
  const { data, usage } = await callEmber<Record<string, unknown>>({
    input: eventPrompt(input),
    schemaName: "same_event_check",
    schema: EVENT_SCHEMA,
    effort: input.effort ?? process.env.PARALLAX_REASONING_EFFORT ?? "minimal",
    maxOutputTokens: input.effort ? EVENT_MAX_OUTPUT * 4 : EVENT_MAX_OUTPUT,
    cacheKey: input.cacheKey,
  });
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  return {
    verdict: {
      disagree: data.disagree === true,
      question: str(data.question),
      answerA: str(data.answer_a),
      answerB: str(data.answer_b),
      quoteA: str(data.quote_a),
      quoteB: str(data.quote_b),
      confidence: typeof data.confidence === "number" ? data.confidence : 0,
    },
    usage,
  };
}

/**
 * The card writer: one set of rules that turns a verified contradiction into a
 * shareable card, "question? answer A vs answer B". Live checks and the
 * Stanford benchmark both go through it, so a fix made against the benchmark
 * is a fix for every live article too.
 *
 * The rules live here once: CARD_RULES goes into the pair-judge prompt,
 * checkCard() is the plain-code gate every card must pass before it can be
 * featured or shared, and repairPrompt() is the single retry a failing card
 * gets. Nothing here calls a model.
 */
import { answerAppears, normalizeQuote } from "./text";

export const ANSWER_KINDS = [
  "year",
  "date",
  "number",
  "person",
  "place",
  "organization",
  "title",
  "other",
] as const;
export type AnswerKind = (typeof ANSWER_KINDS)[number];

export const MAX_ANSWER_WORDS = 4;
export const MAX_ANSWER_CHARS = 28;
export const MAX_QUESTION_WORDS = 12;
export const MAX_QUESTION_CHARS = 80;

/** Instructions shared by the pair judge and the repair prompt. */
export const CARD_RULES = [
  "When the quotes contradict, also write a share card: one question and the two conflicting answers.",
  `question: the one question the two quotes answer differently. At most ${MAX_QUESTION_WORDS} words, ending with "?". Name the subject. Never include either answer.`,
  `answer_a and answer_b: the conflicting value from each quote, copied word for word, at most ${MAX_ANSWER_WORDS} words each.`,
  "Both answers must answer the question directly and be the same kind of thing: two years, two numbers, two people, two places, two titles.",
  "answer_kind: the kind both answers are: year, date, number, person, place, organization, title, or other.",
  "If the quotes do not give two different values for one question (one gives a year and the other a name, one value only adds detail to the other, or the conflict is about wording or scope), still report the contradiction but set question, answer_a and answer_b to empty strings.",
  "Never supply a name, date, or number that is not in the quotes.",
  "Example: quotes 'The bridge opened to traffic in 1843.' and 'The bridge was completed and opened in 1847.' give question 'When did the bridge open?', answer_a '1843', answer_b '1847', answer_kind 'year'.",
].join(" ");

export type CardDraft = {
  question: string;
  answerA: string;
  answerB: string;
  answerKind?: string;
};

export type CardCheck = {
  /** True when the card can be featured and shared as "question? A vs B". */
  shareable: boolean;
  /** Plain-language reasons the card failed the gate; empty when shareable. */
  problems: string[];
  question: string;
  answerA: string;
  answerB: string;
  answerKind?: AnswerKind;
};

const NUMBER_WORDS: Record<string, string> = {
  zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6",
  seven: "7", eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12",
  thirteen: "13", fourteen: "14", fifteen: "15", sixteen: "16", seventeen: "17",
  eighteen: "18", nineteen: "19", twenty: "20", first: "1", second: "2",
  third: "3", fourth: "4", fifth: "5", sixth: "6", seventh: "7", eighth: "8",
  ninth: "9", tenth: "10", single: "1", once: "1", twice: "2",
};

const MONTH_RE =
  /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)\b/;
const YEAR_RE = /\b(1\d{3}|20\d{2})s?\b/;

/** Lowercased, punctuation-free form used to compare two answers. */
export function normalizeAnswer(text: string): string {
  let t = normalizeQuote(text);
  t = t.replace(/\bst\.?\s/g, "saint ");
  t = t.replace(/(\d),(?=\d{3}\b)/g, "$1");
  for (const [word, digit] of Object.entries(NUMBER_WORDS)) {
    t = t.replace(new RegExp(`\\b${word}\\b`, "g"), digit);
  }
  t = t.replace(/\s*(?:-|\bto\b|\buntil\b|\bthrough\b)\s*/g, "-");
  t = t.replace(/^(the|a|an)\s+/, "");
  t = t.replace(/\b(about|around|approximately|circa|ca|c)\.?\s+(?=\d)/g, "");
  t = t.replace(/[^\p{L}\p{N}\s-]/gu, " ");
  return t.replace(/\s+/g, " ").trim();
}

type Shape = "time" | "number" | "text";

/** What an answer looks like, decided by code rather than by the model. */
export function answerShape(text: string): Shape {
  const t = normalizeAnswer(text);
  if (YEAR_RE.test(t) || MONTH_RE.test(t)) return "time";
  if (/\d/.test(t)) return "number";
  return "text";
}

/**
 * How precise a normalized answer is, so a card never sets a bare year
 * against a full date ("1865" vs "25 august 1856") or an ordinal against a
 * plain count ("10th place" vs "11").
 */
function detail(normalized: string): string {
  if (/^(1\d{3}|20\d{2})s?$/.test(normalized)) return "year";
  if (MONTH_RE.test(normalized)) return "date";
  if (/\d(st|nd|rd|th)\b/.test(normalized)) return "ordinal";
  if (/\d/.test(normalized)) return "number";
  return "text";
}

function words(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

function containsWhole(haystack: string, needle: string): boolean {
  if (!needle) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "u").test(haystack);
}

function asKind(value: string | undefined): AnswerKind | undefined {
  const v = (value ?? "").trim().toLowerCase();
  return (ANSWER_KINDS as readonly string[]).includes(v) ? (v as AnswerKind) : undefined;
}

/**
 * The gate. A card is shareable only when the question and both answers are
 * short, both answers are copied from their own quote, both are the same
 * kind of thing, and they are genuinely different values.
 */
export function checkCard(draft: CardDraft, quoteA: string, quoteB: string): CardCheck {
  const question = draft.question.replace(/\s+/g, " ").trim();
  const answerA = draft.answerA.replace(/\s+/g, " ").trim();
  const answerB = draft.answerB.replace(/\s+/g, " ").trim();
  const answerKind = asKind(draft.answerKind);
  const problems: string[] = [];

  if (!question) problems.push("no question");
  else {
    if (!question.endsWith("?")) problems.push("question is not a question");
    if (words(question).length > MAX_QUESTION_WORDS || question.length > MAX_QUESTION_CHARS) {
      problems.push("question too long");
    }
  }

  if (!answerA || !answerB) {
    problems.push("missing answer");
  } else {
    if (!answerAppears(answerA, quoteA) || !answerAppears(answerB, quoteB)) {
      problems.push("answer not copied from its quote");
    }
    if (
      words(answerA).length > MAX_ANSWER_WORDS ||
      words(answerB).length > MAX_ANSWER_WORDS ||
      answerA.length > MAX_ANSWER_CHARS ||
      answerB.length > MAX_ANSWER_CHARS
    ) {
      problems.push("answer too long");
    }
    const a = normalizeAnswer(answerA);
    const b = normalizeAnswer(answerB);
    if (a === b) {
      problems.push("answers are the same");
    } else if (containsWhole(a, b) || containsWhole(b, a)) {
      problems.push("one answer contains the other");
    } else if (answerShape(answerA) !== answerShape(answerB)) {
      problems.push("answers are different kinds");
    } else if (detail(a) !== detail(b)) {
      problems.push("answers at different detail");
    }
    if (question) {
      const q = normalizeAnswer(question);
      if (containsWhole(q, a) || containsWhole(q, b)) problems.push("question gives away an answer");
    }
  }

  const shareable = problems.length === 0;
  return {
    shareable,
    problems,
    question: shareable ? question : "",
    answerA: shareable ? answerA : "",
    answerB: shareable ? answerB : "",
    ...(shareable && answerKind ? { answerKind } : {}),
  };
}

export const REPAIR_MAX_OUTPUT = 600;

export const REPAIR_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    question: { type: "string" },
    answer_a: { type: "string" },
    answer_b: { type: "string" },
    answer_kind: { type: "string", enum: [...ANSWER_KINDS] },
  },
  required: ["question", "answer_a", "answer_b", "answer_kind"],
  additionalProperties: false,
};

/** One retry for a card that failed the gate, told exactly what failed. */
export function repairPrompt(input: {
  titleA: string;
  quoteA: string;
  titleB: string;
  quoteB: string;
  draft: CardDraft;
  problems: string[];
}): string {
  return [
    "Two Wikipedia quotes contradict each other. A share card was written for them but failed these checks:",
    ...input.problems.map((p) => `- ${p}`),
    "",
    `Previous question: ${input.draft.question || "(none)"}`,
    `Previous answer_a: ${input.draft.answerA || "(none)"}`,
    `Previous answer_b: ${input.draft.answerB || "(none)"}`,
    "",
    "Write the card again, following these rules.",
    CARD_RULES,
    "",
    `Quote A (from "${input.titleA}"): ${input.quoteA}`,
    `Quote B (from "${input.titleB}"): ${input.quoteB}`,
  ].join("\n");
}

/** Stable tune/holdout split so prompt changes are judged on cards they were not tuned on. */
export function splitFor(id: string): "tune" | "holdout" {
  let h = 0x811c9dc5;
  for (const ch of id) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h % 2 === 0 ? "tune" : "holdout";
}

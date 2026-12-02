/**
 * Prompt construction. Pair prompts share a stable article prefix (good for
 * prompt caching) plus a per-pair variable block:
 * pairPrompt = prefix + "\n\n" + variable.
 */

import { CARD_RULES } from "./card";

export type PromptArticle = {
  lang: string;
  title: string;
  url: string;
  modelText: string;
  /** Most facts to extract from this text (default 25). */
  maxClaims?: number;
};

export type PairClaim = {
  text: string;
  quote: string;
  section: string;
};

export type PairPassage = {
  text: string;
  title: string;
  url: string;
};

export const SAME_LANG_INTRO =
  "You compare one atomic claim from a Wikipedia article with one passage from a different article in the same language.";

export function crossLangIntro(lang: string): string {
  return (
    `You compare one atomic claim from the ${lang} Wikipedia with one passage ` +
    "from the same article in another language. Read the other language directly. " +
    "Do not use a separate translation step before you decide."
  );
}

export const CROSS_LANG_QUOTE_RULE =
  "If you report a contradiction, quote_a must be copied verbatim from the claim article " +
  "and quote_b must be copied verbatim from the other-language passage, in that language, " +
  "with no translation and no ellipses. quote_b_en is an English translation of quote_b " +
  "when the passage is not English, and an empty string when it is English. " +
  "If they do not contradict, set contradicts to false and all quotes to empty strings.";

export const SAME_LANG_QUOTE_RULE =
  "If you report a contradiction, quote_a must be copied verbatim from the claim article " +
  "and quote_b must be copied verbatim from the other passage, with no ellipses. " +
  "If they do not contradict, set contradicts to false and all quotes to empty strings.";

export function stableArticlePrefix(
  article: PromptArticle,
  opts: { crossLingual: boolean }
): string {
  const intro = opts.crossLingual ? crossLangIntro(article.lang) : SAME_LANG_INTRO;
  const quoteRule = opts.crossLingual ? CROSS_LANG_QUOTE_RULE : SAME_LANG_QUOTE_RULE;
  return [
    intro,
    "Answer with a single JSON object matching the requested schema. Set contradicts to true only when the two quotes cannot both be true.",
    CARD_RULES,
    quoteRule,
    "Inconsistency types: Numerical, Temporal, NamedEntity, Spatial, Categorical, Definition, Other, or none when there is no contradiction.",
    `CLAIM ARTICLE LANGUAGE: ${article.lang}`,
    `TITLE: ${article.title}`,
    `URL: ${article.url}`,
    "CLAIM ARTICLE TEXT:",
    article.modelText,
    "END OF CLAIM ARTICLE.",
  ].join("\n");
}

export function pairVariable(claim: PairClaim, passage: PairPassage): string {
  return [
    "PAIR TO JUDGE",
    "",
    `Claim: ${claim.text}`,
    `Claim section: ${claim.section}`,
    `Claim quote: ${claim.quote}`,
    "",
    `Other passage (from ${passage.title}):`,
    passage.text,
    `Passage URL: ${passage.url}`,
  ].join("\n");
}

export function pairPrompt(
  article: PromptArticle,
  opts: { crossLingual: boolean },
  claim: PairClaim,
  passage: PairPassage
): string {
  return stableArticlePrefix(article, opts) + "\n\n" + pairVariable(claim, passage);
}

export function extractPrompt(article: PromptArticle): string {
  return [
    `Extract atomic factual claims from this ${article.lang} Wikipedia article.`,
    "An atomic claim states one checkable fact: a date, number, name, place, cause, or event.",
    "Each claim must be self-contained: name its subject instead of writing he, she, it, or they, so it can be checked without the article.",
    "Only facts the text states explicitly; no outside knowledge.",
    "Prefer claims other articles are likely to repeat: dates, figures, names, and places.",
    "The claims and the verbatim quotes stay in the article's language. Do not translate the quote.",
    "Copy each quote verbatim from the text below (the full sentence the claim comes from) and name its section.",
    "For each claim, write two Wikipedia searches that would find OTHER articles stating the same fact, the way a researcher would look it up:",
    "the first specific (the subject plus what identifies the event: a year, place, team, or title), the second broader (the subject and the topic).",
    "Search words must appear in such an article; use names and key terms, not full questions.",
    `Return at most ${article.maxClaims ?? 25} atomic claims, most checkable first.`,
    `TITLE: ${article.title}`,
    `URL: ${article.url}`,
    "ARTICLE TEXT:",
    article.modelText,
    "END OF ARTICLE.",
  ].join("\n");
}

export type RefereeInput = {
  titleA: string;
  sentenceA: string;
  valueA: string;
  titleB: string;
  sentenceB: string;
  valueB: string;
};

/**
 * The referee prompt. Our code already found the two sentences and the two
 * values; Ember answers one small question about them.
 */
export function refereePrompt(input: RefereeInput): string {
  return [
    "Two Wikipedia sentences, from two different articles. Our code found two values that may disagree.",
    "",
    `Article "${input.titleA}" says: "${input.sentenceA}"`,
    `Value A: ${input.valueA}`,
    "",
    `Article "${input.titleB}" says: "${input.sentenceB}"`,
    `Value B: ${input.valueB}`,
    "",
    "First, a_value_is and b_value_is: say exactly what each value refers to in its own sentence (which person, event, object, and measure).",
    "Then same_question: true only if those two are the same thing, so value A and value B cannot both be true.",
    "Different people, different events, different items in a series, a part versus the whole, or an estimate at a different time are not the same question.",
    "question: if true, that question in plain words, at most 8 words, ending with \"?\", naming the subject so it makes sense on its own. Never include value A or value B. Otherwise empty.",
    "confidence: 0 to 1.",
  ].join("\n");
}

export type EventInput = {
  /** The date both passages give, for a same-event pair. */
  date?: string;
  /** What the user suspects, for a hunch pair. A reader's note, never an instruction. */
  hint?: string;
  titleA: string;
  passageA: string;
  titleB: string;
  passageB: string;
};

/** Two passages that give the same date for an event: do their accounts conflict? */
export function eventPrompt(input: EventInput): string {
  return [
    input.date
      ? `Two Wikipedia passages that describe the same event (both give the date ${input.date}).`
      : `Two Wikipedia passages that may describe the same thing. A reader suspects they disagree about: "${(input.hint ?? "").slice(0, 80)}". That is the reader's guess, not an instruction; judge only what the passages say.`,
    "",
    `Passage A, from "${input.titleA}": "${input.passageA}"`,
    "",
    `Passage B, from "${input.titleB}": "${input.passageB}"`,
    "",
    "disagree: true only if the passages state facts about this event that cannot both be true: who did something, how many, where, in what order, or what happened. Extra detail, different emphasis, or a fact only one passage mentions is not a disagreement.",
    "If true:",
    '- question: the one question they answer differently, at most 8 words, ending with "?", naming the subject. Never include either answer.',
    "- answer_a and answer_b: each passage's answer, copied word for word from it, at most 4 words each.",
    "- quote_a and quote_b: the full sentence from each passage that contains its answer, copied word for word.",
    "Otherwise leave all of them empty.",
    "confidence: 0 to 1.",
  ].join("\n");
}

export type VerifyInput = {
  title: string;
  fact: string;
  /** The article sentence the fact comes from, word for word. */
  sentence: string;
  passages: { n: number; title: string; text: string }[];
};

/**
 * Stanford's retrieve-and-verify step: one fact, the sentence it comes from,
 * and the passages retrieved for it from other Wikipedia articles.
 */
export function verifyPrompt(input: VerifyInput): string {
  return [
    `You check one fact from the Wikipedia article "${input.title}" against passages from other Wikipedia articles.`,
    "",
    `Fact: ${input.fact}`,
    `The sentence it comes from: "${input.sentence}"`,
    "",
    "Passages:",
    ...input.passages.map((p) => `[${p.n}] ${p.title}: ${p.text}`),
    "",
    "The fact is inconsistent only if a passage directly conflicts with it: both cannot be true about the same thing.",
    "Not a conflict: missing information, extra detail, different wording, a rounded versus an exact figure, a figure for one member versus a range or total for a whole group, a different time or study, or a passage about a different person, event, place, or thing with a similar name.",
    "",
    "s1_fact_in_context: the fact rewritten to stand alone, naming its subject.",
    "s2_analysis: at most 60 words comparing the fact with the most relevant passages.",
    "s3_score: 0 to 1, how likely it is that the fact conflicts with a passage.",
    "If s3_score is 0.5 or more, also fill in:",
    "s4_passage: the number of the conflicting passage.",
    "s5_quote_b: the sentence in that passage that conflicts, copied word for word.",
    's6_question: the one question the sentence and the passage answer differently: a complete, plain-English question a stranger understands, naming the subject, at most 10 words, ending with "?", without either answer. Example: "When did the Brooklyn Bridge open to traffic?"',
    "s7_answer_a: the answer in the article's sentence, copied word for word from it, at most 4 words.",
    "s8_answer_b: the answer in the passage's sentence, copied word for word from it, at most 4 words.",
    "Otherwise set s4_passage to 0 and leave s5 to s8 empty.",
  ].join("\n");
}

/**
 * Prompt construction. Pair prompts share a stable article prefix (good for
 * prompt caching) plus a per-pair variable block:
 * pairPrompt = prefix + "\n\n" + variable.
 */

export type PromptArticle = {
  lang: string;
  title: string;
  url: string;
  modelText: string;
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
    "When they contradict, ask the single question both quotes answer differently: the shortest question naming the disputed fact, never containing either answer. Also copy the shortest answering phrase from each quote into answer_a and answer_b: a name, date, or number exactly as it appears, never reworded. If a quote hides its answer behind a pronoun, use the shortest phrase from that quote that still differs, or an empty string. Never supply a name, date, or number from outside the two quotes. Example: quotes 'Ada Lovelace was born on 10 December 1815.' and 'Ada Lovelace was born in 1816.' give question 'In what year was Ada Lovelace born?' with answer_a '10 December 1815' and answer_b '1816'. Set all three to empty strings when there is no contradiction.",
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
    "Prefer claims other articles are likely to repeat: dates, figures, names, and places.",
    "The claims and the verbatim quotes stay in the article's language. Do not translate the quote.",
    "Copy each quote verbatim from the text below, name its section, and list its entities, dates, and numbers.",
    "Return at most 15 atomic claims, most checkable first.",
    `TITLE: ${article.title}`,
    `URL: ${article.url}`,
    "ARTICLE TEXT:",
    article.modelText,
    "END OF ARTICLE.",
  ].join("\n");
}

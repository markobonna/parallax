/**
 * Shared shapes and helpers for Stanford's WikiCollide benchmark, so the eval
 * and the benchmark card builder judge items exactly the way a live check
 * judges a real article: the claim stands in for the article, each passage
 * stands in for a linked page.
 */
import type { PromptArticle } from "./prompts";
import { articleForModel, type Article } from "./wikipedia";

export type BenchmarkPassage = {
  title: string;
  section: string;
  url: string;
  content: string;
};

export type BenchmarkItem = {
  claim_id: string;
  claim_text: string;
  label: "consistent" | "inconsistent";
  inconsistency_type: string;
  label_reasoning: string;
  source: { title: string; section: string; url: string };
  passages: BenchmarkPassage[];
};

export type BenchmarkFile = {
  meta: Record<string, unknown>;
  items: BenchmarkItem[];
};

export function syntheticArticle(title: string, section: string, text: string, url: string): Article {
  return {
    lang: "en",
    title,
    pageid: 0,
    revid: 0,
    timestamp: "",
    url,
    extract: text,
    wikitext: "",
    sections: [{ heading: section || "Lead", paragraphs: [text] }],
  };
}

/** The claim as a one-sentence article, plus the prompt view the pair judge reads. */
export function benchmarkArticle(item: BenchmarkItem): {
  claimArticle: Article;
  promptArticle: PromptArticle;
} {
  const claimArticle = syntheticArticle(
    item.source.title,
    item.source.section,
    item.claim_text,
    item.source.url
  );
  return {
    claimArticle,
    promptArticle: {
      lang: "en",
      title: item.source.title,
      url: item.source.url,
      modelText: articleForModel(claimArticle),
    },
  };
}

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { readShares } from "./published";
import { publishedDir } from "./store";
import { cardHref, formatCheckedDate, isCard, RESEARCH_CHECKED_LABEL, RESEARCH_GROUP, topCards } from "./format";
import type { Contradiction } from "./types";

/** A card ready to show anywhere: the contradiction, its own page, its date. */
export type SharedCard = {
  contradiction: Contradiction;
  href: string;
  checkedLabel: string;
};

/**
 * Up to `limit` cards for the home page: cards from published live checks
 * first (newest first), then Stanford benchmark cards Ember confirmed.
 */
export async function getExampleCards(limit = 3): Promise<SharedCard[]> {
  "use cache";
  const shares = await readShares();
  const live = Object.values(shares)
    .filter((r) => !!r && r.mode === "live")
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .flatMap((r) =>
      topCards(r.contradictions, 1).map((c) => ({
        contradiction: c,
        href: cardHref(r.id, c),
        checkedLabel: formatCheckedDate(r.createdAt),
      }))
    );
  const research = (await getResearch()).filter(isCard).map((c) => ({
    contradiction: c,
    href: cardHref(RESEARCH_GROUP, c),
    checkedLabel: RESEARCH_CHECKED_LABEL,
  }));
  return [...live, ...research].slice(0, limit);
}

export type RawResearchItem = {
  claim_id?: string;
  claim_text?: string;
  label?: string;
  inconsistency_type?: string;
  label_reasoning?: string;
  source?: { title?: string; section?: string; url?: string };
  passages?: { title?: string; url?: string; content?: string }[];
};

function snippet(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max).trimEnd() + "…" : flat;
}

export function normalizeTitle(title: string): string {
  return title.toLowerCase().replace(/\s+/g, " ").trim();
}

export const RESEARCH_CARDS_FILE = "research-cards.json";

/** One benchmark item after scripts/research-cards.ts ran the live pair judge on it. */
export type ResearchCardEntry = {
  /** Ember confirmed a contradiction and both quotes were verified word for word. */
  found: boolean;
  split: "tune" | "holdout";
  /** Who found it: our clash finder (Ember refereed) or Ember judging alone. */
  path?: "code" | "ember";
  passageIndex?: number;
  quoteA?: string;
  quoteB?: string;
  question?: string;
  answerA?: string;
  answerB?: string;
  answerKind?: string;
  /** Passed the card gate in lib/card.ts. */
  shareable: boolean;
  problems: string[];
  confidence?: number;
  explanation?: string;
  inconsistencyType?: string;
  /** What Ember first wrote, kept for diagnosis when the gate rejected it. */
  draft?: { question: string; answerA: string; answerB: string };
  /** Why each passage was passed over ("passage 2: Ember said no contradiction"). */
  misses?: string[];
};

/**
 * A Stanford-labeled contradiction becomes a card only when Ember confirmed it
 * against a specific passage and both quotes were found word for word. The
 * card shows that exact sentence, never a guessed one.
 */
export function buildResearchCard(
  item: RawResearchItem,
  index: number,
  cards?: Record<string, ResearchCardEntry>
): Contradiction | null {
  if (!item || item.label !== "inconsistent" || !item.claim_text) return null;
  const entry = cards?.[String(item.claim_id ?? "")];
  if (!entry?.found || !entry.quoteA || !entry.quoteB || entry.passageIndex === undefined) return null;
  const passage = (item.passages ?? [])[entry.passageIndex];
  if (!passage) return null;
  const shareable = entry.shareable === true && !!entry.question && !!entry.answerA && !!entry.answerB;
  return {
    id: `wclc:${String(item.claim_id ?? index)}`,
    claim: item.claim_text,
    claimQuote: entry.quoteA,
    claimSection: String(item.source?.section ?? ""),
    quoteA: entry.quoteA,
    quoteB: entry.quoteB,
    titleA: String(item.source?.title ?? ""),
    titleB: String(passage.title ?? ""),
    sectionUrlA: String(item.source?.url ?? ""),
    sectionUrlB: String(passage.url ?? ""),
    revisionUrlA: "",
    revisionUrlB: "",
    revidA: 0,
    revidB: 0,
    explanation: snippet(entry.explanation || item.label_reasoning || item.claim_text, 400),
    ...(shareable
      ? {
          question: entry.question,
          answerA: entry.answerA,
          answerB: entry.answerB,
          ...(entry.answerKind ? { answerKind: entry.answerKind } : {}),
        }
      : {}),
    shareable,
    ...(typeof entry.confidence === "number" ? { confidence: entry.confidence } : {}),
    inconsistencyType: String(item.inconsistency_type ?? entry.inconsistencyType ?? "Other"),
    source: "wikicollide",
  };
}

async function readBenchmarkItems(): Promise<RawResearchItem[]> {
  try {
    const file = JSON.parse(
      await readFile(join(process.cwd(), "data/benchmark/wikicollide-all.json"), "utf8")
    ) as { items?: RawResearchItem[] };
    return file.items ?? [];
  } catch {
    return [];
  }
}

async function readResearchCards(): Promise<Record<string, ResearchCardEntry>> {
  try {
    const parsed = JSON.parse(
      await readFile(join(publishedDir(), RESEARCH_CARDS_FILE), "utf8")
    ) as { cards?: Record<string, ResearchCardEntry> };
    return parsed.cards ?? {};
  } catch {
    return {};
  }
}

/** Stanford-labeled contradictions as feed cards (never live-verified). */
export async function getResearch(): Promise<Contradiction[]> {
  "use cache";
  const out: Contradiction[] = [];
  const [items, cards] = await Promise.all([readBenchmarkItems(), readResearchCards()]);
  for (const [i, item] of items.entries()) {
    const card = buildResearchCard(item, i, cards);
    if (card) out.push(card);
  }
  return out.filter(isCard);
}

/** Benchmark cards for one article title: the ready-made check cache. */
export async function findSeedCards(title: string): Promise<Contradiction[]> {
  "use cache";
  const want = normalizeTitle(title);
  const out: Contradiction[] = [];
  const [items, cards] = await Promise.all([readBenchmarkItems(), readResearchCards()]);
  for (const [i, item] of items.entries()) {
    if (!item || normalizeTitle(String(item.source?.title ?? "")) !== want) continue;
    const card = buildResearchCard(item, i, cards);
    if (card) out.push(card);
  }
  return out;
}

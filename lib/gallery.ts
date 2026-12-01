import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { readShares } from "./published";
import { publishedDir } from "./store";
import type { Contradiction } from "./types";

export type GalleryCard = {
  contradiction: Contradiction;
  resultId: string;
  checkedAt: string;
};

export type GalleryTabs = {
  featured: GalleryCard[];
  links: GalleryCard[];
  editions: GalleryCard[];
};

const MAX_RESULTS = 10;
const MAX_TAB_CARDS = 12;

/** Live findings from published shares, grouped for the homepage gallery. */
export async function getGallery(): Promise<GalleryTabs> {
  "use cache";
  const shares = await readShares();
  const results = Object.values(shares)
    .filter((r) => !!r && r.mode === "live")
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, MAX_RESULTS);
  const scoped: { card: GalleryCard; scope: string | undefined }[] = [];
  for (const r of results) {
    for (const contradiction of r.contradictions) {
      scoped.push({
        card: { contradiction, resultId: r.id, checkedAt: r.createdAt },
        scope: r.scope,
      });
    }
  }
  return {
    featured: [...scoped]
      .sort(
        (a, b) =>
          Number(b.card.contradiction.shareable === true) -
            Number(a.card.contradiction.shareable === true) ||
          (b.card.contradiction.confidence ?? 0) - (a.card.contradiction.confidence ?? 0)
      )
      .slice(0, 3)
      .map((s) => s.card),
    links: scoped
      .filter((s) => s.scope !== "editions")
      .slice(0, MAX_TAB_CARDS)
      .map((s) => s.card),
    editions: scoped
      .filter((s) => s.scope === "editions")
      .slice(0, MAX_TAB_CARDS)
      .map((s) => s.card),
  };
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
  repaired?: boolean;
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
  // Shareable "question? A vs B" cards first; quoted-only cards after.
  return [...out.filter((c) => c.shareable), ...out.filter((c) => !c.shareable)];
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

export type ResearchStats = {
  /** Stanford-labeled contradictions in the benchmark. */
  labeled: number;
  /** Items the card builder has run on so far. */
  built: number;
  /** Ember confirmed a contradiction with both quotes found word for word. */
  confirmed: number;
  /** Passed the share gate. */
  shareable: number;
};

/** How the live pair judge did on Stanford's labeled contradictions. */
export async function getResearchStats(): Promise<ResearchStats> {
  const [items, cards] = await Promise.all([readBenchmarkItems(), readResearchCards()]);
  const labeled = items.filter((it) => it?.label === "inconsistent");
  const entries = labeled.map((it) => cards[String(it.claim_id ?? "")]).filter(Boolean);
  return {
    labeled: labeled.length,
    built: entries.length,
    confirmed: entries.filter((e) => e.found).length,
    shareable: entries.filter((e) => e.found && e.shareable).length,
  };
}

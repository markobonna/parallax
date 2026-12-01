import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { readShares } from "./published";
import { publishedDir } from "./store";
import { answerAppears } from "./text";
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

function contentTokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 4)
  );
}

function unescapeMd(text: string): string {
  return text.replace(/\\([|_\\*\-#.])/g, "$1");
}

/**
 * Pick the passage row or sentence that shares the most content with the
 * claim. Benchmark passages are often whole tables, so quoting the first
 * 300 characters shows an unrelated row. A table header rides along so the
 * row still reads as a table.
 */
export function pickResearchQuote(passage: string, claim: string, max = 300): string {
  const flat = passage.replace(/\s+/g, " ").trim();
  const rows = passage
    .split("\n")
    .map((r) => r.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const isTable = rows.some((r) => r.includes("---") && r.includes("|"));
  const header = isTable ? rows[0] : "";
  const rowPool = rows.filter((r) => r !== header && !(r.includes("---") && r.includes("|")));
  const pool =
    rowPool.length > 1 ? rowPool : flat.split(/(?<=[.!?])\s+/).filter(Boolean);
  const claimTokens = contentTokens(claim);
  let best = "";
  let bestScore = -1;
  for (const candidate of pool.length > 0 ? pool : [flat]) {
    const tokens = contentTokens(candidate);
    let score = 0;
    for (const t of tokens) if (claimTokens.has(t)) score++;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  const out = header && best && best !== header ? `${header} ${best}` : best || flat.slice(0, max);
  return unescapeMd(snippet(out, max));
}

export type ResearchQA = { question: string; answerA?: string; answerB?: string };

export function buildResearchCard(
  item: RawResearchItem,
  index: number,
  questions?: Record<string, ResearchQA>
): Contradiction | null {
  if (!item || item.label !== "inconsistent") return null;
  const passage = (item.passages ?? [])[0];
  if (!item.claim_text || !passage?.content) return null;
  const claim = item.claim_text;
  const quoteB = pickResearchQuote(passage.content, claim);
  const entry = questions?.[String(item.claim_id ?? "")];
  const question = (typeof entry?.question === "string" ? entry.question : "").trim();
  const answerA =
    entry?.answerA && answerAppears(entry.answerA, claim) ? entry.answerA.trim() : "";
  const answerB =
    entry?.answerB && answerAppears(entry.answerB, quoteB) ? entry.answerB.trim() : "";
  return {
    id: `wclc:${String(item.claim_id ?? index)}`,
    claim,
    claimQuote: claim,
    claimSection: String(item.source?.section ?? ""),
    quoteA: claim,
    quoteB,
    titleA: String(item.source?.title ?? ""),
    titleB: String(passage.title ?? ""),
    sectionUrlA: String(item.source?.url ?? ""),
    sectionUrlB: String(passage.url ?? ""),
    revisionUrlA: "",
    revisionUrlB: "",
    revidA: 0,
    revidB: 0,
    explanation: snippet(item.label_reasoning || claim, 400),
    ...(question ? { question } : {}),
    ...(answerA ? { answerA } : {}),
    ...(answerB ? { answerB } : {}),
    inconsistencyType: String(item.inconsistency_type ?? "Other"),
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

async function readResearchQuestions(): Promise<Record<string, ResearchQA>> {
  try {
    const parsed = JSON.parse(
      await readFile(join(publishedDir(), "research-questions.json"), "utf8")
    ) as { questions?: Record<string, ResearchQA> };
    return parsed.questions ?? {};
  } catch {
    return {};
  }
}

/** Stanford-labeled contradictions as feed cards (never live-verified). */
export async function getResearch(): Promise<Contradiction[]> {
  "use cache";
  const out: Contradiction[] = [];
  const [items, questions] = await Promise.all([readBenchmarkItems(), readResearchQuestions()]);
  for (const [i, item] of items.entries()) {
    const card = buildResearchCard(item, i, questions);
    if (card) out.push(card);
  }
  return out;
}

/** Benchmark cards for one article title: the ready-made check cache. */
export async function findSeedCards(title: string): Promise<Contradiction[]> {
  "use cache";
  const want = normalizeTitle(title);
  const out: Contradiction[] = [];
  const [items, questions] = await Promise.all([readBenchmarkItems(), readResearchQuestions()]);
  for (const [i, item] of items.entries()) {
    if (!item || normalizeTitle(String(item.source?.title ?? "")) !== want) continue;
    const card = buildResearchCard(item, i, questions);
    if (card) out.push(card);
  }
  return out;
}

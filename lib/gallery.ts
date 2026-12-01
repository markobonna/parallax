import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { readShares } from "./published";
import type { Contradiction } from "./types";

export type GalleryCard = {
  contradiction: Contradiction;
  resultId: string;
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
      scoped.push({ card: { contradiction, resultId: r.id }, scope: r.scope });
    }
  }
  return {
    featured: [...scoped]
      .sort((a, b) => b.card.contradiction.confidence - a.card.contradiction.confidence)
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

export type GalleryResearchCard = {
  claimId: string;
  claimText: string;
  type: string;
  reasoning: string;
  sourceTitle: string;
  sourceUrl: string;
  passageTitle: string;
  passageUrl: string;
  passageSnippet: string;
};

type RawResearchItem = {
  claim_id?: string;
  claim_text?: string;
  label?: string;
  inconsistency_type?: string;
  label_reasoning?: string;
  source?: { title?: string; url?: string };
  passages?: { title?: string; url?: string; content?: string }[];
};

function snippet(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? flat.slice(0, max).trimEnd() + "…" : flat;
}

/** Stanford-labeled contradictions for the Research tab. Display-trimmed. */
export async function getResearch(): Promise<GalleryResearchCard[]> {
  "use cache";
  let file: { items?: RawResearchItem[] };
  try {
    file = JSON.parse(
      await readFile(join(process.cwd(), "data/benchmark/wikicollide-all.json"), "utf8")
    ) as { items?: RawResearchItem[] };
  } catch {
    return [];
  }
  const out: GalleryResearchCard[] = [];
  for (const item of file.items ?? []) {
    if (!item || item.label !== "inconsistent") continue;
    const passage = (item.passages ?? [])[0];
    if (!item.claim_text || !passage?.content) continue;
    out.push({
      claimId: String(item.claim_id ?? `${out.length}`),
      claimText: item.claim_text,
      type: String(item.inconsistency_type ?? "Other"),
      reasoning: snippet(item.label_reasoning ?? "", 400),
      sourceTitle: String(item.source?.title ?? ""),
      sourceUrl: String(item.source?.url ?? ""),
      passageTitle: String(passage.title ?? ""),
      passageUrl: String(passage.url ?? ""),
      passageSnippet: snippet(passage.content, 300),
    });
  }
  return out;
}

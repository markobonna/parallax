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

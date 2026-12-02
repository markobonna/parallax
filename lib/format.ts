import type { Contradiction } from "./types";

/** "2026-11-28T…" → "Nov 28, 2026". Shared by every card header. */
export function formatCheckedDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** A contradiction is a card only when it passed the gate in lib/card.ts. */
export function isCard(c: Contradiction): boolean {
  return c.shareable === true && !!c.question && !!c.answerA && !!c.answerB;
}

/** A check's cards: shareable only, most confident first. */
export function topCards(contradictions: Contradiction[], n = Number.MAX_SAFE_INTEGER): Contradiction[] {
  return contradictions
    .filter(isCard)
    .sort((a, b) => Number(!!b.fromHint) - Number(!!a.fromHint) || (b.confidence ?? 0) - (a.confidence ?? 0))
    .slice(0, n);
}

/** Every card has its own page: /c/<result id>/<card id>, or /c/stanford/<claim id>. */
export function cardHref(group: string, c: Contradiction): string {
  return `/c/${group}/${c.id.replace(/^wclc:/, "")}`;
}

/** The Wikipedia snapshot Stanford's benchmark was built from (frozen 1 November 2024). */
export const RESEARCH_CHECKED_LABEL = "Nov 2024";
export const RESEARCH_GROUP = "stanford";

/** An article's page on Parallax mirrors Wikipedia: /wiki/Henry_Ford. */
export function wikiPath(title: string): string {
  return `/wiki/${encodeURIComponent(title.replace(/ /g, "_")).replace(/%2F/g, "/")}`;
}

/**
 * The live site. Share links always point here, even when the page was opened
 * on localhost: Threads, Facebook, WhatsApp and X can't reach a computer's
 * localhost, so a localhost link shares with no preview (or nothing at all).
 */
export const PUBLIC_SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://parallax-six-sable.vercel.app").replace(/\/+$/, "");

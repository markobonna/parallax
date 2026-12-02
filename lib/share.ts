import { cardHref, formatCheckedDate, isCard, RESEARCH_CHECKED_LABEL, RESEARCH_GROUP } from "./format";
import { getResearch, type SharedCard } from "./gallery";
import { getResult, readExploreIndex } from "./pipeline";
import type { Store } from "./store";

/** One card for its own page: /c/<result id>/<card id> or /c/stanford/<claim id>. */
export async function getSharedCard(
  group: string,
  cardId: string,
  store?: Store
): Promise<SharedCard | null> {
  if (group === RESEARCH_GROUP) {
    const c = (await getResearch()).find((x) => x.id === `wclc:${cardId}`);
    return c && isCard(c)
      ? { contradiction: c, href: cardHref(RESEARCH_GROUP, c), checkedLabel: RESEARCH_CHECKED_LABEL }
      : null;
  }
  const result = await getResult(group, store);
  const c = result?.contradictions.find((x) => x.id === cardId);
  return result && c && isCard(c)
    ? { contradiction: c, href: cardHref(result.id, c), checkedLabel: formatCheckedDate(result.createdAt) }
    : null;
}

/**
 * Every card for the Explore page: cards from saved checks (newest first),
 * then Stanford benchmark cards.
 */
export async function getExploreCards(store?: Store): Promise<SharedCard[]> {
  const entries = await readExploreIndex(store);
  const results = await Promise.all(entries.slice(0, 200).map((e) => getResult(e.id, store)));
  const live = results.flatMap((r) =>
    r
      ? r.contradictions.filter(isCard).map((c) => ({
          contradiction: c,
          href: cardHref(r.id, c),
          checkedLabel: formatCheckedDate(r.createdAt),
        }))
      : []
  );
  const research = (await getResearch()).filter(isCard).map((c) => ({
    contradiction: c,
    href: cardHref(RESEARCH_GROUP, c),
    checkedLabel: RESEARCH_CHECKED_LABEL,
  }));
  return [...live, ...research];
}

/**
 * The home page's latest cards: the newest checks first, one card per
 * article so no single article fills the row, then Stanford's if needed.
 */
export async function getLatestCards(limit: number, store?: Store): Promise<SharedCard[]> {
  const entries = await readExploreIndex(store);
  const out: SharedCard[] = [];
  for (const e of entries.slice(0, limit * 3)) {
    if (out.length >= limit) break;
    const r = await getResult(e.id, store);
    const top = r?.contradictions.filter(isCard).sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))[0];
    if (r && top) out.push({ contradiction: top, href: cardHref(r.id, top), checkedLabel: formatCheckedDate(r.createdAt) });
  }
  if (out.length < limit) {
    const research = (await getResearch()).filter(isCard).slice(0, limit - out.length);
    for (const c of research) {
      out.push({ contradiction: c, href: cardHref(RESEARCH_GROUP, c), checkedLabel: RESEARCH_CHECKED_LABEL });
    }
  }
  return out;
}

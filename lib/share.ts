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

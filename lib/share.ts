import { cardHref, formatCheckedDate, isCard, RESEARCH_CHECKED_LABEL, RESEARCH_GROUP } from "./format";
import { getResearch, type SharedCard } from "./gallery";
import { getResult } from "./pipeline";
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

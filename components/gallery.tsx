import { topicOf } from "@/lib/topics";
import type { SharedCard } from "@/lib/gallery";

import { ContradictionCard } from "./result-view";

/** Up to three real cards under the input, so the page is never empty. */
export function ExampleCards({ cards }: { cards: SharedCard[] }) {
  if (cards.length === 0) return null;
  return (
    <section className="px-5 py-16 sm:px-10">
      <p className="font-mono text-xs tracking-[0.2em] text-ember-soft sm:text-sm">FOUND ON WIKIPEDIA</p>
      <div className="mt-6 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {cards.map((s) => (
          <ContradictionCard
            key={s.href}
            contradiction={s.contradiction}
            topic={topicOf(s.contradiction.titleA, s.contradiction.claim)}
            checkedLabel={s.checkedLabel}
            stack
            sharePath={s.href}
          />
        ))}
      </div>
    </section>
  );
}

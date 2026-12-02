import Link from "next/link";

import { topicOf } from "@/lib/topics";
import type { SharedCard } from "@/lib/gallery";

import { ContradictionCard } from "./result-view";

/** The newest real cards under the input, newest first, so the page shows it changing. */
export function ExampleCards({ cards }: { cards: SharedCard[] }) {
  if (cards.length === 0) return null;
  return (
    <section className="px-5 py-16 sm:px-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs tracking-[0.2em] text-ember-soft sm:text-sm">FRESH FROM THE CHECKER</p>
          <h2 className="mt-2 font-serif text-4xl leading-none sm:text-5xl">Latest contradictions found</h2>
        </div>
        <Link href="/explore" className="text-sm text-cyan hover:text-ink">
          See all →
        </Link>
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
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

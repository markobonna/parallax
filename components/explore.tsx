"use client";

import { useState } from "react";

import type { SharedCard } from "@/lib/gallery";
import { topicOf } from "@/lib/topics";

import { ContradictionCard } from "./result-view";

/** Every card, searchable by article, question or answer. */
export function ExploreGrid({ cards }: { cards: SharedCard[] }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = q
    ? cards.filter(({ contradiction: c }) =>
        [c.titleA, c.titleB, c.question, c.answerA, c.answerB].join(" ").toLowerCase().includes(q)
      )
    : cards;
  return (
    <>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search articles, questions, answers"
        aria-label="Search contradictions"
        className="mt-8 h-14 w-full rounded-2xl border border-edge bg-panel px-5 text-lg outline-none focus:border-cyan"
      />
      <p className="mt-3 text-sm text-ink-faint">
        {shown.length} contradiction{shown.length === 1 ? "" : "s"}
      </p>
      <div className="mt-6 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((s) => (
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
    </>
  );
}

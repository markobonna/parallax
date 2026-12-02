"use client";

import { useState } from "react";

import type { SharedCard } from "@/lib/gallery";
import { topicOf, type Topic } from "@/lib/topics";

import { ContradictionCard } from "./result-view";

const PAGE = 15;
const TOPICS: Topic[] = ["history", "people", "culture", "science", "geography", "sports"];
const label = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Every card: filter by category, search, and page through 15 at a time. */
export function ExploreGrid({ cards }: { cards: SharedCard[] }) {
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState<Topic | "all">("all");
  const [shown, setShown] = useState(PAGE);

  const withTopic = cards.map((s) => ({ s, topic: topicOf(s.contradiction.titleA, s.contradiction.claim) }));
  const q = query.trim().toLowerCase();
  const matches = withTopic.filter(
    ({ s: { contradiction: c }, topic: t }) =>
      (topic === "all" || t === topic) &&
      (!q || [c.titleA, c.titleB, c.question, c.answerA, c.answerB].join(" ").toLowerCase().includes(q))
  );
  const visible = matches.slice(0, shown);
  const count = (t: Topic | "all") => (t === "all" ? withTopic.length : withTopic.filter((x) => x.topic === t).length);
  const chip = (active: boolean) =>
    `rounded-full border px-3.5 py-1.5 text-sm transition ${active ? "border-cyan bg-cyan/15 text-cyan" : "border-edge hover:border-ink"}`;

  return (
    <>
      <input
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setShown(PAGE);
        }}
        placeholder="Search articles, questions, answers"
        aria-label="Search contradictions"
        className="mt-8 h-14 w-full rounded-2xl border border-edge bg-panel px-5 text-lg outline-none focus:border-cyan"
      />
      <div role="group" aria-label="Filter by category" className="mt-4 flex flex-wrap gap-2">
        {(["all", ...TOPICS] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={topic === t}
            onClick={() => {
              setTopic(t);
              setShown(PAGE);
            }}
            className={chip(topic === t)}
          >
            {t === "all" ? "All" : label(t)} <span className="text-ink-faint">{count(t)}</span>
          </button>
        ))}
      </div>
      <p className="mt-4 text-sm text-ink-faint">
        {matches.length === 0
          ? "No contradictions match."
          : `Showing ${visible.length} of ${matches.length} contradiction${matches.length === 1 ? "" : "s"}`}
      </p>
      <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {visible.map(({ s, topic: t }) => (
          <ContradictionCard
            key={s.href}
            contradiction={s.contradiction}
            topic={t}
            checkedLabel={s.checkedLabel}
            stack
            sharePath={s.href}
          />
        ))}
      </div>
      {(matches.length > shown || shown > PAGE) && (
        <div className="mt-10 flex justify-center gap-3">
          {matches.length > shown && (
            <button
              type="button"
              onClick={() => setShown((n) => n + PAGE)}
              className="rounded-full bg-ink px-6 py-3 font-bold text-paper hover:bg-cyan"
            >
              Show {Math.min(PAGE, matches.length - shown)} more
            </button>
          )}
          {shown > PAGE && (
            <button
              type="button"
              onClick={() => {
                setShown(PAGE);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="rounded-full border-2 border-ink px-6 py-3 font-bold hover:border-cyan hover:text-cyan"
            >
              Back to the first {PAGE}
            </button>
          )}
        </div>
      )}
    </>
  );
}

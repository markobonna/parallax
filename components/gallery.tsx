"use client";

import Link from "next/link";
import { useState } from "react";

import type { GalleryCard } from "@/lib/gallery";
import { topicOf, type Topic } from "@/lib/topics";
import type { Contradiction } from "@/lib/types";

import { ContradictionCard, formatCheckedDate } from "./result-view";

type TabId = "all" | Topic;

const TABS: { id: TabId; label: string }[] = [
  { id: "all", label: "All" },
  { id: "history", label: "History" },
  { id: "science", label: "Science" },
  { id: "geography", label: "Geography" },
  { id: "people", label: "People" },
  { id: "culture", label: "Culture" },
  { id: "sports", label: "Sports" },
];

type FeedRow =
  | { kind: "live"; card: GalleryCard; topic: Topic }
  | { kind: "research"; card: Contradiction; topic: Topic };

// The benchmark labels shipped with the paper (arXiv:2509.23233, Sep 2025),
// so every research card carries that date instead of a live check date.
const RESEARCH_CHECKED_LABEL = "Sep 2025";

function rowContradiction(row: FeedRow): Contradiction {
  return row.kind === "live" ? row.card.contradiction : row.card;
}

function rowText(row: FeedRow): string {
  const c = rowContradiction(row);
  return `${c.claim} ${c.quoteA} ${c.quoteB} ${c.titleA} ${c.titleB}`;
}

function EmptyFeed() {
  return (
    <div className="mt-10 flex flex-col items-center gap-4 rounded-3xl border border-dashed border-edge px-6 py-14 text-center">
      <p className="font-serif text-4xl">No splits here yet.</p>
      <p className="max-w-md text-lg text-ink-soft">
        This feed fills itself as people check articles. Run one and your finding shows up here.
      </p>
      <Link href="#check" className="rounded-full bg-ember px-5 py-3 font-bold text-paper hover:bg-ember-soft">
        Check an article
      </Link>
    </div>
  );
}

export function Gallery({
  live,
  research,
  limit,
  moreHref,
}: {
  live: GalleryCard[];
  research: Contradiction[];
  limit?: number;
  moreHref?: string;
}) {
  const [tab, setTab] = useState<TabId>("all");
  const [query, setQuery] = useState("");
  const allRows: FeedRow[] = [
    ...live.map(
      (card): FeedRow => ({
        kind: "live",
        card,
        topic: topicOf(card.contradiction.titleA, card.contradiction.claim),
      })
    ),
    ...research.map(
      (card): FeedRow => ({
        kind: "research",
        card,
        topic: topicOf(card.titleA, card.claim),
      })
    ),
  ];
  // Only cards that passed the share gate are cards, here and on Explore.
  const rows = allRows.filter((r) => rowContradiction(r).shareable === true);
  const countFor = (id: TabId) =>
    id === "all" ? rows.length : rows.filter((r) => r.topic === id).length;
  const q = query.trim().toLowerCase();
  const visible = rows.filter(
    (r) =>
      (tab === "all" || r.topic === tab) &&
      (!q || rowText(r).toLowerCase().includes(q))
  );
  // The cap is for the default browse view only; a search or a topic tab
  // shows every match.
  const shown =
    limit !== undefined && tab === "all" && !q ? visible.slice(0, limit) : visible;
  const hidden = visible.length - shown.length;

  return (
    <section id="feed" className="scroll-mt-6 px-5 py-20 sm:px-10">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="font-mono text-xs tracking-[0.2em] text-ember-soft sm:text-sm">FRESH SPLITS</p>
          <h2 className="mt-3 font-serif text-5xl leading-none sm:text-6xl">
            Wikipedia can&apos;t make up its mind.
          </h2>
          <p className="mt-4 text-ink-faint">
            Contradictions found live, plus Stanford&apos;s hand-labeled benchmark. Every
            card quoted and linked.
          </p>
        </div>
        <div role="group" aria-label="Browse by topic" className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-full border px-4 py-2.5 text-sm ${
                tab === t.id ? "border-ink bg-ink font-bold text-paper" : "border-edge hover:border-ink"
              }`}
            >
              {t.label} <span className="opacity-60">({countFor(t.id)})</span>
            </button>
          ))}
        </div>
      </div>

      {rows.length > 0 && (
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${rows.length} contradictions…`}
            aria-label="Search contradictions"
            className="w-full max-w-md rounded-full border border-edge bg-transparent px-5 py-2.5 outline-none placeholder:text-ink-faint focus:border-cyan"
          />
          <span className="font-mono text-xs text-ink-faint">
            {visible.length} shown
          </span>
        </div>
      )}
      {visible.length === 0 ? (
        q ? null : (
          <EmptyFeed />
        )
      ) : (
        <>
          <div className="mt-10 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {shown.map((row) =>
              row.kind === "live" ? (
                <div key={`live:${row.card.resultId}:${row.card.contradiction.id}`}>
                  <ContradictionCard
                    contradiction={row.card.contradiction}
                    topic={row.topic}
                    checkedLabel={formatCheckedDate(row.card.checkedAt)}
                    stack
                    sharePath={`/r/${row.card.resultId}`}
                  />
                <p className="mt-2 pl-2 text-sm">
                  <Link href={`/r/${row.card.resultId}`} className="text-ink-faint underline hover:text-cyan">
                    See the full check →
                  </Link>
                </p>
              </div>
            ) : (
              <div key={`research:${row.card.id}`}>
                <ContradictionCard
                  contradiction={row.card}
                  topic={row.topic}
                  checkedLabel={RESEARCH_CHECKED_LABEL}
                  stack
                  sharePath={`/explore#card-${row.card.id}`}
                />
              </div>
            )
          )}
          </div>
          {moreHref && hidden > 0 && (
            <div className="mt-10 flex justify-center">
              <Link
                href={moreHref}
                className="rounded-full bg-ink px-6 py-3 font-bold text-paper hover:bg-cyan"
              >
                View {hidden} more contradictions →
              </Link>
            </div>
          )}
        </>
      )}
    </section>
  );
}

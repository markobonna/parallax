"use client";

import Link from "next/link";
import { useState } from "react";

import type { GalleryCard, GalleryResearchCard } from "@/lib/gallery";

import { ContradictionCard } from "./result-view";

type TabId = "featured" | "links" | "editions" | "research";

const TABS: { id: TabId; label: string }[] = [
  { id: "featured", label: "Featured" },
  { id: "links", label: "Linked articles" },
  { id: "editions", label: "Cross-language editions" },
  { id: "research", label: "Research" },
];

function ResearchCard({ card }: { card: GalleryResearchCard }) {
  const checkHref = `/?url=${encodeURIComponent(card.sourceUrl)}#check`;
  return (
    <article className="rounded-3xl border border-edge bg-panel p-6 sm:p-8">
      <div className="flex flex-wrap items-center gap-3">
        <span className="rounded-full border border-cyan/60 px-3 py-1 font-mono text-xs uppercase tracking-widest text-cyan">
          {card.type}
        </span>
        <span className="font-mono text-xs uppercase tracking-widest text-ink-faint">
          Stanford labeled
        </span>
      </div>
      <p className="mt-4 font-serif text-2xl leading-snug sm:text-3xl">{card.claimText}</p>
      <blockquote className="mt-4 border-l-2 border-ember pl-4 text-lg leading-relaxed text-ink-soft">
        “{card.passageSnippet}”
      </blockquote>
      {card.reasoning && <p className="mt-3 text-ink-soft">{card.reasoning}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <a
          href={card.sourceUrl}
          target="_blank"
          rel="noreferrer"
          className="underline hover:text-cyan"
        >
          {card.sourceTitle}
        </a>
        <a
          href={card.passageUrl}
          target="_blank"
          rel="noreferrer"
          className="text-ink-faint underline hover:text-cyan"
        >
          {card.passageTitle}
        </a>
        <Link href={checkHref} className="ml-auto font-bold text-ember-soft hover:text-ember">
          Check this article →
        </Link>
      </div>
      <p className="mt-3 font-mono text-[11px] uppercase tracking-widest text-ink-faint">
        WIKICOLLIDE benchmark · not a live finding
      </p>
    </article>
  );
}

export function Gallery({
  featured,
  links,
  editions,
  research,
}: {
  featured: GalleryCard[];
  links: GalleryCard[];
  editions: GalleryCard[];
  research: GalleryResearchCard[];
}) {
  const [tab, setTab] = useState<TabId>("featured");
  const [query, setQuery] = useState("");
  const live = tab === "featured" ? featured : tab === "links" ? links : editions;
  const q = query.trim().toLowerCase();
  const filtered = !q
    ? research
    : research.filter((c) =>
        `${c.claimText} ${c.sourceTitle} ${c.passageTitle} ${c.type}`
          .toLowerCase()
          .includes(q)
      );

  return (
    <section id="feed" className="scroll-mt-6 px-5 py-20 sm:px-10">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="font-mono text-xs tracking-[0.2em] text-ember-soft sm:text-sm">FRESH SPLITS</p>
          <h2 className="mt-3 font-serif text-5xl leading-none sm:text-6xl">
            Wikipedia can&apos;t make up its mind.
          </h2>
          <p className="mt-4 text-ink-faint">
            Live tabs show real checks people ran — nothing written by hand. Research shows
            Stanford&apos;s hand-labeled benchmark.
          </p>
        </div>
        <div role="group" aria-label="Browse findings" className="flex flex-wrap gap-2">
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
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === "research" ? (
        <>
          {research.length > 0 && (
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${research.length} labeled contradictions…`}
                aria-label="Search Stanford contradictions"
                className="w-full max-w-md rounded-full border border-edge bg-transparent px-5 py-2.5 outline-none placeholder:text-ink-faint focus:border-cyan"
              />
              <span className="font-mono text-xs text-ink-faint">
                {filtered.length} of {research.length}
              </span>
            </div>
          )}
          {filtered.length > 0 && (
            <div className="mt-10 grid gap-6">
              {filtered.map((card) => (
                <ResearchCard key={card.claimId} card={card} />
              ))}
            </div>
          )}
        </>
      ) : live.length === 0 ? (
        <div className="mt-10 flex flex-col items-center gap-4 rounded-3xl border border-dashed border-edge px-6 py-14 text-center">
          <p className="font-serif text-4xl">No splits here yet.</p>
          <p className="max-w-md text-lg text-ink-soft">
            This feed fills itself as people check articles. Run one and your finding shows up here.
          </p>
          <Link href="#check" className="rounded-full bg-ember px-5 py-3 font-bold text-paper hover:bg-ember-soft">
            Check an article
          </Link>
        </div>
      ) : (
        <div className="mt-10 grid gap-6">
          {live.map(({ contradiction, resultId }) => (
            <div key={`${resultId}:${contradiction.id}`}>
              <ContradictionCard contradiction={contradiction} />
              <p className="mt-2 pl-2 text-sm">
                <Link href={`/r/${resultId}`} className="text-ink-faint underline hover:text-cyan">
                  See the full check →
                </Link>
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";

import type { GalleryCard } from "@/lib/gallery";

import { ContradictionCard } from "./result-view";

type TabId = "featured" | "links" | "editions";

const TABS: { id: TabId; label: string }[] = [
  { id: "featured", label: "Featured" },
  { id: "links", label: "Linked articles" },
  { id: "editions", label: "Cross-language editions" },
];

export function Gallery({
  featured,
  links,
  editions,
}: {
  featured: GalleryCard[];
  links: GalleryCard[];
  editions: GalleryCard[];
}) {
  const [tab, setTab] = useState<TabId>("featured");
  const cards = tab === "featured" ? featured : tab === "links" ? links : editions;

  return (
    <section id="feed" className="scroll-mt-6 px-5 py-20 sm:px-10">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="font-mono text-xs tracking-[0.2em] text-ember-soft sm:text-sm">FRESH SPLITS</p>
          <h2 className="mt-3 font-serif text-5xl leading-none sm:text-6xl">
            Wikipedia can&apos;t make up its mind.
          </h2>
          <p className="mt-4 text-ink-faint">
            Every card here comes from a real check that someone ran. Nothing is written by hand.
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

      {cards.length === 0 ? (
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
          {cards.map(({ contradiction, resultId }) => (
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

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
  const selected = "border-ember bg-ember text-white";
  const idle = "border-ink/25 bg-white/40";

  return (
    <section className="px-5 py-14 sm:px-10">
      <p className="text-sm font-semibold uppercase tracking-widest text-ember">
        Fresh from real checks
      </p>
      <h2 className="mt-4 font-serif text-4xl leading-[1.02] tracking-[-0.02em] sm:text-5xl">
        See what it catches.
      </h2>
      <p className="mt-4 max-w-2xl text-lg text-ink-soft">
        Every card below came from a live Ember check. Run your own above.
      </p>
      <div role="group" aria-label="Browse findings" className="mt-6 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`border px-4 py-2 text-sm font-medium ${tab === t.id ? selected : idle}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {cards.length > 0 && (
        <div className="mt-6 grid gap-5">
          {cards.map(({ contradiction, resultId }) => (
            <div key={`${resultId}:${contradiction.id}`}>
              <ContradictionCard contradiction={contradiction} />
              <p className="mt-2 text-sm">
                <Link
                  href={`/r/${resultId}`}
                  className="text-ink-soft underline hover:text-ink"
                >
                  Full result →
                </Link>
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

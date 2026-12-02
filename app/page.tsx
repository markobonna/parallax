import Link from "next/link";
import { Suspense } from "react";

import { Checker } from "@/components/checker";
import { connection } from "next/server";

import { ExampleCards } from "@/components/gallery";
import { resolveStore } from "@/lib/services";
import { getLatestCards } from "@/lib/share";

function PageSketch({ tone, highlightRow }: { tone: "red" | "cyan"; highlightRow: number }) {
  const red = tone === "red";
  const widths = ["100%", "92%", "86%", "96%", "80%", "90%"];
  return (
    <div
      className={`absolute flex h-80 w-[76%] flex-col gap-3 rounded-[20px] border-2 bg-panel p-6 shadow-[0_30px_80px_rgb(0_0_0/0.5)] ${
        red ? "left-0 top-5 -rotate-[4deg] border-ember/75" : "right-0 top-24 rotate-[3deg] border-cyan/75"
      }`}
    >
      <div className="h-[18px] w-1/2 rounded bg-edge" />
      {widths.map((w, i) =>
        i === highlightRow ? (
          <div
            key={i}
            className={`h-4 rounded ${red ? "bg-ember/55 shadow-[0_0_18px_rgb(255_77_61/0.45)]" : "bg-cyan/55 shadow-[0_0_18px_rgb(61_224_245/0.45)]"}`}
            style={{ width: "70%" }}
          />
        ) : (
          <div key={i} className="h-2.5 rounded bg-[#26262e]" style={{ width: w }} />
        )
      )}
      <p className={`mt-auto font-mono text-[11px] tracking-wider ${red ? "text-ember-soft" : "text-right text-cyan-soft"}`}>
        {red ? "ARTICLE A" : "ARTICLE B"}
      </p>
    </div>
  );
}

const STATS = [
  { value: "79,900,000", label: "facts in English Wikipedia contradict another Wikipedia fact", color: "text-ember-soft" },
  { value: "1 in 30", label: "facts you read on Wikipedia is contradicted somewhere else on it", color: "text-ink" },
  {
    value: "7.3%",
    label: "of “true” answers in FEVEROUS, an AI fact-checking benchmark, are contradicted elsewhere in Wikipedia",
    color: "text-cyan",
  },
];

/** The six newest contradictions people found, read fresh on every visit. */
async function LatestCards() {
  await connection();
  const { store } = resolveStore();
  return <ExampleCards cards={await getLatestCards(6, store)} />;
}

export default async function Home() {
  return (
    <>
      <section className="px-5 pb-12 pt-8 sm:px-10 sm:pt-14">
        <div className="flex flex-wrap items-center gap-12">
          <div className="min-w-0 flex-[1_1_560px]">
            <p className="font-mono text-xs tracking-[0.2em] text-cyan sm:text-sm">WIKIPEDIA VS. WIKIPEDIA</p>
            <h1 className="mt-5 font-serif text-[clamp(3.4rem,8vw,6.25rem)] leading-[0.95] tracking-[-0.02em]">
              Wikipedia disagrees with <em className="anaglyph">itself.</em>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-relaxed text-ink-soft sm:text-xl">
              Paste any article. Get the facts other Wikipedia pages get wrong, in seconds.
            </p>
          </div>
          <div aria-hidden="true" className="relative hidden h-[440px] min-w-[300px] flex-[0_1_420px] md:block">
            <PageSketch tone="red" highlightRow={2} />
            <PageSketch tone="cyan" highlightRow={3} />
            <div className="absolute left-1/2 top-[46%] flex size-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-ink font-serif text-5xl text-paper shadow-[0_0_0_10px_rgb(242_237_228/0.08)]">
              ≠
            </div>
            <p className="absolute inset-x-0 bottom-0 text-center font-serif text-2xl text-ink-soft">
              Two pages. One fact. Two answers.
            </p>
          </div>
        </div>
      </section>

      <Suspense fallback={<div aria-hidden="true" className="min-h-[300px] px-5 sm:px-10" />}>
        <Checker />
      </Suspense>

      <Suspense fallback={<div aria-hidden="true" className="min-h-[400px]" />}>
        <LatestCards />
      </Suspense>

      <section className="border-y border-line bg-paper/85 px-5 py-10 sm:px-10">
        <dl className="grid gap-8 sm:grid-cols-3">
          {STATS.map((s) => (
            <div key={s.value}>
              <dt className="sr-only">{s.label}</dt>
              <dd className={`font-mono text-4xl font-semibold sm:text-[2.6rem] ${s.color}`}>{s.value}</dd>
              <dd className="mt-2 leading-relaxed text-ink-soft">{s.label}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 font-mono text-xs text-ink-faint">
          Source:{" "}
          <a href="https://arxiv.org/abs/2509.23233" target="_blank" rel="noreferrer" className="underline hover:text-ink">
            Stanford OVAL, CLAIRE, EMNLP 2025
          </a>
        </p>
      </section>

      <section className="px-5 pb-20 sm:px-10">
        <Link
          href="/accuracy"
          className="flex flex-wrap items-center justify-between gap-6 rounded-[28px] bg-ink px-8 py-10 text-paper sm:px-12"
        >
          <div className="min-w-0 flex-[1_1_480px]">
            <p className="font-mono text-sm tracking-[0.2em] text-[#b8332a]">FRONTIER RESEARCH</p>
            <p className="mt-3 font-serif text-4xl leading-[1.02] sm:text-5xl">
              Stanford proved it in a lab. Parallax runs it live, on any article.
            </p>
          </div>
          <span className="rounded-full border-2 border-paper px-5 py-3 font-bold">See the research →</span>
        </Link>
      </section>
    </>
  );
}

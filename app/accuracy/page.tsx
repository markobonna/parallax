import { connection } from "next/server";

import { formatUsd } from "@/lib/cost";
import { getResearchStats } from "@/lib/gallery";
import { readAccuracy } from "@/lib/published";
import { resolveStore } from "@/lib/services";
import { readAutoStats } from "@/lib/stats";

// Fully dynamic under cacheComponents: render on demand, never prerender.
export const instant = false;

const STANFORD_AUROC = 75.1;

function percent(value: number): string {
  return `${Math.round(value * 1000) / 10}%`;
}

/** Position on the frontier line, which runs from 50% (coin flip) to 100% (perfect). */
function linePos(aurocPct: number): string {
  const clamped = Math.min(100, Math.max(50, aurocPct));
  return `${((clamped - 50) / 50) * 100}%`;
}

// 10 lit out of 300 = 3.3%, spread so the grid reads as scattered.
const LIT = new Set([17, 44, 73, 98, 131, 166, 190, 223, 251, 286]);

export default async function FrontierResearchPage() {
  await connection();
  const { store } = resolveStore();
  const [report, auto, research] = await Promise.all([
    readAccuracy(),
    readAutoStats(store),
    getResearchStats(),
  ]);
  const ours = report ? report.auroc * 100 : null;
  const flagged = auto.contradictions + auto.pairsDropped;
  const funnel = [
    { label: "Fact pairs compared", value: auto.pairsChecked, color: "bg-ink" },
    { label: "Flagged by Ember", value: flagged, color: "bg-amber" },
    { label: "Both quotes found word for word", value: auto.contradictions, color: "bg-cyan" },
  ];

  return (
    <div className="px-5 sm:px-10">
      <section className="pb-6 pt-10">
        <p className="font-mono text-xs tracking-[0.2em] text-cyan sm:text-sm">FRONTIER RESEARCH</p>
        <h1 className="mt-5 max-w-5xl font-serif text-[clamp(3rem,7.5vw,5.75rem)] leading-[0.96] tracking-[-0.01em]">
          Stanford proved it in a lab. <em className="anaglyph">We put it in your browser.</em>
        </h1>
        <p className="mt-7 max-w-3xl text-lg leading-relaxed text-ink-soft sm:text-xl">
          In 2025, Stanford&apos;s CLAIRE study found that about 1 in 30 Wikipedia facts is contradicted by
          another. On their WikiCollide benchmark, the best fully automated system scored 75.1%. That&apos;s
          the line to beat. Parallax runs the same idea live, on any article, with the smallest Muse model.{" "}
          <a href="https://arxiv.org/abs/2509.23233" target="_blank" rel="noreferrer" className="underline hover:text-cyan">
            Read the paper
          </a>
          .
        </p>
      </section>

      <section className="py-8">
        <div className="rounded-[28px] border border-line bg-paper-deep p-6 sm:p-10">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="font-serif text-4xl">The frontier line</h2>
            <span className="font-mono text-xs tracking-wider text-ink-faint">AUROC · HIGHER IS BETTER</span>
          </div>
          <div className="relative mt-10 h-56">
            <div className="absolute inset-x-0 top-28 h-1.5 rounded-full bg-edge" />
            <div className="absolute left-0 top-28 h-1.5 rounded-full bg-ink" style={{ width: linePos(STANFORD_AUROC) }} />
            <p className="absolute left-0 top-32 font-mono text-xs text-ink-faint">
              50%
              <br />
              coin flip
            </p>
            <p className="absolute right-0 top-32 text-right font-mono text-xs text-ink-faint">
              100%
              <br />
              perfect
            </p>
            <div className="absolute bottom-8 top-6 w-0.5 bg-ink" style={{ left: linePos(STANFORD_AUROC) }} />
            <p
              className="absolute top-0 -translate-x-1/2 font-mono text-3xl font-semibold"
              style={{ left: linePos(STANFORD_AUROC) }}
            >
              75.1%
            </p>
            <p
              className="absolute top-36 -translate-x-1/2 text-center text-sm text-ink-soft"
              style={{ left: linePos(STANFORD_AUROC) }}
            >
              Best automated system
              <br />
              Stanford, 2025
            </p>
            {ours !== null ? (
              <>
                <div className="absolute bottom-8 top-14 w-0.5 bg-ember" style={{ left: linePos(ours) }} />
                <p
                  className="absolute top-12 -translate-x-1/2 rounded-xl border-2 border-ember bg-panel px-3 py-2 text-center"
                  style={{ left: linePos(ours) }}
                >
                  <span className="block font-mono text-[11px] tracking-wider text-ember-soft">PARALLAX</span>
                  <span className="font-mono text-2xl font-semibold text-ember-soft">{ours.toFixed(1)}%</span>
                </p>
              </>
            ) : (
              <p className="absolute left-0 top-12 rounded-xl border-2 border-dashed border-ember bg-panel px-3 py-2">
                <span className="block font-mono text-[11px] tracking-wider text-ember-soft">PARALLAX</span>
                <span className="font-mono text-lg text-ember-soft">Benchmark run pending</span>
              </p>
            )}
          </div>
          {report && (
            <p className="mt-4 text-sm text-ink-faint">
              Parallax score from {report.mode} run · {report.model} · {report.generatedAt.slice(0, 10)}. Precision{" "}
              {percent(report.precision)} · recall {percent(report.recall)} · F1 {percent(report.f1)}.
            </p>
          )}
        </div>
      </section>

      <section className="flex flex-wrap gap-6 py-6">
        <div className="min-w-0 flex-[1_1_520px] rounded-[28px] border border-line bg-paper-deep p-6 sm:p-9">
          <h2 className="font-serif text-4xl leading-tight">1 in 30 facts is contradicted.</h2>
          <p className="mt-2 text-ink-soft">Each dot is a Wikipedia fact. The red ones clash with another article.</p>
          <div aria-hidden="true" className="mt-6 grid grid-cols-[repeat(30,minmax(0,1fr))] gap-1.5">
            {Array.from({ length: 300 }, (_, i) => (
              <span
                key={i}
                className={`aspect-square rounded-full ${LIT.has(i) ? "bg-ember shadow-[0_0_10px_rgb(255_77_61/0.7)]" : "bg-[#2e2e37]"}`}
              />
            ))}
          </div>
          <p className="mt-5 font-mono text-xs text-ink-faint">3.3% of English Wikipedia ≈ 79.9 million facts (99% interval 37.6–121.9M)</p>
        </div>
        <dl className="flex min-w-0 flex-[1_1_360px] flex-col gap-4">
          <div className="rounded-3xl border border-line bg-panel p-6">
            <dd className="font-mono text-4xl font-semibold text-cyan">+64.7%</dd>
            <dt className="mt-2 leading-relaxed text-ink-soft">more contradictions found by Wikipedia editors using Stanford&apos;s tool, in the same time</dt>
          </div>
          <div className="rounded-3xl border border-line bg-panel p-6">
            <dd className="font-mono text-4xl font-semibold">87.5%</dd>
            <dt className="mt-2 leading-relaxed text-ink-soft">of those editors felt more confident using it</dt>
          </div>
          <div className="rounded-3xl border border-line bg-panel p-6">
            <dd className="font-mono text-4xl font-semibold text-ember-soft">7.3% · 4.0%</dd>
            <dt className="mt-2 leading-relaxed text-ink-soft">
              of answers in two AI benchmarks (FEVEROUS, AmbigQA) are contradicted elsewhere in Wikipedia. AI learns from this.
            </dt>
          </div>
        </dl>
      </section>

      {research.built > 0 && (
        <section className="py-8">
          <h2 className="font-serif text-4xl leading-tight">Stanford&apos;s contradictions, re-found live</h2>
          <p className="mt-3 max-w-3xl text-lg text-ink-soft">
            Stanford&apos;s researchers labeled {research.labeled} contradictions. We ran each one through the same
            Muse Ember judge a live check uses, with no access to the researchers&apos; notes, and kept only what
            Ember could quote word for word.
          </p>
          <dl className="mt-6 grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-line bg-panel p-5">
              <dt className="text-sm text-ink-faint">Checked so far</dt>
              <dd className="mt-1 font-mono text-4xl">
                {research.built}
                <span className="text-xl text-ink-faint"> / {research.labeled}</span>
              </dd>
            </div>
            <div className="rounded-2xl border border-line bg-panel p-5">
              <dt className="text-sm text-ink-faint">Confirmed with exact quotes</dt>
              <dd className="mt-1 font-mono text-4xl text-cyan">
                {Math.round((research.confirmed / research.built) * 100)}%
              </dd>
            </div>
            <div className="rounded-2xl border border-line bg-panel p-5">
              <dt className="text-sm text-ink-faint">Became shareable cards</dt>
              <dd className="mt-1 font-mono text-4xl text-ember-soft">{research.shareable}</dd>
            </div>
          </dl>
        </section>
      )}

      <section className="py-12">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-serif text-5xl">How strict we are</h2>
          <span className="rounded border border-edge px-2 py-1 font-mono text-xs tracking-wider text-ink-faint">
            LIVE · ALL CHECKS SO FAR
          </span>
        </div>
        <p className="mt-3 max-w-2xl text-lg text-ink-soft">
          Every possible contradiction has to survive the gates below. Most don&apos;t, and that&apos;s the point.
        </p>
        {auto.pairsChecked === 0 ? (
          <p className="mt-8 rounded-3xl border border-dashed border-edge p-8 text-lg text-ink-soft">
            No live checks yet. These numbers fill in automatically as people run checks.
          </p>
        ) : (
          <>
            <div className="mt-8 flex flex-col gap-3">
              {funnel.map((f) => (
                <div key={f.label} className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  <p className="w-64 shrink-0">{f.label}</p>
                  <div className="relative h-12 min-w-0 flex-[1_1_400px] overflow-hidden rounded-xl bg-panel">
                    <div
                      className={`absolute inset-y-0 left-0 rounded-xl ${f.color}`}
                      style={{ width: `${Math.max(2, (f.value / auto.pairsChecked) * 100)}%` }}
                    />
                    <span className="absolute inset-y-0 left-4 flex items-center font-mono text-lg font-semibold text-ink mix-blend-difference">
                      {f.value.toLocaleString("en-US")}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            <dl className="mt-8 grid gap-4 sm:grid-cols-4">
              <div className="rounded-2xl bg-ink p-5 text-paper">
                <dt className="text-sm font-bold uppercase tracking-wider">Avg cost per check</dt>
                <dd className="mt-1 font-mono text-3xl font-semibold">
                  {auto.checks > 0 ? formatUsd(auto.spendUsd / auto.checks) : "—"}
                </dd>
              </div>
              <div className="rounded-2xl border border-line bg-panel p-5">
                <dt className="text-sm text-ink-faint">Checks run</dt>
                <dd className="mt-1 font-mono text-3xl">{auto.checks}</dd>
              </div>
              <div className="rounded-2xl border border-line bg-panel p-5">
                <dt className="text-sm text-ink-faint">Claims checked</dt>
                <dd className="mt-1 font-mono text-3xl">{auto.claims}</dd>
              </div>
              <div className="rounded-2xl border border-line bg-panel p-5">
                <dt className="text-sm text-ink-faint">Total spent</dt>
                <dd className="mt-1 font-mono text-3xl">{formatUsd(auto.spendUsd)}</dd>
              </div>
            </dl>
          </>
        )}
      </section>

      {report && report.misses.length > 0 && (
        <section className="pb-12">
          <h2 className="font-serif text-4xl">What it missed</h2>
          <p className="mt-2 text-ink-soft">
            From the benchmark run: tp {report.tp} · fp {report.fp} · tn {report.tn} · fn {report.fn}.
          </p>
          <ul className="mt-6 grid gap-3">
            {report.misses.map((miss) => (
              <li key={miss.claimId} className="rounded-2xl border border-line bg-panel p-5">
                <p className="font-medium">{miss.claimText}</p>
                <p className="mt-1 text-sm text-ink-faint">
                  {miss.note}
                  {miss.note.length >= 280 ? "…" : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

import { connection } from "next/server";

import { formatUsd } from "@/lib/cost";
import { readAccuracy } from "@/lib/published";
import { resolveStore } from "@/lib/services";
import { readAutoStats } from "@/lib/stats";

// Fully dynamic under cacheComponents: render on demand, never prerender.
export const instant = false;

function percent(value: number): string {
  return `${Math.round(value * 1000) / 10}%`;
}

function rate(num: number, den: number): string {
  return den === 0 ? "—" : percent(num / den);
}

export default async function AccuracyPage() {
  await connection();
  const { store } = resolveStore();
  const [report, auto] = await Promise.all([readAccuracy(), readAutoStats(store)]);
  return (
    <section className="px-5 py-12 sm:px-10">
      <p className="text-sm font-semibold uppercase tracking-widest text-ember">
        Accuracy
      </p>
      <h1 className="mt-2 font-serif text-5xl">What we can quote.</h1>
      <p className="mt-4 max-w-2xl text-ink-soft">
        Every finding needs both quotes verbatim in the fetched pages, or it
        is dropped and counted. Below: what Stanford measured, then what
        Parallax achieves.
      </p>

      <h2 className="mt-12 font-serif text-3xl">1. What Stanford measured</h2>
      <p className="mt-3 max-w-2xl text-ink-soft">
        CLAIRE (EMNLP 2025) introduced corpus-level inconsistency detection:
        an agentic system pairing LLM reasoning with retrieval, plus
        WIKICOLLIDE — the first benchmark of real Wikipedia inconsistencies.{" "}
        <a
          href="https://arxiv.org/abs/2509.23233"
          target="_blank"
          rel="noreferrer"
          className="underline"
        >
          Read the paper (arXiv 2509.23233).
        </a>
      </p>
      <dl className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="border border-line bg-white/40 p-4">
          <dt className="text-sm text-ink-soft">English Wikipedia facts that contradict another fact</dt>
          <dd className="mt-1 font-serif text-3xl">3.3%</dd>
        </div>
        <div className="border border-line bg-white/40 p-4">
          <dt className="text-sm text-ink-soft">Estimated facts, 99% interval 37.6–121.9M</dt>
          <dd className="mt-1 font-serif text-3xl">79.9M</dd>
        </div>
        <div className="border border-line bg-white/40 p-4">
          <dt className="text-sm text-ink-soft">Best automated AUROC — substantial headroom</dt>
          <dd className="mt-1 font-serif text-3xl">75.1%</dd>
        </div>
        <div className="border border-line bg-white/40 p-4">
          <dt className="text-sm text-ink-soft">Of FEVEROUS / AmbigQA examples carry the contradictions</dt>
          <dd className="mt-1 font-serif text-3xl">7.3% · 4.0%</dd>
        </div>
        <div className="border border-line bg-white/40 p-4">
          <dt className="text-sm text-ink-soft">Editors more confident with CLAIRE</dt>
          <dd className="mt-1 font-serif text-3xl">87.5%</dd>
        </div>
        <div className="border border-line bg-white/40 p-4">
          <dt className="text-sm text-ink-soft">More inconsistencies found, same time</dt>
          <dd className="mt-1 font-serif text-3xl">+64.7%</dd>
        </div>
      </dl>

      <h2 className="mt-12 font-serif text-3xl">2. What Parallax achieves</h2>
      <p className="mt-3 max-w-2xl text-ink-soft">
        Same standard, our system. Live checks feed these numbers
        automatically; the benchmark slice reruns the fixed 100-item set.
      </p>
      <h3 className="mt-8 font-serif text-2xl">Live auto-eval</h3>
      <dl className="mt-4 grid gap-4 sm:grid-cols-4">
        <div className="border border-line bg-white/40 p-4">
          <dt className="text-sm text-ink-soft">Checks run</dt>
          <dd className="mt-1 font-serif text-3xl">{auto.checks}</dd>
        </div>
        <div className="border border-line bg-white/40 p-4">
          <dt className="text-sm text-ink-soft">Claims checked</dt>
          <dd className="mt-1 font-serif text-3xl">{auto.claims}</dd>
        </div>
        <div className="border border-line bg-white/40 p-4">
          <dt className="text-sm text-ink-soft">Pairs judged</dt>
          <dd className="mt-1 font-serif text-3xl">{auto.pairsChecked}</dd>
        </div>
        <div className="border border-line bg-white/40 p-4">
          <dt className="text-sm text-ink-soft">Contradictions kept</dt>
          <dd className="mt-1 font-serif text-3xl">{auto.contradictions}</dd>
        </div>
        <div className="border border-line bg-white/40 p-4">
          <dt className="text-sm text-ink-soft">Dropped, not verbatim</dt>
          <dd className="mt-1 font-serif text-3xl">{auto.pairsDropped}</dd>
        </div>
        <div className="border border-line bg-white/40 p-4">
          <dt className="text-sm text-ink-soft">Avg confidence</dt>
          <dd className="mt-1 font-serif text-3xl">{percent(auto.avgConfidence)}</dd>
        </div>
        <div className="border border-line bg-white/40 p-4">
          <dt className="text-sm text-ink-soft">Live spend</dt>
          <dd className="mt-1 font-serif text-3xl">{formatUsd(auto.spendUsd)}</dd>
        </div>
      </dl>
      <p className="mt-4 text-sm text-ink-soft">
        Keep rate {rate(auto.contradictions, auto.pairsChecked)} of judged
        pairs · drop rate{" "}
        {rate(auto.pairsDropped, auto.pairsDropped + auto.contradictions)} of
        contradicting pairs failed verbatim verification.
      </p>

      <h3 className="mt-8 font-serif text-2xl">Benchmark slice</h3>
      {!report ? (
        <p className="mt-3 text-sm text-ink-soft">
          No published eval yet. Run <code>pnpm run eval</code> or{" "}
          <code>pnpm run eval -- --dry-run</code> to generate one.
        </p>
      ) : (
        <div className="mt-4">
          <p className="text-sm text-ink-soft">
            {report.mode} · {report.model} · threshold {report.threshold} ·{" "}
            {report.generatedAt}
          </p>
          <dl className="mt-4 grid gap-4 sm:grid-cols-4">
            <div className="border border-line bg-white/40 p-4">
              <dt className="text-sm text-ink-soft">Precision</dt>
              <dd className="mt-1 font-medium">{percent(report.precision)}</dd>
            </div>
            <div className="border border-line bg-white/40 p-4">
              <dt className="text-sm text-ink-soft">Recall</dt>
              <dd className="mt-1 font-medium">{percent(report.recall)}</dd>
            </div>
            <div className="border border-line bg-white/40 p-4">
              <dt className="text-sm text-ink-soft">F1</dt>
              <dd className="mt-1 font-medium">{percent(report.f1)}</dd>
            </div>
            <div className="border border-line bg-white/40 p-4">
              <dt className="text-sm text-ink-soft">AUROC</dt>
              <dd className="mt-1 font-medium">{report.auroc.toFixed(2)}</dd>
            </div>
          </dl>
          <p className="mt-4 text-sm text-ink-soft">
            tp {report.tp} · fp {report.fp} · tn {report.tn} · fn {report.fn}
          </p>
          {report.misses.length > 0 && (
            <div className="mt-8">
              <h4 className="font-serif text-xl">Misses</h4>
              <ul className="mt-4 grid gap-4">
                {report.misses.map((miss) => (
                  <li
                    key={miss.claimId}
                    className="border border-line bg-white/40 p-4"
                  >
                    <p className="font-medium">{miss.claimText}</p>
                    <p className="mt-1 text-sm text-ink-soft">
                      {miss.note}
                      {miss.note.length >= 280 ? "…" : ""}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

import { connection } from "next/server";

import { readAccuracy } from "@/lib/published";

// Fully dynamic under cacheComponents: render on demand, never prerender.
export const instant = false;

function percent(value: number): string {
  return `${Math.round(value * 1000) / 10}%`;
}

export default async function AccuracyPage() {
  await connection();
  const report = await readAccuracy();
  return (
    <section className="px-5 py-12 sm:px-10">
      <p className="text-sm font-semibold uppercase tracking-widest text-ember">
        Accuracy
      </p>
      <h1 className="mt-2 font-serif text-5xl">What we can quote.</h1>
      <p className="mt-4 max-w-2xl text-ink-soft">
        Every finding needs both quotes verbatim in the fetched pages, or it
        is dropped and counted. The published eval below reruns a fixed set of
        pairs and reports how the pipeline did.
      </p>
      {!report ? (
        <p className="mt-8 border border-line bg-white/40 p-5">
          No published eval yet. Run <code>pnpm run eval</code> or{" "}
          <code>pnpm run eval -- --dry-run</code> to generate one.
        </p>
      ) : (
        <div className="mt-8">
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
              <h2 className="font-serif text-2xl">Misses</h2>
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

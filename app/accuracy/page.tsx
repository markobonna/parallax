import { connection } from "next/server";

import { readAccuracy } from "@/lib/published";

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
          No published eval yet. The first eval run will appear here.
        </p>
      ) : (
        <div className="mt-8">
          <dl className="grid gap-4 sm:grid-cols-4">
            <div className="border border-line bg-white/40 p-4">
              <dt className="text-sm text-ink-soft">Dataset</dt>
              <dd className="mt-1 font-medium">{report.dataset}</dd>
            </div>
            <div className="border border-line bg-white/40 p-4">
              <dt className="text-sm text-ink-soft">Pairs</dt>
              <dd className="mt-1 font-medium">{report.pairs}</dd>
            </div>
            <div className="border border-line bg-white/40 p-4">
              <dt className="text-sm text-ink-soft">Precision</dt>
              <dd className="mt-1 font-medium">{report.precision}</dd>
            </div>
            <div className="border border-line bg-white/40 p-4">
              <dt className="text-sm text-ink-soft">Recall</dt>
              <dd className="mt-1 font-medium">{report.recall}</dd>
            </div>
          </dl>
          {report.notes.length > 0 && (
            <ul className="mt-6 list-disc pl-5 text-ink-soft">
              {report.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
          <p className="mt-6 text-sm text-ink-soft">
            Updated {report.updatedAt}.
          </p>
        </div>
      )}
    </section>
  );
}

import Link from "next/link";
import { connection } from "next/server";

import { ContradictionCard } from "@/components/result-view";
import { formatUsd } from "@/lib/cost";
import { readLeaderboard } from "@/lib/published";
import { topicOf } from "@/lib/topics";

// Fully dynamic under cacheComponents: render on demand, never prerender.
export const instant = false;

export default async function LeaderboardPage() {
  await connection();
  const board = await readLeaderboard();
  if (!board) {
    return (
      <section className="px-5 py-12 sm:px-10">
        <p className="text-sm font-semibold uppercase tracking-widest text-ember">
          Leaderboard
        </p>
        <h1 className="mt-2 font-serif text-5xl">Most contradicted.</h1>
        <p className="mt-8 rounded-2xl border border-line bg-panel p-5">
          No published runs yet. Run <code>pnpm run scan</code> or{" "}
          <code>pnpm run scan -- --dry-run</code> to generate one.
        </p>
      </section>
    );
  }
  const withCards = board.entries.filter((e) => e.contradictionCount > 0);
  const quiet = board.entries.filter((e) => e.contradictionCount === 0);
  const checkedLabel = new Date(board.generatedAt).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return (
    <section className="px-5 py-12 sm:px-10">
      <p className="text-sm font-semibold uppercase tracking-widest text-ember">
        Leaderboard
      </p>
      <h1 className="mt-2 font-serif text-5xl">Most contradicted.</h1>
      <p className="mt-4 max-w-2xl text-ink-soft">
        {board.day} · {board.articlesScanned} of {board.articlesRequested}{" "}
        articles · {board.contradictions} contradictions ·{" "}
        {formatUsd(board.costUsd)} {board.simulated ? "simulated" : "live"} ·
        estimated {formatUsd(board.estimateUsd)}
        {board.stopped ? ` · stopped: ${board.stopped}` : ""}
      </p>
      {board.entries.length === 0 ? (
        <p className="mt-8 rounded-2xl border border-line bg-panel p-5">
          Row detail is unavailable in this snapshot. Run{" "}
          <code>pnpm run scan</code> to regenerate it with rows.
        </p>
      ) : (
        <>
          <div className="mt-8 grid gap-5">
            {withCards.map((row) => (
              <div key={`${row.lang}:${row.title}`}>
                <p className="mb-3 flex flex-wrap items-baseline gap-x-3">
                  <a
                    href={row.url}
                    target="_blank"
                    rel="noreferrer"
                    className="font-serif text-2xl underline decoration-ember decoration-2 underline-offset-4"
                  >
                    {row.title}
                  </a>
                  {row.resultId && (
                    <Link
                      href={`/r/${row.resultId}`}
                      className="text-sm text-ink-soft underline"
                    >
                      full result
                    </Link>
                  )}
                </p>
                <div className="grid gap-5">
                  {row.top.slice(0, 2).map((c) => (
                    <ContradictionCard
                      key={c.id}
                      contradiction={c}
                      topic={topicOf(c.titleA, c.claim)}
                      checkedLabel={checkedLabel}
                      sharePath={row.resultId ? `/r/${row.resultId}` : undefined}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
          {quiet.length > 0 && (
            <div className="mt-10">
              <h2 className="font-serif text-2xl">Also scanned, nothing kept</h2>
              <ul className="mt-4">
                {quiet.map((row) => (
                  <li
                    key={`${row.lang}:${row.title}`}
                    className="border-b border-line py-2 text-ink-soft"
                  >
                    <a
                      href={row.url}
                      target="_blank"
                      rel="noreferrer"
                      className="underline"
                    >
                      {row.title}
                    </a>
                    {row.error ? ` · ${row.error}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}

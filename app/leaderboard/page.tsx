import { connection } from "next/server";

import { readLeaderboard } from "@/lib/published";

export default async function LeaderboardPage() {
  await connection();
  const board = await readLeaderboard();
  return (
    <section className="px-5 py-12 sm:px-10">
      <p className="text-sm font-semibold uppercase tracking-widest text-ember">
        Leaderboard
      </p>
      <h1 className="mt-2 font-serif text-5xl">Most contradicted.</h1>
      <p className="mt-4 max-w-2xl text-ink-soft">
        Articles ranked by verified contradictions found across their linked
        pages and editions.
      </p>
      {!board || board.entries.length === 0 ? (
        <p className="mt-8 border border-line bg-white/40 p-5">
          No published runs yet. The first scan will appear here.
        </p>
      ) : (
        <div className="mt-8">
          <ol>
            {board.entries.map((entry) => (
              <li
                key={`${entry.lang}:${entry.title}`}
                className="flex items-baseline justify-between gap-4 border-b border-line py-3"
              >
                <a
                  href={entry.url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium underline decoration-ember decoration-2 underline-offset-4"
                >
                  {entry.title}
                </a>
                <span className="shrink-0 text-sm text-ink-soft">
                  {entry.contradictions} contradiction
                  {entry.contradictions === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-6 text-sm text-ink-soft">
            Updated {board.updatedAt}.
          </p>
        </div>
      )}
    </section>
  );
}

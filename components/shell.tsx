import Link from "next/link";
import type { ReactNode } from "react";

export function Shell({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="px-5 py-5 sm:px-10">
        <nav className="mx-auto flex w-full max-w-6xl items-baseline gap-6">
          <Link href="/" className="font-serif text-xl">
            WikiCollide <span className="text-ember">Live</span>
          </Link>
          <span className="flex-1" />
          <Link href="/accuracy" className="text-sm text-ink-soft hover:text-ink">
            Accuracy
          </Link>
          <Link href="/leaderboard" className="text-sm text-ink-soft hover:text-ink">
            Leaderboard
          </Link>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1">{children}</main>
      <footer className="px-5 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-6xl border-t border-line pt-5 text-sm text-ink-soft">
          <p>
            Runs on Muse Ember (muse-ember-1.0) — pairwise checks at minimal
            effort, extraction at low.
          </p>
          <p className="mt-2">
            Research: CLAIRE (EMNLP 2025),{" "}
            <a
              href="https://arxiv.org/abs/2509.23233"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              arXiv 2509.23233
            </a>
            . Method: Stanford OVAL (CC BY 4.0). Text:{" "}
            <a
              href="https://www.wikipedia.org"
              target="_blank"
              rel="noreferrer"
              className="underline"
            >
              Wikipedia
            </a>{" "}
            (CC BY-SA 4.0).
          </p>
        </div>
      </footer>
    </>
  );
}

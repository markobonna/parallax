import Link from "next/link";
import type { ReactNode } from "react";

export function Shell({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="px-5 py-5 sm:px-10">
        <nav className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-7 gap-y-3">
          <Link href="/" className="anaglyph-sm font-serif text-3xl">
            Parallax
          </Link>
          <span className="flex-1" />
          <Link href="/explore" className="text-sm text-ink-soft hover:text-cyan">
            Explore
          </Link>
          <Link href="/accuracy" className="text-sm text-ink-soft hover:text-cyan">
            Frontier Research
          </Link>
          <Link href="/leaderboard" className="text-sm text-ink-soft hover:text-cyan">
            Leaderboard
          </Link>
          <Link
            href="/#check"
            className="rounded-full bg-ember px-4 py-2.5 text-sm font-bold text-paper hover:bg-ember-soft"
          >
            Check an article
          </Link>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1">{children}</main>
      <footer className="px-5 py-10 sm:px-10">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap gap-x-7 gap-y-2 border-t border-line pt-6 text-sm text-ink-faint">
          <span>Runs on Muse Ember (muse-ember-1.0)</span>
          <span>
            Research:{" "}
            <a
              href="https://arxiv.org/abs/2509.23233"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-ink"
            >
              CLAIRE, EMNLP 2025
            </a>
          </span>
          <span>Method: Stanford OVAL (CC BY 4.0)</span>
          <span>
            Text:{" "}
            <a
              href="https://www.wikipedia.org"
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-ink"
            >
              Wikipedia
            </a>{" "}
            (CC BY-SA 4.0)
          </span>
        </div>
      </footer>
    </>
  );
}

"use client";

import { useState } from "react";

import { Confetti } from "./confetti";

import { cardHref, formatCheckedDate, topCards } from "@/lib/format";
import { languageBadge, languageLabel } from "@/lib/langs";
import { topicOf, type Topic } from "@/lib/topics";
import type { CheckResult, Contradiction } from "@/lib/types";

export { formatCheckedDate };

function Side({
  tone,
  title,
  big,
  lang,
  sectionUrl,
}: {
  tone: "red" | "cyan";
  title: string;
  big: string;
  lang?: string;
  sectionUrl: string;
}) {
  const red = tone === "red";
  return (
    <a
      href={sectionUrl}
      target="_blank"
      rel="noreferrer"
      className={`flex min-w-0 flex-col rounded-2xl p-5 transition hover:brightness-125 ${red ? "bg-ember/10" : "bg-cyan/10"}`}
    >
      <span
        className={`flex items-center gap-2 font-mono text-xs uppercase tracking-wider ${red ? "text-ember-soft" : "text-cyan-soft"}`}
      >
        <span className="truncate">{title}</span>
        {lang && lang !== "en" && (
          <span title={languageLabel(lang)} className="shrink-0 rounded border border-current px-1.5 py-0.5">
            {languageBadge(lang)}
          </span>
        )}
        <span className="ml-auto shrink-0">↗</span>
      </span>
      <span className={`mt-2 font-serif text-5xl leading-none ${red ? "text-ember-soft" : "text-cyan"}`}>{big}</span>
    </a>
  );
}

/** Shares the card's own page. Its preview image is the card itself. */
function ShareButton({ card, path }: { card: Contradiction; path: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const share = async () => {
    const url = `${window.location.origin}${path}`;
    const text = `${card.question} ${card.answerA} vs ${card.answerB}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: card.question, text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url}`);
      setState("copied");
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2000);
  };
  return (
    <button type="button" onClick={share} className="font-bold text-cyan hover:text-ink">
      {state === "copied" ? "Link copied" : state === "failed" ? "Share failed" : "Share ↗"}
    </button>
  );
}

export function ContradictionCard({
  contradiction: c,
  topic,
  checkedLabel,
  stack = false,
  sharePath,
}: {
  contradiction: Contradiction;
  topic: Topic;
  checkedLabel: string;
  stack?: boolean;
  sharePath?: string;
}) {
  // A card is category, date, short question, two answers, share. A
  // contradiction that never became a short question gets no card.
  if (!c.shareable || !c.question || !c.answerA || !c.answerB) return null;
  const bigA = c.answerA;
  const bigB = c.answerB;
  return (
    <article id={`card-${c.id}`} className="flex scroll-mt-6 flex-col gap-5 rounded-3xl border border-line bg-panel p-5 sm:p-7">
      <header className="flex items-baseline justify-between gap-4 font-mono text-xs uppercase tracking-wider">
        <span className="text-amber">
          {topic.charAt(0).toUpperCase() + topic.slice(1)}
          {c.fromHint && <span className="ml-3 rounded-full bg-cyan/15 px-2 py-0.5 text-cyan">You suspected this</span>}
        </span>
        <span className="shrink-0 text-ink-faint">{checkedLabel}</span>
      </header>
      <p className="font-serif text-2xl leading-snug sm:text-3xl">{c.question}</p>
      <div className={stack ? "grid gap-3" : "grid gap-3 md:grid-cols-2"}>
        <Side tone="red" title={c.titleA} big={bigA} lang={c.langA} sectionUrl={c.sectionUrlA} />
        <Side tone="cyan" title={c.titleB} big={bigB} lang={c.langB} sectionUrl={c.sectionUrlB} />
      </div>
      {sharePath && (
        <footer className="text-sm">
          <ShareButton card={c} path={sharePath} />
        </footer>
      )}
    </article>
  );
}

export function ResultView({ result, onCheckAgain }: { result: CheckResult; onCheckAgain?: () => void }) {
  const againHref = `/?url=${encodeURIComponent(result.article.url)}&fresh=1#check`;
  const button = "inline-block rounded-full px-6 py-3 font-bold";
  const cards = topCards(result.contradictions);
  const checked = formatCheckedDate(result.createdAt);
  return (
    <div>
      <h2 className="font-serif text-5xl leading-none sm:text-6xl">
        {cards.length === 0 ? (
          <>
            {result.article.title} <span className="text-ink-faint">holds up.</span>
          </>
        ) : (
          <>
            <span className="text-ink-faint">Wikipedia disagrees with itself about</span>{" "}
            <a href={result.article.url} target="_blank" rel="noreferrer" className="anaglyph hover:underline">
              {result.article.title}
            </a>
          </>
        )}
      </h2>
      {result.hint && (
        <p className="mt-4 text-lg text-ink-soft">
          {result.hint.cards > 0
            ? <>Your hunch was right: Wikipedia contradicts itself about “{result.hint.text}”.</>
            : result.hint.pairs > 0
              ? <>Wikipedia agrees with itself about “{result.hint.text}”.</>
              : <>We couldn&apos;t find “{result.hint.text}” in this article and the pages it links to.</>}
        </p>
      )}
      {cards.length === 0 && (
        <>
          <Confetti />
          <p className="mt-5 font-serif text-3xl text-cyan sm:text-4xl">
            Yay! No contradictions found in this Wikipedia article.
          </p>
          <p className="mt-3 text-ink-soft">
            We checked {result.claims.length} of its facts against {result.linkedFetched} other Wikipedia pages.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href={result.article.url} target="_blank" rel="noreferrer" className={`${button} bg-ink text-paper hover:bg-cyan`}>
              Open on Wikipedia ↗
            </a>
            {onCheckAgain ? (
              <button type="button" onClick={onCheckAgain} className={`${button} border-2 border-ink hover:border-cyan hover:text-cyan`}>
                Check again for contradictions
              </button>
            ) : (
              <a href={againHref} className={`${button} border-2 border-ink hover:border-cyan hover:text-cyan`}>
                Check again for contradictions
              </a>
            )}
          </div>
          <p className="mt-6">
            <a href="/explore" className="text-cyan underline hover:text-ink">
              See contradictions found in other articles →
            </a>
          </p>
        </>
      )}
      {cards.length > 0 && (
        <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {cards.map((c) => (
            <ContradictionCard
              key={c.id}
              contradiction={c}
              topic={topicOf(c.titleA, c.claim)}
              checkedLabel={checked}
              stack
              sharePath={cardHref(result.id, c)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

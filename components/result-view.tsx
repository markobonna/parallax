"use client";

import { useState } from "react";

import { formatUsd } from "@/lib/cost";
import { languageBadge, languageLabel } from "@/lib/langs";
import type { CheckResult, Contradiction } from "@/lib/types";

function QuoteColumn({
  kicker,
  quote,
  lang,
  title,
  sectionUrl,
  revid,
  revisionUrl,
  translation,
}: {
  kicker: string;
  quote: string;
  lang?: string;
  title: string;
  sectionUrl: string;
  revid: number;
  revisionUrl: string;
  translation?: string;
}) {
  return (
    <div>
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest">
        <span>{kicker}</span>
        {lang && (
          <span
            title={languageLabel(lang)}
            className="border border-line bg-white/60 px-1.5 py-0.5"
          >
            {languageBadge(lang)}
          </span>
        )}
      </p>
      <blockquote dir="auto" className="mt-3 font-serif text-xl">
        “{quote}”
      </blockquote>
      {translation && lang && lang !== "en" && (
        <p className="mt-2 text-ink-soft">English: {translation}</p>
      )}
      <p className="mt-3 text-sm">
        <a
          href={sectionUrl}
          target="_blank"
          rel="noreferrer"
          className="underline decoration-ember decoration-2 underline-offset-4"
        >
          {title}
        </a>
        {revid > 0 && (
          <>
            {" · "}
            <a
              href={revisionUrl}
              target="_blank"
              rel="noreferrer"
              className="text-ink-soft underline"
            >
              revision
            </a>
          </>
        )}
      </p>
    </div>
  );
}

export function ContradictionCard({
  contradiction: c,
}: {
  contradiction: Contradiction;
}) {
  return (
    <article className="border border-line bg-white/40 p-5 sm:p-6">
      <header className="flex items-baseline justify-between gap-4">
        <span className="text-xs font-semibold uppercase tracking-widest text-ember">
          {c.inconsistencyType}
        </span>
        <span className="shrink-0 text-sm text-ink-soft">
          {Math.round(c.confidence * 100)} confidence
        </span>
      </header>
      <p className="mt-2 text-ink-soft">{c.explanation}</p>
      <div className="mt-5 grid gap-6 md:grid-cols-2">
        <QuoteColumn
          kicker="Claim"
          quote={c.quoteA}
          lang={c.langA}
          title={c.titleA}
          sectionUrl={c.sectionUrlA}
          revid={c.revidA}
          revisionUrl={c.revisionUrlA}
        />
        <QuoteColumn
          kicker="Conflicts with"
          quote={c.quoteB}
          lang={c.langB}
          title={c.titleB}
          sectionUrl={c.sectionUrlB}
          revid={c.revidB}
          revisionUrl={c.revisionUrlB}
          translation={c.quoteBTranslation}
        />
      </div>
      <footer className="mt-5 border-t border-line pt-3 text-sm text-ink-soft">
        {c.source === "ember" ? "Muse Ember" : "Mock check, not a model judgment"}
        {" · "}both quotes matched the fetched revision verbatim
      </footer>
    </article>
  );
}

export function ResultView({ result }: { result: CheckResult }) {
  const [copied, setCopied] = useState(false);
  const scopeWord =
    result.scope === "editions" ? "language editions" : "linked articles";
  const compared =
    result.scope === "editions"
      ? (result.languages?.length ?? 0)
      : result.linkedFetched;
  const n = result.contradictions.length;

  const share = async () => {
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/r/${result.id}`
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="font-serif text-3xl">
          {n === 0
            ? `No contradictions across ${result.claims.length} claims and ${compared} ${scopeWord}.`
            : `${n} contradiction${n === 1 ? "" : "s"} across ${result.claims.length} claims and ${compared} ${scopeWord}.`}
        </p>
        <button
          type="button"
          onClick={share}
          className="border border-ink/25 bg-white/40 px-4 py-2 text-sm font-medium hover:border-ink"
        >
          {copied ? "Copied" : "Share"}
        </button>
      </div>
      <p className="mt-2 text-sm text-ink-soft">
        {formatUsd(result.cost.usd)} {result.cost.simulated ? "simulated" : "live"}
        {" · "}
        {result.cost.calls} calls
        {" · "}
        {result.pairsChecked} pairs checked
        {result.cached ? " · served from cache" : ""}
      </p>
      <div className="mt-6 grid gap-5">
        {result.contradictions.map((c) => (
          <ContradictionCard key={c.id} contradiction={c} />
        ))}
      </div>
      {result.notes.length > 0 && (
        <ul className="mt-6 list-disc pl-5 text-sm text-ink-soft">
          {result.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

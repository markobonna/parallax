"use client";

import { useState } from "react";
import type { ReactNode } from "react";

import { formatUsd } from "@/lib/cost";
import { languageBadge, languageLabel } from "@/lib/langs";
import type { CheckResult, Contradiction } from "@/lib/types";

import { Neighborhood } from "./neighborhood";

const NUMBER_RE = /\d[\d,.]*\d|\d/g;

function normalize(token: string): string {
  return token.replace(/,/g, "").replace(/\.$/, "");
}

/** Numbers that appear in one quote but not the other. Pure string work, no model. */
function differingNumbers(a: string, b: string): { a: string[]; b: string[] } {
  const inA = (a.match(NUMBER_RE) ?? []).map(normalize);
  const inB = (b.match(NUMBER_RE) ?? []).map(normalize);
  const setA = new Set(inA);
  const setB = new Set(inB);
  return {
    a: [...new Set(inA.filter((t) => !setB.has(t)))],
    b: [...new Set(inB.filter((t) => !setA.has(t)))],
  };
}

function highlight(quote: string, differing: string[], tone: "red" | "cyan"): ReactNode[] {
  if (differing.length === 0) return [quote];
  const set = new Set(differing);
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of quote.matchAll(NUMBER_RE)) {
    const idx = m.index ?? 0;
    if (!set.has(normalize(m[0]))) continue;
    out.push(quote.slice(last, idx));
    out.push(
      <mark
        key={`${idx}-${m[0]}`}
        className={`rounded px-1 text-ink ${tone === "red" ? "bg-ember/30" : "bg-cyan/25"}`}
      >
        {m[0]}
      </mark>
    );
    last = idx + m[0].length;
  }
  out.push(quote.slice(last));
  return out;
}

function typeLabel(raw: string): string {
  return raw
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
}

function Side({
  tone,
  title,
  quote,
  marks,
  bigValue,
  lang,
  sectionUrl,
  revid,
  revisionUrl,
  translation,
}: {
  tone: "red" | "cyan";
  title: string;
  quote: string;
  marks: string[];
  bigValue?: string;
  lang?: string;
  sectionUrl: string;
  revid: number;
  revisionUrl: string;
  translation?: string;
}) {
  const red = tone === "red";
  return (
    <div className={`flex min-w-0 flex-col rounded-2xl p-5 ${red ? "bg-ember/10" : "bg-cyan/10"}`}>
      <p
        className={`flex items-center gap-2 font-mono text-xs uppercase tracking-wider ${red ? "text-ember-soft" : "text-cyan-soft"}`}
      >
        <span className="truncate">{title}</span>
        {lang && (
          <span title={languageLabel(lang)} className="shrink-0 rounded border border-current px-1.5 py-0.5">
            {languageBadge(lang)}
          </span>
        )}
      </p>
      {bigValue && (
        <p className={`mt-2 font-serif text-5xl leading-none ${red ? "text-ember-soft" : "text-cyan"}`}>
          {bigValue}
        </p>
      )}
      <blockquote dir="auto" className="mt-3 text-base leading-relaxed text-ink">
        “{highlight(quote, marks, tone)}”
      </blockquote>
      {translation && lang && lang !== "en" && (
        <p className="mt-2 text-sm text-ink-soft">English: {translation}</p>
      )}
      <p className="mt-auto pt-4 text-sm">
        <a
          href={sectionUrl}
          target="_blank"
          rel="noreferrer"
          className={red ? "text-ember-soft hover:text-ink" : "text-cyan-soft hover:text-ink"}
        >
          Open on Wikipedia ↗
        </a>
        {revid > 0 && (
          <>
            {" · "}
            <a href={revisionUrl} target="_blank" rel="noreferrer" className="text-ink-faint underline hover:text-ink">
              exact revision
            </a>
          </>
        )}
      </p>
    </div>
  );
}

export function ContradictionCard({ contradiction: c }: { contradiction: Contradiction }) {
  const diff = differingNumbers(c.quoteA, c.quoteB);
  const showBig = diff.a.length > 0 && diff.b.length > 0;
  return (
    <article className="flex flex-col gap-5 rounded-3xl border border-line bg-panel p-5 sm:p-7">
      <header className="flex items-baseline justify-between gap-4 font-mono text-xs uppercase tracking-wider">
        <span className="text-amber">{typeLabel(c.inconsistencyType)}</span>
        <span className="shrink-0 text-ink-faint">{Math.round(c.confidence * 100)}% confidence</span>
      </header>
      <p className="font-serif text-2xl leading-snug sm:text-3xl">{c.explanation}</p>
      <div className="grid gap-3 md:grid-cols-2">
        <Side
          tone="red"
          title={c.titleA}
          quote={c.quoteA}
          marks={diff.a}
          bigValue={showBig ? diff.a[0] : undefined}
          lang={c.langA}
          sectionUrl={c.sectionUrlA}
          revid={c.revidA}
          revisionUrl={c.revisionUrlA}
        />
        <Side
          tone="cyan"
          title={c.titleB}
          quote={c.quoteB}
          marks={diff.b}
          bigValue={showBig ? diff.b[0] : undefined}
          lang={c.langB}
          sectionUrl={c.sectionUrlB}
          revid={c.revidB}
          revisionUrl={c.revisionUrlB}
          translation={c.quoteBTranslation}
        />
      </div>
      <footer className="text-sm text-ink-faint">
        {c.source === "ember" ? "Muse Ember" : "Mock check, not a model judgment"}
        {" · "}both quotes matched the fetched revision word for word
      </footer>
    </article>
  );
}

function Tile({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-panel p-4">
      <p className="text-sm text-ink-faint">{label}</p>
      <p className={`mt-1 font-mono text-3xl ${accent ?? ""}`}>{value}</p>
    </div>
  );
}

export function ResultView({ result }: { result: CheckResult }) {
  const [copied, setCopied] = useState(false);
  const editions = result.scope === "editions";
  const scopeWord = editions ? "language editions" : "linked articles";
  const compared = editions ? (result.languages?.length ?? 0) : result.linkedFetched;
  const n = result.contradictions.length;
  const hits = result.contradictions.map((c) => (editions && c.langB ? `${c.langB} · ${c.titleB}` : c.titleB));
  const pages = new Set(hits).size;

  const share = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/r/${result.id}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs uppercase tracking-wider">
        <span className="text-moss">● Check complete</span>
        <span className="text-ink-faint">{editions ? "Cross-language editions" : "Linked articles"}</span>
        {result.cached && <span className="text-ink-faint">Served from cache</span>}
      </p>
      <h2 className="mt-4 font-serif text-5xl leading-none sm:text-7xl">
        {n === 0 ? (
          <>
            {result.article.title} <span className="text-ink-faint">holds up.</span>
          </>
        ) : (
          <>
            {result.article.title} <span className="text-ink-faint">contradicts</span>{" "}
            <em className="anaglyph">
              {pages} {pages === 1 ? "page" : "pages"}.
            </em>
          </>
        )}
      </h2>
      <p className="mt-4 text-ink-soft">
        <a href={result.article.url} target="_blank" rel="noreferrer" className="underline hover:text-ink">
          {result.article.url.replace(/^https?:\/\//, "")}
        </a>
        {` · ${result.claims.length} claims checked against ${compared} ${scopeWord}`}
        {n === 0 ? " · no contradictions survived the quote check" : ""}
      </p>

      <div className="mt-8 flex flex-wrap gap-6">
        <div className="min-w-0 flex-[1_1_480px] rounded-3xl border border-line bg-paper-deep p-5">
          <p className="font-mono text-xs uppercase tracking-wider text-ink-faint">The neighborhood</p>
          <Neighborhood center={result.article.title} total={compared} hits={hits} />
        </div>
        <div className="grid flex-[1_1_300px] content-start gap-3 sm:grid-cols-2">
          <Tile label={editions ? "Editions read" : "Pages read"} value={String(compared)} />
          <Tile label="Fact pairs compared" value={String(result.pairsChecked)} />
          <Tile label="Contradictions kept" value={String(n)} accent="text-ember-soft" />
          <Tile label="Thrown out, no exact quote" value={String(result.pairsDropped)} />
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-2xl bg-ink p-5 text-paper sm:col-span-2">
            <div>
              <p className="text-sm font-bold uppercase tracking-wider">
                Total cost {result.cost.simulated ? "(simulated)" : ""}
              </p>
              <p className="font-mono text-5xl font-semibold">{formatUsd(result.cost.usd)}</p>
            </div>
            <p className="text-right text-sm">
              {result.cost.calls} Muse Ember calls
            </p>
          </div>
          <button
            type="button"
            onClick={share}
            className="rounded-full bg-ink px-5 py-3 text-sm font-bold text-paper hover:bg-cyan sm:col-span-2"
          >
            {copied ? "Link copied" : "Share this result"}
          </button>
        </div>
      </div>

      {n > 0 && (
        <div className="mt-8 grid gap-5">
          {result.contradictions.map((c) => (
            <ContradictionCard key={c.id} contradiction={c} />
          ))}
        </div>
      )}
      {result.pairsDropped > 0 && (
        <p className="mt-6 rounded-2xl border border-dashed border-edge p-5 text-ink-soft">
          {result.pairsDropped} possible contradiction{result.pairsDropped === 1 ? " was" : "s were"} thrown
          out because a quote didn&apos;t appear word for word on the live page.
        </p>
      )}
      {result.notes.length > 0 && (
        <ul className="mt-6 list-disc pl-5 text-sm text-ink-faint">
          {result.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

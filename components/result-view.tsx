"use client";

import { useState } from "react";
import type { ReactNode } from "react";

import { formatUsd } from "@/lib/cost";
import { languageBadge, languageLabel } from "@/lib/langs";
import { topicOf, type Topic } from "@/lib/topics";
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

/** "2026-11-28T…" → "Nov 28, 2026". Shared by every card header. */
export function formatCheckedDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function Side({
  tone,
  title,
  quote,
  marks,
  big,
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
  big?: string;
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
      {big && (
        <p className={`mt-2 font-serif text-5xl leading-none ${red ? "text-ember-soft" : "text-cyan"}`}>
          {big}
        </p>
      )}
      {big ? (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-ink-soft hover:text-ink">Exact quote</summary>
          <blockquote dir="auto" className="mt-2 text-base leading-relaxed text-ink">
            “{highlight(quote, marks, tone)}”
          </blockquote>
          {translation && lang && lang !== "en" && (
            <p className="mt-2 text-sm text-ink-soft">English: {translation}</p>
          )}
        </details>
      ) : (
        <>
          <blockquote dir="auto" className="mt-3 text-base leading-relaxed text-ink">
            “{highlight(quote, marks, tone)}”
          </blockquote>
          {translation && lang && lang !== "en" && (
            <p className="mt-2 text-sm text-ink-soft">English: {translation}</p>
          )}
        </>
      )}
      <p className="mt-auto pt-4 text-sm">
        <a
          href={sectionUrl}
          target="_blank"
          rel="noreferrer"
          className={red ? "text-ember-soft hover:text-ink" : "text-cyan-soft hover:text-ink"}
        >
          Check this source ↗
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

type CardImageInput = {
  topic: string;
  headline: string;
  titleA: string;
  bigA: string;
  titleB: string;
  bigB: string;
  site: string;
};

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = word;
      if (lines.length >= maxLines) return lines;
    } else {
      line = next;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  return lines;
}

/** Render the card as a 1200x630 share photo. No dependencies, page fonts. */
async function renderCardImage(input: CardImageInput): Promise<Blob> {
  try {
    await Promise.race([
      document.fonts.ready,
      new Promise((resolve) => setTimeout(resolve, 1000)),
    ]);
  } catch {
    /* fall back to system fonts */
  }
  const W = 1200;
  const H = 630;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable.");
  const headline = input.headline.slice(0, 130);
  const aA = input.bigA.slice(0, 48) || "See exact quote";
  const aB = input.bigB.slice(0, 48) || "See exact quote";
  const tA = input.titleA.slice(0, 36).toUpperCase();
  const tB = input.titleB.slice(0, 36).toUpperCase();

  ctx.fillStyle = "#0c0c10";
  ctx.fillRect(0, 0, W, H);
  rr(ctx, 24, 24, W - 48, H - 48, 36);
  ctx.fillStyle = "#15151b";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textBaseline = "alphabetic";
  ctx.font = "600 26px 'JetBrains Mono', ui-monospace, monospace";
  ctx.fillStyle = "#f5b83d";
  ctx.fillText(input.topic.toUpperCase(), 72, 96);
  ctx.fillStyle = "#8c877f";
  ctx.textAlign = "right";
  ctx.fillText("PARALLAX", W - 72, 96);
  ctx.textAlign = "left";

  ctx.font = "52px 'Instrument Serif', Georgia, serif";
  ctx.fillStyle = "#f2ede4";
  const lines = wrapLines(ctx, headline, W - 144, 3);
  lines.forEach((line, i) => ctx.fillText(line, 72, 168 + i * 62));

  const boxY = 372;
  const boxH = 168;
  const boxW = (W - 144 - 24) / 2;
  const boxes = [
    { x: 72, tint: "rgba(255,77,61,0.12)", kick: "#ff6b5e", big: "#ff6b5e", title: tA, answer: aA },
    { x: 72 + boxW + 24, tint: "rgba(61,224,245,0.10)", kick: "#7eebf8", big: "#3de0f5", title: tB, answer: aB },
  ];
  for (const b of boxes) {
    rr(ctx, b.x, boxY, boxW, boxH, 20);
    ctx.fillStyle = b.tint;
    ctx.fill();
    ctx.font = "600 21px 'JetBrains Mono', ui-monospace, monospace";
    ctx.fillStyle = b.kick;
    ctx.fillText(b.title, b.x + 28, boxY + 44);
    ctx.font = "44px 'Instrument Serif', Georgia, serif";
    ctx.fillStyle = b.big;
    const aLines = wrapLines(ctx, b.answer, boxW - 56, 2);
    aLines.forEach((line, i) => ctx.fillText(line, b.x + 28, boxY + 104 + i * 52));
  }

  ctx.font = "500 22px 'JetBrains Mono', ui-monospace, monospace";
  ctx.fillStyle = "#8c877f";
  ctx.fillText(`Both sides quoted · both linked · ${input.site}`, 72, H - 52);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Could not render the card image.");
  return blob;
}

function ShareButton({
  card,
  topicLabel,
  path,
  bigA,
  bigB,
}: {
  card: Contradiction;
  topicLabel: string;
  path: string;
  bigA?: string;
  bigB?: string;
}) {
  const [state, setState] = useState<"idle" | "working" | "copied" | "failed">("idle");
  const share = async () => {
    if (state === "working") return;
    const url = `${window.location.origin}${path}`;
    const headline = card.question || card.explanation;
    const answers =
      card.answerA && card.answerB ? `${card.answerA} vs ${card.answerB}` : "";
    const text = answers ? `${headline} — ${answers}` : headline;
    // 1. Card photo via Web Share files.
    if (navigator.canShare) {
      setState("working");
      try {
        const blob = await renderCardImage({
          topic: topicLabel,
          headline,
          titleA: card.titleA,
          bigA: bigA ?? "",
          titleB: card.titleB,
          bigB: bigB ?? "",
          site: window.location.host,
        });
        const file = new File([blob], "parallax-card.png", { type: "image/png" });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: headline, text: `${text} ${url}` });
          setState("idle");
          return;
        }
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") {
          setState("idle");
          return;
        }
        // Fall through to link share.
      }
    }
    // 2. Link share, or clipboard copy.
    try {
      if (navigator.share) {
        setState("idle");
        await navigator.share({ title: headline, text, url });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${url}`);
      setState("copied");
      setTimeout(() => setState("idle"), 2000);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        setState("idle");
        return;
      }
      setState("failed");
      setTimeout(() => setState("idle"), 2000);
    }
  };
  return (
    <button
      type="button"
      onClick={share}
      className="font-bold text-cyan hover:text-ink"
    >
      {state === "working"
        ? "Preparing image…"
        : state === "copied"
          ? "Link copied"
          : state === "failed"
            ? "Share failed"
            : "Share on social ↗"}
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
  const diff = differingNumbers(c.quoteA, c.quoteB);
  // Benchmark snippets are auto-picked rows, so giant values only make sense
  // when researchers labeled the conflict numeric. Live quotes are
  // model-picked sentences, where a differing number is the finding.
  const numericOk =
    c.source !== "wikicollide" ||
    ["numerical", "temporal", "spatial"].includes(c.inconsistencyType.toLowerCase());
  const showBig = numericOk && diff.a.length > 0 && diff.b.length > 0;
  const marksA = numericOk ? diff.a : [];
  const marksB = numericOk ? diff.b : [];
  const bigA = c.answerA || (showBig ? diff.a[0] : undefined);
  const bigB = c.answerB || (showBig ? diff.b[0] : undefined);
  return (
    <article id={`card-${c.id}`} className="flex scroll-mt-6 flex-col gap-5 rounded-3xl border border-line bg-panel p-5 sm:p-7">
      <header className="flex items-baseline justify-between gap-4 font-mono text-xs uppercase tracking-wider">
        <span className="text-amber">{topic.charAt(0).toUpperCase() + topic.slice(1)}</span>
        <span className="shrink-0 text-ink-faint">{checkedLabel}</span>
      </header>
      <p className="font-serif text-2xl leading-snug sm:text-3xl">{c.question || c.explanation}</p>
      <div className={stack ? "grid gap-3" : "grid gap-3 md:grid-cols-2"}>
        <Side
          tone="red"
          title={c.titleA}
          quote={c.quoteA}
          marks={marksA}
          big={bigA}
          lang={c.langA}
          sectionUrl={c.sectionUrlA}
          revid={c.revidA}
          revisionUrl={c.revisionUrlA}
        />
        <Side
          tone="cyan"
          title={c.titleB}
          quote={c.quoteB}
          marks={marksB}
          big={bigB}
          lang={c.langB}
          sectionUrl={c.sectionUrlB}
          revid={c.revidB}
          revisionUrl={c.revisionUrlB}
          translation={c.quoteBTranslation}
        />
      </div>
      {sharePath && (
        <footer className="text-sm">
          <ShareButton
            card={c}
            topicLabel={topic.charAt(0).toUpperCase() + topic.slice(1)}
            path={sharePath}
            bigA={bigA}
            bigB={bigB}
          />
        </footer>
      )}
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
      {result.seeded && (
        <p className="mt-4 rounded-2xl border border-dashed border-edge p-4 text-ink-soft">
          Served instantly from the Stanford benchmark cache for this article — no Ember calls, no
          spend. Run a fresh live check below to spend.
        </p>
      )}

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
            <ContradictionCard
              key={c.id}
              contradiction={c}
              topic={topicOf(c.titleA, c.claim)}
              checkedLabel={formatCheckedDate(result.createdAt)}
              sharePath={`/r/${result.id}#card-${c.id}`}
            />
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

"use client";

import { useEffect, useState } from "react";

import { Confetti } from "./confetti";

import { PUBLIC_SITE, cardHref, formatCheckedDate, topCards } from "@/lib/format";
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
  large,
}: {
  tone: "red" | "cyan";
  title: string;
  big: string;
  lang?: string;
  sectionUrl: string;
  large: boolean;
}) {
  const red = tone === "red";
  return (
    <a
      href={sectionUrl}
      target="_blank"
      rel="noreferrer"
      title={`Open ${title} on Wikipedia`}
      className={`flex min-w-0 flex-col rounded-xl transition hover:brightness-125 ${large ? "p-5" : "p-3"} ${red ? "bg-ember/10" : "bg-cyan/10"}`}
    >
      <span
        className={`flex items-center gap-1.5 font-mono uppercase tracking-wider ${large ? "text-xs" : "text-[10px]"} ${red ? "text-ember-soft" : "text-cyan-soft"}`}
      >
        <span className="truncate">{title}</span>
        {lang && lang !== "en" && (
          <span title={languageLabel(lang)} className="shrink-0 rounded border border-current px-1 py-0.5">
            {languageBadge(lang)}
          </span>
        )}
        <span className="ml-auto shrink-0">↗</span>
      </span>
      <span
        className={`mt-1.5 break-words font-serif leading-none ${large ? "text-5xl" : "text-3xl"} ${red ? "text-ember-soft" : "text-cyan"}`}
      >
        {big}
      </span>
    </a>
  );
}

/**
 * A network's official logo from public/brands/<name>.png, as
 * downloaded from its brand center. Falls back to the network's name.
 */
function BrandIcon({ name, label }: { name: string; label: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <span className="text-xs font-bold">{label}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- tiny static logo
    <img
      src={`/brands/${name}.png`}
      alt=""
      width={28}
      height={28}
      className="size-7 object-contain"
      onError={() => setFailed(true)}
    />
  );
}

/**
 * The share button. Every option shares the card's own page, whose preview
 * image is the card itself. No API: each network has a public share link.
 * Instagram has none for websites, so on phones it goes through the phone's
 * own share sheet, which lists Instagram when the app is installed.
 */
async function copyText(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    // Legacy path for pages the browser doesn't count as secure (e.g. http://127.0.0.1).
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function ShareButton({ card, path }: { card: Contradiction; path: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  // Instagram is reachable only through a phone's share sheet (no web link,
  // no desktop app), so its button appears on touch devices only.
  const [isPhone] = useState(
    () =>
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof window !== "undefined" &&
      window.matchMedia("(pointer: coarse)").matches
  );
  const url = () => `${PUBLIC_SITE}${path}`;
  const text = `${card.question} ${card.answerA} or ${card.answerB}? Wikipedia says both.`;
  const enc = encodeURIComponent;
  const go = (href: string) => {
    window.open(href, "_blank", "noopener,noreferrer,width=600,height=640");
    setOpen(false);
  };
  // Instagram takes pictures, not links: on phones its button opens the share
  // sheet with the card's picture attached. Fetched when the menu opens,
  // because share sheets only open straight after a tap.
  const [image, setImage] = useState<File | null>(null);
  useEffect(() => {
    if (!open || !isPhone || image) return;
    let cancelled = false;
    fetch(`${path}/opengraph-image`)
      .then((res) => (res.ok ? res.blob() : null))
      .then((blob) => {
        if (!cancelled && blob) setImage(new File([blob], `parallax-${card.id}.png`, { type: "image/png" }));
      })
      .catch(() => {
        /* no picture: share text and link instead */
      });
    return () => {
      cancelled = true;
    };
  }, [open, isPhone, path, image, card.id]);
  const native = async () => {
    setOpen(false);
    const withPicture = image && typeof navigator.canShare === "function" && navigator.canShare({ files: [image] });
    try {
      await navigator.share(
        withPicture && image
          ? { files: [image], title: card.question, text: `${text} ${url()}` }
          : { title: card.question, text, url: url() }
      );
    } catch {
      /* dismissed */
    }
  };
  const networks: { name: string; label: string; run: () => void }[] = [
    { name: "threads", label: "Threads", run: () => go(`https://www.threads.com/intent/post?text=${enc(text)}&url=${enc(url())}`) },
    { name: "facebook", label: "Facebook", run: () => go(`https://www.facebook.com/sharer/sharer.php?u=${enc(url())}`) },
    ...(isPhone ? [{ name: "instagram", label: "Instagram", run: native }] : []),
    { name: "whatsapp", label: "WhatsApp", run: () => go(`https://wa.me/?text=${enc(`${text} ${url()}`)}`) },
    { name: "x", label: "X", run: () => go(`https://x.com/intent/tweet?text=${enc(text)}&url=${enc(url())}`) },
  ];
  const copy = async () => {
    if (await copyText(url())) {
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
        setOpen(false);
      }, 1200);
    } else {
      setOpen(false);
    }
  };
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="rounded-full bg-cyan px-4 py-2 text-sm font-bold text-paper transition hover:bg-ink"
      >
        Share ↗
      </button>
      {open && (
        <>
          <button type="button" aria-label="Close share menu" className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute bottom-full left-0 z-50 mb-2 rounded-2xl border border-edge bg-panel-2 p-3 shadow-xl">
            <div className="flex gap-2">
              {networks.map((n) => (
                <button
                  key={n.name}
                  type="button"
                  role="menuitem"
                  aria-label={`Share on ${n.label}`}
                  title={n.label}
                  onClick={n.run}
                  className="flex size-11 items-center justify-center rounded-full bg-paper-deep transition hover:scale-110"
                >
                  <BrandIcon name={n.name} label={n.label} />
                </button>
              ))}
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={copy}
              className="mt-2 w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-cyan/10 hover:text-cyan"
            >
              {copied ? "Link copied ✓" : "Copy link"}
            </button>
          </div>
        </>
      )}
    </div>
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
  /** Compact grid card. Without it, the large card on a card's own page. */
  stack?: boolean;
  sharePath?: string;
}) {
  // A card is category, date, short question, two answers, share. A
  // contradiction that never became a short question gets no card.
  if (!c.shareable || !c.question || !c.answerA || !c.answerB) return null;
  const large = !stack;
  return (
    <article
      id={`card-${c.id}`}
      className={`flex scroll-mt-6 flex-col rounded-2xl border border-line bg-panel ${large ? "gap-5 p-6 sm:p-8" : "gap-3 p-4"}`}
    >
      <header
        className={`flex items-baseline justify-between gap-3 font-mono uppercase tracking-wider ${large ? "text-xs" : "text-[10px]"}`}
      >
        <span className="text-amber">
          {topic.charAt(0).toUpperCase() + topic.slice(1)}
          {c.fromHint && <span className="ml-2 rounded-full bg-cyan/15 px-2 py-0.5 text-cyan">You suspected this</span>}
        </span>
        <span className="shrink-0 text-ink-faint">{checkedLabel}</span>
      </header>
      <p className={`font-serif leading-snug ${large ? "text-3xl sm:text-4xl" : "text-xl"}`}>{c.question}</p>
      <div className="grid grid-cols-2 gap-2">
        <Side tone="red" title={c.titleA} big={c.answerA} lang={c.langA} sectionUrl={c.sectionUrlA} large={large} />
        <Side tone="cyan" title={c.titleB} big={c.answerB} lang={c.langB} sectionUrl={c.sectionUrlB} large={large} />
      </div>
      {sharePath && (
        <footer className="flex items-center justify-between gap-3">
          <ShareButton card={c} path={sharePath} />
          {!large && (
            <a href={sharePath} className="text-xs text-ink-faint hover:text-cyan">
              Card page
            </a>
          )}
        </footer>
      )}
    </article>
  );
}

export function ResultView({
  result,
  onCheckAgain,
  celebrate,
}: {
  result: CheckResult;
  onCheckAgain?: () => void;
  /** Confetti at the end of a check, whatever it found. Without it, only when the article holds up. */
  celebrate?: boolean;
}) {
  const againHref = `/?url=${encodeURIComponent(result.article.url)}&fresh=1#check`;
  const button = "inline-block rounded-full px-6 py-3 font-bold";
  const cards = topCards(result.contradictions);
  const checked = formatCheckedDate(result.createdAt);
  return (
    <div>
      {(celebrate ?? cards.length === 0) && <Confetti />}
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
        <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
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

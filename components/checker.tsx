"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

import { formatCheckedDate, topCards, wikiPath } from "@/lib/format";
import { pickHunchSamples, SAMPLES, type HunchSample } from "@/lib/samples";
import { topicOf } from "@/lib/topics";
import type { CheckResult, Contradiction, ProgressEvent } from "@/lib/types";
import { DOWNLOAD_URL, REPO_URL, explainError } from "@/lib/user-errors";

import { ContradictionCard, ResultView } from "./result-view";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

type Suspect = { n: number; valueA: string; valueB: string; page: string; label?: string; state: "checking" | "yes" | "no" };

export function Checker() {
  const params = useSearchParams();
  const initialUrl = params.get("url") ?? "";
  const fresh = params.get("fresh") === "1";
  return <CheckerInner key={`${initialUrl}|${fresh}`} initialUrl={initialUrl} freshFirst={fresh} />;
}

/** Paste an article, get the top contradictions back. Nothing else. */
function CheckerInner({ initialUrl, freshFirst }: { initialUrl: string; freshFirst: boolean }) {
  const [url, setUrl] = useState(initialUrl);
  const [hunch, setHunch] = useState("");
  // Rotating suspects, picked on the client after mount so the server and
  // first paint agree (no hydration mismatch).
  const [hunchPicks, setHunchPicks] = useState<HunchSample[] | null>(null);
  useEffect(() => {
    // Intentional post-hydration update: the shuffle must differ per page
    // load, which is only knowable on the client.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHunchPicks(pickHunchSamples());
  }, []);
  const [status, setStatus] = useState<"idle" | "running" | "done" | "error">("idle");
  const [runError, setRunError] = useState("");
  const [detail, setDetail] = useState("");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [liveCards, setLiveCards] = useState<Contradiction[]>([]);
  const [suspects, setSuspects] = useState<Suspect[]>([]);
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  const [result, setResult] = useState<CheckResult | null>(null);
  const controller = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [hint, setHint] = useState("");

  // The waiting-screen clock.
  useEffect(() => {
    if (status !== "running") return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [status]);

  useEffect(() => {
    if (result) {
      history.replaceState(null, "", result.article.lang === "en" ? wikiPath(result.article.title) : `/r/${result.id}`);
    }
  }, [result]);

  const reset = () => {
    setStatus("idle");
    setRunError("");
    setDetail("");
    setProgress({ done: 0, total: 0 });
    setLiveCards([]);
    setSuspects([]);
    setResult(null);
  };

  const handleUrl = (value: string) => {
    setUrl(value);
    if (status !== "running") reset();
  };

  const handleEvent = (event: ProgressEvent) => {
    switch (event.type) {
      case "stage":
        setDetail(event.detail);
        break;
      case "checks":
        setProgress({ done: event.done, total: event.total });
        break;
      case "contradiction":
        setLiveCards((cards) => [...cards, event.contradiction]);
        break;
      case "suspect":
        setSuspects((list) => [
          ...list,
          { n: event.n, valueA: event.valueA, valueB: event.valueB, page: event.page, label: event.label, state: "checking" },
        ]);
        break;
      case "verdict":
        setSuspects((list) => list.map((s) => (s.n === event.n ? { ...s, state: event.yes ? "yes" : "no" } : s)));
        break;
      case "done":
        setResult(event.result);
        setStatus("done");
        break;
      case "error":
        setRunError(event.message);
        setStatus("error");
        break;
      default:
        break;
    }
  };

  const run = async (fresh = false) => {
    if (!url.trim()) {
      inputRef.current?.focus();
      return;
    }
    controller.current?.abort();
    const ac = new AbortController();
    controller.current = ac;
    reset();
    setStartedAt(Date.now());
    setNow(Date.now());
    setStatus("running");
    try {
      const res = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, fresh, ...(hunch.trim() ? { hint: hunch.trim() } : {}) }),
        signal: ac.signal,
      });
      if (!res.ok || !res.body) {
        const json = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(json?.error ?? `Check failed (${res.status}).`);
      }
      let finished = false;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop() ?? "";
        for (const part of parts) {
          for (const line of part.split("\n")) {
            if (!line.startsWith("data: ")) continue;
            const event = JSON.parse(line.slice(6)) as ProgressEvent;
            if (event.type === "done" || event.type === "error") finished = true;
            handleEvent(event);
          }
        }
      }
      if (!finished) throw new Error("The check was cut off before it finished.");
    } catch (e) {
      if (ac.signal.aborted) {
        setStatus("idle");
        return;
      }
      setRunError(e instanceof Error ? e.message : String(e));
      setStatus("error");
    }
  };

  const running = status === "running";
  const explained = explainError(runError);
  const askFor = (thing: string) => {
    handleUrl("");
    setHint(`Paste the Wikipedia link for ${thing}`);
    inputRef.current?.focus();
  };
  const found = topCards(liveCards);
  const pct = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <section id="check" className="scroll-mt-6 px-5 sm:px-10">
      <div className="rounded-[28px] border border-line bg-panel/80 p-5 sm:p-8">
        <label htmlFor="wiki-url" className="sr-only">
          Wikipedia article link or topic
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Input
            id="wiki-url"
            value={url}
            onChange={(e) => handleUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !running) run();
            }}
            ref={inputRef}
            placeholder={hint || "Paste a Wikipedia link, or type a topic"}
            spellCheck={false}
            autoComplete="off"
            className="h-16 flex-1 text-lg"
          />
          {running ? (
            <Button type="button" variant="outline" size="lg" onClick={() => controller.current?.abort()} className="h-16 text-base">
              Stop
            </Button>
          ) : (
            <Button type="button" size="lg" onClick={() => run(freshFirst)} className="h-16 text-base">
              {freshFirst ? "Check again →" : "Find the contradictions →"}
            </Button>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <label htmlFor="hunch" className="text-sm text-ink-soft">
            Have a hunch? <span className="text-ink-faint">(optional)</span>
          </label>
          <input
            id="hunch"
            value={hunch}
            maxLength={80}
            onChange={(e) => setHunch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !running) run();
            }}
            placeholder="e.g. his birth year"
            spellCheck={false}
            autoComplete="off"
            className="h-11 min-w-0 flex-1 rounded-xl border border-edge bg-panel-2 px-4 outline-none focus:border-cyan"
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-sm text-ink-faint">Try yours:</span>
          {["your hometown", "your college", "your favorite band"].map((thing) => (
            <button
              key={thing}
              type="button"
              onClick={() => askFor(thing)}
              className="rounded-full border border-edge px-3.5 py-2 text-sm capitalize hover:border-cyan hover:text-cyan"
            >
              {thing}
            </button>
          ))}
          <span className="mx-1 text-sm text-ink-faint">or</span>
          {SAMPLES.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => {
                setHint("");
                handleUrl(s.url);
              }}
              className="rounded-full border border-edge px-3.5 py-2 text-sm hover:border-ink"
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-sm text-ink-faint">Suspected contradictions:</span>
          {(hunchPicks ?? []).map((s) => (
            <button
              key={s.label}
              type="button"
              title={`Hunch: ${s.hunch}`}
              onClick={() => {
                setHint("");
                handleUrl(s.url);
                setHunch(s.hunch);
              }}
              className="rounded-full border border-edge px-3.5 py-2 text-sm hover:border-ember hover:text-ember"
            >
              {s.label}
            </button>
          ))}
        </div>

        {running && (
          <div aria-live="polite" className="mt-6">
            <div className="flex items-baseline justify-between gap-4">
              <p className="text-ink-soft">{detail || "Reading Wikipedia…"}</p>
              <p className="font-mono text-4xl tabular-nums text-cyan">{((now - startedAt) / 1000).toFixed(1)}s</p>
            </div>
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-edge" aria-hidden="true">
              <div className="h-full bg-cyan transition-all" style={{ width: `${Math.max(pct, 4)}%` }} />
            </div>
            {suspects.length > 0 && (
              <>
                <p className="mt-5 font-mono text-xs uppercase tracking-wider text-ink-faint">
                  Facts being checked · Muse Ember rules on each
                </p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {suspects.map((s) => (
                    <li
                      key={s.n}
                      title={s.page}
                      className={`rounded-full border px-3 py-1.5 font-mono text-sm transition ${
                        s.state === "yes"
                          ? "border-ember bg-ember/15 text-ember-soft"
                          : s.state === "no"
                            ? "border-edge text-ink-faint line-through"
                            : "animate-pulse border-cyan text-cyan"
                      }`}
                    >
                      {s.label ?? `${s.valueA} vs ${s.valueB}`} {s.state === "yes" ? "✓" : s.state === "no" ? "✗" : "?"}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        {runError && (
          <div role="alert" className="mt-4 rounded-2xl border border-ember bg-ember/10 p-4">
            {explained.download ? (
              <p>
                {explained.message} Please download and run the app locally:{" "}
                <a href={REPO_URL} target="_blank" rel="noreferrer" className="font-semibold underline">
                  {REPO_URL}
                </a>
                .
              </p>
            ) : (
              <>
                <p>{explained.message}</p>
                <p className="mt-2">
                  Parallax also runs on your own computer, with no limits from our web host:{" "}
                  <a href={DOWNLOAD_URL} target="_blank" rel="noreferrer" className="font-semibold underline">
                    download it from GitHub
                  </a>
                  .
                </p>
              </>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-4">
              {explained.retry && (
                <button
                  type="button"
                  onClick={() => void run()}
                  className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper"
                >
                  Try again
                </button>
              )}
              <a href="/explore" className="text-sm underline">
                See contradictions already found →
              </a>
            </div>
          </div>
        )}

        {!result && found.length > 0 && (
          <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {found.map((c) => (
              <ContradictionCard
                key={c.id}
                contradiction={c}
                topic={topicOf(c.titleA, c.claim)}
                checkedLabel={formatCheckedDate(new Date().toISOString())}
                stack
              />
            ))}
          </div>
        )}

        {result && (
          <div className="mt-8">
            <ResultView result={result} onCheckAgain={() => run(true)} celebrate />
            {result.cached && topCards(result.contradictions).length > 0 && (
              <button type="button" onClick={() => run(true)} className="mt-6 text-sm text-ink-faint underline hover:text-ink">
                Saved check from {formatCheckedDate(result.createdAt)}. Check again on today&apos;s Wikipedia
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

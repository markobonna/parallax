"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

import { formatUsd } from "@/lib/cost";
import { languageLabel } from "@/lib/langs";
import { SAMPLES } from "@/lib/samples";
import { topicOf } from "@/lib/topics";
import type { CheckResult, Contradiction, CostTotals, ProgressEvent } from "@/lib/types";

import { Neighborhood } from "./neighborhood";
import { ContradictionCard, formatCheckedDate, ResultView } from "./result-view";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

type Edition = {
  lang: string;
  title: string;
  url: string;
  name: string;
  autonym: string;
  selected: boolean;
};

type StatusInfo = {
  mode: string;
  model: string;
  persistence: string;
  spentUsd: number;
  simulatedUsd: number;
  reservedUsd: number;
  totalCapUsd: number;
  remainingUsd: number;
  runCapUsd: number;
};

const BLANK_COST: CostTotals = {
  usd: 0,
  simulated: false,
  inputTokens: 0,
  outputTokens: 0,
  cachedTokens: 0,
  reasoningTokens: 0,
  calls: 0,
};

function Meter({
  label,
  display,
  done,
  total,
}: {
  label: string;
  display: string;
  done: number;
  total: number;
}) {
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <div className="rounded-2xl border border-line bg-panel-2 p-4">
      <p className="text-sm text-ink-faint">{label}</p>
      <p className="mt-1 font-mono text-3xl">{display}</p>
      <div className="mt-3 h-1 overflow-hidden rounded-full bg-edge" aria-hidden="true">
        <div className="h-full bg-cyan" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function Checker() {
  const params = useSearchParams();
  const initialUrl = params.get("url") ?? "https://en.wikipedia.org/wiki/London";
  return <CheckerInner key={initialUrl} initialUrl={initialUrl} />;
}

function CheckerInner({ initialUrl }: { initialUrl: string }) {
  const [url, setUrl] = useState(initialUrl);
  const [scope, setScope] = useState<"links" | "editions">("links");
  const [maxClaims, setMaxClaims] = useState<number>(10);
  const [editions, setEditions] = useState<Edition[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [status, setStatus] = useState<"idle" | "running" | "done" | "error">("idle");
  const [runError, setRunError] = useState("");
  const [detail, setDetail] = useState("");
  const [fetched, setFetched] = useState({ done: 0, total: 0 });
  const [claims, setClaims] = useState(0);
  const [checks, setChecks] = useState({ done: 0, total: 0 });
  const [cost, setCost] = useState<CostTotals>(BLANK_COST);
  const [liveCards, setLiveCards] = useState<Contradiction[]>([]);
  const [dropped, setDropped] = useState(0);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [statusInfo, setStatusInfo] = useState<StatusInfo | null>(null);
  const controller = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [hint, setHint] = useState("");
  const [article, setArticle] = useState("");

  const refreshStatus = async () => {
    try {
      const res = await fetch("/api/status");
      if (res.ok) setStatusInfo((await res.json()) as StatusInfo);
    } catch {
      /* status stays stale */
    }
  };

  useEffect(() => {
    fetch("/api/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json) setStatusInfo(json as StatusInfo);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (result) history.replaceState(null, "", `/r/${result.id}`);
  }, [result]);

  useEffect(() => {
    if (scope !== "editions") return;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/editions?url=${encodeURIComponent(url)}`);
        const json = await res.json();
        if (!res.ok) return;
        const list = (json.editions ?? []) as Edition[];
        setEditions(list);
        setPicked(list.filter((e) => e.selected).map((e) => e.lang));
      } catch {
        /* chips stay empty; the check will surface the error */
      }
    }, 400);
    return () => clearTimeout(t);
  }, [scope, url]);

  const resetRun = () => {
    setStatus("idle");
    setRunError("");
    setDetail("");
    setFetched({ done: 0, total: 0 });
    setClaims(0);
    setChecks({ done: 0, total: 0 });
    setCost(BLANK_COST);
    setLiveCards([]);
    setDropped(0);
    setResult(null);
    setArticle("");
  };

  const handleUrl = (value: string) => {
    setUrl(value);
    setEditions([]);
    setPicked([]);
    if (status === "idle" || status === "done" || status === "error") resetRun();
  };

  const handleScope = (next: "links" | "editions") => {
    setScope(next);
    setEditions([]);
    setPicked([]);
    if (status === "idle" || status === "done" || status === "error") resetRun();
  };

  const handleDepth = (next: number) => {
    setMaxClaims(next);
    if (status === "idle" || status === "done" || status === "error") resetRun();
  };

  const toggle = (lang: string) => {
    setPicked((p) =>
      p.includes(lang) ? p.filter((l) => l !== lang) : [...p, lang]
    );
  };

  const handleEvent = (event: ProgressEvent) => {
    switch (event.type) {
      case "stage":
        setDetail(event.detail);
        break;
      case "article":
        setArticle(event.title);
        break;
      case "fetched":
        setFetched({ done: event.done, total: event.total });
        break;
      case "claims":
        setClaims(event.count);
        break;
      case "checks":
        setChecks({ done: event.done, total: event.total });
        break;
      case "cost":
        setCost(event.cost);
        break;
      case "contradiction":
        setLiveCards((cards) => [...cards, event.contradiction]);
        break;
      case "dropped":
        setDropped(event.count);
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
    controller.current?.abort();
    const ac = new AbortController();
    controller.current = ac;
    resetRun();
    setStatus("running");
    try {
      const res = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url,
          scope,
          maxClaims,
          fresh,
          ...(scope === "editions" ? { langs: picked } : {}),
        }),
        signal: ac.signal,
      });
      if (!res.ok || !res.body) {
        const json = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(json?.error ?? `Check failed (${res.status}).`);
      }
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
            handleEvent(JSON.parse(line.slice(6)) as ProgressEvent);
          }
        }
      }
    } catch (e) {
      if (ac.signal.aborted) {
        setStatus("idle");
        return;
      }
      setRunError(e instanceof Error ? e.message : String(e));
      setStatus("error");
    } finally {
      refreshStatus();
    }
  };

  const stop = () => controller.current?.abort();
  const running = status === "running";
  const scopeSelected = "border-ink bg-ink font-bold text-paper";
  const scopeIdle = "border-edge hover:border-ink";
  const askFor = (thing: string) => {
    handleUrl("");
    setHint(`Paste the Wikipedia link for ${thing}`);
    inputRef.current?.focus();
  };

  return (
    <section id="check" className="scroll-mt-6 px-5 sm:px-10">
      <div className="rounded-[28px] border border-line bg-panel/80 p-5 sm:p-8">
      <div role="group" aria-label="What to compare" className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={scope === "links"}
          onClick={() => handleScope("links")}
          className={`rounded-full border px-4 py-2.5 text-sm ${scope === "links" ? scopeSelected : scopeIdle}`}
        >
          Linked articles
        </button>
        <button
          type="button"
          aria-pressed={scope === "editions"}
          onClick={() => handleScope("editions")}
          className={`rounded-full border px-4 py-2.5 text-sm ${scope === "editions" ? scopeSelected : scopeIdle}`}
        >
          Cross-language editions
        </button>
      </div>

      <div role="group" aria-label="Claims to check" className="mt-3 flex items-center gap-2">
        <span className="text-sm text-ink-soft">Claims to check:</span>
        {[5, 10, 20].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={maxClaims === n}
            onClick={() => handleDepth(n)}
            className={`border px-3 py-1.5 text-sm font-medium ${maxClaims === n ? scopeSelected : scopeIdle}`}
          >
            {n}
          </button>
        ))}
      </div>

      <div className="mt-4">
        <label htmlFor="wiki-url" className="text-sm text-ink-soft">
          Paste a Wikipedia article link
        </label>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <Input
            id="wiki-url"
            value={url}
            onChange={(e) => handleUrl(e.target.value)}
            ref={inputRef}
            placeholder={hint || "https://en.wikipedia.org/wiki/London or https://fr.wikipedia.org/wiki/Londres"}
            spellCheck={false}
            autoComplete="off"
            className="h-16 flex-1 text-lg"
          />
          {running ? (
            <Button type="button" variant="outline" size="lg" onClick={stop} className="h-16 text-base">
              Stop
            </Button>
          ) : (
            <Button type="button" size="lg" onClick={() => run()} className="h-16 text-base">
              Find the contradictions →
            </Button>
          )}
        </div>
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

      {scope === "editions" && editions.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {editions.slice(0, 24).map((e) => {
            const on = picked.includes(e.lang);
            return (
              <button
                key={e.lang}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(e.lang)}
                className={`rounded-full border px-3 py-1.5 text-sm ${on ? scopeSelected : scopeIdle}`}
              >
                {e.lang} · {languageLabel(e.lang, e.autonym)}
              </button>
            );
          })}
        </div>
      )}

      <p className="mt-5 font-mono text-xs uppercase tracking-wider text-ink-faint">
        Live Muse Ember
        {statusInfo &&
          ` · run ${formatUsd(cost.usd)} of ${formatUsd(statusInfo.runCapUsd)} cap`}
        {statusInfo?.persistence === "ephemeral" &&
          " · live calls stay off until a persistent ledger is attached"}
      </p>

      <div aria-live="polite" className="mt-3 grid gap-3 sm:grid-cols-3">
        <Meter
          label={scope === "editions" ? "Editions" : "Linked articles"}
          display={`${fetched.done}/${fetched.total}`}
          done={fetched.done}
          total={fetched.total}
        />
        <Meter
          label="Ember checks"
          display={`${checks.done}/${checks.total}`}
          done={checks.done}
          total={checks.total}
        />
        <Meter
          label="Live cost"
          display={formatUsd(cost.usd)}
          done={cost.calls}
          total={Math.max(cost.calls, checks.total + 1)}
        />
      </div>

      {running && fetched.total > 0 && (
        <div className="mt-6 rounded-3xl border border-line bg-paper-deep p-5">
          <p className="font-mono text-xs uppercase tracking-wider text-ink-faint">
            The neighborhood · lighting up as Ember finds contradictions
          </p>
          <Neighborhood
            center={article || "Your article"}
            total={fetched.total}
            read={fetched.done}
            hits={liveCards.map((c) => c.titleB)}
          />
        </div>
      )}

      {detail && running && <p className="mt-3 text-sm text-ink-soft">{detail}</p>}
      {runError && (
        <p role="alert" className="mt-4 rounded-2xl border border-ember bg-ember/10 p-4">
          {runError}
        </p>
      )}

      {!result && liveCards.length > 0 && (
        <div className="mt-8">
          <p className="font-serif text-3xl">Found so far</p>
          <div className="mt-4 grid gap-5">
            {liveCards.map((c) => (
              <ContradictionCard
                key={c.id}
                contradiction={c}
                topic={topicOf(c.titleA, c.claim)}
                checkedLabel={formatCheckedDate(new Date().toISOString())}
              />
            ))}
          </div>
        </div>
      )}

      {result && (
        <div className="mt-8">
          <ResultView result={result} />
        </div>
      )}

      {result?.seeded && !running && (
        <div className="mt-6">
          <button
            type="button"
            onClick={() => run(true)}
            className="rounded-full bg-ink px-5 py-3 text-sm font-bold text-paper hover:bg-ember"
          >
            Run a fresh live check →
          </button>
          <p className="mt-2 text-sm text-ink-soft">
            This result came from the free benchmark cache. A fresh check spends up to{" "}
            {statusInfo ? formatUsd(statusInfo.runCapUsd) : "$0.25"} in Ember calls.
          </p>
        </div>
      )}

      {dropped > 0 && !result && (
        <p className="mt-4 text-sm text-ink-soft">
          {dropped} finding{dropped === 1 ? "" : "s"} dropped on verbatim check.
        </p>
      )}
      {claims > 0 && !result && (
        <p className="mt-2 text-sm text-ink-soft">{claims} claims extracted.</p>
      )}
      </div>
    </section>
  );
}

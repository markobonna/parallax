import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { checkCard } from "./card";
import { answerKindFor, articleSentences, findClashes, findHintPairs, findSameEvents, type ClashSentence } from "./clash";
import { formatUsd, usageCostUsd } from "./cost";
import { emberModelId, type EmberUsage } from "./ember";
import { findSeedCards, normalizeTitle } from "./gallery";
import { MAJOR_LANGS, defaultEditionLangs } from "./langs";
import { BudgetError, Ledger, hashIp } from "./ledger";
import { rankClaimsByCheckability, selectEditionPairs, selectLinkedPairs } from "./lexical";
import {
  EXTRACT_MAX_OUTPUT,
  PAIR_MAX_OUTPUT,
  extractClaims,
  judgePair,
  type AtomicClaim,
  REFEREE_MAX_OUTPUT,
  refereeClash,
  type RefereeVerdict,
  type PairVerdict,
  EVENT_MAX_OUTPUT,
  judgeEvent,
  type EventVerdict,
  CONFIRM_EFFORT,
} from "./model";
import {
  estimateTokens,
  mockExtractClaims,
  mockJudgePair,
  resolveMode,
  mockRefereeClash,
  mockJudgeEvent,
} from "./mock-ember";
import { eventPrompt, extractPrompt, pairPrompt, refereePrompt } from "./prompts";
import { persistenceKind } from "./services";
import { FileStore, publishedDir, type Store } from "./store";
import { normalizeQuote, quoteAppears } from "./text";
import { clip, startStage, type StageTrace } from "./trace";
import type {
  CheckMode,
  CheckResult,
  Contradiction,
  CostTotals,
  ProgressEvent,
  StoppedReason,
} from "./types";
import {
  articleForModel,
  extractLinks,
  fetchBundle as liveFetchBundle,
  fetchEditions as liveFetchEditions,
  fetchLanglinks as liveFetchLanglinks,
  parseWikiUrl,
  revisionUrl,
  sectionUrl,
  type Article,
  type LangLink,
  type WikiBundle,
  type WikiRef,
} from "./wikipedia";

export function blankCost(simulated: boolean): CostTotals {
  return {
    usd: 0,
    simulated,
    inputTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
    reasoningTokens: 0,
    calls: 0,
  };
}

export function cacheKey(
  mode: CheckMode,
  lang: string,
  langs: string,
  pageid: number,
  revid: number
): string {
  return `cache_${mode}_${lang}_${langs}_${pageid}_${revid}`;
}

export class SpendGuard {
  spent = 0;

  constructor(readonly cap: number) {}

  check(hold: number): string | null {
    if (this.spent + hold > this.cap + 1e-9) {
      return (
        `This article hit its ${formatUsd(this.cap)} run cap. ` +
        "Remaining checks were not sent."
      );
    }
    return null;
  }

  add(usd: number): void {
    this.spent += usd;
  }
}

export function runCapUsd(): number {
  const n = Number(process.env.PARALLAX_RUN_CAP_USD);
  return Number.isFinite(n) && n > 0 ? n : 0.05;
}

export function budgetCapUsd(): number {
  const n = Number(process.env.PARALLAX_BUDGET_USD);
  return Number.isFinite(n) && n > 0 ? n : 7;
}

export const MAX_CLAIMS = 10;
/** An article this short is sent whole when Ember reads two accounts of one event. */
const SHORT_ARTICLE_CHARS = 6_000;
/** Ember calls in flight at once during a check. */
const EMBER_CONCURRENCY = 8;

export type RunCheckOptions = {
  input: string;
  mode?: CheckMode | "auto";
  editionLangs?: string[];
  maxLinks?: number;
  maxPairs?: number;
  maxClaims?: number;
  runCap?: number;
  fresh?: boolean;
  signal?: AbortSignal;
  ip?: string | null;
  store?: Store;
  ledger?: Ledger;
  fetchBundle?: (ref: WikiRef, maxLinks?: number) => Promise<WikiBundle>;
  fetchLanglinks?: typeof liveFetchLanglinks;
  fetchEditions?: typeof liveFetchEditions;
  onEvent?: (event: ProgressEvent) => void;
  /** Filled stage by stage, even when a stage throws. */
  trace?: StageTrace[];
  /** Free debug run: fetch and compare only, no Ember calls, nothing saved. */
  stopBeforeEmber?: boolean;
  /** What the user suspects ("his birth year"). Checked first; always a fresh check. */
  hint?: string;
};

/** One check that found cards, for the Explore page. */
export type ExploreEntry = { id: string; title: string; createdAt: string; cards: number };
export const EXPLORE_INDEX_KEY = "explore_index";
const EXPLORE_MAX = 500;

/** Every saved check that found at least one card, newest first. */
export async function readExploreIndex(store?: Store): Promise<ExploreEntry[]> {
  const raw = await (store ?? new FileStore()).get(EXPLORE_INDEX_KEY);
  try {
    return raw ? (JSON.parse(raw) as ExploreEntry[]) : [];
  } catch {
    return [];
  }
}

/** Store key for the latest saved check of an article, by title. */
export function articleKey(lang: string, title: string): string {
  const norm = title.replace(/_/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  return `latest_${lang}_${norm.replace(/[^\p{L}\p{N}]+/gu, "_")}`;
}

/** The latest saved check of an article, so a repeat search needs no work. */
export async function getLatestResult(lang: string, title: string, store?: Store): Promise<CheckResult | null> {
  const s = store ?? new FileStore();
  const id = await s.get(articleKey(lang, title));
  return id ? getResult(id, s) : null;
}

const RESULT_ID_RE = /^[\w-]{4,40}$/;

export async function getResult(
  id: string,
  store?: Store
): Promise<CheckResult | null> {
  if (!RESULT_ID_RE.test(id)) return null;
  const s = store ?? new FileStore();
  const raw = await s.get(`result_${id}`);
  if (raw !== null) return JSON.parse(raw) as CheckResult;
  try {
    const sharesRaw = await readFile(join(publishedDir(), "shares.json"), "utf8");
    const shares = JSON.parse(sharesRaw) as Record<string, CheckResult>;
    return shares[id] ?? null;
  } catch {
    return null;
  }
}

function parseInput(input: string): WikiRef {
  const trimmed = input.trim();
  try {
    return parseWikiUrl(trimmed);
  } catch (e) {
    if (!trimmed || trimmed.includes("://") || trimmed.includes("/")) throw e;
    return { lang: "en", title: trimmed };
  }
}

export async function runCheck(opts: RunCheckOptions): Promise<CheckResult> {
  const mode = opts.mode && opts.mode !== "auto" ? opts.mode : resolveMode();
  if (mode === "live" && persistenceKind() === "ephemeral") {
    throw new Error(
      "Live Ember checks are refused here because the spend ledger would not persist. " +
        "Set BLOB_READ_WRITE_TOKEN to a private Vercel Blob store, or run locally."
    );
  }
  const store = opts.store ?? new FileStore();
  const ledger = opts.ledger ?? new Ledger({ store, capUsd: budgetCapUsd() });
  const ipHash = opts.ip ? hashIp(opts.ip) : null;
  if (ipHash) await ledger.beginRun(ipHash);
  try {
    return await runInner(opts, mode, store, ledger);
  } finally {
    if (ipHash) await ledger.endRun(ipHash);
  }
}

async function runInner(
  opts: RunCheckOptions,
  mode: CheckMode,
  store: Store,
  ledger: Ledger
): Promise<CheckResult> {
  const id = randomBytes(6).toString("base64url");
  const emit = (event: ProgressEvent) => opts.onEvent?.(event);
  const ref = parseInput(opts.input);
  const editionsMode = opts.editionLangs !== undefined;
  const explicitCodes = editionsMode ? [...new Set(opts.editionLangs!)].sort() : [];
  const maxLinks = editionsMode ? 0 : (opts.maxLinks ?? 60);
  const trace = opts.trace ?? [];
  const startedAt = Date.now();
  const hint = (opts.hint ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  let hintStats: { text: string; pairs: number; cards: number } | undefined;

  // 0. Already checked? Serve the saved result: no fetch, no Ember, no cost.
  if (!editionsMode && opts.fresh !== true && !opts.stopBeforeEmber && !hint) {
    const lookup = startStage(trace, "saved");
    const saved = await getLatestResult(ref.lang, ref.title, store);
    if (saved && saved.mode === mode) {
      lookup.done(`Served the saved check from ${saved.createdAt}. Nothing fetched, no Ember calls.`);
      emit({ type: "cached" });
      emit({ type: "article", title: saved.article.title, url: saved.article.url, revid: saved.article.revid, linked: saved.linkedFetched });
      for (const c of saved.contradictions) emit({ type: "contradiction", contradiction: c });
      return {
        ...saved,
        cached: true,
        cost: blankCost(mode === "mock"),
        notes: [
          `No new spend. ${saved.article.title} was already checked on ${saved.createdAt.slice(0, 10)}.`,
          ...saved.notes.filter((n) => !n.startsWith("No new spend.")),
        ],
      };
    }
    lookup.done("No saved check for this article.");
  }

  emit({
    type: "stage",
    stage: "fetch",
    detail: editionsMode
      ? `Fetching ${ref.title} and its editions…`
      : `Fetching ${ref.title} and up to ${maxLinks} linked pages…`,
  });
  const doFetchBundle = opts.fetchBundle ?? liveFetchBundle;
  const fetchStage = startStage(trace, "fetch");
  let bundle: Awaited<ReturnType<typeof doFetchBundle>>;
  try {
    bundle = await doFetchBundle(ref, maxLinks);
  } catch (e) {
    fetchStage.fail(e, { input: opts.input, title: ref.title, lang: ref.lang });
    throw e;
  }
  const article = bundle.article;
  {
    const linkedChars = bundle.linked.reduce((n, p) => n + p.extract.length, 0);
    const stats = bundle.stats;
    fetchStage.done(
      `${article.title} (rev ${article.revid}): ${article.extract.length.toLocaleString("en-US")} chars. ` +
        (stats
          ? `${stats.linksFound} article links found, first ${stats.requested} requested, ${stats.loaded} loaded ` +
            `(${stats.fullText ?? 0} in full, the rest opening section only), ${stats.failed.length} failed. `
          : `${bundle.linked.length} linked pages loaded. `) +
        `${linkedChars.toLocaleString("en-US")} chars of linked text.`,
      {
        linked: bundle.linked.map((p) => `${p.title} (${p.extract.length} chars)`),
        failed: stats?.failed ?? [],
      }
    );
  }
  const modelText = articleForModel(article);
  const promptArticle = {
    lang: article.lang,
    title: article.title,
    url: article.url,
    modelText,
  };

  const doFetchLanglinks = opts.fetchLanglinks ?? liveFetchLanglinks;
  const doFetchEditions = opts.fetchEditions ?? liveFetchEditions;
  let codes = explicitCodes;
  let langlinks: LangLink[] | null = null;
  if (editionsMode && codes.length === 0) {
    langlinks = await doFetchLanglinks({ lang: article.lang, title: article.title });
    codes = defaultEditionLangs(
      langlinks.map((l) => l.lang),
      article.lang,
      MAJOR_LANGS.length
    );
  }

  const langsPart = editionsMode ? codes.join("-") : "links";
  const key = cacheKey(mode, article.lang, langsPart, article.pageid, article.revid);
  // "Check again" (fresh) always reruns, even on an unchanged revision.
  const hit = opts.fresh === true || hint ? null : await store.get(key);
  if (hit !== null) {
    const stored = JSON.parse(hit) as CheckResult;
    emit({ type: "cached" });
    startStage(trace, "saved").done(`Revision ${article.revid} was already checked. Served the saved check.`);
    if (!editionsMode && !opts.stopBeforeEmber) await store.set(articleKey(article.lang, article.title), stored.id);
    return {
      ...stored,
      cached: true,
      cost: blankCost(mode === "mock"),
      notes: [
        `No new spend. Revision ${article.revid} was already checked. ` +
          `The first pass cost ${formatUsd(stored.cost.usd)}` +
          `${stored.cost.simulated ? " simulated" : ""}.`,
        ...stored.notes,
      ],
    };
  }

  // Ready-made cache: Stanford already labeled this article, so serve those
  // cards instantly with zero Ember calls. A prior live check of this exact
  // revision (above) still wins, and `fresh` skips the seed. Live only, so
  // mock mode keeps exercising the real pipeline.
  if (!editionsMode && mode === "live" && article.lang === "en" && opts.fresh !== true) {
    const seeds = await findSeedCards(article.title);
    if (seeds.length > 0) {
      emit({ type: "article", title: article.title, url: article.url, revid: article.revid, linked: 0 });
      emit({ type: "claims", count: seeds.length });
      for (const seed of seeds) emit({ type: "contradiction", contradiction: seed });
      const seedId =
        "seed-" +
        createHash("sha256")
          .update(`wikicollide:${normalizeTitle(article.title)}`)
          .digest("hex")
          .slice(0, 12);
      const seeded: CheckResult = {
        id: seedId,
        createdAt: new Date().toISOString(),
        mode,
        model: emberModelId(),
        cached: true,
        article: {
          lang: article.lang,
          title: article.title,
          url: article.url,
          pageid: article.pageid,
          revid: article.revid,
          timestamp: article.timestamp,
        },
        linkedConsidered: 0,
        linkedFetched: 0,
        claims: seeds.map((s) => ({
          text: s.claim,
          quote: s.claimQuote,
          section: s.claimSection,
          entities: [],
          dates: [],
          numbers: [],
        })),
        pairsChecked: 0,
        pairsDropped: 0,
        contradictions: seeds,
        cost: blankCost(false),
        notes: [
          `${seeds.length} known contradiction${seeds.length === 1 ? "" : "s"} ` +
            "from the Stanford benchmark for this article. Served instantly, no spend.",
        ],
        truncated: false,
        stoppedReason: null,
        scope: "links",
        seeded: true,
      };
      // Stored under the deterministic id only, never under the revision
      // cache key, so a fresh live check of this revision still runs.
      startStage(trace, "seed").done(`${seeds.length} Stanford benchmark card(s) for this article. Served with no Ember calls.`);
      seeded.trace = trace;
      if (!opts.signal?.aborted) {
        await store.set(`result_${seedId}`, JSON.stringify(seeded));
        await store.set(articleKey(article.lang, article.title), seedId);
      }
      return seeded;
    }
  }

  let editions: Article[] = [];
  if (editionsMode) {
    langlinks ??= await doFetchLanglinks({ lang: article.lang, title: article.title });
    editions = await doFetchEditions(langlinks, codes, codes.length);
    emit({ type: "fetched", done: editions.length, total: editions.length });
  } else {
    emit({
      type: "fetched",
      done: bundle.linked.length,
      total: bundle.linked.length,
    });
  }
  emit({
    type: "article",
    title: article.title,
    url: article.url,
    revid: article.revid,
    linked: editionsMode ? editions.length : bundle.linked.length,
  });

  const guard = new SpendGuard(opts.runCap ?? runCapUsd());
  const notes: string[] = [];
  if (editionsMode && mode === "mock") {
    notes.push(
      "Mock mode never reports cross-language findings. " +
        "Comparing editions needs a live Muse Ember check."
    );
  }
  const cost = blankCost(mode === "mock");
  let pairsChecked = 0;
  let pairsDropped = 0;
  let stoppedReason: StoppedReason = null;
  let rankedClaims: AtomicClaim[] = [];
  const contradictions: Contradiction[] = [];
  const seenCards = new Set<string>();

  type CallOutcome<T> =
    | { ok: true; value: T }
    | { ok: false; stopped: string };

  const guardedCall = async <T>(
    holdId: string,
    prompt: string,
    maxOutput: number,
    fn: () => Promise<{ value: T; usage: EmberUsage }>
  ): Promise<CallOutcome<T>> => {
    const hold = usageCostUsd({
      inputTokens: estimateTokens(prompt),
      outputTokens: maxOutput,
      cachedTokens: 0,
    });
    const stop = guard.check(hold);
    if (stop) return { ok: false, stopped: stop };
    if (mode === "live") {
      try {
        await ledger.reserve(holdId, hold, id);
      } catch (e) {
        if (e instanceof BudgetError) return { ok: false, stopped: e.message };
        throw e;
      }
    }
    let result: { value: T; usage: EmberUsage };
    try {
      result = await fn();
    } catch (e) {
      if (mode === "live") await ledger.release(holdId);
      throw e;
    }
    const actual = usageCostUsd(result.usage);
    if (mode === "live") {
      await ledger.commit(holdId, actual, id);
    } else {
      await ledger.recordSimulated(actual, id);
    }
    guard.add(actual);
    cost.usd += actual;
    cost.inputTokens += result.usage.inputTokens;
    cost.outputTokens += result.usage.outputTokens;
    cost.cachedTokens += result.usage.cachedTokens;
    cost.reasoningTokens += result.usage.reasoningTokens;
    cost.calls += 1;
    emit({ type: "cost", cost: { ...cost } });
    return { ok: true, value: result.value };
  };

  const finish = async (): Promise<CheckResult> => {
    if (pairsDropped > 0) {
      notes.push(
        `${pairsDropped} model finding(s) dropped because a quote was not verbatim in the fetched page.`
      );
    }
    const result: CheckResult = {
      id,
      createdAt: new Date().toISOString(),
      mode,
      model: mode === "live" ? emberModelId() : "mock",
      cached: false,
      article: {
        lang: article.lang,
        title: article.title,
        url: article.url,
        pageid: article.pageid,
        revid: article.revid,
        timestamp: article.timestamp,
      },
      linkedConsidered: editionsMode
        ? 0
        : extractLinks(article.wikitext, article.title, maxLinks).length,
      linkedFetched: editionsMode ? 0 : bundle.linked.length,
      claims: rankedClaims,
      pairsChecked,
      pairsDropped,
      contradictions,
      cost,
      notes,
      truncated: stoppedReason !== null,
      stoppedReason,
      scope: editionsMode ? "editions" : "links",
      ...(editionsMode ? { languages: codes } : {}),
      ...(hintStats
        ? { hint: { ...hintStats, cards: contradictions.filter((c) => c.fromHint && c.shareable).length } }
        : {}),
    };
    const cards = contradictions.filter((c) => c.shareable).length;
    startStage(trace, "result").done(
      `${cards} card(s) from ${contradictions.length} confirmed contradiction(s). ` +
        `${cost.calls} Ember call(s), $${cost.usd.toFixed(4)}. ${((Date.now() - startedAt) / 1000).toFixed(1)}s total.`
    );
    result.trace = trace;
    if (stoppedReason === null && !opts.signal?.aborted && !opts.stopBeforeEmber) {
      await store.set(key, JSON.stringify(result));
      await store.set(`result_${id}`, JSON.stringify(result));
      // Index by both the title typed and the canonical title.
      await store.set(articleKey(article.lang, article.title), id);
      if (!editionsMode) await store.set(articleKey(ref.lang, ref.title), id);
      // Explore lists every check that found a card, newest first.
      if (cards > 0) {
        await store.update<ExploreEntry[]>(EXPLORE_INDEX_KEY, (current) =>
          [
            { id, title: article.title, createdAt: result.createdAt, cards },
            ...(current ?? []).filter((e) => e.title !== article.title),
          ].slice(0, EXPLORE_MAX)
        );
      }
    }
    return result;
  };

  type BatchJob<T> = {
    prompt: string;
    maxOutput: number;
    run: () => Promise<{ value: T; usage: EmberUsage }>;
  };

  /**
   * Many Ember calls at once under one budget hold: they run in parallel and
   * the ledger is written once. Jobs past the run cap are not sent.
   */
  const batchCalls = async <T>(
    label: string,
    jobs: BatchJob<T>[],
    onProgress: (done: number, total: number) => void
  ): Promise<{ results: (T | null)[]; stopped: string | null; errors: string[] }> => {
    const results: (T | null)[] = jobs.map(() => null);
    const errors: string[] = [];
    const holds = jobs.map((j) =>
      usageCostUsd({ inputTokens: estimateTokens(j.prompt), outputTokens: j.maxOutput, cachedTokens: 0 })
    );
    let n = jobs.length;
    let total = holds.reduce((a, b) => a + b, 0);
    while (n > 0 && guard.check(total) !== null) {
      n -= 1;
      total -= holds[n];
    }
    const stopped = n < jobs.length ? guard.check(total + holds[n]) : null;
    if (n === 0) return { results, stopped, errors };
    const holdId = `${label}-${id}`;
    if (mode === "live") {
      try {
        await ledger.reserve(holdId, total, id);
      } catch (e) {
        if (e instanceof BudgetError) return { results, stopped: e.message, errors };
        throw e;
      }
    }
    let spent = 0;
    let next = 0;
    let done = 0;
    let failed = 0;
    const worker = async () => {
      while (next < n && !opts.signal?.aborted) {
        const i = next++;
        try {
          const r = await jobs[i].run();
          results[i] = r.value;
          const actual = usageCostUsd(r.usage);
          spent += actual;
          cost.usd += actual;
          cost.inputTokens += r.usage.inputTokens;
          cost.outputTokens += r.usage.outputTokens;
          cost.cachedTokens += r.usage.cachedTokens;
          cost.reasoningTokens += r.usage.reasoningTokens;
          cost.calls += 1;
        } catch (e) {
          failed += 1;
          if (errors.length < 5) errors.push(e instanceof Error ? e.message.slice(0, 300) : String(e));
        }
        done += 1;
        onProgress(done, n);
      }
    };
    try {
      await Promise.all(Array.from({ length: Math.min(EMBER_CONCURRENCY, n) }, worker));
    } finally {
      if (mode === "live") await ledger.commit(holdId, spent, id);
      else await ledger.recordSimulated(spent, id);
      guard.add(spent);
      emit({ type: "cost", cost: { ...cost } });
    }
    if (failed > 0) notes.push(`${failed} Muse Ember call(s) failed and were skipped.`);
    return { results, stopped, errors };
  };

  const addContradiction = (contradiction: Contradiction) => {
    contradictions.push(contradiction);
    emit({ type: "contradiction", contradiction: { ...contradiction } });
  };

  // 1. Our code finds the clashes: same subject, different value. Ember only
  //    referees each one and writes the question. Answers are copied by code.
  if (!editionsMode) {
    emit({
      type: "stage",
      stage: "compare",
      detail: `Comparing ${article.title} with ${bundle.linked.length} linked pages…`,
    });
    const compareStage = startStage(trace, "compare");
    const clashStats = { aWithValues: 0, bWithValues: 0, found: 0 };
    const aSentences = articleSentences(article, -1);
    const bSentences = bundle.linked.flatMap((page, i) => articleSentences(page, i));
    const clashes = findClashes(aSentences, bSentences, { limit: opts.maxPairs ?? 24, stats: clashStats });
    const eventStats = { found: 0 };
    const sameEvents = findSameEvents(aSentences, bSentences, { limit: 4, stats: eventStats });
    const hintPairs = hint ? findHintPairs(hint, aSentences, bSentences, { limit: 4 }) : [];
    // Passages Ember reads whole: the user's hunch first, then same-date events.
    type ReadPair = { a: ClashSentence; b: ClashSentence; label: string; date?: string; fromHint?: boolean };
    const events: ReadPair[] = [
      ...hintPairs.map((p) => ({ a: p.a, b: p.b, label: "your hunch", fromHint: true })),
      ...sameEvents.map((e) => ({ a: e.a, b: e.b, label: e.date.text, date: e.date.text })),
    ];
    if (hint) hintStats = { text: hint, pairs: hintPairs.length, cards: 0 };
    const suspectRow = (c: (typeof clashes)[number], i: number) => ({
      n: i + 1,
      score: Math.round(c.score * 10) / 10,
      values: `${c.valueA.text} ≠ ${c.valueB.text} (${c.valueA.kind})`,
      page: bundle.linked[c.b.page]?.title ?? "?",
      a: clip(c.a.text),
      b: clip(c.b.text),
    });
    compareStage.done(
      `${aSentences.length} article sentences (${clashStats.aWithValues} with a year, date or number) vs ` +
        `${bSentences.length} linked sentences (${clashStats.bWithValues} with values). ` +
        `${clashStats.found} different-value suspects found, top ${clashes.length} kept, ${Math.max(0, clashStats.found - clashes.length)} dropped. ` +
        `${eventStats.found} same-date sentence pairs found, ${sameEvents.length} kept to read as one event.` +
        (hint ? ` Hunch "${hint}": ${hintPairs.length} sentence pair(s) found.` : ""),
      {
        suspects: clashes.map(suspectRow),
        hunchPairs: hintPairs.map((p, i) => ({
          n: i + 1,
          page: bundle.linked[p.b.page]?.title ?? "?",
          a: clip(p.a.text),
          b: clip(p.b.text),
        })),
        sameEvents: sameEvents.map((e, i) => ({
          n: i + 1,
          date: e.date.text,
          page: bundle.linked[e.b.page]?.title ?? "?",
          a: clip(e.a.text),
          b: clip(e.b.text),
        })),
      }
    );
    clashes.forEach((c, i) =>
      emit({ type: "suspect", n: i, valueA: c.valueA.text, valueB: c.valueB.text, page: bundle.linked[c.b.page]?.title ?? "" })
    );
    events.forEach((e, i) =>
      emit({
        type: "suspect",
        n: clashes.length + i,
        valueA: e.label,
        valueB: "",
        page: bundle.linked[e.b.page]?.title ?? "",
        label: e.fromHint ? `your hunch · ${bundle.linked[e.b.page]?.title ?? ""}` : `${e.label}: two accounts`,
      })
    );
    if (opts.stopBeforeEmber) {
      startStage(trace, "ember").done("Skipped: free debug run, no Ember calls.");
      return finish();
    }
    rankedClaims = [...new Map(clashes.map((c) => [c.a.text, c.a])).values()].map((a) => ({
      text: a.text,
      quote: a.text,
      section: a.section,
      entities: [],
      dates: [],
      numbers: [],
    }));
    emit({ type: "claims", count: rankedClaims.length });
    if (clashes.length > 0) {
      emit({
        type: "stage",
        stage: "judge",
        detail: `Muse Ember is checking ${clashes.length} possible contradiction${clashes.length === 1 ? "" : "s"}…`,
      });
      emit({ type: "checks", done: 0, total: clashes.length, inflight: 0 });
      const inputs = clashes.map((c) => ({
        titleA: article.title,
        sentenceA: c.a.text,
        valueA: c.valueA.text,
        titleB: bundle.linked[c.b.page].title,
        sentenceB: c.b.text,
        valueB: c.valueB.text,
      }));
      const refereeStage = startStage(trace, "ember-referee");
      const { results, stopped, errors } = await batchCalls<RefereeVerdict>(
        "referee",
        inputs.map((input, i) => ({
          prompt: refereePrompt(input),
          maxOutput: REFEREE_MAX_OUTPUT,
          run: () =>
            (mode === "live" ? refereeClash({ ...input, cacheKey: key }) : mockRefereeClash(input)).then((r) => {
              emit({ type: "verdict", n: i, yes: r.verdict.sameQuestion && r.verdict.confidence >= 0.5 });
              return { value: r.verdict, usage: r.usage };
            }),
        })),
        (done, total) => emit({ type: "checks", done, total, inflight: 0 })
      );
      if (stopped) {
        notes.push(stopped);
        stoppedReason = "budget";
      }
      const answered = results.filter((v) => v !== null);
      const yes = answered.filter((v) => v!.sameQuestion && v!.confidence >= 0.5).length;
      refereeStage.done(
        `${clashes.length} suspects sent, ${answered.length} answered, ${clashes.length - answered.length} failed or not sent. ` +
          `${yes} same question, ${answered.length - yes} not.` +
          (stopped ? ` Stopped: ${stopped}` : ""),
        {
          verdicts: results.map((v, i) => ({
            n: i + 1,
            values: `${clashes[i].valueA.text} ≠ ${clashes[i].valueB.text}`,
            verdict: v === null ? "no answer" : v.sameQuestion ? `yes (${v.confidence})` : `no (${v.confidence})`,
            question: v?.question ?? "",
            aIs: v?.aIs ?? "",
            bIs: v?.bIs ?? "",
          })),
          errors,
        }
      );
      // Every "yes" gets a second, more careful look. A card needs both.
      const yesIdx = results.flatMap((v, i) => (v && v.sameQuestion && v.confidence >= 0.5 ? [i] : []));
      if (yesIdx.length > 0 && mode === "live" && stoppedReason === null) {
        const confirmStage = startStage(trace, "ember-confirm");
        const second = await batchCalls<RefereeVerdict>(
          "confirm",
          yesIdx.map((i) => ({
            prompt: refereePrompt(inputs[i]),
            maxOutput: REFEREE_MAX_OUTPUT * 4,
            run: () =>
              refereeClash({ ...inputs[i], cacheKey: `${key}-confirm`, effort: CONFIRM_EFFORT }).then((r) => ({
                value: r.verdict,
                usage: r.usage,
              })),
          })),
          () => {}
        );
        yesIdx.forEach((i, k) => {
          const v2 = second.results[k];
          const kept = !!v2 && v2.sameQuestion && v2.confidence >= 0.5;
          if (!kept) {
            results[i] = { ...results[i]!, sameQuestion: false };
            emit({ type: "verdict", n: i, yes: false });
          }
        });
        confirmStage.done(
          `${yesIdx.length} "yes" re-checked with more reasoning; ${yesIdx.filter((i) => results[i]?.sameQuestion).length} kept.`,
          {
            verdicts: yesIdx.map((i, k) => ({
              n: i + 1,
              values: `${clashes[i].valueA.text} ≠ ${clashes[i].valueB.text}`,
              second: second.results[k] ? `${second.results[k]!.sameQuestion ? "yes" : "no"} (${second.results[k]!.confidence})` : "no answer",
            })),
            errors: second.errors,
          }
        );
      }
      const gateStage = startStage(trace, "card-gate");
      const gateRejects: { n: number; why: string }[] = [];
      results.forEach((verdict, i) => {
        if (!verdict) return;
        pairsChecked += 1;
        if (!verdict.sameQuestion || verdict.confidence < 0.5) return;
        const c = clashes[i];
        const page = bundle.linked[c.b.page];
        if (!quoteAppears(c.a.text, article.extract) || !quoteAppears(c.b.text, page.extract)) {
          pairsDropped += 1;
          gateRejects.push({ n: i + 1, why: "sentence not found word for word on the page" });
          return;
        }
        const card = checkCard(
          { question: verdict.question, answerA: c.valueA.text, answerB: c.valueB.text, answerKind: answerKindFor(c.valueA.kind) },
          c.a.text,
          c.b.text
        );
        const dedupKey = `${normalizeQuote(c.a.text)}||${normalizeQuote(c.b.text)}`;
        if (!card.shareable) {
          gateRejects.push({ n: i + 1, why: `${card.problems.join("; ")} (question: "${verdict.question}")` });
          return;
        }
        if (seenCards.has(dedupKey)) {
          gateRejects.push({ n: i + 1, why: "duplicate" });
          return;
        }
        seenCards.add(dedupKey);
        addContradiction({
          id: `card-${contradictions.length + 1}`,
          claim: c.a.text,
          claimQuote: c.a.text,
          claimSection: c.a.section,
          quoteA: c.a.text,
          quoteB: c.b.text,
          titleA: article.title,
          titleB: page.title,
          sectionUrlA: sectionUrl(article.url, c.a.section),
          sectionUrlB: sectionUrl(page.url, c.b.section),
          revisionUrlA: revisionUrl(article.url, article.revid),
          revisionUrlB: revisionUrl(page.url, page.revid),
          revidA: article.revid,
          revidB: page.revid,
          langA: article.lang,
          langB: page.lang,
          explanation: "",
          question: card.question,
          answerA: card.answerA,
          answerB: card.answerB,
          ...(card.answerKind ? { answerKind: card.answerKind } : {}),
          shareable: true,
          confidence: verdict.confidence,
          inconsistencyType: c.valueA.kind === "number" || c.valueA.kind === "ordinal" ? "Numerical" : "Temporal",
          source: mode === "mock" ? "mock" : "ember",
        });
      });
      gateStage.done(`${yes} confirmed → ${contradictions.length} card(s), ${gateRejects.length} rejected.`, { rejected: gateRejects });
    }
    // Same date, same names: both pages tell the same event. Ember reads both
    // passages and says whether the accounts conflict.
    if (events.length > 0 && stoppedReason === null && !opts.signal?.aborted) {
      const inputs = events.map((e) => ({
        ...(e.date ? { date: e.date } : { hint }),
        titleA: article.title,
        // A short article is the whole account; a long one, the passage around the date.
        passageA: article.extract.length <= SHORT_ARTICLE_CHARS ? article.extract.replace(/\s+/g, " ").trim() : (e.a.context ?? e.a.text),
        titleB: bundle.linked[e.b.page].title,
        passageB: e.b.context ?? e.b.text,
      }));
      const eventStage = startStage(trace, "ember-events");
      const { results, stopped, errors } = await batchCalls<EventVerdict>(
        "events",
        inputs.map((input, i) => ({
          prompt: eventPrompt(input),
          maxOutput: EVENT_MAX_OUTPUT,
          run: () =>
            (mode === "live" ? judgeEvent({ ...input, cacheKey: key }) : mockJudgeEvent(input)).then((r) => {
              emit({ type: "verdict", n: clashes.length + i, yes: r.verdict.disagree && r.verdict.confidence >= 0.5 });
              return { value: r.verdict, usage: r.usage };
            }),
        })),
        () => {}
      );
      if (stopped) {
        notes.push(stopped);
        stoppedReason = "budget";
      }
      const eventYes = results.flatMap((v, i) => (v && v.disagree && v.confidence >= 0.5 ? [i] : []));
      if (eventYes.length > 0 && mode === "live" && stoppedReason === null) {
        const second = await batchCalls<EventVerdict>(
          "event-confirm",
          eventYes.map((i) => ({
            prompt: eventPrompt(inputs[i]),
            maxOutput: EVENT_MAX_OUTPUT * 4,
            run: () =>
              judgeEvent({ ...inputs[i], cacheKey: `${key}-confirm`, effort: CONFIRM_EFFORT }).then((r) => ({
                value: r.verdict,
                usage: r.usage,
              })),
          })),
          () => {}
        );
        eventYes.forEach((i, k) => {
          const v2 = second.results[k];
          if (!v2 || !v2.disagree || v2.confidence < 0.5) {
            results[i] = { ...results[i]!, disagree: false };
            emit({ type: "verdict", n: clashes.length + i, yes: false });
          }
        });
      }
      const rejects: { n: number; why: string }[] = [];
      results.forEach((v, i) => {
        if (!v) return;
        pairsChecked += 1;
        if (!v.disagree || v.confidence < 0.5) return;
        const e = events[i];
        const page = bundle.linked[e.b.page];
        if (!quoteAppears(v.quoteA, article.extract) || !quoteAppears(v.quoteB, page.extract)) {
          pairsDropped += 1;
          rejects.push({ n: i + 1, why: "a quoted sentence is not on the page word for word" });
          return;
        }
        const card = checkCard(
          { question: v.question, answerA: v.answerA, answerB: v.answerB },
          v.quoteA,
          v.quoteB
        );
        if (!card.shareable) {
          rejects.push({ n: i + 1, why: `${card.problems.join("; ")} (${v.question} ${v.answerA} ≠ ${v.answerB})` });
          return;
        }
        const dedupKey = `${normalizeQuote(v.quoteA)}||${normalizeQuote(v.quoteB)}`;
        if (seenCards.has(dedupKey)) return;
        seenCards.add(dedupKey);
        addContradiction({
          id: `card-${contradictions.length + 1}`,
          claim: v.quoteA,
          claimQuote: v.quoteA,
          claimSection: e.a.section,
          quoteA: v.quoteA,
          quoteB: v.quoteB,
          titleA: article.title,
          titleB: page.title,
          sectionUrlA: sectionUrl(article.url, e.a.section),
          sectionUrlB: sectionUrl(page.url, e.b.section),
          revisionUrlA: revisionUrl(article.url, article.revid),
          revisionUrlB: revisionUrl(page.url, page.revid),
          revidA: article.revid,
          revidB: page.revid,
          langA: article.lang,
          langB: page.lang,
          explanation: "",
          question: card.question,
          answerA: card.answerA,
          answerB: card.answerB,
          shareable: true,
          ...(e.fromHint ? { fromHint: true } : {}),
          confidence: v.confidence,
          inconsistencyType: "Other",
          source: mode === "mock" ? "mock" : "ember",
        });
      });
      eventStage.done(
        `${events.length} same-event pair(s) read. Ember said the accounts conflict on ` +
          `${results.filter((v) => v && v.disagree && v.confidence >= 0.5).length}; ${rejects.length} rejected by the gate.`,
        {
          verdicts: results.map((v, i) => ({
            n: i + 1,
            about: events[i].label,
            verdict: v === null ? "no answer" : v.disagree ? `conflict (${v.confidence})` : `agree (${v.confidence})`,
            card: v && v.disagree ? `${v.question} ${v.answerA} ≠ ${v.answerB}` : "",
          })),
          rejected: rejects,
          errors,
        }
      );
    }
    if (clashes.length === 0 && events.length === 0) {
      startStage(trace, "ember").done("Skipped: our code found nothing to check, so Ember was never called.");
    }
    return finish();
  }

  // 2. Code found nothing clear (the clash may be a name or a place), so
  //    Ember reads the article's claims and judges pairs itself.
  emit({ type: "stage", stage: "extract", detail: "Extracting atomic claims…" });
  const extractPromptText = extractPrompt(promptArticle);
  const extractStage = startStage(trace, "ember-extract");
  let extracted: CallOutcome<AtomicClaim[]>;
  try {
    extracted = await guardedCall<AtomicClaim[]>(
    `extract-${id}`,
    extractPromptText,
    EXTRACT_MAX_OUTPUT,
    () =>
      mode === "live"
        ? extractClaims(promptArticle, key).then((r) => ({
            value: r.claims,
            usage: r.usage,
          }))
        : mockExtractClaims(promptArticle, article.sections).then((r) => ({
            value: r.claims,
            usage: r.usage,
          }))
    );
  } catch (e) {
    extractStage.fail(e);
    throw e;
  }
  if (!extracted.ok) {
    extractStage.done(`Stopped: ${extracted.stopped}`);
    notes.push(extracted.stopped);
    stoppedReason = "budget";
    return finish();
  }
  const keptClaims = extracted.value.filter((claim) =>
    quoteAppears(claim.quote, article.extract)
  );
  const droppedClaims = extracted.value.length - keptClaims.length;
  if (droppedClaims > 0) {
    notes.push(
      `${droppedClaims} extracted claim(s) dropped because the quote was not verbatim in the fetched article.`
    );
  }
  rankedClaims = rankClaimsByCheckability(keptClaims).slice(
    0,
    opts.maxClaims ?? MAX_CLAIMS
  );
  if (keptClaims.length > rankedClaims.length) {
    notes.push(
      `${keptClaims.length - rankedClaims.length} lower-ranked claim(s) skipped; checking the top ${rankedClaims.length}.`
    );
  }
  extractStage.done(
    `${extracted.value.length} claims extracted, ${keptClaims.length} quoted word for word, top ${rankedClaims.length} checked.`,
    { claims: rankedClaims.map((c) => clip(c.text)), droppedNotVerbatim: droppedClaims }
  );
  emit({ type: "claims", count: rankedClaims.length });

  type PairJob = {
    claim: AtomicClaim;
    passageText: string;
    passageSection: string;
    otherTitle: string;
    otherLang: string;
    otherUrl: string;
    otherRevid: number;
    otherExtract: string;
    crossLingual: boolean;
  };
  let jobs: PairJob[];
  if (!editionsMode) {
    const selected = selectLinkedPairs(
      rankedClaims,
      bundle.linked,
      opts.maxPairs ?? 24
    );
    jobs = selected.map((s) => ({
      claim: rankedClaims[s.claimIndex],
      passageText: s.passage,
      passageSection: s.section,
      otherTitle: bundle.linked[s.pageIndex].title,
      otherLang: article.lang,
      otherUrl: bundle.linked[s.pageIndex].url,
      otherRevid: bundle.linked[s.pageIndex].revid,
      otherExtract: bundle.linked[s.pageIndex].extract,
      crossLingual: false,
    }));
  } else {
    const selected = selectEditionPairs(rankedClaims, editions, opts.maxPairs ?? 16);
    jobs = selected.map((s) => ({
      claim: rankedClaims[s.claimIndex],
      passageText: s.passage,
      passageSection: "Lead",
      otherTitle: editions[s.editionIndex].title,
      otherLang: editions[s.editionIndex].lang,
      otherUrl: editions[s.editionIndex].url,
      otherRevid: editions[s.editionIndex].revid,
      otherExtract: editions[s.editionIndex].extract,
      crossLingual: true,
    }));
  }

  startStage(trace, "pair-select").done(`${jobs.length} claim/passage pair(s) picked by word overlap.`, {
    pairs: jobs.map((j, i) => ({ n: i + 1, claim: clip(j.claim.text, 120), page: j.otherTitle, passage: clip(j.passageText, 120) })),
  });
  const judgeStage = startStage(trace, "ember-judge");
  emit({ type: "stage", stage: "judge", detail: `Muse Ember is checking ${jobs.length} pair(s)…` });
  emit({ type: "checks", done: 0, total: jobs.length, inflight: 0 });
  const pairInputs = jobs.map((job) => ({
    claim: { text: job.claim.text, quote: job.claim.quote, section: job.claim.section },
    passage: { text: job.passageText, title: job.otherTitle, url: job.otherUrl },
  }));
  const judgedAll = await batchCalls<PairVerdict>(
    "pairs",
    jobs.map((job, i) => ({
      prompt: pairPrompt(promptArticle, { crossLingual: job.crossLingual }, pairInputs[i].claim, pairInputs[i].passage),
      maxOutput: PAIR_MAX_OUTPUT,
      run: () =>
        (mode === "live"
          ? judgePair({
              article: promptArticle,
              claim: pairInputs[i].claim,
              passage: pairInputs[i].passage,
              crossLingual: job.crossLingual,
              otherLang: job.otherLang,
              cacheKey: key,
            })
          : mockJudgePair({
              article: promptArticle,
              claim: pairInputs[i].claim,
              passage: pairInputs[i].passage,
              crossLingual: job.crossLingual,
              otherLang: job.otherLang,
              sourceExtract: article.extract,
              targetExtract: job.otherExtract,
            })
        ).then((r) => ({ value: r.verdict, usage: r.usage })),
    })),
    (done, total) => emit({ type: "checks", done, total, inflight: 0 })
  );
  if (judgedAll.stopped) {
    notes.push(judgedAll.stopped);
    stoppedReason = "budget";
  }
  {
    const answered = judgedAll.results.filter((v) => v !== null);
    const said = answered.filter((v) => v!.contradicts && v!.confidence >= 0.5).length;
    judgeStage.done(
      `${jobs.length} pairs sent, ${answered.length} answered. Ember said contradiction on ${said}.` +
        (judgedAll.stopped ? ` Stopped: ${judgedAll.stopped}` : ""),
      {
        verdicts: judgedAll.results.map((v, i) => ({
          n: i + 1,
          verdict: v === null ? "no answer" : v.contradicts ? `contradiction (${v.confidence})` : `no (${v.confidence})`,
          question: v?.question ?? "",
          answers: v ? `${v.answerA} ≠ ${v.answerB}` : "",
        })),
        errors: judgedAll.errors,
      }
    );
  }
  const judgeGate = startStage(trace, "card-gate");
  const judgeRejects: { n: number; why: string }[] = [];
  if (opts.signal?.aborted) {
    stoppedReason = "cancelled";
    notes.push("The check was cancelled.");
  }
  for (const [i, verdict] of judgedAll.results.entries()) {
    if (!verdict) continue;
    const job = jobs[i];
    pairsChecked += 1;
    const quotesOk =
      quoteAppears(verdict.quoteA, article.extract) &&
      quoteAppears(verdict.quoteB, job.otherExtract);
    if (!(verdict.contradicts && verdict.confidence >= 0.5)) continue;
    if (!quotesOk) {
      pairsDropped += 1;
      judgeRejects.push({ n: i + 1, why: "a quote was not found word for word on the page" });
      emit({ type: "dropped", count: pairsDropped });
      continue;
    }
    const dedupKey = `${normalizeQuote(verdict.quoteA)}||${normalizeQuote(verdict.quoteB)}`;
    if (seenCards.has(dedupKey)) {
      judgeRejects.push({ n: i + 1, why: "duplicate" });
      continue;
    }
    seenCards.add(dedupKey);
    const translation = job.otherLang === "en" ? "" : verdict.quoteBTranslation;
    // Same gate as every card (lib/card.ts). A failing one is kept in the
    // result but never shown as a card.
    const card = checkCard(
      { question: verdict.question, answerA: verdict.answerA, answerB: verdict.answerB, answerKind: verdict.answerKind },
      verdict.quoteA,
      verdict.quoteB
    );
    if (!card.shareable) judgeRejects.push({ n: i + 1, why: `no card: ${card.problems.join("; ")}` });
    addContradiction({
      id: `card-${contradictions.length + 1}`,
      claim: job.claim.text,
      claimQuote: job.claim.quote,
      claimSection: job.claim.section,
      quoteA: verdict.quoteA,
      quoteB: verdict.quoteB,
      ...(translation ? { quoteBTranslation: translation } : {}),
      titleA: article.title,
      titleB: job.otherTitle,
      sectionUrlA: sectionUrl(article.url, job.claim.section),
      sectionUrlB: sectionUrl(job.otherUrl, job.passageSection),
      revisionUrlA: revisionUrl(article.url, article.revid),
      revisionUrlB: revisionUrl(job.otherUrl, job.otherRevid),
      revidA: article.revid,
      revidB: job.otherRevid,
      langA: article.lang,
      langB: job.otherLang,
      explanation: verdict.explanation,
      ...(card.shareable
        ? {
            question: card.question,
            answerA: card.answerA,
            answerB: card.answerB,
            ...(card.answerKind ? { answerKind: card.answerKind } : {}),
          }
        : {}),
      shareable: card.shareable,
      ...(card.problems.length > 0 ? { cardProblems: card.problems } : {}),
      confidence: verdict.confidence,
      inconsistencyType: verdict.inconsistencyType,
      source: mode === "mock" ? "mock" : "ember",
    });
  }

  judgeGate.done(
    `${contradictions.filter((c) => c.shareable).length} card(s), ${judgeRejects.length} rejected.`,
    { rejected: judgeRejects }
  );
  return finish();
}

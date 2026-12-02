import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { checkCard } from "./card";
import { hintTerms } from "./clash";
import { formatUsd, usageCostUsd } from "./cost";
import { emberModelId, type EmberUsage } from "./ember";
import { BudgetError, Ledger, hashIp } from "./ledger";
import { rankClaimsByCheckability } from "./lexical";
import {
  CONFIRM_EFFORT,
  EXTRACT_MAX_OUTPUT,
  VERIFY_MAX_OUTPUT,
  VERIFY_THRESHOLD,
  extractClaims,
  verifyFact,
  type AtomicClaim,
  type FactVerdict,
} from "./model";
import { estimateTokens, mockExtractClaims, mockVerifyFact, resolveMode } from "./mock-ember";
import { extractPrompt, verifyPrompt, type PromptArticle } from "./prompts";
import { retrieveEvidence, retrieveFromPages, type Passage } from "./retrieve";
import { persistenceKind } from "./services";
import { FileStore, publishedDir, type Store } from "./store";
import { normalizeQuote, quoteAppears } from "./text";
import { clip, startStage, type StageTrace } from "./trace";
import type { CheckMode, CheckResult, Contradiction, CostTotals, ProgressEvent, StoppedReason } from "./types";
import {
  articleForModel,
  fetchSourceArticle,
  parseWikiUrl,
  revisionUrl,
  sectionUrl,
  type Article,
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

/** Facts checked per article. Each gets its own search and one Ember check. */
export const MAX_FACTS = 25;
/** Ember calls in flight at once during a check. */
const EMBER_CONCURRENCY = 12;
/** An article longer than this is split in two for parallel fact extraction. */
const SPLIT_EXTRACT_CHARS = 9_000;

export type RunCheckOptions = {
  input: string;
  mode?: CheckMode | "auto";
  /** Facts to check (default MAX_FACTS). */
  maxClaims?: number;
  runCap?: number;
  fresh?: boolean;
  signal?: AbortSignal;
  ip?: string | null;
  store?: Store;
  ledger?: Ledger;
  /** Tests and offline runs: the article plus the pages to use as evidence instead of a live search. */
  fetchBundle?: (ref: WikiRef, maxLinks?: number) => Promise<WikiBundle>;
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

/**
 * Save a finished check where the site's pages look for it: its own result,
 * the article's latest check, and (when it found cards) the Explore list.
 * Used by checks run here and by checks sent from someone's own computer.
 */
export async function saveResult(store: Store, result: CheckResult, alsoTitle?: string): Promise<void> {
  const { lang, title } = result.article;
  const cards = result.contradictions.filter((c) => c.shareable).length;
  await store.set(`result_${result.id}`, JSON.stringify(result));
  await store.set(articleKey(lang, title), result.id);
  if (alsoTitle && alsoTitle !== title) await store.set(articleKey(lang, alsoTitle), result.id);
  if (cards > 0) {
    // Sorted by each check's own date, so an older check sent in late
    // takes its place in time instead of jumping to the top.
    await store.update<ExploreEntry[]>(EXPLORE_INDEX_KEY, (current) =>
      [{ id: result.id, title, createdAt: result.createdAt, cards }, ...(current ?? []).filter((e) => e.title !== title)]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, EXPLORE_MAX)
    );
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
  const ledger = opts.ledger ?? new Ledger({ store });
  const ipHash = opts.ip ? hashIp(opts.ip) : null;
  if (ipHash) await ledger.beginRun(ipHash);
  try {
    return await runInner(opts, mode, store, ledger);
  } finally {
    if (ipHash) await ledger.endRun(ipHash);
  }
}

/** How long a played-back check takes on screen (PARALLAX_REPLAY_MS to change; tests use 0). */
function replayMs(): number {
  const n = Number(process.env.PARALLAX_REPLAY_MS);
  return Number.isFinite(n) && n >= 0 ? n : 4500;
}

/**
 * Plays a saved check back through the waiting screen: the article, its
 * facts (hunch facts first), the checking progress and each fact's verdict,
 * then the cards. Same events a live check sends, from the saved result.
 */
async function replaySaved(
  saved: CheckResult,
  hunchCards: Contradiction[],
  matches: (text: string) => boolean,
  emit: (e: ProgressEvent) => void,
  signal?: AbortSignal
): Promise<void> {
  const total = replayMs();
  const pause = (ms: number) =>
    signal?.aborted || ms <= 0 ? Promise.resolve() : new Promise<void>((r) => setTimeout(r, ms));
  const facts = [
    ...saved.claims.filter((f) => matches(`${f.text} ${f.quote}`)),
    ...saved.claims.filter((f) => !matches(`${f.text} ${f.quote}`)),
  ];
  const cardFacts = new Set(saved.contradictions.filter((c) => c.shareable).map((c) => c.claim));
  for (const c of hunchCards) cardFacts.add(c.claim);

  emit({ type: "stage", stage: "fetch", detail: `Reading ${saved.article.title}…` });
  emit({ type: "article", title: saved.article.title, url: saved.article.url, revid: saved.article.revid, linked: saved.linkedFetched });
  await pause(total * 0.1);
  emit({ type: "stage", stage: "extract", detail: "Muse Ember is reading the article's facts…" });
  await pause(total * 0.15);
  emit({ type: "claims", count: facts.length });
  facts.forEach((f, i) => emit({ type: "suspect", n: i, valueA: "", valueB: "", page: "", label: clip(f.text, 42) }));
  emit({ type: "stage", stage: "search", detail: `Searching Wikipedia for ${facts.length} facts…` });
  await pause(total * 0.15);
  emit({ type: "stage", stage: "judge", detail: `Muse Ember is checking ${facts.length} facts against what it found…` });
  emit({ type: "checks", done: 0, total: facts.length, inflight: 0 });
  const step = facts.length ? (total * 0.6) / facts.length : 0;
  for (const [i, f] of facts.entries()) {
    await pause(step);
    emit({ type: "checks", done: i + 1, total: facts.length, inflight: 0 });
    emit({ type: "verdict", n: i, yes: cardFacts.has(f.text) });
  }
  for (const c of saved.contradictions) emit({ type: "contradiction", contradiction: c });
}

/** Split a long article's model text in two at a section heading, for two extraction calls at once. */
function splitForExtraction(modelText: string): string[] {
  if (modelText.length <= SPLIT_EXTRACT_CHARS) return [modelText];
  const mid = Math.floor(modelText.length / 2);
  const after = modelText.indexOf("\n## ", mid);
  const before = modelText.lastIndexOf("\n## ", mid);
  const cut = after > 0 && after - mid < mid - Math.max(0, before) ? after : before > 0 ? before : mid;
  return [modelText.slice(0, cut), modelText.slice(cut)];
}

/**
 * One check, Stanford's retrieve-and-verify method (CLAIRE, EMNLP 2025):
 *   1. Ember splits the article into self-contained facts and writes two
 *      Wikipedia searches for each.
 *   2. Wikipedia's search finds pages across all of Wikipedia; code keeps the
 *      15 passages most relevant to each fact.
 *   3. Ember checks each fact against its passages (one call per fact, all in
 *      parallel) and scores it 0 to 1; 0.6 or more is flagged.
 *   4. Each flag gets a second, more careful Ember check; code checks every
 *      quote word for word and the card rules. Only then is it a card.
 */
async function runInner(
  opts: RunCheckOptions,
  mode: CheckMode,
  store: Store,
  ledger: Ledger
): Promise<CheckResult> {
  const id = randomBytes(6).toString("base64url");
  const emit = (event: ProgressEvent) => opts.onEvent?.(event);
  const ref = parseInput(opts.input);
  const trace = opts.trace ?? [];
  const startedAt = Date.now();
  const hint = (opts.hint ?? "").replace(/\s+/g, " ").trim().slice(0, 80);

  // 0a. A hunch the saved check already answers: play the check back from
  //     the saved result (same waiting screen, a few seconds) and land on
  //     the card. Nothing fetched, no Ember calls.
  if (hint && opts.fresh !== true && !opts.stopBeforeEmber) {
    const saved = await getLatestResult(ref.lang, ref.title, store);
    const terms = hintTerms(hint);
    const matches = (text: string) => terms.length > 0 && terms.some((t) => text.toLowerCase().includes(t));
    const hunchCards =
      saved && saved.mode === mode
        ? saved.contradictions.filter((c) => c.shareable && matches(`${c.question ?? ""} ${c.claim} ${c.claimQuote}`))
        : [];
    if (saved && hunchCards.length > 0) {
      startStage(trace, "saved").done(
        `Hunch "${hint}" matches ${hunchCards.length} card(s) in the saved check from ${saved.createdAt}. Played it back.`
      );
      await replaySaved(saved, hunchCards, matches, emit, opts.signal);
      const hunchIds = new Set(hunchCards.map((c) => c.id));
      return {
        ...saved,
        cached: true,
        cost: blankCost(mode === "mock"),
        contradictions: saved.contradictions.map((c) => (hunchIds.has(c.id) ? { ...c, fromHint: true } : c)),
        hint: {
          text: hint,
          pairs: saved.claims.filter((f) => matches(`${f.text} ${f.quote}`)).length,
          cards: hunchCards.length,
        },
        notes: [
          `No new spend. ${saved.article.title} was already checked on ${saved.createdAt.slice(0, 10)}; the hunch matches its card(s).`,
          ...saved.notes.filter((n) => !n.startsWith("No new spend.")),
        ],
      };
    }
  }

  // 0. Already checked? Serve the saved check: nothing fetched, no Ember.
  if (opts.fresh !== true && !opts.stopBeforeEmber && !hint) {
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

  // 1. The article.
  emit({ type: "stage", stage: "fetch", detail: `Reading ${ref.title}…` });
  const fetchStage = startStage(trace, "fetch");
  let article: Article;
  let offlinePages: Article[] | null = null;
  try {
    if (opts.fetchBundle) {
      const bundle = await opts.fetchBundle(ref, 0);
      article = bundle.article;
      offlinePages = bundle.linked;
    } else {
      article = await fetchSourceArticle(ref);
    }
  } catch (e) {
    fetchStage.fail(e, { input: opts.input, title: ref.title, lang: ref.lang });
    throw e;
  }
  fetchStage.done(`${article.title} (rev ${article.revid}): ${article.extract.length.toLocaleString("en-US")} chars.`);
  emit({ type: "article", title: article.title, url: article.url, revid: article.revid, linked: 0 });

  const key = cacheKey(mode, article.lang, "facts", article.pageid, article.revid);
  const hit = opts.fresh === true || hint || opts.stopBeforeEmber ? null : await store.get(key);
  if (hit !== null) {
    const stored = JSON.parse(hit) as CheckResult;
    emit({ type: "cached" });
    startStage(trace, "saved").done(`Revision ${article.revid} was already checked. Served the saved check.`);
    await store.set(articleKey(article.lang, article.title), stored.id);
    return {
      ...stored,
      cached: true,
      cost: blankCost(mode === "mock"),
      notes: [`No new spend. Revision ${article.revid} was already checked.`, ...stored.notes],
    };
  }

  const guard = new SpendGuard(opts.runCap ?? runCapUsd());
  const notes: string[] = [];
  const cost = blankCost(mode === "mock");
  const contradictions: Contradiction[] = [];
  let facts: AtomicClaim[] = [];
  let pagesRead = 0;
  let pairsChecked = 0;
  let pairsDropped = 0;
  let stoppedReason: StoppedReason = null;
  let hintFacts = 0;

  type BatchJob<T> = { prompt: string; maxOutput: number; run: () => Promise<{ value: T; usage: EmberUsage }> };

  /**
   * Many Ember calls at once under one budget hold: they run in parallel and
   * the ledger is written once. Jobs past the run cap are not sent.
   */
  const batchCalls = async <T>(
    label: string,
    jobs: BatchJob<T>[],
    onEach: (i: number, value: T) => void = () => {}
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
          onEach(i, r.value);
        } catch (e) {
          failed += 1;
          if (errors.length < 5) errors.push(e instanceof Error ? e.message.slice(0, 300) : String(e));
        }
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

  const finish = async (): Promise<CheckResult> => {
    const cards = contradictions.filter((c) => c.shareable).length;
    startStage(trace, "result").done(
      `${cards} card(s) from ${facts.length} fact(s) checked against ${pagesRead} Wikipedia page(s). ` +
        `${cost.calls} Ember call(s), $${cost.usd.toFixed(4)}. ${((Date.now() - startedAt) / 1000).toFixed(1)}s total.`
    );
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
      linkedConsidered: pagesRead,
      linkedFetched: pagesRead,
      claims: facts,
      pairsChecked,
      pairsDropped,
      contradictions,
      cost,
      notes,
      truncated: stoppedReason !== null,
      stoppedReason,
      scope: "links",
      ...(hint
        ? { hint: { text: hint, pairs: hintFacts, cards: contradictions.filter((c) => c.fromHint && c.shareable).length } }
        : {}),
      trace,
    };
    if (stoppedReason === null && !opts.signal?.aborted && !opts.stopBeforeEmber) {
      await store.set(key, JSON.stringify(result));
      // Indexed by both the title typed and the canonical title.
      await saveResult(store, result, ref.title);
    }
    return result;
  };

  // 2. Facts. Ember splits the article into self-contained facts and writes
  //    two Wikipedia searches for each (as CLAIRE's agent writes its own).
  const promptArticle: PromptArticle = {
    lang: article.lang,
    title: article.title,
    url: article.url,
    modelText: articleForModel(article),
  };
  emit({ type: "stage", stage: "extract", detail: "Muse Ember is reading the article's facts…" });
  const extractStage = startStage(trace, "ember-facts");
  let extracted: AtomicClaim[] = [];
  if (mode === "live") {
    const halves = splitForExtraction(promptArticle.modelText);
    const perPart = Math.ceil((opts.maxClaims ?? MAX_FACTS) / halves.length) + 2;
    const parts = halves.map((modelText) => ({ ...promptArticle, modelText, maxClaims: perPart }));
    const { results, stopped, errors } = await batchCalls<AtomicClaim[]>(
      "extract",
      parts.map((part, i) => ({
        prompt: extractPrompt(part),
        maxOutput: EXTRACT_MAX_OUTPUT,
        run: () => extractClaims(part, `${key}-x${i}`).then((r) => ({ value: r.claims, usage: r.usage })),
      }))
    );
    if (stopped) {
      notes.push(stopped);
      stoppedReason = "budget";
    }
    extracted = results.flatMap((r) => r ?? []);
    if (errors.length > 0 && extracted.length === 0) {
      extractStage.fail(new Error(errors[0]));
      throw new Error(`Muse Ember could not read the article's facts: ${errors[0]}`);
    }
  } else {
    extracted = (await mockExtractClaims(promptArticle, article.sections)).claims;
  }
  const verbatim = extracted.filter((c) => c.text && quoteAppears(c.quote, article.extract));
  const unique = [...new Map(verbatim.map((c) => [normalizeQuote(c.text), c])).values()];
  const terms = hint ? hintTerms(hint) : [];
  const matchesHint = (c: AtomicClaim) =>
    terms.length > 0 && terms.some((t) => `${c.text} ${c.quote}`.toLowerCase().includes(t));
  const ranked = rankClaimsByCheckability(unique);
  facts = [...ranked.filter(matchesHint), ...ranked.filter((c) => !matchesHint(c))].slice(0, opts.maxClaims ?? MAX_FACTS);
  hintFacts = facts.filter(matchesHint).length;
  extractStage.done(
    `${extracted.length} facts extracted, ${verbatim.length} quoted word for word, ${unique.length} distinct, ${facts.length} checked.` +
      (hint ? ` Hunch "${hint}": ${hintFacts} matching fact(s) checked first.` : ""),
    { facts: facts.map((f, i) => ({ n: i + 1, fact: clip(f.text, 160), searches: (f.searches ?? []).join(" | ") })) }
  );
  emit({ type: "claims", count: facts.length });
  facts.forEach((f, i) =>
    emit({ type: "suspect", n: i, valueA: "", valueB: "", page: "", label: clip(f.text, 42) })
  );
  if (facts.length === 0 || stoppedReason !== null) return finish();

  // 3. Evidence: Wikipedia's search across all of Wikipedia, best passages per fact.
  emit({ type: "stage", stage: "search", detail: `Searching Wikipedia for ${facts.length} facts…` });
  const evidenceStage = startStage(trace, "evidence");
  const evidence = offlinePages
    ? retrieveFromPages(facts, offlinePages)
    : await retrieveEvidence(facts, article, { signal: opts.signal });
  pagesRead = evidence.stats.pagesFetched;
  evidenceStage.done(
    `${evidence.stats.searches} Wikipedia searches (${evidence.stats.searchFailures} failed), ` +
      `${evidence.stats.pagesFetched} pages read (${evidence.stats.pageFailures.length} failed). ` +
      `${evidence.perFact.filter((p) => p.length > 0).length} of ${facts.length} facts have evidence.`,
    {
      evidence: facts.map((f, i) => ({
        n: i + 1,
        passages: evidence.perFact[i].length,
        pages: [...new Set(evidence.perFact[i].map((p) => p.title))].slice(0, 4).join(" | "),
      })),
      failedPages: evidence.stats.pageFailures.slice(0, 10),
    }
  );
  if (opts.stopBeforeEmber) {
    startStage(trace, "ember-verify").done("Skipped: free debug run, no Ember verify calls.");
    return finish();
  }

  // 4. Verify: each fact against its passages, one Ember call per fact, in parallel.
  const checkable = facts.map((f, i) => ({ f, i })).filter(({ i }) => evidence.perFact[i].length > 0);
  emit({ type: "stage", stage: "judge", detail: `Muse Ember is checking ${checkable.length} facts against what it found…` });
  emit({ type: "checks", done: 0, total: checkable.length, inflight: 0 });
  const inputs = checkable.map(({ f, i }) => ({
    title: article.title,
    fact: f.text,
    sentence: f.quote,
    passages: evidence.perFact[i].map((p) => ({ n: p.n, title: p.title, text: p.text })),
  }));
  const verifyStage = startStage(trace, "ember-verify");
  let done = 0;
  const first = await batchCalls<FactVerdict>(
    "verify",
    inputs.map((input) => ({
      prompt: verifyPrompt(input),
      maxOutput: VERIFY_MAX_OUTPUT,
      run: () =>
        (mode === "live" ? verifyFact({ ...input, cacheKey: key }) : mockVerifyFact(input)).then((r) => ({
          value: r.verdict,
          usage: r.usage,
        })),
    })),
    (k, v) => {
      done += 1;
      emit({ type: "checks", done, total: checkable.length, inflight: 0 });
      emit({ type: "verdict", n: checkable[k].i, yes: v.score >= VERIFY_THRESHOLD });
    }
  );
  if (first.stopped) {
    notes.push(first.stopped);
    stoppedReason = "budget";
  }
  pairsChecked = first.results.filter(Boolean).length;
  const flagged = first.results.flatMap((v, k) => (v && v.score >= VERIFY_THRESHOLD ? [k] : []));
  verifyStage.done(
    `${checkable.length} facts sent, ${pairsChecked} answered. ${flagged.length} scored ${VERIFY_THRESHOLD} or more.`,
    {
      verdicts: first.results.map((v, k) => ({
        n: checkable[k].i + 1,
        score: v ? v.score : "no answer",
        passage: v && v.passage > 0 ? (evidence.perFact[checkable[k].i][v.passage - 1]?.title ?? `#${v.passage}`) : "",
        analysis: v ? clip(v.analysis, 220) : "",
      })),
      errors: first.errors,
    }
  );

  // 5. Confirm: every flag gets a second, more careful look. A card needs both.
  let kept = flagged;
  if (flagged.length > 0 && mode === "live" && stoppedReason === null) {
    const confirmStage = startStage(trace, "ember-confirm");
    const second = await batchCalls<FactVerdict>(
      "confirm",
      flagged.map((k) => ({
        prompt: verifyPrompt(inputs[k]),
        maxOutput: VERIFY_MAX_OUTPUT * 3,
        run: () =>
          verifyFact({ ...inputs[k], cacheKey: `${key}-confirm`, effort: CONFIRM_EFFORT }).then((r) => ({
            value: r.verdict,
            usage: r.usage,
          })),
      }))
    );
    kept = flagged.filter((k, j) => (second.results[j]?.score ?? 0) >= VERIFY_THRESHOLD);
    for (const k of flagged) if (!kept.includes(k)) emit({ type: "verdict", n: checkable[k].i, yes: false });
    confirmStage.done(`${flagged.length} flag(s) re-checked with more reasoning; ${kept.length} kept.`, {
      verdicts: flagged.map((k, j) => ({
        n: checkable[k].i + 1,
        first: first.results[k]?.score ?? "",
        second: second.results[j]?.score ?? "no answer",
        analysis: clip(second.results[j]?.analysis ?? "", 220),
      })),
      errors: second.errors,
    });
  }

  // 6. Cards: both sentences word for word, both answers copied, card rules.
  const gateStage = startStage(trace, "card-gate");
  const rejects: { n: number; why: string }[] = [];
  const seen = new Set<string>();
  for (const k of kept) {
    const v = first.results[k]!;
    const { f, i } = checkable[k];
    const passage: Passage | undefined = evidence.perFact[i][v.passage - 1];
    if (!passage) {
      rejects.push({ n: i + 1, why: `no passage #${v.passage}` });
      continue;
    }
    const page = evidence.pages.get(passage.title) ?? [...evidence.pages.values()].find((p) => p.title === passage.title);
    if (!quoteAppears(v.quoteB, passage.text) && !(page && quoteAppears(v.quoteB, page.extract))) {
      pairsDropped += 1;
      rejects.push({ n: i + 1, why: `quote not found word for word in "${passage.title}": ${clip(v.quoteB, 120)}` });
      continue;
    }
    const card = checkCard({ question: v.question, answerA: v.answerA, answerB: v.answerB }, f.quote, v.quoteB);
    if (!card.shareable) {
      rejects.push({ n: i + 1, why: `${card.problems.join("; ")} (${v.question} ${v.answerA} ≠ ${v.answerB})` });
      continue;
    }
    const dedup = `${normalizeQuote(f.quote)}||${normalizeQuote(v.quoteB)}`;
    if (seen.has(dedup)) continue;
    seen.add(dedup);
    const contradiction: Contradiction = {
      id: `card-${contradictions.length + 1}`,
      claim: f.text,
      claimQuote: f.quote,
      claimSection: f.section,
      quoteA: f.quote,
      quoteB: v.quoteB,
      titleA: article.title,
      titleB: passage.title,
      sectionUrlA: sectionUrl(article.url, f.section),
      sectionUrlB: sectionUrl(passage.url, passage.section),
      revisionUrlA: revisionUrl(article.url, article.revid),
      revisionUrlB: revisionUrl(passage.url, passage.revid),
      revidA: article.revid,
      revidB: passage.revid,
      langA: article.lang,
      langB: article.lang,
      explanation: v.analysis,
      question: card.question,
      answerA: card.answerA,
      answerB: card.answerB,
      shareable: true,
      ...(matchesHint(f) ? { fromHint: true } : {}),
      confidence: v.score,
      inconsistencyType: "Other",
      source: mode === "mock" ? "mock" : "ember",
    };
    contradictions.push(contradiction);
    emit({ type: "contradiction", contradiction: { ...contradiction } });
  }
  gateStage.done(`${kept.length} confirmed → ${contradictions.length} card(s), ${rejects.length} rejected.`, { rejected: rejects });
  return finish();
}

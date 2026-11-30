import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { formatUsd, usageCostUsd } from "./cost";
import type { EmberUsage } from "./ember";
import { BudgetError, Ledger, hashIp } from "./ledger";
import { selectEditionPairs, selectLinkedPairs } from "./lexical";
import {
  EXTRACT_MAX_OUTPUT,
  PAIR_MAX_OUTPUT,
  extractClaims,
  judgePair,
  type AtomicClaim,
} from "./model";
import {
  estimateTokens,
  mockExtractClaims,
  mockJudgePair,
  resolveMode,
  type CheckMode,
} from "./mock-ember";
import { extractPrompt, pairPrompt } from "./prompts";
import { FileStore, publishedDir, type Store } from "./store";
import { normalizeQuote, quoteAppears } from "./text";
import {
  articleForModel,
  fetchBundle as liveFetchBundle,
  fetchEditions as liveFetchEditions,
  fetchLanglinks as liveFetchLanglinks,
  parseWikiUrl,
  type Article,
  type WikiBundle,
  type WikiRef,
} from "./wikipedia";

export type StoppedReason = "budget" | "cancelled" | null;

export type FindingCard = {
  id: string;
  claim: string;
  claimQuote: string;
  claimSection: string;
  quoteA: string;
  quoteB: string;
  quoteBTranslation: string;
  explanation: string;
  confidence: number;
  inconsistencyType: string;
  sourceA: { title: string; lang: string; url: string; revid: number };
  sourceB: { title: string; lang: string; url: string; revid: number };
};

export type CheckCost = {
  usd: number;
  simulated: boolean;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  reasoningTokens: number;
};

export type CheckResult = {
  id: string;
  mode: CheckMode;
  cached: boolean;
  article: { lang: string; title: string; url: string; pageid: number; revid: number };
  cards: FindingCard[];
  notes: string[];
  cost: CheckCost;
  stoppedReason: StoppedReason;
};

export type CheckEvent = { type: "dropped"; count: number };

export function blankCost(simulated: boolean): CheckCost {
  return {
    usd: 0,
    simulated,
    inputTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
    reasoningTokens: 0,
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
  const n = Number(process.env.WIKICOLLIDE_RUN_CAP_USD);
  return Number.isFinite(n) && n > 0 ? n : 0.25;
}

export function budgetCapUsd(): number {
  const n = Number(process.env.WIKICOLLIDE_BUDGET_USD);
  return Number.isFinite(n) && n > 0 ? n : 10;
}

export type RunCheckOptions = {
  input: string;
  mode?: CheckMode | "auto";
  editionLangs?: string[];
  maxLinks?: number;
  maxPairs?: number;
  runCap?: number;
  signal?: AbortSignal;
  clientIp?: string;
  store?: Store;
  ledger?: Ledger;
  fetchBundle?: (ref: WikiRef, maxLinks?: number) => Promise<WikiBundle>;
  fetchLanglinks?: typeof liveFetchLanglinks;
  fetchEditions?: typeof liveFetchEditions;
  onEvent?: (event: CheckEvent) => void;
};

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
  const store = opts.store ?? new FileStore();
  const ledger = opts.ledger ?? new Ledger({ store, capUsd: budgetCapUsd() });
  const ipHash = opts.clientIp ? hashIp(opts.clientIp) : null;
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
  const ref = parseInput(opts.input);
  const doFetchBundle = opts.fetchBundle ?? liveFetchBundle;
  const bundle = await doFetchBundle(ref, opts.maxLinks ?? 60);
  const article = bundle.article;
  const modelText = articleForModel(article);
  const promptArticle = {
    lang: article.lang,
    title: article.title,
    url: article.url,
    modelText,
  };

  const editionsMode = !!opts.editionLangs?.length;
  const langsPart = editionsMode
    ? [...new Set(opts.editionLangs!)].sort().join("-")
    : "links";
  const key = cacheKey(mode, article.lang, langsPart, article.pageid, article.revid);

  const hit = await store.get(key);
  if (hit !== null) {
    const stored = JSON.parse(hit) as CheckResult;
    const original = stored.cost.usd;
    const simulated = stored.cost.simulated;
    return {
      ...stored,
      cached: true,
      cost: blankCost(mode === "mock"),
      notes: [
        `No new spend. Revision ${article.revid} was already checked. ` +
          `The first pass cost ${formatUsd(original)}${simulated ? " simulated" : ""}.`,
        ...stored.notes,
      ],
    };
  }

  let editions: Article[] = [];
  if (editionsMode) {
    const codes = [...new Set(opts.editionLangs!)].sort();
    const doFetchLanglinks = opts.fetchLanglinks ?? liveFetchLanglinks;
    const doFetchEditions = opts.fetchEditions ?? liveFetchEditions;
    const langlinks = await doFetchLanglinks({
      lang: article.lang,
      title: article.title,
    });
    editions = await doFetchEditions(langlinks, codes, codes.length);
  }

  const guard = new SpendGuard(opts.runCap ?? runCapUsd());
  const notes: string[] = [];
  if (editionsMode && mode === "mock") {
    notes.push(
      "Cross-language cards in mock mode are sample findings. " +
        "They appear only when both quotes are still verbatim in the fetched editions."
    );
  }
  const cost = blankCost(mode === "mock");
  let pairsDropped = 0;
  let stoppedReason: StoppedReason = null;
  const cards: FindingCard[] = [];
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
      mode,
      cached: false,
      article: {
        lang: article.lang,
        title: article.title,
        url: article.url,
        pageid: article.pageid,
        revid: article.revid,
      },
      cards,
      notes,
      cost,
      stoppedReason,
    };
    if (stoppedReason === null && !opts.signal?.aborted) {
      await store.set(key, JSON.stringify(result));
      await store.set(`result_${id}`, JSON.stringify(result));
    }
    return result;
  };

  const extractPromptText = extractPrompt(promptArticle);
  const extracted = await guardedCall<AtomicClaim[]>(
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
  if (!extracted.ok) {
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

  type PairJob = {
    claim: AtomicClaim;
    passageText: string;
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
      keptClaims,
      bundle.linked,
      opts.maxPairs ?? 24
    );
    jobs = selected.map((s) => ({
      claim: keptClaims[s.claimIndex],
      passageText: s.passage,
      otherTitle: bundle.linked[s.pageIndex].title,
      otherLang: article.lang,
      otherUrl: bundle.linked[s.pageIndex].url,
      otherRevid: bundle.linked[s.pageIndex].revid,
      otherExtract: bundle.linked[s.pageIndex].extract,
      crossLingual: false,
    }));
  } else {
    const selected = selectEditionPairs(keptClaims, editions, opts.maxPairs ?? 16);
    jobs = selected.map((s) => ({
      claim: keptClaims[s.claimIndex],
      passageText: s.passage,
      otherTitle: editions[s.editionIndex].title,
      otherLang: editions[s.editionIndex].lang,
      otherUrl: editions[s.editionIndex].url,
      otherRevid: editions[s.editionIndex].revid,
      otherExtract: editions[s.editionIndex].extract,
      crossLingual: true,
    }));
  }

  for (const [i, job] of jobs.entries()) {
    if (opts.signal?.aborted) {
      stoppedReason = "cancelled";
      notes.push("The check was cancelled.");
      break;
    }
    const claimInput = {
      text: job.claim.text,
      quote: job.claim.quote,
      section: job.claim.section,
    };
    const passageInput = {
      text: job.passageText,
      title: job.otherTitle,
      url: job.otherUrl,
    };
    const prompt = pairPrompt(
      promptArticle,
      { crossLingual: job.crossLingual },
      claimInput,
      passageInput
    );
    const judged = await guardedCall(
      `pair-${id}-${i}`,
      prompt,
      PAIR_MAX_OUTPUT,
      () =>
        mode === "live"
          ? judgePair({
              article: promptArticle,
              claim: claimInput,
              passage: passageInput,
              crossLingual: job.crossLingual,
              otherLang: job.otherLang,
              cacheKey: key,
            }).then((r) => ({ value: r.verdict, usage: r.usage }))
          : mockJudgePair({
              article: promptArticle,
              claim: claimInput,
              passage: passageInput,
              crossLingual: job.crossLingual,
              otherLang: job.otherLang,
              sourceExtract: article.extract,
              targetExtract: job.otherExtract,
            }).then((r) => ({ value: r.verdict, usage: r.usage }))
    );
    if (!judged.ok) {
      notes.push(judged.stopped);
      stoppedReason = "budget";
      break;
    }
    const verdict = judged.value;
    const quotesOk =
      quoteAppears(verdict.quoteA, article.extract) &&
      quoteAppears(verdict.quoteB, job.otherExtract);
    if (verdict.contradicts && verdict.confidence >= 0.5 && quotesOk) {
      const dedupKey = `${normalizeQuote(verdict.quoteA)}||${normalizeQuote(verdict.quoteB)}`;
      if (!seenCards.has(dedupKey)) {
        seenCards.add(dedupKey);
        cards.push({
          id: `card-${cards.length + 1}`,
          claim: job.claim.text,
          claimQuote: job.claim.quote,
          claimSection: job.claim.section,
          quoteA: verdict.quoteA,
          quoteB: verdict.quoteB,
          quoteBTranslation:
            job.otherLang === "en" ? "" : verdict.quoteBTranslation,
          explanation: verdict.explanation,
          confidence: verdict.confidence,
          inconsistencyType: verdict.inconsistencyType,
          sourceA: {
            title: article.title,
            lang: article.lang,
            url: article.url,
            revid: article.revid,
          },
          sourceB: {
            title: job.otherTitle,
            lang: job.otherLang,
            url: job.otherUrl,
            revid: job.otherRevid,
          },
        });
      }
    } else if (verdict.contradicts) {
      pairsDropped += 1;
      opts.onEvent?.({ type: "dropped", count: pairsDropped });
    }
  }

  return finish();
}

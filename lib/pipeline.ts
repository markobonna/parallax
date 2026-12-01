import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { checkCard, repairPrompt } from "./card";
import { formatUsd, usageCostUsd } from "./cost";
import { emberModelId, type EmberUsage } from "./ember";
import { findSeedCards, normalizeTitle } from "./gallery";
import { MAJOR_LANGS, defaultEditionLangs } from "./langs";
import { BudgetError, Ledger, hashIp } from "./ledger";
import { rankClaimsByCheckability, selectEditionPairs, selectLinkedPairs } from "./lexical";
import {
  EXTRACT_MAX_OUTPUT,
  PAIR_MAX_OUTPUT,
  REPAIR_MAX_OUTPUT,
  extractClaims,
  judgePair,
  repairCard,
  type AtomicClaim,
} from "./model";
import {
  estimateTokens,
  mockExtractClaims,
  mockJudgePair,
  resolveMode,
} from "./mock-ember";
import { extractPrompt, pairPrompt } from "./prompts";
import { persistenceKind } from "./services";
import { FileStore, publishedDir, type Store } from "./store";
import { normalizeQuote, quoteAppears } from "./text";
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
  return Number.isFinite(n) && n > 0 ? n : 0.25;
}

export function budgetCapUsd(): number {
  const n = Number(process.env.PARALLAX_BUDGET_USD);
  return Number.isFinite(n) && n > 0 ? n : 7;
}

export const MAX_CLAIMS = 10;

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

  emit({
    type: "stage",
    stage: "fetch",
    detail: editionsMode
      ? `Fetching ${ref.title} and its editions…`
      : `Fetching ${ref.title} and up to ${maxLinks} linked pages…`,
  });
  const doFetchBundle = opts.fetchBundle ?? liveFetchBundle;
  const bundle = await doFetchBundle(ref, maxLinks);
  const article = bundle.article;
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
  const hit = await store.get(key);
  if (hit !== null) {
    const stored = JSON.parse(hit) as CheckResult;
    emit({ type: "cached" });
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
      if (!opts.signal?.aborted) await store.set(`result_${seedId}`, JSON.stringify(seeded));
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
  // One repair try per failing card, capped so a check stays inside its time and budget.
  const MAX_REPAIRS = 3;
  let repairs = 0;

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
    };
    if (stoppedReason === null && !opts.signal?.aborted) {
      await store.set(key, JSON.stringify(result));
      await store.set(`result_${id}`, JSON.stringify(result));
    }
    return result;
  };

  emit({ type: "stage", stage: "extract", detail: "Extracting atomic claims…" });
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
  rankedClaims = rankClaimsByCheckability(keptClaims).slice(
    0,
    opts.maxClaims ?? MAX_CLAIMS
  );
  if (keptClaims.length > rankedClaims.length) {
    notes.push(
      `${keptClaims.length - rankedClaims.length} lower-ranked claim(s) skipped; checking the top ${rankedClaims.length}.`
    );
  }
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

  emit({ type: "stage", stage: "judge", detail: `Judging ${jobs.length} pair(s)…` });
  emit({ type: "checks", done: 0, total: jobs.length, inflight: 0 });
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
    pairsChecked += 1;
    const verdict = judged.value;
    const quotesOk =
      quoteAppears(verdict.quoteA, article.extract) &&
      quoteAppears(verdict.quoteB, job.otherExtract);
    if (verdict.contradicts && verdict.confidence >= 0.5 && quotesOk) {
      const dedupKey = `${normalizeQuote(verdict.quoteA)}||${normalizeQuote(verdict.quoteB)}`;
      if (!seenCards.has(dedupKey)) {
        seenCards.add(dedupKey);
        const translation =
          job.otherLang === "en" ? "" : verdict.quoteBTranslation;
        // The share card goes through the same gate as benchmark cards
        // (lib/card.ts). A failing card stays a quoted contradiction but is
        // never featured or shared as "question? A vs B".
        const draft = {
          question: verdict.question,
          answerA: verdict.answerA,
          answerB: verdict.answerB,
          answerKind: verdict.answerKind,
        };
        let card = checkCard(draft, verdict.quoteA, verdict.quoteB);
        if (!card.shareable && mode === "live" && verdict.question.trim() && repairs < MAX_REPAIRS) {
          repairs += 1;
          const repairInput = {
            titleA: article.title,
            quoteA: verdict.quoteA,
            titleB: job.otherTitle,
            quoteB: verdict.quoteB,
            draft,
            problems: card.problems,
          };
          const repaired = await guardedCall(
            `repair-${id}-${i}`,
            repairPrompt(repairInput),
            REPAIR_MAX_OUTPUT,
            () =>
              repairCard({ ...repairInput, cacheKey: `${key}-repair` }).then((r) => ({
                value: r.draft,
                usage: r.usage,
              }))
          );
          if (repaired.ok) {
            const second = checkCard(repaired.value, verdict.quoteA, verdict.quoteB);
            if (second.shareable) card = second;
          }
        }
        const contradiction: Contradiction = {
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
        };
        contradictions.push(contradiction);
        emit({ type: "contradiction", contradiction: { ...contradiction } });
      }
    } else if (verdict.contradicts) {
      pairsDropped += 1;
      emit({ type: "dropped", count: pairsDropped });
    }
    emit({ type: "checks", done: i + 1, total: jobs.length, inflight: 0 });
  }

  return finish();
}

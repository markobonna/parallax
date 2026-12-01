import { mkdir, readFile, writeFile } from "node:fs/promises";

import { estimateCost, usageCostUsd } from "../lib/cost";
import { emberModelId } from "../lib/ember";
import { BudgetError, Ledger } from "../lib/ledger";
import { overlapScore } from "../lib/lexical";
import { PAIR_MAX_OUTPUT, judgePair } from "../lib/model";
import { estimateTokens, mockJudgePair } from "../lib/mock-ember";
import { SpendGuard, budgetCapUsd, runCapUsd } from "../lib/pipeline";
import { pairPrompt } from "../lib/prompts";
import { resolveStore } from "../lib/services";
import { quoteAppears } from "../lib/text";
import { articleForModel, type Article } from "../lib/wikipedia";
import { loadEnvFiles } from "./load-env";

type BenchmarkPassage = {
  title: string;
  section: string;
  url: string;
  content: string;
};

type BenchmarkItem = {
  claim_id: string;
  claim_text: string;
  label: "consistent" | "inconsistent";
  inconsistency_type: string;
  label_reasoning: string;
  source: { title: string; section: string; url: string };
  passages: BenchmarkPassage[];
};

type BenchmarkFile = {
  meta: Record<string, unknown>;
  items: BenchmarkItem[];
};

const BENCHMARK_PATH = "data/benchmark/parallax-dev-100.json";
const ACCURACY_PATH = "data/published/accuracy.json";

function flagValue(name: string, def: string): string {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === `--${name}` && i + 1 < args.length) return args[i + 1];
    if (args[i].startsWith(`--${name}=`)) return args[i].slice(name.length + 3);
  }
  return def;
}

function syntheticArticle(title: string, section: string, text: string, url: string): Article {
  return {
    lang: "en",
    title,
    pageid: 0,
    revid: 0,
    timestamp: "",
    url,
    extract: text,
    wikitext: "",
    sections: [{ heading: section || "Lead", paragraphs: [text] }],
  };
}

function selectPairs(
  claimText: string,
  passages: BenchmarkPassage[]
): BenchmarkPassage[] {
  return passages.filter((p) => overlapScore(claimText, p.content) > 0);
}

function scoreMetrics(
  rows: { score: number; actual: boolean }[],
  threshold: number
): { tp: number; fp: number; tn: number; fn: number; precision: number; recall: number; f1: number } {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  for (const row of rows) {
    const predicted = row.score >= threshold;
    if (predicted && row.actual) tp++;
    else if (predicted) fp++;
    else if (row.actual) fn++;
    else tn++;
  }
  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { tp, fp, tn, fn, precision, recall, f1 };
}

function auroc(rows: { score: number; actual: boolean }[]): number {
  const pos = rows.filter((r) => r.actual).map((r) => r.score);
  const neg = rows.filter((r) => !r.actual).map((r) => r.score);
  if (pos.length === 0 || neg.length === 0) return 0;
  let wins = 0;
  for (const p of pos) {
    for (const n of neg) {
      if (p > n) wins += 1;
      else if (p === n) wins += 0.5;
    }
  }
  return wins / (pos.length * neg.length);
}

async function main(): Promise<void> {
  loadEnvFiles();
  if (process.env.PARALLAX_MOCK_DELAY_MS === undefined) {
    process.env.PARALLAX_MOCK_DELAY_MS = "0";
  }
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const limit = Number(flagValue("limit", "100"));
  const offset = Number(flagValue("offset", "0"));
  const threshold = Number(flagValue("threshold", "0.5"));
  if (!Number.isFinite(limit) || !Number.isFinite(offset) || !Number.isFinite(threshold)) {
    console.error("eval: --limit, --offset, and --threshold must be numbers.");
    process.exit(1);
  }
  // Spend requires an explicit flag. No flag, no live calls, regardless of env.
  if (args.includes("--live") && (process.env.MODEL_API_KEY ?? "") === "") {
    console.error("eval: --live requires MODEL_API_KEY.");
    process.exit(1);
  }
  const mode = args.includes("--live") ? "live" : "mock";
  let bench: BenchmarkFile;
  try {
    bench = JSON.parse(await readFile(BENCHMARK_PATH, "utf8")) as BenchmarkFile;
  } catch {
    console.error(`eval: ${BENCHMARK_PATH} is missing. Build it from Stanford's WikiCollide: node scripts/build-benchmark.mjs`);
    process.exit(1);
  }
  const builtBy = (bench as { meta?: { built_by?: string } }).meta?.built_by;
  if (builtBy !== "scripts/build-benchmark.mjs") {
    console.error("eval: refusing a benchmark not built from WikiCollide by scripts/build-benchmark.mjs.");
    process.exit(1);
  }
  const rows = bench.items.slice(offset, offset + limit);

  const { store } = resolveStore();
  const totalCapUsd = budgetCapUsd();
  const ledger = new Ledger({ store, capUsd: totalCapUsd });
  const state = await ledger.read();
  const reserved = state.reservations.reduce((sum, r) => sum + r.usd, 0);
  const remainingUsd = Math.max(0, totalCapUsd - state.spentUsd - reserved);

  const work = rows.map((item) => {
    const claimArticle = syntheticArticle(
      item.source.title,
      item.source.section,
      item.claim_text,
      item.source.url
    );
    const modelText = articleForModel(claimArticle);
    const promptArticle = {
      lang: "en",
      title: item.source.title,
      url: item.source.url,
      modelText,
    };
    const pairs = selectPairs(item.claim_text, item.passages);
    const prompts = pairs.map((p) =>
      pairPrompt(
        promptArticle,
        { crossLingual: false },
        { text: item.claim_text, quote: item.claim_text, section: item.source.section },
        { text: p.content, title: p.title, url: p.url }
      )
    );
    return { item, claimArticle, promptArticle, pairs, prompts };
  });
  const pairCount = work.reduce((sum, w) => sum + w.pairs.length, 0);
  const ceiling = work
    .flatMap((w) => w.prompts)
    .reduce(
      (sum, prompt) => sum + estimateCost(estimateTokens(prompt), PAIR_MAX_OUTPUT).usd,
      0
    );

  if (dryRun) {
    console.log(`eval dry run (mode=${mode}): ${rows.length} rows, ${pairCount} pairs`);
    console.log(`ceilingUsd: ${ceiling}`);
    console.log(`remainingUsd: ${remainingUsd}`);
    if (mode === "live" && ceiling > remainingUsd) {
      console.error("Refusing: ceiling exceeds the remaining cap.");
      process.exit(2);
    }
    process.exit(0);
  }
  if (mode === "live" && ceiling > remainingUsd) {
    console.error("Refusing: ceiling exceeds the remaining cap.");
    process.exit(2);
  }

  const guard = new SpendGuard(Math.max(totalCapUsd, runCapUsd()));
  const scored: { score: number; actual: boolean; item: BenchmarkItem }[] = [];
  let stopped = false;
  for (const w of work) {
    if (w.pairs.length === 0) {
      scored.push({ score: 0, actual: w.item.label === "inconsistent", item: w.item });
      continue;
    }
    let best = 0;
    for (let i = 0; i < w.pairs.length; i++) {
      const passage = w.pairs[i];
      const prompt = w.prompts[i];
      const hold = estimateCost(estimateTokens(prompt), PAIR_MAX_OUTPUT).usd;
      if (guard.check(hold)) {
        stopped = true;
        break;
      }
      const holdId = `eval-${w.item.claim_id}-${i}`;
      if (mode === "live") await ledger.reserve(holdId, hold, "eval");
      const claimInput = {
        text: w.item.claim_text,
        quote: w.item.claim_text,
        section: w.item.source.section,
      };
      const passageInput = { text: passage.content, title: passage.title, url: passage.url };
      const { verdict, usage } =
        mode === "live"
          ? await judgePair({
              article: w.promptArticle,
              claim: claimInput,
              passage: passageInput,
              crossLingual: false,
              otherLang: "en",
              cacheKey: `eval_${mode}_${w.item.claim_id}`,
            }).then((r) => ({ verdict: r.verdict, usage: r.usage }))
          : await mockJudgePair({
              article: w.promptArticle,
              claim: claimInput,
              passage: passageInput,
              crossLingual: false,
              otherLang: "en",
              sourceExtract: w.claimArticle.extract,
              targetExtract: passage.content,
            }).then((r) => ({ verdict: r.verdict, usage: r.usage }));
      const actual = usageCostUsd(usage);
      if (mode === "live") {
        await ledger.commit(holdId, actual, "eval");
      } else {
        await ledger.recordSimulated(actual, "eval");
      }
      guard.add(actual);
      if (
        verdict.contradicts &&
        quoteAppears(verdict.quoteA, w.claimArticle.extract) &&
        quoteAppears(verdict.quoteB, passage.content)
      ) {
        best = Math.max(best, verdict.confidence);
      }
    }
    scored.push({ score: best, actual: w.item.label === "inconsistent", item: w.item });
    if (stopped) break;
  }

  const metrics = scoreMetrics(scored, threshold);
  const report = {
    generatedAt: new Date().toISOString(),
    mode,
    model: emberModelId(),
    threshold,
    precision: metrics.precision,
    recall: metrics.recall,
    f1: metrics.f1,
    auroc: auroc(scored),
    tp: metrics.tp,
    fp: metrics.fp,
    tn: metrics.tn,
    fn: metrics.fn,
    misses: scored
      .filter((r) => r.actual && r.score < threshold)
      .map((r) => ({
        claimId: r.item.claim_id,
        claimText: r.item.claim_text,
        score: r.score,
        retrievalMiss: !selectPairs(r.item.claim_text, r.item.passages).length,
        note: r.item.label_reasoning.slice(0, 280),
      })),
  };
  if (mode !== "live") {
    console.log(`eval (mode=${mode}): mock results are never published. Set MODEL_API_KEY to publish a live eval.`);
    return;
  }
  await mkdir("data/published", { recursive: true });
  await writeFile(ACCURACY_PATH, JSON.stringify(report, null, 2) + "\n");
  console.log(
    `eval (mode=${mode}): ${scored.length} rows, ` +
      `tp ${metrics.tp} fp ${metrics.fp} tn ${metrics.tn} fn ${metrics.fn}, ` +
      `precision ${metrics.precision} recall ${metrics.recall} ` +
      `f1 ${metrics.f1} auroc ${report.auroc}${stopped ? " (stopped: budget)" : ""}`
  );
  console.log(`wrote ${ACCURACY_PATH}`);
}

main().catch((e) => {
  if (e instanceof BudgetError) {
    console.error(`eval: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(2);
  }
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

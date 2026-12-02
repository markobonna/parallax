/**
 * Turn Stanford's labeled contradictions into cards with the SAME verify step
 * a live check uses (lib/model.ts verifyFact, Stanford's retrieve-and-verify):
 * each claim is checked against Stanford's own evidence passages, flags at
 * 0.6 get a second, more careful check, and every card passes the same
 * word-for-word checks and card rules (lib/card.ts). Stanford's notes
 * (label_reasoning) never reach the model.
 *
 *   pnpm run cards                      # plan and cost ceiling, no spend
 *   pnpm run cards -- --live            # every item not yet done
 *   pnpm run cards -- --live --fresh    # redo all
 *   --limit N, --split tune|holdout
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";

import type { BenchmarkFile, BenchmarkItem } from "../lib/benchmark";
import { checkCard, splitFor, type CardCheck } from "../lib/card";
import { estimateCost, usageCostUsd } from "../lib/cost";
import { emberModelId, type EmberUsage } from "../lib/ember";
import { RESEARCH_CARDS_FILE, type ResearchCardEntry } from "../lib/gallery";
import { BudgetError, Ledger } from "../lib/ledger";
import { CONFIRM_EFFORT, VERIFY_MAX_OUTPUT, VERIFY_THRESHOLD, verifyFact, type FactVerdict } from "../lib/model";
import { estimateTokens } from "../lib/mock-ember";
import { SpendGuard, budgetCapUsd, runCapUsd } from "../lib/pipeline";
import { verifyPrompt, type VerifyInput } from "../lib/prompts";
import { resolveStore } from "../lib/services";
import { quoteAppears } from "../lib/text";
import { loadEnvFiles } from "./load-env";

const BENCHMARK_PATH = "data/benchmark/wikicollide-all.json";
const OUT_PATH = `data/published/${RESEARCH_CARDS_FILE}`;
/** Items checked at once. */
const CONCURRENCY = 6;

function flagValue(name: string, def: string): string {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === `--${name}` && i + 1 < args.length) return args[i + 1];
    if (args[i].startsWith(`--${name}=`)) return args[i].slice(name.length + 3);
  }
  return def;
}

async function main(): Promise<void> {
  loadEnvFiles();
  const args = process.argv.slice(2);
  const live = args.includes("--live");
  const fresh = args.includes("--fresh");
  const limit = Number(flagValue("limit", "1000"));
  const split = flagValue("split", "all");
  if (!Number.isFinite(limit) || limit <= 0) {
    console.error("cards: --limit must be a positive number.");
    process.exit(1);
  }
  if (!["all", "tune", "holdout"].includes(split)) {
    console.error("cards: --split must be all, tune, or holdout.");
    process.exit(1);
  }
  if (live && (process.env.MODEL_API_KEY ?? "") === "") {
    console.error("cards: --live requires MODEL_API_KEY.");
    process.exit(1);
  }

  let bench: BenchmarkFile;
  try {
    bench = JSON.parse(await readFile(BENCHMARK_PATH, "utf8")) as BenchmarkFile;
  } catch {
    console.error(`cards: ${BENCHMARK_PATH} is missing. Build it: node scripts/build-benchmark.mjs`);
    process.exit(1);
  }

  let done: Record<string, ResearchCardEntry> = {};
  if (!fresh) {
    try {
      done = (JSON.parse(await readFile(OUT_PATH, "utf8")) as { cards?: Record<string, ResearchCardEntry> }).cards ?? {};
    } catch {
      done = {};
    }
  }

  const todo: BenchmarkItem[] = bench.items
    .filter((it) => it.label === "inconsistent" && it.claim_text && it.passages?.length)
    .filter((it) => split === "all" || splitFor(it.claim_id) === split)
    .filter((it) => !done[it.claim_id])
    .slice(0, limit);

  // Worst case: every item verified and confirmed.
  const ceiling = todo.length * (estimateCost(2500, VERIFY_MAX_OUTPUT).usd + estimateCost(2500, VERIFY_MAX_OUTPUT * 3).usd);

  const { store } = resolveStore();
  const totalCapUsd = budgetCapUsd();
  const ledger = new Ledger({ store, capUsd: totalCapUsd });
  const state = await ledger.read();
  const reserved = state.reservations.reduce((sum, r) => sum + r.usd, 0);
  const remainingUsd = Math.max(0, totalCapUsd - state.spentUsd - reserved);

  console.log(
    `cards: ${todo.length} items to build (split ${split}), ${Object.keys(done).length} already done`
  );
  console.log(`ceilingUsd: ${ceiling.toFixed(4)} (most runs spend well under this: only flagged items get a second check)`);
  console.log(`remainingUsd: ${remainingUsd.toFixed(4)}`);
  if (!live) {
    console.log("cards: plan only. Re-run with --live to spend.");
    return;
  }
  if (ceiling > remainingUsd) {
    console.error("Refusing: ceiling exceeds the remaining cap. Use --limit.");
    process.exit(2);
  }

  const guard = new SpendGuard(Math.max(totalCapUsd, runCapUsd()));
  let spent = 0;
  const call = async <T>(
    holdId: string,
    prompt: string,
    maxOutput: number,
    fn: () => Promise<{ value: T; usage: EmberUsage }>
  ): Promise<T | null> => {
    const hold = estimateCost(estimateTokens(prompt), maxOutput).usd;
    if (guard.check(hold)) return null;
    await ledger.reserve(holdId, hold, "cards");
    try {
      const { value, usage } = await fn();
      const actual = usageCostUsd(usage);
      await ledger.commit(holdId, actual, "cards");
      guard.add(actual);
      spent += actual;
      return value;
    } catch (e) {
      await ledger.release(holdId);
      throw e;
    }
  };

  const save = async () => {
    await mkdir("data/published", { recursive: true });
    await writeFile(
      OUT_PATH,
      JSON.stringify({ generatedAt: new Date().toISOString(), model: emberModelId(), cards: done }, null, 2) + "\n"
    );
  };

  let stopped = false;
  const failed: string[] = [];
  let saving = Promise.resolve();
  const saveSoon = () => (saving = saving.then(save));
  let finished = 0;

  const one = async (item: BenchmarkItem) => {
    const passages = item.passages
      .map((p, i) => ({ i, title: p.title, text: (p.content ?? "").replace(/\s+/g, " ").trim() }))
      .filter((p) => p.text.length > 0);
    const input: VerifyInput = {
      title: item.source.title,
      fact: item.claim_text,
      sentence: item.claim_text,
      passages: passages.map((p, k) => ({ n: k + 1, title: p.title, text: p.text })),
    };
    const misses: string[] = [];
    const first = await call<FactVerdict>(`cards-${item.claim_id}`, verifyPrompt(input), VERIFY_MAX_OUTPUT, () =>
      verifyFact({ ...input, cacheKey: `cards_${item.claim_id}` }).then((r) => ({ value: r.verdict, usage: r.usage }))
    );
    if (first === null) {
      stopped = true;
      return;
    }
    let verdict: FactVerdict | null = null;
    if (first.score < VERIFY_THRESHOLD) {
      misses.push(`Ember scored ${first.score}: ${first.analysis.slice(0, 200)}`);
    } else {
      const second = await call<FactVerdict>(`cards-${item.claim_id}-confirm`, verifyPrompt(input), VERIFY_MAX_OUTPUT * 3, () =>
        verifyFact({ ...input, cacheKey: `cards_${item.claim_id}_c`, effort: CONFIRM_EFFORT }).then((r) => ({
          value: r.verdict,
          usage: r.usage,
        }))
      );
      if (second === null) {
        stopped = true;
        return;
      }
      if (second.score < VERIFY_THRESHOLD) misses.push(`second check scored ${second.score}: ${second.analysis.slice(0, 200)}`);
      else verdict = first;
    }
    const passage = verdict ? passages[verdict.passage - 1] : undefined;
    let card: CardCheck | null = null;
    if (verdict && !passage) misses.push(`no passage #${verdict.passage}`);
    if (verdict && passage) {
      if (!quoteAppears(verdict.quoteB, passage.text)) misses.push(`quote not word for word in passage: ${verdict.quoteB.slice(0, 120)}`);
      else card = checkCard({ question: verdict.question, answerA: verdict.answerA, answerB: verdict.answerB }, item.claim_text, verdict.quoteB);
    }
    const found = !!(verdict && passage && card);
    done[item.claim_id] = found
      ? {
          found: true,
          split: splitFor(item.claim_id),
          path: "ember",
          passageIndex: passage!.i,
          quoteA: item.claim_text,
          quoteB: verdict!.quoteB,
          question: card!.question,
          answerA: card!.answerA,
          answerB: card!.answerB,
          shareable: card!.shareable,
          problems: card!.problems,
          confidence: verdict!.score,
          explanation: verdict!.analysis,
          inconsistencyType: item.inconsistency_type ?? "Other",
          ...(card!.shareable ? {} : { draft: { question: verdict!.question, answerA: verdict!.answerA, answerB: verdict!.answerB } }),
          misses,
        }
      : {
          found: false,
          split: splitFor(item.claim_id),
          shareable: false,
          problems: ["Ember did not confirm a quoted contradiction"],
          misses,
        };
    saveSoon();
    finished += 1;
    const e = done[item.claim_id];
    console.log(
      `[${finished}/${todo.length}] ${item.claim_id} ${!e.found ? "not confirmed" : e.shareable ? `"${e.question}" ${e.answerA} ≠ ${e.answerB}` : `found, no card (${e.problems.join("; ")})`}  $${spent.toFixed(4)}`
    );
  };

  let next = 0;
  const worker = async () => {
    while (next < todo.length && !stopped) {
      const item = todo[next++];
      try {
        await one(item);
      } catch (e) {
        if (e instanceof BudgetError) {
          stopped = true;
          return;
        }
        // One bad item must not lose the run; re-running resumes from the saved file.
        console.error(`cards: ${item.claim_id} failed (${e instanceof Error ? e.message : e}), continuing.`);
        failed.push(item.claim_id);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await saving;
  await save();
  console.log(
    `cards (live): spent $${spent.toFixed(4)}${stopped ? " (stopped: budget)" : ""}` +
      `${failed.length > 0 ? ` (failed: ${failed.join(", ")})` : ""}. Score it: pnpm run score`
  );
  console.log(`wrote ${OUT_PATH}`);
  if (failed.length > 0) process.exit(1);
}

main().catch((e) => {
  if (e instanceof BudgetError) {
    console.error(`cards: ${e.message}`);
    process.exit(2);
  }
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

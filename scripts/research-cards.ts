/**
 * Build the Stanford benchmark cards with the SAME path a live check uses:
 * our code looks for a clash (lib/clash.ts) and Muse Ember referees it. If
 * code finds nothing, Ember is never called. Every card goes through the
 * same gate (lib/card.ts).
 *
 *   pnpm run cards                      # plan and cost ceiling, no spend
 *   pnpm run cards -- --live --limit 20 # small first run (about 2 cents)
 *   pnpm run cards -- --live            # everything not yet done
 *   pnpm run cards -- --live --fresh    # redo all after a change
 *   --split tune|holdout                # only one half (see lib/card.ts splitFor)
 *
 * Nothing from Stanford's annotations (label_reasoning) reaches the model:
 * a real article has no such notes, so the benchmark must not either.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";

import type { BenchmarkFile, BenchmarkItem } from "../lib/benchmark";
import { checkCard, splitFor, type CardCheck } from "../lib/card";
import { answerKindFor, findClashes, sentencesOf } from "../lib/clash";
import { estimateCost, usageCostUsd } from "../lib/cost";
import { emberModelId, type EmberUsage } from "../lib/ember";
import { RESEARCH_CARDS_FILE, type ResearchCardEntry } from "../lib/gallery";
import { BudgetError, Ledger } from "../lib/ledger";
import { REFEREE_MAX_OUTPUT, refereeClash } from "../lib/model";
import { estimateTokens } from "../lib/mock-ember";
import { SpendGuard, budgetCapUsd, runCapUsd } from "../lib/pipeline";
import { refereePrompt } from "../lib/prompts";
import { resolveStore } from "../lib/services";
import { loadEnvFiles } from "./load-env";

const BENCHMARK_PATH = "data/benchmark/wikicollide-all.json";
const OUT_PATH = `data/published/${RESEARCH_CARDS_FILE}`;
const MIN_CONFIDENCE = 0.5; // same bar as a live check

function flagValue(name: string, def: string): string {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === `--${name}` && i + 1 < args.length) return args[i + 1];
    if (args[i].startsWith(`--${name}=`)) return args[i].slice(name.length + 3);
  }
  return def;
}

type Candidate = {
  path: "code" | "ember";
  passageIndex: number;
  quoteA: string;
  quoteB: string;
  confidence: number;
  explanation: string;
  inconsistencyType: string;
  draft: { question: string; answerA: string; answerB: string };
  card: CardCheck;
};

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

  // Worst case: three code clashes refereed per item.
  const ceiling = todo.length * 3 * estimateCost(900, REFEREE_MAX_OUTPUT).usd;

  const { store } = resolveStore();
  const totalCapUsd = budgetCapUsd();
  const ledger = new Ledger({ store, capUsd: totalCapUsd });
  const state = await ledger.read();
  const reserved = state.reservations.reduce((sum, r) => sum + r.usd, 0);
  const remainingUsd = Math.max(0, totalCapUsd - state.spentUsd - reserved);

  console.log(
    `cards: ${todo.length} items to build (split ${split}), ${Object.keys(done).length} already done`
  );
  console.log(`ceilingUsd: ${ceiling.toFixed(4)} (most runs spend well under this: judging stops at the first good card)`);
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
  for (const [n, item] of todo.entries()) {
    let best: Candidate | null = null;
    // Why each try was passed over, so a "not confirmed" can be diagnosed.
    const misses: string[] = [];
    try {
      // 1. Our code looks for the clash; Ember only referees it.
      const clashes = findClashes(
        [{ text: item.claim_text, section: item.source.section, page: -1 }],
        item.passages.flatMap((p, i) => sentencesOf(p.content ?? "").map((text) => ({ text, section: "", page: i }))),
        { limit: 3, perPage: 3, perSentence: 3 }
      );
      for (const [k, c] of clashes.entries()) {
        const passage = item.passages[c.b.page];
        const input = {
          titleA: item.source.title,
          sentenceA: c.a.text,
          valueA: c.valueA.text,
          titleB: passage.title,
          sentenceB: c.b.text,
          valueB: c.valueB.text,
        };
        const verdict = await call(`cards-${item.claim_id}-ref-${k}`, refereePrompt(input), REFEREE_MAX_OUTPUT, () =>
          refereeClash({ ...input, cacheKey: `cards_${item.claim_id}` }).then((r) => ({ value: r.verdict, usage: r.usage }))
        );
        if (verdict === null) {
          stopped = true;
          break;
        }
        const label = `code clash ${c.valueA.text} vs ${c.valueB.text}`;
        if (!verdict.sameQuestion || verdict.confidence < MIN_CONFIDENCE) {
          misses.push(`${label}: Ember said not the same question`);
          continue;
        }
        const draft = { question: verdict.question, answerA: c.valueA.text, answerB: c.valueB.text };
        const card = checkCard({ ...draft, answerKind: answerKindFor(c.valueA.kind) }, c.a.text, c.b.text);
        if (!card.shareable) {
          misses.push(`${label}: ${card.problems.join("; ")}`);
          continue;
        }
        best = {
          path: "code",
          passageIndex: c.b.page,
          quoteA: c.a.text,
          quoteB: c.b.text,
          confidence: verdict.confidence,
          explanation: "",
          inconsistencyType: c.valueA.kind === "number" || c.valueA.kind === "ordinal" ? "Numerical" : "Temporal",
          draft,
          card,
        };
        break;
      }
      if (stopped) break;

      done[item.claim_id] = best
        ? {
            found: true,
            split: splitFor(item.claim_id),
            path: best.path,
            passageIndex: best.passageIndex,
            quoteA: best.quoteA,
            quoteB: best.quoteB,
            question: best.card.question,
            answerA: best.card.answerA,
            answerB: best.card.answerB,
            ...(best.card.answerKind ? { answerKind: best.card.answerKind } : {}),
            shareable: best.card.shareable,
            problems: best.card.problems,
            confidence: best.confidence,
            explanation: best.explanation,
            inconsistencyType: best.inconsistencyType,
            ...(best.card.shareable ? {} : { draft: best.draft }),
            misses,
          }
        : {
            found: false,
            split: splitFor(item.claim_id),
            shareable: false,
            problems: ["Ember did not confirm a quoted contradiction in any passage"],
            misses,
          };
      await save();
      const e = done[item.claim_id];
      console.log(
        `[${n + 1}/${todo.length}] ${item.claim_id} ${!e.found ? "not confirmed" : e.shareable ? `[${e.path}] "${e.question}" ${e.answerA} ≠ ${e.answerB}` : `found, not shareable (${e.problems.join("; ")})`}  $${spent.toFixed(4)}`
      );
    } catch (e) {
      if (e instanceof BudgetError) {
        stopped = true;
        break;
      }
      // One bad item must not lose the run; re-running resumes from the saved file.
      console.error(`cards: ${item.claim_id} failed (${e instanceof Error ? e.message : e}), continuing.`);
      failed.push(item.claim_id);
    }
  }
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

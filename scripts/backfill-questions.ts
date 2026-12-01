import { mkdir, readFile, writeFile } from "node:fs/promises";

import { estimateCost, usageCostUsd } from "../lib/cost";
import { callEmber, emberModelId } from "../lib/ember";
import { buildResearchCard, type RawResearchItem } from "../lib/gallery";
import { BudgetError, Ledger } from "../lib/ledger";
import { estimateTokens } from "../lib/mock-ember";
import { SpendGuard, budgetCapUsd, runCapUsd } from "../lib/pipeline";
import { resolveStore } from "../lib/services";
import { answerAppears } from "../lib/text";
import { loadEnvFiles } from "./load-env";

const BENCHMARK_PATH = "data/benchmark/wikicollide-all.json";
const QUESTIONS_PATH = "data/published/research-questions.json";
// Sized like extraction: reasoning is nondeterministic and hungry (one item
// spent 613 tokens before answering), and anything smaller truncates the JSON.
const QUESTION_MAX_OUTPUT = 1600;

const QUESTION_SCHEMA: Record<string, unknown> = {
  type: "object",
  properties: {
    question: { type: "string" },
    answer_a: { type: "string" },
    answer_b: { type: "string" },
  },
  required: ["question", "answer_a", "answer_b"],
  additionalProperties: false,
};

function questionPrompt(titleA: string, quoteA: string, titleB: string, quoteB: string): string {
  return [
    "Ask the single question two contradicting Wikipedia facts answer differently.",
    "Rules: one short question under 20 words naming the disputed fact, never containing either answer. Name the subject. No preamble.",
    "Also copy the shortest answering phrase from each fact: a name, date, or number exactly as it appears, never reworded.",
    "If a fact hides its answer behind a pronoun (he, she, it) or never states it, use the shortest phrase from that fact that still differs, or an empty string. Never supply a name, date, or number from outside the two facts.",
    "",
    "Example 1:",
    'Fact A (from "Ada Lovelace"): "Ada Lovelace was born on 10 December 1815."',
    'Fact B (from "Analytical Engine"): "Ada Lovelace was born in 1816."',
    "Question: In what year was Ada Lovelace born?",
    "Answer A: 10 December 1815",
    "Answer B: 1816",
    "",
    "Example 2:",
    'Fact A (from "Broccoli, You Too?"): "Broccoli, You Too? won the Best Modern Rock Song at the 2010 Korean Music Awards for \\"Song is Universal.\\""',
    'Fact B (from "Korean Music Awards"): "| Year | Winner | Song | | 2010 | \\"Universal Song\\" |"',
    "Question: Which song won Best Modern Rock Song at the 2010 Korean Music Awards?",
    "Answer A: Song is Universal",
    "Answer B: Universal Song",
    "",
    "Now this one:",
    `Fact A (from "${titleA}"): "${quoteA}"`,
    `Fact B (from "${titleB}"): "${quoteB}"`,
  ].join("\n");
}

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
  const dryRun = args.includes("--dry-run");
  const limit = Number(flagValue("limit", "1000"));
  if (!Number.isFinite(limit) || limit <= 0) {
    console.error("questions: --limit must be a positive number.");
    process.exit(1);
  }
  // Spend requires an explicit flag. No flag, no live calls, regardless of env.
  if (args.includes("--live") && (process.env.MODEL_API_KEY ?? "") === "") {
    console.error("questions: --live requires MODEL_API_KEY.");
    process.exit(1);
  }
  const live = args.includes("--live");
  let bench: { items?: RawResearchItem[] };
  try {
    bench = JSON.parse(await readFile(BENCHMARK_PATH, "utf8")) as { items?: RawResearchItem[] };
  } catch {
    console.error(`questions: ${BENCHMARK_PATH} is missing.`);
    process.exit(1);
  }
  let done: Record<string, { question: string; answerA: string; answerB: string }> = {};
  try {
    const existing = JSON.parse(await readFile(QUESTIONS_PATH, "utf8")) as {
      questions?: Record<string, { question: string; answerA: string; answerB: string }>;
    };
    done = existing.questions ?? {};
  } catch {
    done = {};
  }
  const todo: { id: string; prompt: string; quoteA: string; quoteB: string }[] = [];
  for (const [i, item] of (bench.items ?? []).entries()) {
    const card = buildResearchCard(item, i);
    if (!card) continue;
    const id = String(item?.claim_id ?? "");
    if (!id || done[id]?.question) continue;
    todo.push({
      id,
      prompt: questionPrompt(card.titleA, card.quoteA, card.titleB, card.quoteB),
      quoteA: card.quoteA,
      quoteB: card.quoteB,
    });
    if (todo.length >= limit) break;
  }

  const { store } = resolveStore();
  const totalCapUsd = budgetCapUsd();
  const ledger = new Ledger({ store, capUsd: totalCapUsd });
  const state = await ledger.read();
  const reserved = state.reservations.reduce((sum, r) => sum + r.usd, 0);
  const remainingUsd = Math.max(0, totalCapUsd - state.spentUsd - reserved);
  const ceiling = todo.reduce(
    (sum, t) => sum + estimateCost(estimateTokens(t.prompt), QUESTION_MAX_OUTPUT).usd,
    0
  );

  if (dryRun) {
    console.log(`questions dry run: ${todo.length} to write, ${Object.keys(done).length} already done`);
    console.log(`ceilingUsd: ${ceiling}`);
    console.log(`remainingUsd: ${remainingUsd}`);
    if (live && ceiling > remainingUsd) {
      console.error("Refusing: ceiling exceeds the remaining cap.");
      process.exit(2);
    }
    process.exit(0);
  }
  if (!live) {
    console.log("questions: dry run only. Re-run with --live to spend.");
    process.exit(0);
  }
  if (ceiling > remainingUsd) {
    console.error("Refusing: ceiling exceeds the remaining cap.");
    process.exit(2);
  }

  const save = async () => {
    await mkdir("data/published", { recursive: true });
    await writeFile(
      QUESTIONS_PATH,
      JSON.stringify(
        { generatedAt: new Date().toISOString(), model: emberModelId(), questions: done },
        null,
        2
      ) + "\n"
    );
  };
  const guard = new SpendGuard(Math.max(totalCapUsd, runCapUsd()));
  let wrote = 0;
  let stopped = false;
  const failed: string[] = [];
  for (const t of todo) {
    const hold = estimateCost(estimateTokens(t.prompt), QUESTION_MAX_OUTPUT).usd;
    if (guard.check(hold)) {
      stopped = true;
      break;
    }
    const holdId = `q-${t.id}`;
    try {
      await ledger.reserve(holdId, hold, "questions");
    } catch (e) {
      if (e instanceof BudgetError) {
        stopped = true;
        break;
      }
      throw e;
    }
    try {
      const { data, usage } = await callEmber<{
        question?: unknown;
        answer_a?: unknown;
        answer_b?: unknown;
      }>({
        input: t.prompt,
        schemaName: "question_headline",
        schema: QUESTION_SCHEMA,
        effort: "minimal",
        maxOutputTokens: QUESTION_MAX_OUTPUT,
        cacheKey: `question-${t.id}`,
      });
      const actual = usageCostUsd(usage);
      await ledger.commit(holdId, actual, "questions");
      guard.add(actual);
      const q = typeof data?.question === "string" ? data.question.trim() : "";
      const aA = typeof data?.answer_a === "string" ? data.answer_a.trim() : "";
      const aB = typeof data?.answer_b === "string" ? data.answer_b.trim() : "";
      // A verified question always saves; each answer saves only when it is
      // a verbatim slice of its own quote. Unverifiable answers fall back to
      // the quote display, never shown invented.
      const goodA = answerAppears(aA, t.quoteA) ? aA : "";
      const goodB = answerAppears(aB, t.quoteB) ? aB : "";
      if (q) {
        done[t.id] = { question: q, answerA: goodA, answerB: goodB };
        wrote += 1;
        await save();
      } else {
        failed.push(t.id);
      }
    } catch (e) {
      await ledger.release(holdId);
      if (e instanceof BudgetError) {
        stopped = true;
        break;
      }
      // One bad item (truncated JSON, transient error) must not lose the run.
      // Re-running resumes from the saved file.
      console.error(`questions: ${t.id} failed (${e instanceof Error ? e.message : e}), continuing.`);
      failed.push(t.id);
    }
  }
  await save();
  console.log(
    `questions (live): wrote ${wrote} of ${todo.length}, ${Object.keys(done).length} total` +
      `${stopped ? " (stopped: budget)" : ""}` +
      `${failed.length > 0 ? ` (failed: ${failed.join(", ")})` : ""}`
  );
  console.log(`wrote ${QUESTIONS_PATH}`);
  if (failed.length > 0) process.exit(1);
}

main().catch((e) => {
  if (e instanceof BudgetError) {
    console.error(`questions: ${e.message}`);
    process.exit(2);
  }
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

/**
 * Build the Stanford benchmark cards with the SAME pair judge and card gate a
 * live check uses. For each of WikiCollide's inconsistent claims, Ember judges
 * the claim against every evidence passage, code verifies both quotes word
 * for word, and the card goes through lib/card.ts (one repair try).
 *
 *   pnpm run cards                      # plan and cost ceiling, no spend
 *   pnpm run cards -- --live --limit 20 # small first run (about 3 cents)
 *   pnpm run cards -- --live            # everything not yet done
 *   pnpm run cards -- --live --fresh    # redo all after a prompt change
 *   --split tune|holdout                # only one half (see lib/card.ts splitFor)
 *
 * Nothing from Stanford's annotations (label_reasoning) reaches the model:
 * a real article has no such notes, so the benchmark must not either.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";

import { benchmarkArticle, type BenchmarkFile, type BenchmarkItem } from "../lib/benchmark";
import { checkCard, repairPrompt, splitFor, type CardCheck, type CardDraft } from "../lib/card";
import { estimateCost, usageCostUsd } from "../lib/cost";
import { emberModelId, type EmberUsage } from "../lib/ember";
import { RESEARCH_CARDS_FILE, type ResearchCardEntry } from "../lib/gallery";
import { BudgetError, Ledger } from "../lib/ledger";
import { PAIR_MAX_OUTPUT, REPAIR_MAX_OUTPUT, judgePair, repairCard, type PairVerdict } from "../lib/model";
import { estimateTokens } from "../lib/mock-ember";
import { SpendGuard, budgetCapUsd, runCapUsd } from "../lib/pipeline";
import { pairPrompt } from "../lib/prompts";
import { resolveStore } from "../lib/services";
import { quoteAppears } from "../lib/text";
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

type Candidate = { passageIndex: number; verdict: PairVerdict; draft: CardDraft; card: CardCheck };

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

  const promptsFor = (item: BenchmarkItem) => {
    const { promptArticle } = benchmarkArticle(item);
    return item.passages.map((p) =>
      pairPrompt(
        promptArticle,
        { crossLingual: false },
        { text: item.claim_text, quote: item.claim_text, section: item.source.section },
        { text: p.content, title: p.title, url: p.url }
      )
    );
  };
  // Worst case: every passage judged at full output, plus one repair per item.
  const ceiling = todo.reduce(
    (sum, item) =>
      sum +
      promptsFor(item).reduce((s, p) => s + estimateCost(estimateTokens(p), PAIR_MAX_OUTPUT).usd, 0) +
      estimateCost(600, REPAIR_MAX_OUTPUT).usd,
    0
  );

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
    const { promptArticle } = benchmarkArticle(item);
    const claim = { text: item.claim_text, quote: item.claim_text, section: item.source.section };
    const prompts = promptsFor(item);
    let best: Candidate | null = null;
    // Why each passage was passed over, so a "not confirmed" can be diagnosed.
    const misses: string[] = [];
    try {
      for (const [i, passage] of item.passages.entries()) {
        if (!passage.content) continue;
        const verdict = await call(`cards-${item.claim_id}-${i}`, prompts[i], PAIR_MAX_OUTPUT, () =>
          judgePair({
            article: promptArticle,
            claim,
            passage: { text: passage.content, title: passage.title, url: passage.url },
            crossLingual: false,
            otherLang: "en",
            cacheKey: `cards_${item.claim_id}`,
          }).then((r) => ({ value: r.verdict, usage: r.usage }))
        );
        if (verdict === null) {
          stopped = true;
          break;
        }
        const miss = !verdict.contradicts
          ? "Ember said no contradiction"
          : verdict.confidence < MIN_CONFIDENCE
            ? "Ember unsure (confidence under 0.5)"
            : !quoteAppears(verdict.quoteA, item.claim_text)
              ? "quote A not found in the claim"
              : !quoteAppears(verdict.quoteB, passage.content)
                ? "quote B not found in the passage"
                : "";
        if (miss) {
          misses.push(`passage ${i}: ${miss}`);
          continue;
        }
        const draft: CardDraft = {
          question: verdict.question,
          answerA: verdict.answerA,
          answerB: verdict.answerB,
          answerKind: verdict.answerKind,
        };
        const candidate = { passageIndex: i, verdict, draft, card: checkCard(draft, verdict.quoteA, verdict.quoteB) };
        if (candidate.card.shareable) {
          best = candidate;
          break;
        }
        if (!best || verdict.confidence > best.verdict.confidence) best = candidate;
      }
      if (stopped) break;

      let repaired = false;
      if (best && !best.card.shareable && best.verdict.question.trim()) {
        const passage = item.passages[best.passageIndex];
        const input = {
          titleA: item.source.title,
          quoteA: best.verdict.quoteA,
          titleB: passage.title,
          quoteB: best.verdict.quoteB,
          draft: best.draft,
          problems: best.card.problems,
        };
        const draft = await call(`cards-${item.claim_id}-repair`, repairPrompt(input), REPAIR_MAX_OUTPUT, () =>
          repairCard({ ...input, cacheKey: `cards_${item.claim_id}_repair` }).then((r) => ({
            value: r.draft,
            usage: r.usage,
          }))
        );
        if (draft) {
          const second = checkCard(draft, best.verdict.quoteA, best.verdict.quoteB);
          if (second.shareable) {
            best = { ...best, draft, card: second };
            repaired = true;
          }
        }
      }

      done[item.claim_id] = best
        ? {
            found: true,
            split: splitFor(item.claim_id),
            passageIndex: best.passageIndex,
            quoteA: best.verdict.quoteA,
            quoteB: best.verdict.quoteB,
            question: best.card.question,
            answerA: best.card.answerA,
            answerB: best.card.answerB,
            ...(best.card.answerKind ? { answerKind: best.card.answerKind } : {}),
            shareable: best.card.shareable,
            problems: best.card.problems,
            repaired,
            confidence: best.verdict.confidence,
            explanation: best.verdict.explanation,
            inconsistencyType: best.verdict.inconsistencyType,
            ...(best.card.shareable
              ? {}
              : {
                  draft: {
                    question: best.draft.question,
                    answerA: best.draft.answerA,
                    answerB: best.draft.answerB,
                  },
                }),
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
        `[${n + 1}/${todo.length}] ${item.claim_id} ${!e.found ? "not confirmed" : e.shareable ? `"${e.question}" ${e.answerA} ≠ ${e.answerB}` : `found, not shareable (${e.problems.join("; ")})`}  $${spent.toFixed(4)}`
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

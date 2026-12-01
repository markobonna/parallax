import { mkdir, readFile, writeFile } from "node:fs/promises";

import { estimateCost, usageCostUsd } from "../lib/cost";
import { BudgetError, Ledger } from "../lib/ledger";
import { estimateTokens } from "../lib/mock-ember";
import { budgetCapUsd, runCheck } from "../lib/pipeline";
import { resolveStore } from "../lib/services";
import type { CheckResult, Contradiction } from "../lib/types";
import { fetchTopPageviews, recentTopDay } from "../lib/wikipedia";
import { loadEnvFiles } from "./load-env";

const LEADERBOARD_PATH = "data/published/leaderboard.json";
const SHARES_PATH = "data/published/shares.json";

function flagValue(name: string, def: string): string {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === `--${name}` && i + 1 < args.length) return args[i + 1];
    if (args[i].startsWith(`--${name}=`)) return args[i].slice(name.length + 3);
  }
  return def;
}

/** Planning estimate for one article: conservative extract + pair model. */
export function expectedArticleUsd(chars: number, pairs: number): { expected: number; ceiling: number } {
  const articleTokens = estimateTokens("word ".repeat(Math.ceil(chars / 5)));
  const extract = estimateCost(articleTokens + 350, 1600);
  const pairTokens =
    articleTokens + 350 + estimateTokens("passage ".repeat(80));
  const ceilingPair = estimateCost(pairTokens, 700);
  const cachedPairUsd = usageCostUsd({
    inputTokens: pairTokens,
    outputTokens: 180,
    cachedTokens: Math.min(pairTokens, articleTokens),
  });
  const expected =
    extract.usd * 0.35 +
    ceilingPair.usd * 0.2 +
    cachedPairUsd * Math.max(0, pairs - 1);
  const ceiling = extract.usd + ceilingPair.usd * pairs;
  return { expected, ceiling };
}

type LeaderboardRow = {
  title: string;
  url: string;
  lang: string;
  contradictionCount: number;
  top: Contradiction[];
  resultId?: string;
  error?: string;
};

async function main(): Promise<void> {
  loadEnvFiles();
  if (process.env.PARALLAX_MOCK_DELAY_MS === undefined) {
    process.env.PARALLAX_MOCK_DELAY_MS = "0";
  }
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const limit = Number(flagValue("limit", "100"));
  if (!Number.isInteger(limit) || limit <= 0) {
    console.error("scan: --limit must be a positive integer.");
    process.exit(1);
  }
  // Spend requires an explicit flag. No flag, no live calls, regardless of env.
  if (args.includes("--live") && (process.env.MODEL_API_KEY ?? "") === "") {
    console.error("scan: --live requires MODEL_API_KEY.");
    process.exit(1);
  }
  const mode = args.includes("--live") ? "live" : "mock";
  const { store } = resolveStore();
  const totalCapUsd = budgetCapUsd();
  const ledger = new Ledger({ store, capUsd: totalCapUsd });
  const state = await ledger.read();
  const reserved = state.reservations.reduce((sum, r) => sum + r.usd, 0);
  const remainingUsd = Math.max(0, totalCapUsd - state.spentUsd - reserved);

  const day = await recentTopDay();
  const dayLabel = `${day.year}-${day.month}-${day.day}`;
  const titles = await fetchTopPageviews(day);
  const wanted = titles.slice(0, limit);
  const { expected } = expectedArticleUsd(18_000, 24);
  const totalExpected = expected * wanted.length;

  if (dryRun) {
    console.log(`scan dry run (mode=${mode}): top day ${dayLabel}, ${wanted.length} articles`);
    console.log(`expectedUsd: ${totalExpected}`);
    console.log(`remainingUsd: ${remainingUsd}`);
    if (mode === "live" && totalExpected > remainingUsd) {
      console.error("Refusing: expected cost exceeds the remaining cap.");
      process.exit(2);
    }
    process.exit(0);
  }
  if (mode === "live" && totalExpected > remainingUsd) {
    console.error("Refusing: expected cost exceeds the remaining cap.");
    process.exit(2);
  }

  const rows: LeaderboardRow[] = [];
  const shares: Record<string, CheckResult> = {};
  let contradictions = 0;
  let costUsd = 0;
  let stopped: string | null = null;
  for (let i = 0; i < wanted.length; i++) {
    const title = wanted[i];
    const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
    try {
      const result = await runCheck({ input: url, ip: null, store, ledger });
      rows.push({
        title,
        url,
        lang: "en",
        contradictionCount: result.contradictions.length,
        top: result.contradictions,
        resultId: result.id,
      });
      shares[result.id] = result;
      contradictions += result.contradictions.length;
      costUsd += result.cost.usd;
    } catch (e) {
      if (e instanceof BudgetError) {
        stopped = "budget";
        break;
      }
      rows.push({
        title,
        url,
        lang: "en",
        contradictionCount: 0,
        top: [],
        error: e instanceof Error ? e.message : String(e),
      });
    }
    if ((i + 1) % 10 === 0 || i + 1 === wanted.length) {
      console.log(`scan: ${i + 1}/${wanted.length} articles, ${contradictions} contradictions`);
    }
  }

  if (mode !== "live") {
    console.log(`scan (mode=${mode}): mock results are never published. Set MODEL_API_KEY to publish a live scan.`);
    return;
  }
  await mkdir("data/published", { recursive: true });
  let existing: Record<string, CheckResult> = {};
  try {
    existing = JSON.parse(await readFile(SHARES_PATH, "utf8")) as Record<string, CheckResult>;
  } catch {
    existing = {};
  }
  await writeFile(SHARES_PATH, JSON.stringify({ ...existing, ...shares }, null, 2) + "\n");
  const board = {
    generatedAt: new Date().toISOString(),
    day: dayLabel,
    articlesScanned: rows.length,
    articlesRequested: wanted.length,
    contradictions,
    costUsd,
    simulated: false, // only live scans reach this point
    stopped,
    estimateUsd: totalExpected,
    entries: rows,
  };
  await writeFile(LEADERBOARD_PATH, JSON.stringify(board, null, 2) + "\n");
  console.log(
    `scan (mode=${mode}): ${rows.length} articles, ${contradictions} contradictions, ` +
      `costUsd ${costUsd}${stopped ? ` (stopped: ${stopped})` : ""}`
  );
  console.log(`wrote ${LEADERBOARD_PATH}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

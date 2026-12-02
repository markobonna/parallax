/**
 * Score the benchmark cards. No model calls, no spend.
 *
 *   pnpm run score
 *
 * Reports the tune and holdout halves separately (lib/card.ts splitFor): a
 * prompt change that helps "tune" but not "holdout" has been fitted to these
 * particular cards, not improved for real articles.
 */
import { readFile } from "node:fs/promises";

import type { BenchmarkFile } from "../lib/benchmark";
import { splitFor } from "../lib/card";
import { RESEARCH_CARDS_FILE, type ResearchCardEntry } from "../lib/gallery";

const pct = (n: number, d: number) => (d === 0 ? "—" : `${Math.round((n / d) * 100)}%`);

async function main(): Promise<void> {
  const bench = JSON.parse(await readFile("data/benchmark/wikicollide-all.json", "utf8")) as BenchmarkFile;
  let cards: Record<string, ResearchCardEntry> = {};
  try {
    cards = (JSON.parse(await readFile(`data/published/${RESEARCH_CARDS_FILE}`, "utf8")) as {
      cards?: Record<string, ResearchCardEntry>;
    }).cards ?? {};
  } catch {
    console.log("No cards yet. Build them: pnpm run cards -- --live --limit 20");
    return;
  }
  const items = bench.items.filter((it) => it.label === "inconsistent");
  for (const split of ["tune", "holdout"] as const) {
    const inSplit = items.filter((it) => splitFor(it.claim_id) === split);
    const built = inSplit.map((it) => cards[it.claim_id]).filter((e): e is ResearchCardEntry => !!e);
    const found = built.filter((e) => e.found);
    const share = found.filter((e) => e.shareable);
    const byCode = share.filter((e) => e.path === "code");
    console.log(`\n${split.toUpperCase()}: ${inSplit.length} Stanford contradictions, ${built.length} built`);
    console.log(`  Ember confirmed with exact quotes: ${found.length} (${pct(found.length, built.length)})`);
    console.log(`  Shareable "question? A vs B":     ${share.length} (${pct(share.length, built.length)}): ${byCode.length} found by our code, ${share.length - byCode.length} by Ember alone`);
    const problems: Record<string, number> = {};
    for (const e of built.filter((x) => !x.shareable)) for (const p of e.problems) problems[p] = (problems[p] ?? 0) + 1;
    for (const [p, n] of Object.entries(problems).sort((a, b) => b[1] - a[1])) console.log(`    ${String(n).padStart(3)}  ${p}`);
    // Why passages were passed over on items Ember never confirmed.
    const why: Record<string, number> = {};
    for (const e of built.filter((x) => !x.found)) {
      for (const m of e.misses ?? []) {
        const reason = m.replace(/^passage \d+: /, "").replace(/^code clash .*?: /, "code clash: ");
        why[reason] = (why[reason] ?? 0) + 1;
      }
    }
    if (Object.keys(why).length > 0) {
      console.log("  Passages passed over on unconfirmed items:");
      for (const [r, n] of Object.entries(why).sort((a, b) => b[1] - a[1])) console.log(`    ${String(n).padStart(3)}  ${r}`);
    }
  }
  const all = Object.values(cards);
  console.log("\nShareable cards (spot-check these):");
  for (const e of all.filter((x) => x.shareable).slice(0, 15)) console.log(`  ${e.question}  ${e.answerA} ≠ ${e.answerB}`);
  console.log("\nConfirmed but not shareable:");
  for (const e of all.filter((x) => x.found && !x.shareable).slice(0, 10)) {
    const d = e.draft ?? { question: e.question ?? "", answerA: e.answerA ?? "", answerB: e.answerB ?? "" };
    console.log(`  [${e.problems.join("; ")}] ${d.question || "(no question)"}  ${d.answerA || "—"} ≠ ${d.answerB || "—"}`);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

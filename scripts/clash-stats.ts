/**
 * How much of Stanford's benchmark our code finds on its own. No model calls,
 * no spend.
 *
 *   pnpm run clashes
 *
 * For every WikiCollide item, the clash finder compares the claim with the
 * item's passages. A good finder proposes a clash for many of the labeled
 * contradictions and few of the consistent claims; Ember referees the rest.
 */
import { readFile } from "node:fs/promises";

import type { BenchmarkFile } from "../lib/benchmark";
import { findClashes, sentencesOf, type ClashSentence } from "../lib/clash";

const pct = (n: number, d: number) => (d === 0 ? "—" : `${Math.round((n / d) * 100)}%`);

async function main(): Promise<void> {
  const bench = JSON.parse(await readFile("data/benchmark/wikicollide-all.json", "utf8")) as BenchmarkFile;
  const byLabel = { inconsistent: { n: 0, hit: 0 }, consistent: { n: 0, hit: 0 } };
  const byType: Record<string, { n: number; hit: number }> = {};
  const samples: string[] = [];
  for (const item of bench.items) {
    const claim: ClashSentence[] = [{ text: item.claim_text, section: "", page: -1 }];
    const passages: ClashSentence[] = item.passages.flatMap((p, i) =>
      sentencesOf(p.content ?? "").map((text) => ({ text, section: "", page: i }))
    );
    const clashes = findClashes(claim, passages, { limit: 3, perPage: 3, perSentence: 3 });
    const label = item.label === "inconsistent" ? "inconsistent" : "consistent";
    byLabel[label].n++;
    if (clashes.length > 0) byLabel[label].hit++;
    if (label === "inconsistent") {
      const t = item.inconsistency_type ?? "Other";
      byType[t] ??= { n: 0, hit: 0 };
      byType[t].n++;
      if (clashes.length > 0) {
        byType[t].hit++;
        if (samples.length < 12) {
          const c = clashes[0];
          samples.push(`  ${c.valueA.text} ≠ ${c.valueB.text}\n    A: ${c.a.text.slice(0, 140)}\n    B: ${c.b.text.slice(0, 140)}`);
        }
      }
    }
  }
  const inc = byLabel.inconsistent;
  const con = byLabel.consistent;
  console.log(`Stanford contradictions with a code-found clash: ${inc.hit}/${inc.n} (${pct(inc.hit, inc.n)})`);
  console.log(`Consistent claims with a code-found clash:      ${con.hit}/${con.n} (${pct(con.hit, con.n)})  ← Ember must reject these`);
  console.log("By Stanford's type:");
  for (const [t, v] of Object.entries(byType).sort((a, b) => b[1].n - a[1].n)) {
    console.log(`  ${t.padEnd(12)} ${v.hit}/${v.n}`);
  }
  console.log("\nSamples:");
  for (const s of samples) console.log(s);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

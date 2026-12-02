/**
 * Probe both search options from this machine. Free, read-only, no Ember.
 *
 *   pnpm run probe-search
 *
 * 1. Stanford's hosted Wikipedia search (what CLAIRE used): one batched
 *    request with 10 facts, then 10 single requests back to back.
 * 2. Wikipedia's own search: the same 10 facts, back to back.
 * Prints status codes, timings, rate-limit headers, and a sample result.
 */
import { readFileSync } from "node:fs";

import type { BenchmarkFile } from "../lib/benchmark";
import { WIKI_USER_AGENT, wikiHeaders } from "../lib/wikipedia";
import { loadEnvFiles } from "./load-env";

const STANFORD = "https://search.genie.stanford.edu/wikipedia_20250320";

const bench = JSON.parse(readFileSync("data/benchmark/wikicollide-all.json", "utf8")) as BenchmarkFile;
const facts = bench.items.filter((i) => i.label === "inconsistent").slice(0, 10).map((i) => i.claim_text);

function limitHeaders(res: Response): string {
  const out: string[] = [];
  res.headers.forEach((v, k) => {
    if (/rate|limit|retry|remaining/i.test(k)) out.push(`${k}=${v}`);
  });
  return out.join(" ") || "(none)";
}

async function timed(label: string, fn: () => Promise<Response>): Promise<{ res: Response | null; body: string }> {
  const t0 = Date.now();
  try {
    const res = await fn();
    const body = await res.text();
    console.log(`  ${label}: HTTP ${res.status} in ${Date.now() - t0}ms  limits: ${limitHeaders(res)}`);
    return { res, body };
  } catch (e) {
    console.log(`  ${label}: FAILED in ${Date.now() - t0}ms  ${e instanceof Error ? e.message : String(e)}`);
    return { res: null, body: "" };
  }
}

const stanford = (query: string[]) =>
  fetch(STANFORD, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": WIKI_USER_AGENT },
    body: JSON.stringify({ query, num_blocks: 5 }),
    signal: AbortSignal.timeout(20_000),
  });

const wikipedia = (q: string) =>
  fetch(
    `https://en.wikipedia.org/w/api.php?${new URLSearchParams({
      action: "query",
      list: "search",
      srsearch: q,
      srlimit: "10",
      srprop: "snippet",
      format: "json",
      formatversion: "2",
    })}`,
    { headers: wikiHeaders(), signal: AbortSignal.timeout(20_000) }
  );

async function main(): Promise<void> {
  loadEnvFiles();
  console.log(`Wikipedia token: ${process.env.WIKIPEDIA_ACCESS_TOKEN ? "set (authenticated, 10,000/hr)" : "NOT set (anonymous, low limit)"}`);
  console.log(`Facts used (${facts.length}), e.g.: ${facts[0]}\n`);

  console.log("1. STANFORD SEARCH (what CLAIRE used)");
  const batch = await timed("batched, 10 facts in one request", () => stanford(facts));
  console.log(`     sample: ${batch.body.slice(0, 600).replace(/\s+/g, " ")}`);
  let ok = 0;
  const t1 = Date.now();
  for (const [i, f] of facts.entries()) {
    const r = await timed(`single #${i + 1}`, () => stanford([f]));
    if (r.res?.ok) ok++;
  }
  console.log(`  → ${ok}/${facts.length} single requests OK, ${((Date.now() - t1) / 1000).toFixed(1)}s total\n`);

  console.log("2. WIKIPEDIA SEARCH");
  ok = 0;
  const t2 = Date.now();
  let sample = "";
  for (const [i, f] of facts.entries()) {
    const r = await timed(`search #${i + 1}`, () => wikipedia(f));
    if (r.res?.ok) {
      ok++;
      if (!sample) sample = r.body.slice(0, 500).replace(/\s+/g, " ");
    }
  }
  console.log(`  → ${ok}/${facts.length} OK, ${((Date.now() - t2) / 1000).toFixed(1)}s total`);
  console.log(`     sample: ${sample}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

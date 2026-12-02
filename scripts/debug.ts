/**
 * The debugger. Runs the same check the website runs, prints every stage in
 * the terminal as it happens, shows exactly what the screen would show, then
 * checks every card against today's Wikipedia. Copy the whole output and
 * paste it to debug.
 *
 *   pnpm run debug -- "Henry Ford"           # full check with Ember (capped at 5¢)
 *   pnpm run debug -- "Henry Ford" --free    # fetch + code only, no Ember calls
 *   pnpm run debug -- "Henry Ford" --saved   # debug the saved check the site shows, no new check
 *   pnpm run debug -- "Henry Ford" --hint "birth year"   # check a hunch first, like the site's hunch field
 *
 * Takes a title or a Wikipedia URL. Output is also saved under data/runtime/debug/.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { auditCard, screenOf, type PageNow } from "../lib/audit";
import { getLatestResult, runCheck } from "../lib/pipeline";
import { dataDir, FileStore } from "../lib/store";
import type { StageTrace } from "../lib/trace";
import type { CheckResult } from "../lib/types";
import { fetchSourceArticle, parseWikiUrl } from "../lib/wikipedia";
import { loadEnvFiles } from "./load-env";

const out: string[] = [];
function log(line = ""): void {
  console.log(line);
  out.push(line);
}

function printStage(t: StageTrace): void {
  log(`\n${t.ok ? "✓" : "✗"} ${t.stage.toUpperCase()}  (${(t.ms / 1000).toFixed(1)}s)`);
  log(`  ${t.summary}`);
  if (t.error) log(`  ERROR: ${t.error}`);
  for (const [key, value] of Object.entries(t.details ?? {})) {
    if (!Array.isArray(value)) {
      log(`  ${key}: ${String(value)}`);
      continue;
    }
    if (value.length === 0) continue;
    log(`  ${key}:`);
    for (const row of value) {
      if (!row || typeof row !== "object") {
        log(`    ${row}`);
        continue;
      }
      const r = row as Record<string, unknown>;
      log(
        `    ${Object.entries(r)
          .filter(([k]) => !["a", "b", "passage"].includes(k))
          .map(([k, v]) => (k === "n" ? `#${v}` : `${k}: ${v}`))
          .join("  ")}`
      );
      if (r.a) log(`        A: ${r.a}`);
      if (r.b) log(`        B: ${r.b}`);
      if (r.passage) log(`        passage: ${r.passage}`);
    }
  }
}

function refOf(input: string): { lang: string; title: string } {
  try {
    return parseWikiUrl(input);
  } catch {
    return { lang: "en", title: input };
  }
}

async function main(): Promise<void> {
  loadEnvFiles();
  const args = process.argv.slice(2).filter((a) => a !== "--");
  const free = args.includes("--free");
  const savedOnly = args.includes("--saved");
  const hintAt = args.indexOf("--hint");
  const hint = hintAt >= 0 ? (args[hintAt + 1] ?? "") : "";
  const input = args
    .filter((a, i) => !a.startsWith("--") && !(hintAt >= 0 && i === hintAt + 1))
    .join(" ")
    .trim();
  if (!input) {
    console.error('Usage: pnpm run debug -- "Henry Ford" [--free | --saved]');
    process.exit(1);
  }
  const hasKey = (process.env.MODEL_API_KEY ?? "") !== "";
  const live = !free && !savedOnly && hasKey;
  log(`PARALLAX DEBUG  ${new Date().toISOString()}`);
  log(`input: ${input}`);
  if (hint) log(`hunch: ${hint}`);
  log(
    savedOnly
      ? "mode: saved check only (no new check)"
      : live
        ? "mode: full live check (Muse Ember, capped at 5¢)"
        : free
          ? "mode: free (fetch + code only, no Ember)"
          : "mode: free (MODEL_API_KEY not set, so no Ember)"
  );

  // 1. The check, exactly as the website runs it.
  const trace: StageTrace[] = [];
  let result: CheckResult | null = null;
  let failure: unknown = null;
  if (savedOnly) {
    const ref = refOf(input);
    result = await getLatestResult(ref.lang, ref.title, new FileStore());
    if (!result) log(`\nNo saved check for "${ref.title}" in this machine's data/runtime. Run without --saved.`);
    else {
      log(`\nSaved check ${result.id} from ${result.createdAt}`);
      for (const t of result.trace ?? []) printStage(t);
      if (!result.trace) log("This saved check has no stage trace (made before tracing). Run without --saved.");
    }
  } else {
    log("\nLIVE PROGRESS");
    try {
      result = await runCheck({
        input,
        mode: live ? "live" : "mock",
        fresh: true,
        stopBeforeEmber: !live,
        ...(hint ? { hint } : {}),
        trace,
        onEvent: (e) => {
          if (e.type === "stage") log(`  … ${e.detail}`);
          if (e.type === "contradiction") log(`  + found: ${e.contradiction.question ?? "(no short question)"}`);
        },
      });
    } catch (e) {
      failure = e;
    }
    log("\nSTAGES");
    for (const t of trace) printStage(t);
    if (failure) log(`\n✗ CHECK FAILED: ${failure instanceof Error ? (failure.stack ?? failure.message) : String(failure)}`);
  }

  // 2. What the screen shows, and 3. every card checked against today's Wikipedia.
  const problems: string[] = [];
  if (result && !free) {
    const { shown, hidden } = screenOf(result);
    log(`\nWHAT THE SCREEN SHOWS  (${result.article.title})`);
    if (result.hint) {
      log(
        `  hunch "${result.hint.text}": ${result.hint.pairs} pair(s) read, ${result.hint.cards} card(s)` +
          (result.hint.cards > 0 ? " → hunch was right" : result.hint.pairs > 0 ? " → Wikipedia agrees with itself" : " → not found")
      );
    }
    if (shown.length === 0) log('  "holds up": no cards');
    for (const [i, c] of shown.entries()) {
      log(`  ${i + 1}. ${c.question}  ${c.answerA} ≠ ${c.answerB}   [${c.titleA} vs ${c.titleB}, confidence ${c.confidence ?? "?"}]`);
    }
    if (hidden.length > 0) {
      log(`\nCONFIRMED BUT NOT SHOWN (${hidden.length})`);
      for (const c of hidden) log(`  - ${c.titleB}: ${(c.cardProblems ?? ["failed card rules"]).join("; ")}`);
    }

    log("\nCARD CHECKS AGAINST TODAY'S WIKIPEDIA");
    const pages = new Map<string, PageNow>();
    const pageNow = async (lang: string, title: string): Promise<PageNow> => {
      const k = `${lang}:${title}`;
      if (!pages.has(k)) {
        try {
          const a = await fetchSourceArticle({ lang, title });
          pages.set(k, { title: a.title, extract: a.extract, revid: a.revid, sections: a.sections });
        } catch (e) {
          log(`  ✗ could not load "${title}": ${e instanceof Error ? e.message : String(e)}`);
          pages.set(k, null);
        }
      }
      return pages.get(k) ?? null;
    };
    for (const [i, c] of shown.entries()) {
      log(`\n  Card ${i + 1}: ${c.question}`);
      const lines = auditCard(
        c,
        await pageNow(c.langA ?? result.article.lang, c.titleA),
        await pageNow(c.langB ?? result.article.lang, c.titleB),
        result.article.revid
      );
      for (const l of lines) {
        log(`    ${l.ok ? "✓" : "✗"} ${l.check}`);
        if (l.detail && !l.ok) log(`        ${l.detail}`);
        if (!l.ok) problems.push(`card ${i + 1}: ${l.check}`);
      }
      log(`    A: ${c.quoteA}`);
      log(`    B: ${c.quoteB}`);
    }
  }
  if (failure) problems.unshift("the check itself failed (see ✗ above)");
  for (const t of trace) if (!t.ok) problems.push(`stage ${t.stage} failed: ${t.error}`);

  log("\nSUMMARY");
  if (problems.length === 0) log("  No problems found.");
  for (const p of problems) log(`  ✗ ${p}`);

  const dir = join(dataDir(), "debug");
  await mkdir(dir, { recursive: true });
  const slug = input.replace(/^https?:\/\/[^/]+\/wiki\//, "").replace(/[^\w-]+/g, "_").slice(0, 60);
  const file = join(dir, `${slug}-${new Date().toISOString().replace(/[:.]/g, "-")}.txt`);
  await writeFile(file, out.join("\n") + "\n\nFULL RESULT JSON\n" + JSON.stringify(result, null, 2));
  console.log(`\nSaved: ${file}`);
  console.log("Copy everything above and paste it to debug.");
}

main().catch((e) => {
  console.error(e instanceof Error ? (e.stack ?? e.message) : e);
  process.exit(1);
});

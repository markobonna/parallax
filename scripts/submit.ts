/**
 * Send a list of articles to the LIVE site, one real check each, exactly as
 * if a person typed the link (and optional hunch) on the home page. Results
 * are saved by the site itself and show up on its home page and Explore.
 *
 *   pnpm run submit -- links.csv                 # plan only: count and max cost
 *   pnpm run submit -- links.csv --go            # run them on the live site
 *   --site https://parallax-six-sable.vercel.app # which site (this is the default)
 *
 * Set PARALLAX_SUBMIT_KEY in .env.local and in Vercel (same value) so the
 * site doesn't stop you at its 10-checks-per-hour visitor limit.
 *
 * links.csv: a header row with `url` and (optional) `hunch` columns. Other
 * columns are ignored. Checks run one at a time; each is capped at 5¢ of
 * Ember calls by the site.
 */
import { readFile, writeFile } from "node:fs/promises";

import { loadEnvFiles } from "./load-env";

loadEnvFiles();

const DEFAULT_SITE = "https://parallax-six-sable.vercel.app";
const MAX_PER_CHECK_USD = 0.05;

/** Minimal CSV: commas, quoted fields with "" escapes, one row per line. */
function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f.trim())) rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f.trim())) rows.push(row);
  const header = (rows.shift() ?? []).map((h) => h.trim().toLowerCase());
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? "").trim()])));
}

type Event = { type: string; [k: string]: unknown };

async function check(site: string, url: string, hunch: string): Promise<{ result?: Record<string, unknown>; error?: string; ms: number }> {
  const t0 = Date.now();
  const res = await fetch(`${site}/api/check`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(process.env.PARALLAX_SUBMIT_KEY ? { "x-parallax-submit-key": process.env.PARALLAX_SUBMIT_KEY } : {}),
    },
    body: JSON.stringify({ url, ...(hunch ? { hint: hunch } : {}) }),
    signal: AbortSignal.timeout(90_000),
  });
  if (!res.ok || !res.body) {
    const body = await res.text().catch(() => "");
    return { error: `HTTP ${res.status}: ${body.slice(0, 200)}`, ms: Date.now() - t0 };
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop() ?? "";
    for (const part of parts) {
      for (const line of part.split("\n")) {
        if (!line.startsWith("data: ")) continue;
        const e = JSON.parse(line.slice(6)) as Event;
        if (e.type === "done") return { result: e.result as Record<string, unknown>, ms: Date.now() - t0 };
        if (e.type === "error") return { error: String(e.message), ms: Date.now() - t0 };
      }
    }
  }
  return { error: "The site closed the connection before the check finished.", ms: Date.now() - t0 };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((a) => a !== "--");
  const go = args.includes("--go");
  const siteAt = args.indexOf("--site");
  const site = (siteAt >= 0 ? args[siteAt + 1] : DEFAULT_SITE).replace(/\/+$/, "");
  const file = args.find((a, i) => !a.startsWith("--") && !(siteAt >= 0 && i === siteAt + 1));
  if (!file) {
    console.error("Usage: pnpm run submit -- links.csv [--go] [--site https://…]");
    process.exit(1);
  }
  const rows = parseCsv(await readFile(file, "utf8")).filter((r) => /wikipedia\.org\/wiki\//.test(r.url ?? ""));
  console.log(`${rows.length} Wikipedia links in ${file} → ${site}`);
  console.log(`Max cost: ${rows.length} × ${MAX_PER_CHECK_USD * 100}¢ = $${(rows.length * MAX_PER_CHECK_USD).toFixed(2)} (a typical check is about 1.2¢)`);
  if (!process.env.PARALLAX_SUBMIT_KEY) console.log("No PARALLAX_SUBMIT_KEY: the site will stop you after 10 checks an hour.");
  if (!go) {
    for (const r of rows.slice(0, 5)) console.log(`  ${r.url}${r.hunch ? `   hunch: ${r.hunch}` : ""}`);
    if (rows.length > 5) console.log(`  … and ${rows.length - 5} more`);
    console.log("Plan only. Add --go to run them on the live site.");
    return;
  }

  const lines: string[] = ["url,hunch,cards,questions,card_links,seconds,error"];
  let cards = 0;
  for (const [i, r] of rows.entries()) {
    const out = await check(site, r.url, r.hunch ?? "");
    const result = out.result as
      | { id: string; contradictions: { id: string; shareable?: boolean; question?: string; answerA?: string; answerB?: string }[] }
      | undefined;
    const found = (result?.contradictions ?? []).filter((c) => c.shareable);
    cards += found.length;
    const label = out.error ? `✗ ${out.error}` : found.length === 0 ? "holds up" : `${found.length} card(s)`;
    console.log(`[${i + 1}/${rows.length}] ${r.url}  ${label}  (${(out.ms / 1000).toFixed(0)}s)`);
    for (const c of found) console.log(`     ${c.question}  ${c.answerA} ≠ ${c.answerB}   ${site}/c/${result!.id}/${c.id}`);
    const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
    lines.push(
      [
        q(r.url),
        q(r.hunch ?? ""),
        found.length,
        q(found.map((c) => `${c.question} ${c.answerA} ≠ ${c.answerB}`).join(" | ")),
        q(found.map((c) => `${site}/c/${result!.id}/${c.id}`).join(" ")),
        (out.ms / 1000).toFixed(0),
        q(out.error ?? ""),
      ].join(",")
    );
  }
  const report = file.replace(/\.csv$/i, "") + "-results.csv";
  await writeFile(report, lines.join("\n") + "\n");
  console.log(`\nDone: ${cards} card(s) from ${rows.length} articles. Results: ${report}`);
  console.log(`They're live now on ${site} and ${site}/explore`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

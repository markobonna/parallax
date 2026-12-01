#!/usr/bin/env node
/**
 * Build data/benchmark/parallax-dev-100.json from Stanford's real WikiCollide dev split.
 *
 *   node scripts/build-benchmark.mjs                 # downloads dev.json from GitHub
 *   node scripts/build-benchmark.mjs path/to/dev.json  # or use a local copy
 *
 * Sample: 50 inconsistent facts stratified across inconsistency types + 50 consistent,
 * seeded (23233) so the slice is reproducible. Passages are the CLAIRE agent's stored
 * retrieval hits from *other* articles, trimmed to 1,500 characters, at most 6 per fact.
 * Nothing is written unless the sample is complete.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";

const OUT = "data/benchmark/parallax-dev-100.json";
const OUT_ALL = "data/benchmark/wikicollide-all.json";
const URLS = [
  "https://raw.githubusercontent.com/stanford-oval/inconsistency-detection/main/wikicollide_dataset/dev.json",
  "https://raw.githubusercontent.com/stanford-oval/inconsistency-detection/master/wikicollide_dataset/dev.json",
];
const SEED = 23233;
const PER_LABEL = 50;
const MAX_PASSAGES = 6;
const MAX_CHARS = 1500;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function loadRaw() {
  const local = process.argv[2];
  if (local) return readFile(local, "utf8");
  for (const url of URLS) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        console.log(`Downloaded ${url}`);
        return await res.text();
      }
    } catch {
      /* try the next branch */
    }
  }
  throw new Error(
    "Could not download WikiCollide. Clone https://github.com/stanford-oval/inconsistency-detection and run: node scripts/build-benchmark.mjs path/to/wikicollide_dataset/dev.json"
  );
}

function parseRecords(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
  }
  if (!Array.isArray(data)) {
    data = ["data", "examples", "records", "items"].map((k) => data[k]).find(Array.isArray) ?? Object.values(data);
  }
  return data.filter((r) => r && typeof r === "object" && "claim" in r && "label" in r);
}

function collectHits(node, out) {
  if (Array.isArray(node)) node.forEach((n) => collectHits(n, out));
  else if (node && typeof node === "object") {
    if (typeof node.content === "string" && ("document_title" in node || "section_title" in node)) out.push(node);
    else Object.values(node).forEach((n) => collectHits(n, out));
  }
}

const wikiUrl = (title) => `https://en.wikipedia.org/wiki/${encodeURIComponent(String(title).replace(/ /g, "_"))}`;

const TYPE_MAP = {
  NumericalDiscrepancy_OffByOne: "Numerical",
  NumericalDiscrepancy_Clear: "Numerical",
  TemporalDiscrepancy: "Temporal",
  NamedEntityDiscrepancy: "NamedEntity",
  SpatialDiscrepancy: "Spatial",
  CategoricalDiscrepancy: "Categorical",
  DefinitionDiscrepancy: "Definition",
  DualityDiscrepancy_Explicit: "Other",
  DualityDiscrepancy_Implicit: "Other",
};

function mapType(raw) {
  return TYPE_MAP[String(raw)] ?? "Other";
}

function toItem(record, index) {
  const c = typeof record.claim === "string" ? { claim_text: record.claim } : record.claim;
  const claimText = String(c.claim_text ?? c.text ?? "").trim();
  const ctx = c.claim_context_block ?? {};
  const title = ctx.document_title ?? c.document_title ?? c.title ?? record.document_title ?? "";
  const section = ctx.section_title ?? c.section_title ?? c.section ?? record.section_title ?? "";
  const sourceUrl = ctx.url ?? c.url ?? (title ? wikiUrl(title) : "");
  const label = String(record.label).trim().toLowerCase() === "inconsistent" ? "inconsistent" : "consistent";
  const hits = [];
  for (const step of record.agent_trace ?? []) {
    if (step?.action_name !== "search_wikipedia_outside_claim_article") continue;
    collectHits(step?.action_output, hits);
  }
  const seen = new Set();
  const passages = [];
  for (const h of hits) {
    const pTitle = h.document_title ?? "";
    if (title && pTitle === title) continue; // other articles only
    const key = `${pTitle}|${h.section_title ?? ""}|${String(h.content).slice(0, 80)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    passages.push({
      title: pTitle,
      section: h.section_title ?? "",
      url: h.url ?? wikiUrl(pTitle),
      content: String(h.content).slice(0, MAX_CHARS),
    });
    if (passages.length >= MAX_PASSAGES) break;
  }
  return {
    claim_id: `dev-${String(index + 1).padStart(3, "0")}`,
    wikicollide_claim_id: c.claim_id ?? null,
    claim_text: claimText,
    label,
    inconsistency_type: label === "inconsistent" ? mapType(record.inconsistency_type) : "none",
    label_reasoning: String(record.label_reasoning ?? ""),
    source: { title, section, url: sourceUrl },
    passages,
  };
}

const records = parseRecords(await loadRaw());
const usable = records.map((r, i) => toItem(r, i)).filter((it) => it.claim_text && it.source.title && it.passages.length > 0);
const rand = rng(SEED);

const byType = new Map();
for (const it of shuffle(usable.filter((i) => i.label === "inconsistent"), rand)) {
  if (!byType.has(it.inconsistency_type)) byType.set(it.inconsistency_type, []);
  byType.get(it.inconsistency_type).push(it);
}
const inconsistent = [];
while (inconsistent.length < PER_LABEL && [...byType.values()].some((l) => l.length)) {
  for (const list of byType.values()) {
    if (list.length && inconsistent.length < PER_LABEL) inconsistent.push(list.shift());
  }
}
const consistent = shuffle(usable.filter((i) => i.label === "consistent"), rand).slice(0, PER_LABEL);

console.log(`WikiCollide records: ${records.length} · usable with passages: ${usable.length}`);
if (inconsistent.length < PER_LABEL || consistent.length < PER_LABEL) {
  console.error(`Not enough usable items (${inconsistent.length} inconsistent, ${consistent.length} consistent). Nothing written.`);
  process.exit(1);
}

const items = shuffle([...inconsistent, ...consistent], rand).map((it, i) => ({
  ...it,
  claim_id: `dev-${String(i + 1).padStart(3, "0")}`,
}));
const out = {
  meta: {
    sample_size: items.length,
    split: "dev",
    license: "CC BY 4.0",
    paper: "https://arxiv.org/abs/2509.23233",
    source: "https://github.com/stanford-oval/inconsistency-detection",
    built_by: "scripts/build-benchmark.mjs",
    built_at: new Date().toISOString(),
    sampling: `${PER_LABEL} inconsistent facts stratified across inconsistency types and ${PER_LABEL} consistent facts, RNG seed ${SEED}. Passages are the assisting agent's Wikipedia retrieval hits from other articles, trimmed to ${MAX_CHARS} characters, at most ${MAX_PASSAGES} per fact.`,
  },
  items,
};
await mkdir("data/benchmark", { recursive: true });
await writeFile(OUT, JSON.stringify(out, null, 2) + "\n");
console.log(`Wrote ${OUT}: ${items.length} real WikiCollide items. Spot-check a few claims, then run: pnpm run eval`);
const allOut = {
  meta: {
    ...out.meta,
    sample_size: usable.length,
    note: "All usable WikiCollide dev items; powers the website Research tab.",
  },
  items: usable,
};
await writeFile(OUT_ALL, JSON.stringify(allOut, null, 2) + "\n");
console.log(`Wrote ${OUT_ALL}: ${usable.length} items for the website.`);

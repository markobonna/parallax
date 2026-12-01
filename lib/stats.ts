import type { Store } from "./store";
import type { CheckResult } from "./types";

export type AutoStats = {
  checks: number;
  claims: number;
  pairsChecked: number;
  contradictions: number;
  pairsDropped: number;
  spendUsd: number;
  avgConfidence: number;
};

const ZERO: AutoStats = {
  checks: 0,
  claims: 0,
  pairsChecked: 0,
  contradictions: 0,
  pairsDropped: 0,
  spendUsd: 0,
  avgConfidence: 0,
};

const MAX_RESULTS = 200;

/** Aggregate live check results into auto-eval stats. Mock runs excluded. */
export async function readAutoStats(store: Store): Promise<AutoStats> {
  if (!store.listFiles) return { ...ZERO };
  const keys = await store.listFiles("result_");
  const out = { ...ZERO };
  let confSum = 0;
  let confN = 0;
  for (const key of keys.slice(0, MAX_RESULTS)) {
    let raw: string | null;
    try {
      raw = await store.get(key);
    } catch {
      continue;
    }
    if (!raw) continue;
    let result: CheckResult;
    try {
      result = JSON.parse(raw) as CheckResult;
    } catch {
      continue;
    }
    if (!result || result.mode !== "live") continue;
    out.checks += 1;
    out.claims += result.claims?.length ?? 0;
    out.pairsChecked += result.pairsChecked ?? 0;
    out.contradictions += result.contradictions?.length ?? 0;
    out.pairsDropped += result.pairsDropped ?? 0;
    out.spendUsd += result.cost?.usd ?? 0;
    for (const card of result.contradictions ?? []) {
      confSum += card.confidence ?? 0;
      confN += 1;
    }
  }
  out.avgConfidence = confN === 0 ? 0 : confSum / confN;
  return out;
}

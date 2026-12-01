import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { publishedDir } from "./store";
import type { CheckResult, Contradiction } from "./types";

export type AccuracyMiss = {
  claimId: string;
  claimText: string;
  score: number;
  retrievalMiss: boolean;
  note: string;
};

export type AccuracyReport = {
  generatedAt: string;
  mode: string;
  model: string;
  threshold: number;
  precision: number;
  recall: number;
  f1: number;
  auroc: number;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  misses: AccuracyMiss[];
};

export type LeaderboardEntry = {
  title: string;
  url: string;
  lang: string;
  contradictionCount: number;
  top: Contradiction[];
  resultId?: string;
  error?: string;
};

export type Leaderboard = {
  generatedAt: string;
  day: string;
  articlesScanned: number;
  articlesRequested: number;
  contradictions: number;
  costUsd: number;
  simulated: boolean;
  stopped: string | null;
  estimateUsd: number;
  entries: LeaderboardEntry[];
};

async function readJson<T>(name: string): Promise<T | null> {
  try {
    const raw = await readFile(join(publishedDir(), name), "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Only a live Muse Ember eval is ever shown. */
export async function readAccuracy(): Promise<AccuracyReport | null> {
  const report = await readJson<AccuracyReport>("accuracy.json");
  return report && report.mode === "live" ? report : null;
}

/** Only a live scan is ever shown. */
export async function readLeaderboard(): Promise<Leaderboard | null> {
  const board = await readJson<Leaderboard>("leaderboard.json");
  return board && !board.simulated ? board : null;
}

export async function readShares(): Promise<Record<string, CheckResult>> {
  const all = (await readJson<Record<string, CheckResult>>("shares.json")) ?? {};
  return Object.fromEntries(Object.entries(all).filter(([, r]) => r?.mode === "live"));
}

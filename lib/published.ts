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

export function readAccuracy(): Promise<AccuracyReport | null> {
  return readJson<AccuracyReport>("accuracy.json");
}

export function readLeaderboard(): Promise<Leaderboard | null> {
  return readJson<Leaderboard>("leaderboard.json");
}

export async function readShares(): Promise<Record<string, CheckResult>> {
  return (await readJson<Record<string, CheckResult>>("shares.json")) ?? {};
}

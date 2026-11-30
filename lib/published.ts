import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { publishedDir } from "./store";

export type AccuracyReport = {
  updatedAt: string;
  dataset: string;
  pairs: number;
  precision: number;
  recall: number;
  notes: string[];
};

export type LeaderboardEntry = {
  title: string;
  url: string;
  lang: string;
  contradictions: number;
  checkedAt: string;
};

export type Leaderboard = {
  updatedAt: string;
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

import type { AtomicClaim } from "./model";

export type CheckMode = "mock" | "live";

export type StoppedReason = "budget" | "cancelled" | null;

export type CostTotals = {
  usd: number;
  simulated: boolean;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  reasoningTokens: number;
  calls: number;
};

export type Contradiction = {
  id: string;
  claim: string;
  claimQuote: string;
  claimSection: string;
  quoteA: string;
  quoteB: string;
  quoteBTranslation?: string;
  titleA: string;
  titleB: string;
  sectionUrlA: string;
  sectionUrlB: string;
  revisionUrlA: string;
  revisionUrlB: string;
  revidA: number;
  revidB: number;
  langA?: string;
  langB?: string;
  explanation: string;
  question?: string;
  answerA?: string;
  answerB?: string;
  confidence?: number;
  inconsistencyType: string;
  source: "mock" | "ember" | "wikicollide";
};

export type CheckResult = {
  id: string;
  createdAt: string;
  mode: CheckMode;
  model: string;
  cached: boolean;
  article: {
    lang: string;
    title: string;
    url: string;
    pageid: number;
    revid: number;
    timestamp: string;
  };
  linkedConsidered: number;
  linkedFetched: number;
  claims: AtomicClaim[];
  pairsChecked: number;
  pairsDropped: number;
  contradictions: Contradiction[];
  cost: CostTotals;
  notes: string[];
  truncated: boolean;
  stoppedReason: StoppedReason;
  scope?: "links" | "editions";
  languages?: string[];
  seeded?: boolean;
};

export type ProgressEvent =
  | { type: "stage"; stage: string; detail: string }
  | { type: "article"; title: string; url: string; revid: number; linked: number }
  | { type: "fetched"; done: number; total: number }
  | { type: "claims"; count: number }
  | { type: "checks"; done: number; total: number; inflight: number }
  | { type: "cost"; cost: CostTotals }
  | { type: "contradiction"; contradiction: Contradiction }
  | { type: "dropped"; count: number }
  | { type: "cached" }
  | { type: "done"; result: CheckResult }
  | { type: "error"; message: string };

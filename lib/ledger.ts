import { createHash } from "node:crypto";

import { formatUsd } from "./cost";
import { BudgetError, RateLimitError } from "./errors";
import type { Store } from "./store";

export { BudgetError };

export type LedgerEntryKind = "charge" | "simulate" | "release" | "refuse";

export type LedgerEntry = {
  at: number;
  kind: LedgerEntryKind;
  usd: number;
  id?: string;
  runId?: string;
  note?: string;
};

export type Reservation = {
  id: string;
  usd: number;
  runId: string;
  at: number;
};

export type LedgerState = {
  version: 1;
  spentUsd: number;
  simulatedUsd: number;
  reservations: Reservation[];
  entries: LedgerEntry[];
  runsByIp: Record<string, number[]>;
  inflightByIp: Record<string, number>;
};

export function hashIp(ip: string): string {
  const salt = process.env.PARALLAX_IP_SALT ?? "parallax-v1";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 24);
}

const EPS = 1e-9;
const HOUR_MS = 3_600_000;

export type LedgerOptions = {
  store: Store;
  /** Optional total spend cap. The site has none: Meta's API handles billing. */
  capUsd?: number;
  runsPerHour?: number;
  key?: string;
};

function emptyState(): LedgerState {
  return {
    version: 1,
    spentUsd: 0,
    simulatedUsd: 0,
    reservations: [],
    entries: [],
    runsByIp: {},
    inflightByIp: {},
  };
}

export class Ledger {
  private store: Store;
  private capUsd: number;
  private runsPerHour: number;
  private key: string;

  constructor(opts: LedgerOptions) {
    this.store = opts.store;
    this.capUsd = opts.capUsd ?? Number.POSITIVE_INFINITY;
    this.runsPerHour = opts.runsPerHour ?? 10;
    this.key = opts.key ?? "ledger";
  }

  async read(): Promise<LedgerState> {
    const raw = await this.store.get(this.key);
    if (raw === null) return emptyState();
    return JSON.parse(raw) as LedgerState;
  }

  private heldUsd(state: LedgerState): number {
    return state.reservations.reduce((sum, r) => sum + r.usd, 0);
  }

  private refuse(state: LedgerState, usd: number, note: string, runId = ""): void {
    state.entries.push({ at: Date.now(), kind: "refuse", usd, runId, note });
  }

  async assertRoom(usd: number): Promise<void> {
    let failed: string | null = null;
    await this.store.update<LedgerState>(this.key, (current) => {
      failed = null;
      const state = current ?? emptyState();
      if (state.spentUsd + this.heldUsd(state) + usd > this.capUsd + EPS) {
        failed =
          `Need ${formatUsd(usd)} but only ` +
          `${formatUsd(this.capUsd - state.spentUsd - this.heldUsd(state))} ` +
          `remains of the ${formatUsd(this.capUsd)} cap.`;
        this.refuse(state, usd, failed);
      }
      return state;
    });
    if (failed) throw new BudgetError(failed);
  }

  async reserve(id: string, usd: number, runId = ""): Promise<void> {
    let failed: string | null = null;
    await this.store.update<LedgerState>(this.key, (current) => {
      failed = null;
      const state = current ?? emptyState();
      const committed = state.spentUsd + this.heldUsd(state);
      if (committed + usd > this.capUsd + EPS) {
        failed =
          `Cannot reserve ${formatUsd(usd)}: ` +
          `${formatUsd(committed)} already committed of the ` +
          `${formatUsd(this.capUsd)} cap.`;
        this.refuse(state, usd, failed, runId);
        return state;
      }
      state.reservations.push({ id, usd, runId, at: Date.now() });
      return state;
    });
    if (failed) throw new BudgetError(failed);
  }

  async release(id: string): Promise<void> {
    await this.store.update<LedgerState>(this.key, (current) => {
      const state = current ?? emptyState();
      const i = state.reservations.findIndex((r) => r.id === id);
      if (i === -1) return state;
      const [held] = state.reservations.splice(i, 1);
      state.entries.push({
        at: Date.now(),
        kind: "release",
        usd: held.usd,
        id,
        runId: held.runId,
      });
      return state;
    });
  }

  async commit(id: string, usd: number, runId = ""): Promise<void> {
    let failed: string | null = null;
    await this.store.update<LedgerState>(this.key, (current) => {
      failed = null;
      const state = current ?? emptyState();
      const i = state.reservations.findIndex((r) => r.id === id);
      const heldRunId = i === -1 ? runId : state.reservations[i].runId;
      if (i !== -1) state.reservations.splice(i, 1);
      if (state.spentUsd + usd > this.capUsd + EPS) {
        failed =
          `Cannot commit ${formatUsd(usd)}: ` +
          `would exceed the ${formatUsd(this.capUsd)} cap.`;
        this.refuse(state, usd, failed, heldRunId);
        return state;
      }
      state.spentUsd += usd;
      state.entries.push({
        at: Date.now(),
        kind: "charge",
        usd,
        id,
        runId: heldRunId,
      });
      return state;
    });
    if (failed) throw new BudgetError(failed);
  }

  async recordSimulated(usd: number, runId = ""): Promise<void> {
    await this.store.update<LedgerState>(this.key, (current) => {
      const state = current ?? emptyState();
      state.simulatedUsd += usd;
      state.entries.push({ at: Date.now(), kind: "simulate", usd, runId });
      return state;
    });
  }

  async beginRun(ipHash: string): Promise<void> {
    let failed: string | null = null;
    await this.store.update<LedgerState>(this.key, (current) => {
      failed = null;
      const state = current ?? emptyState();
      const now = Date.now();
      const recent = (state.runsByIp[ipHash] ?? []).filter(
        (at) => now - at < HOUR_MS
      );
      state.runsByIp[ipHash] = recent;
      if ((state.inflightByIp[ipHash] ?? 0) >= 1) {
        failed = "A run is already running for this client.";
        this.refuse(state, 0, failed);
        return state;
      }
      if (recent.length >= this.runsPerHour) {
        failed = `The hourly run limit (${this.runsPerHour}) was reached, try again later.`;
        this.refuse(state, 0, failed);
        return state;
      }
      recent.push(now);
      state.inflightByIp[ipHash] = (state.inflightByIp[ipHash] ?? 0) + 1;
      return state;
    });
    if (failed) throw new RateLimitError(failed);
  }

  async endRun(ipHash: string): Promise<void> {
    await this.store.update<LedgerState>(this.key, (current) => {
      const state = current ?? emptyState();
      state.inflightByIp[ipHash] = Math.max(
        0,
        (state.inflightByIp[ipHash] ?? 0) - 1
      );
      return state;
    });
  }
}

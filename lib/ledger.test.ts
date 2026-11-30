import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { BudgetError, Ledger } from "./ledger";
import { MemoryStore } from "./store";

describe("spend ledger", () => {
test("refuses a reservation that would cross the cap and releases unused holds", async () => {
  const ledger = new Ledger({ store: new MemoryStore(), capUsd: 0.05 });
  await ledger.reserve("a", 0.03);
  await assert.rejects(() => ledger.reserve("b", 0.03), BudgetError);
  await ledger.release("a");
  await ledger.reserve("b", 0.03);
  const state = await ledger.read();
  assert.equal(state.spentUsd, 0);
  assert.deepEqual(
    state.reservations.map((r) => r.id),
    ["b"]
  );
});

test("does not let simulated mock spend consume the live cap", async () => {
  const ledger = new Ledger({ store: new MemoryStore(), capUsd: 0.05 });
  await ledger.recordSimulated(1.5);
  const state = await ledger.read();
  assert.equal(state.spentUsd, 0);
  assert.equal(state.simulatedUsd, 1.5);
  await ledger.assertRoom(0.04);
});

test("stops a second overlapping run from the same network", async () => {
  const ledger = new Ledger({
    store: new MemoryStore(),
    capUsd: 0.05,
    runsPerHour: 2,
  });
  await ledger.beginRun("hash1");
  await assert.rejects(() => ledger.beginRun("hash1"), /already running/);
  await ledger.endRun("hash1");
  await ledger.beginRun("hash1");
  await ledger.endRun("hash1");
  await assert.rejects(() => ledger.beginRun("hash1"), /hour/);
});

test("fails closed when the floor itself does not fit", async () => {
  const ledger = new Ledger({ store: new MemoryStore(), capUsd: 0.01 });
  await ledger.commit("full", 0.01);
  await assert.rejects(() => ledger.reserve("extra", 0.00001), BudgetError);
  await assert.rejects(() => ledger.commit("extra", 0.00001), BudgetError);
  const state = await ledger.read();
  assert.equal(state.spentUsd, 0.01);
  assert.deepEqual(state.reservations, []);
  assert.ok(state.entries.some((e) => e.kind === "refuse"));
});
});

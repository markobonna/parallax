import { test } from "node:test";
import assert from "node:assert/strict";

import { BudgetError, Ledger } from "./ledger";
import { MemoryStore } from "./store";

test("reserves fail past the cap, releasing frees room", async () => {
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

test("simulated spend does not consume budget", async () => {
  const ledger = new Ledger({ store: new MemoryStore(), capUsd: 0.05 });
  await ledger.recordSimulated(1.5);
  const state = await ledger.read();
  assert.equal(state.spentUsd, 0);
  assert.equal(state.simulatedUsd, 1.5);
  await ledger.assertRoom(0.04);
});

test("one run per client at a time, hourly limit enforced", async () => {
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

test("committed spend consumes budget", async () => {
  const ledger = new Ledger({ store: new MemoryStore(), capUsd: 0.01 });
  await ledger.commit("zero", 0.01);
  const state = await ledger.read();
  assert.equal(state.spentUsd, 0.01);
  await assert.rejects(() => ledger.assertRoom(0.001), BudgetError);
});

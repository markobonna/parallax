import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { LiveSiteStore, mergeExplore } from "./live-site-store";
import { MemoryStore } from "./store";

const entry = (id: string, title: string, createdAt: string) => ({ id, title, createdAt, cards: 1 });

describe("live site store", () => {
  test("merges both Explore lists newest first, one per article", () => {
    const local = [entry("l1", "Hammer", "2026-12-02T10:00:00Z"), entry("l2", "Lusitania", "2026-12-01T09:00:00Z")];
    const live = [entry("w1", "Lusitania", "2026-12-02T11:00:00Z"), entry("w2", "Henry Ford", "2026-11-30T08:00:00Z")];
    assert.deepEqual(
      mergeExplore(local, live).map((e) => e.id),
      ["w1", "l1", "w2"]
    );
  });

  test("uses this computer's copy first, then the live site", async () => {
    const calls: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string) => {
      calls.push(String(url));
      return new Response('{"id":"web123"}', { status: 200 });
    }) as typeof fetch;
    try {
      const local = new MemoryStore();
      await local.set("result_local1", '{"id":"local1"}');
      const store = new LiveSiteStore(local);
      assert.equal(await store.get("result_local1"), '{"id":"local1"}');
      assert.equal(calls.length, 0);
      assert.equal(await store.get("result_web123"), '{"id":"web123"}');
      assert.equal(calls.length, 1);
      assert.equal(await local.get("result_web123"), '{"id":"web123"}', "a fetched check is saved on this computer");
      assert.equal(await store.get("ledger"), null, "private keys never leave this computer");
      assert.equal(calls.length, 1);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { estimateCost, usageCostUsd } from "./cost";
import { SAFETY_CEILING_TOKENS, callEmber } from "./ember";

function approx(actual: number, expected: number): void {
  assert.ok(
    Math.abs(actual - expected) < 1e-9,
    `expected ~${expected}, got ${actual}`
  );
}

describe("Ember pricing", () => {
  test("bills uncached input at $0.10 per million and output at $0.50", () => {
    approx(
      usageCostUsd({ inputTokens: 100_000, outputTokens: 100_000, cachedTokens: 0 }),
      0.06
    );
  });

  test("bills cached tokens as a subset of input, not an extra charge", () => {
    const cached = usageCostUsd({
      inputTokens: 100_000,
      outputTokens: 0,
      cachedTokens: 60_000,
    });
    approx(cached, 0.00424);
    assert.ok(
      cached <
        usageCostUsd({ inputTokens: 100_000, outputTokens: 0, cachedTokens: 0 })
    );
  });

  test("applies the 3× tier to the whole request once input exceeds 200K", () => {
    approx(
      usageCostUsd({ inputTokens: 250_000, outputTokens: 1000, cachedTokens: 250_000 }),
      0.0045
    );
    approx(
      usageCostUsd({ inputTokens: 200_000, outputTokens: 0, cachedTokens: 0 }),
      0.02
    );
  });

  test("reserves the worst case: no cache and the full output budget", () => {
    const est = estimateCost(50_000, 1600);
    assert.equal(est.cachedTokens, 0);
    assert.equal(est.outputTokens, 1600);
    approx(est.usd, 0.0058);
  });

  test("keeps the safety ceiling under the 200K tier", async () => {
    assert.ok(SAFETY_CEILING_TOKENS > 0 && SAFETY_CEILING_TOKENS < 200_000);
    await assert.rejects(
      () =>
        callEmber({
          input: "x".repeat((SAFETY_CEILING_TOKENS + 1) * 4),
          schemaName: "t",
          schema: { type: "object" },
          effort: "minimal",
          maxOutputTokens: 10,
          cacheKey: "k",
        }),
      /safety ceiling/
    );
    const saved = process.env.MODEL_API_KEY;
    delete process.env.MODEL_API_KEY;
    try {
      await assert.rejects(
        () =>
          callEmber({
            input: "hi",
            schemaName: "t",
            schema: { type: "object" },
            effort: "minimal",
            maxOutputTokens: 10,
            cacheKey: "k",
          }),
        /MODEL_API_KEY/
      );
    } finally {
      if (saved !== undefined) process.env.MODEL_API_KEY = saved;
    }
  });
});

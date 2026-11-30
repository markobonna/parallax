import { test } from "node:test";
import assert from "node:assert/strict";

import { formatUsd } from "./cost";

test("formatUsd floors non-positive and non-finite values", () => {
  assert.equal(formatUsd(0), "$0.00");
  assert.equal(formatUsd(-1.5), "$0.00");
  assert.equal(formatUsd(Number.NaN), "$0.00");
  assert.equal(formatUsd(Number.POSITIVE_INFINITY), "$0.00");
});

test("formatUsd scales decimals by magnitude", () => {
  assert.equal(formatUsd(0.001), "$0.0010");
  assert.equal(formatUsd(0.04), "$0.040");
  assert.equal(formatUsd(0.999), "$0.999");
  assert.equal(formatUsd(1), "$1.00");
  assert.equal(formatUsd(1.5), "$1.50");
  assert.equal(formatUsd(12.345), "$12.35");
});

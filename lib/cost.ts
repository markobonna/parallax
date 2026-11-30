export function formatUsd(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "$0.00";
  if (value < 0.01) return `$${value.toFixed(4)}`;
  if (value < 1) return `$${value.toFixed(3)}`;
  return `$${value.toFixed(2)}`;
}

/** Ember USD per 1M tokens at the base tier (prompts up to 200K tokens). */
export const EMBER_USD_PER_M = { input: 0.1, output: 0.5, cached: 0.004 };

/** Past this many input tokens the whole request bills at 3x. */
export const TIER_CUTOFF = 200_000;
const HIGH_TIER_MULTIPLIER = 3;

export function usageCostUsd(usage: {
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
}): number {
  const mult = usage.inputTokens > TIER_CUTOFF ? HIGH_TIER_MULTIPLIER : 1;
  const fresh = Math.max(0, usage.inputTokens - usage.cachedTokens);
  return (
    ((fresh * EMBER_USD_PER_M.input +
      usage.cachedTokens * EMBER_USD_PER_M.cached +
      usage.outputTokens * EMBER_USD_PER_M.output) *
      mult) /
    1_000_000
  );
}

export type CostEstimate = {
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  usd: number;
};

/** Planning estimate: full input at list price, full output, no cache. */
export function estimateCost(
  inputTokens: number,
  maxOutputTokens: number,
  cachedTokens = 0
): CostEstimate {
  return {
    inputTokens,
    outputTokens: maxOutputTokens,
    cachedTokens,
    usd: usageCostUsd({ inputTokens, outputTokens: maxOutputTokens, cachedTokens }),
  };
}

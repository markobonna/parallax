/**
 * Stage-by-stage record of one check: what each stage did, how long it took,
 * and what it found or threw. Saved with the result and printed by
 * `pnpm run check`, so a bad check can be traced to the stage that failed.
 */
export type StageTrace = {
  stage: string;
  ok: boolean;
  ms: number;
  /** One line a person can read. */
  summary: string;
  error?: string;
  details?: Record<string, unknown>;
};

export function startStage(trace: StageTrace[], stage: string) {
  const t0 = Date.now();
  return {
    done(summary: string, details?: Record<string, unknown>) {
      trace.push({ stage, ok: true, ms: Date.now() - t0, summary, ...(details ? { details } : {}) });
    },
    fail(e: unknown, details?: Record<string, unknown>) {
      trace.push({
        stage,
        ok: false,
        ms: Date.now() - t0,
        summary: "failed",
        error: e instanceof Error ? e.message : String(e),
        ...(details ? { details } : {}),
      });
    },
  };
}

/** Short form of a sentence for a trace line. */
export function clip(text: string, max = 180): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

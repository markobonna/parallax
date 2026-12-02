/**
 * One page that tests everything between this deployment and Muse Ember:
 *
 *   /api/diagnose                       setup + test calls (≈0.01¢)
 *   /api/diagnose?url=<wikipedia link>  … plus a real full check of that
 *                                       article, logging every Ember call (≤5¢)
 *
 * Open it on production and on localhost and compare. The `summary` lines at
 * the top say what passed and what didn't.
 */
import { createHash } from "node:crypto";

import { NextResponse, connection } from "next/server";

import { emberModelId, onEmberAttempt, requestBody, type EmberAttempt } from "@/lib/ember";
import { Ledger } from "@/lib/ledger";
import { resolveMode } from "@/lib/mock-ember";
import { budgetCapUsd, runCheck } from "@/lib/pipeline";
import { resolveStore } from "@/lib/services";
import type { StageTrace } from "@/lib/trace";

export const maxDuration = 60;

const base = () => process.env.MODEL_API_BASE ?? "https://api.meta.ai/v1";

type Call = { label: string; status: number | string; ms: number; requestId?: string; error?: string };

async function post(label: string, body: Record<string, unknown>): Promise<Call> {
  const t0 = Date.now();
  try {
    const res = await fetch(`${base()}/responses`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.MODEL_API_KEY ?? ""}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    let message = "";
    try {
      message = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? "";
    } catch {
      message = text;
    }
    return {
      label,
      status: res.status,
      ms: Date.now() - t0,
      requestId: res.headers.get("x-request-id") ?? "",
      ...(res.ok ? {} : { error: message.slice(0, 160) }),
    };
  } catch (e) {
    return { label, status: "network error", ms: Date.now() - t0, error: e instanceof Error ? e.message : String(e) };
  }
}

const SCHEMA = {
  type: "object",
  properties: { word: { type: "string" } },
  required: ["word"],
  additionalProperties: false,
};

/** A call built by the app's own request builder, so it matches real calls. */
function appBody(cacheKey: string | null): Record<string, unknown> {
  return requestBody(
    { input: "Return the word ok.", schemaName: "diag", schema: SCHEMA, effort: "low", maxOutputTokens: 64, cacheKey: cacheKey ?? "" },
    false,
    64,
    cacheKey !== null
  );
}

function tally(calls: { status: number | string }[]): string {
  const ok = calls.filter((c) => c.status === 200).length;
  const fails = calls.filter((c) => c.status !== 200).map((c) => c.status);
  return `${ok}/${calls.length} ok${fails.length ? ` (failed: ${fails.join(", ")})` : ""}`;
}

export async function GET(req: Request): Promise<Response> {
  await connection();
  const url = new URL(req.url).searchParams.get("url");
  const started = Date.now();
  const key = process.env.MODEL_API_KEY ?? "";
  const { store, persistence } = resolveStore();
  const ledger = new Ledger({ store, capUsd: budgetCapUsd() });
  const state = await ledger.read();

  // 1. Setup
  const setup = {
    mode: resolveMode(),
    model: emberModelId(),
    keyId: key ? createHash("sha256").update(key).digest("hex").slice(0, 8) : "missing",
    keyLength: key.length,
    keyHasSpaceOrQuote: /[\s"']/.test(key),
    apiBase: base(),
    region: process.env.VERCEL_REGION ?? "local",
    node: process.version,
    persistence,
    budgetLeftUsd: Number((budgetCapUsd() - state.spentUsd).toFixed(4)),
    wikipediaToken: !!process.env.WIKIPEDIA_ACCESS_TOKEN,
  };

  // 2. Models this key can use
  let models: Record<string, unknown>;
  try {
    const res = await fetch(`${base()}/models`, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => ({}))) as { data?: { id?: string }[] };
    const ids = (json.data ?? []).map((m) => m.id ?? "");
    models = { status: res.status, hasEmber: ids.includes(emberModelId()), ids };
  } catch (e) {
    models = { error: e instanceof Error ? e.message : String(e) };
  }

  // 3. Test calls, all at once (the app runs 12 at a time too)
  const stamp = Date.now().toString(36);
  const [plain, withKey, withoutKey] = await Promise.all([
    Promise.all(
      Array.from({ length: 4 }, (_, i) =>
        post(`plain ${i + 1}`, { model: emberModelId(), input: "Reply with the word ok.", max_output_tokens: 64, store: false })
      )
    ),
    Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        post(`key ${Math.floor(i / 2) + 1}, call ${(i % 2) + 1}`, appBody(`diag_${stamp}_${Math.floor(i / 2)}`))
      )
    ),
    Promise.all(Array.from({ length: 4 }, (_, i) => post(`no key ${i + 1}`, appBody(null)))),
  ]);

  // 4. A real full check, logging every Ember HTTP attempt
  let realCheck: Record<string, unknown> | null = null;
  const attempts: EmberAttempt[] = [];
  if (url) {
    const trace: StageTrace[] = [];
    const t0 = Date.now();
    onEmberAttempt((a) => attempts.push(a));
    try {
      const result = await runCheck({ input: url, fresh: true, store, trace, signal: req.signal });
      realCheck = {
        ok: true,
        seconds: Math.round((Date.now() - t0) / 100) / 10,
        title: result.article.title,
        facts: result.claims.length,
        cards: result.contradictions.filter((c) => c.shareable).length,
        costCents: Math.round(result.cost.usd * 10000) / 100,
      };
    } catch (e) {
      realCheck = { ok: false, seconds: Math.round((Date.now() - t0) / 100) / 10, error: e instanceof Error ? e.message : String(e) };
    } finally {
      onEmberAttempt(null);
    }
    const bySchema: Record<string, string> = {};
    for (const name of [...new Set(attempts.map((a) => a.schema))]) {
      bySchema[name] = tally(attempts.filter((a) => a.schema === name));
    }
    const m404 = attempts.filter((a) => a.status === 404);
    realCheck = {
      ...realCheck,
      emberAttempts: tally(attempts),
      bySchema,
      model404: {
        withCacheKey: m404.filter((a) => a.cacheKey).length,
        withoutCacheKey: m404.filter((a) => !a.cacheKey).length,
      },
      stages: trace.map((t) => `${t.ok ? "✓" : "✗"} ${t.stage} (${t.ms}ms): ${t.error ?? t.summary}`),
      failedAttempts: attempts.filter((a) => a.status !== 200).slice(0, 40),
    };
  }

  const summary = [
    `Setup: key ${setup.keyId} (${setup.keyLength} chars${setup.keyHasSpaceOrQuote ? ", HAS A SPACE OR QUOTE" : ""}), ${setup.apiBase}, region ${setup.region}`,
    `Models list: ${"hasEmber" in models ? (models.hasEmber ? "Ember listed" : "EMBER NOT LISTED") : `error ${String(models.error)}`}`,
    `Plain calls: ${tally(plain)}`,
    `App-shaped calls with cache key (6 keys × 2): ${tally(withKey)}`,
    `App-shaped calls without cache key: ${tally(withoutKey)}`,
    realCheck
      ? `Real check: ${realCheck.ok ? `worked, ${String(realCheck.cards)} card(s), ${String(realCheck.seconds)}s` : `FAILED: ${String(realCheck.error)}`}; Ember attempts ${String(realCheck.emberAttempts)}`
      : "Real check: skipped (add ?url=<wikipedia link> to run one)",
    `Total time: ${((Date.now() - started) / 1000).toFixed(1)}s`,
  ];

  return NextResponse.json(
    { summary, setup, models, calls: { plain, withKey, withoutKey }, realCheck },
    { headers: { "Cache-Control": "no-store" } }
  );
}

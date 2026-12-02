import { createHash } from "node:crypto";

import { NextResponse, connection } from "next/server";

import { emberModelId } from "@/lib/ember";
import { Ledger } from "@/lib/ledger";
import { resolveMode } from "@/lib/mock-ember";
import { budgetCapUsd, runCapUsd } from "@/lib/pipeline";
import { resolveStore } from "@/lib/services";

/** First 8 hex chars of the key's SHA-256: compare keys without showing them. */
function keyId(): string {
  const key = process.env.MODEL_API_KEY ?? "";
  return key ? createHash("sha256").update(key).digest("hex").slice(0, 8) : "missing";
}

/** /api/status?ember=1 asks Ember which models this deployment's key can use (free). */
async function emberCheck(): Promise<Record<string, unknown>> {
  const base = "https://api.meta.ai/v1";
  try {
    const res = await fetch(`${base}/models`, {
      headers: { Authorization: `Bearer ${process.env.MODEL_API_KEY ?? ""}` },
      signal: AbortSignal.timeout(10_000),
    });
    const text = await res.text();
    let ids: string[] = [];
    try {
      const json = JSON.parse(text) as { data?: { id?: string }[] };
      ids = (json.data ?? []).map((m) => m.id ?? "").filter(Boolean);
    } catch {
      // not JSON: show the start of the reply instead
    }
    return {
      status: res.status,
      hasModel: ids.includes(emberModelId()),
      models: ids.length ? ids : text.slice(0, 300),
    };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * /api/status?ember=2 makes 5 tiny real Ember calls in a row (≈$0.0001 total)
 * and reports each one, to see whether model-404s hit every call or some.
 */
async function emberCalls(): Promise<Record<string, unknown>[]> {
  const base = "https://api.meta.ai/v1";
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < 5; i++) {
    const t0 = Date.now();
    try {
      const res = await fetch(`${base}/responses`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.MODEL_API_KEY ?? ""}`,
        },
        body: JSON.stringify({
          model: emberModelId(),
          input: "Reply with the word ok.",
          reasoning: { effort: "low" },
          max_output_tokens: 64,
          store: false,
        }),
        signal: AbortSignal.timeout(20_000),
      });
      const text = await res.text();
      const ids: Record<string, string> = {};
      res.headers.forEach((v, k) => {
        if (/request-id|trace|region|x-fb|x-meta/i.test(k)) ids[k] = v;
      });
      out.push({
        status: res.status,
        ms: Date.now() - t0,
        ...(res.ok ? {} : { body: text.slice(0, 200) }),
        headers: ids,
      });
    } catch (e) {
      out.push({ error: e instanceof Error ? e.message : String(e), ms: Date.now() - t0 });
    }
  }
  return out;
}

/**
 * /api/status?ember=3 sends 12 tiny calls shaped like the app's real ones
 * (JSON schema + prompt_cache_key): 6 cache keys, each twice. If some keys
 * fail both times and others pass, the cache key is what routes to the 404.
 */
async function emberCacheKeys(): Promise<Record<string, unknown>[]> {
  const base = process.env.MODEL_API_BASE ?? "https://api.meta.ai/v1";
  const out: Record<string, unknown>[] = [];
  for (let k = 0; k < 6; k++) {
    const key = `diag_${Date.now().toString(36)}_${k}`;
    const statuses: (number | string)[] = [];
    for (let i = 0; i < 2; i++) {
      try {
        const res = await fetch(`${base}/responses`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${process.env.MODEL_API_KEY ?? ""}`,
          },
          body: JSON.stringify({
            model: emberModelId(),
            input: "Return the word ok.",
            reasoning: { effort: "low" },
            max_output_tokens: 64,
            store: false,
            prompt_cache_retention: "in_memory",
            prompt_cache_key: key,
            text: {
              format: {
                type: "json_schema",
                name: "diag",
                strict: true,
                schema: {
                  type: "object",
                  properties: { word: { type: "string" } },
                  required: ["word"],
                  additionalProperties: false,
                },
              },
            },
          }),
          signal: AbortSignal.timeout(20_000),
        });
        await res.text();
        statuses.push(res.status);
      } catch (e) {
        statuses.push(e instanceof Error ? e.message : String(e));
      }
    }
    out.push({ key, statuses });
  }
  return out;
}

export async function GET(req: Request): Promise<Response> {
  await connection();
  const mode = resolveMode();
  const { store, persistence } = resolveStore();
  const totalCapUsd = budgetCapUsd();
  const ledger = new Ledger({ store, capUsd: totalCapUsd });
  const state = await ledger.read();
  const reservedUsd = state.reservations.reduce((sum, r) => sum + r.usd, 0);
  return NextResponse.json({
    mode,
    model: mode === "live" ? emberModelId() : "mock",
    persistence,
    spentUsd: state.spentUsd,
    simulatedUsd: state.simulatedUsd,
    reservedUsd,
    totalCapUsd,
    remainingUsd: Math.max(0, totalCapUsd - state.spentUsd - reservedUsd),
    runCapUsd: runCapUsd(),
    keyId: keyId(),
    apiBase: "https://api.meta.ai/v1",
    region: process.env.VERCEL_REGION ?? "local",
    ...(["1", "2"].includes(new URL(req.url).searchParams.get("ember") ?? "")
      ? { ember: await emberCheck() }
      : {}),
    ...(new URL(req.url).searchParams.get("ember") === "2"
      ? { calls: await emberCalls() }
      : {}),
    ...(new URL(req.url).searchParams.get("ember") === "3"
      ? { cacheKeyCalls: await emberCacheKeys() }
      : {}),
  });
}

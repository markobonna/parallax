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
  const base = process.env.MODEL_API_BASE ?? "https://api.meta.ai/v1";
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
    apiBase: process.env.MODEL_API_BASE ?? "https://api.meta.ai/v1 (default)",
    region: process.env.VERCEL_REGION ?? "local",
    ...(new URL(req.url).searchParams.get("ember") === "1"
      ? { ember: await emberCheck() }
      : {}),
  });
}

import { NextResponse, connection } from "next/server";

import { emberModelId } from "@/lib/ember";
import { Ledger } from "@/lib/ledger";
import { resolveMode } from "@/lib/mock-ember";
import { budgetCapUsd, runCapUsd } from "@/lib/pipeline";
import { resolveStore } from "@/lib/services";

export async function GET(): Promise<Response> {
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
  });
}

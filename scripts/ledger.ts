import { Ledger } from "../lib/ledger";
import { budgetCapUsd } from "../lib/pipeline";
import { resolveStore } from "../lib/services";
import { loadEnvFiles } from "./load-env";

async function main(): Promise<void> {
  loadEnvFiles();
  const { store, persistence } = resolveStore();
  const totalCapUsd = budgetCapUsd();
  const ledger = new Ledger({ store, capUsd: totalCapUsd });
  const state = await ledger.read();
  const reservedUsd = state.reservations.reduce((sum, r) => sum + r.usd, 0);
  console.log(
    JSON.stringify({
      spentUsd: state.spentUsd,
      simulatedUsd: state.simulatedUsd,
      remainingUsd: Math.max(0, totalCapUsd - state.spentUsd - reservedUsd),
      persistence,
    })
  );
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

import { Ledger } from "../lib/ledger";
import { resolveStore } from "../lib/services";
import { loadEnvFiles } from "./load-env";

async function main(): Promise<void> {
  loadEnvFiles();
  const { store, persistence } = resolveStore();
  const ledger = new Ledger({ store });
  const state = await ledger.read();
  const reservedUsd = state.reservations.reduce((sum, r) => sum + r.usd, 0);
  console.log(
    JSON.stringify({
      spentUsd: state.spentUsd,
      simulatedUsd: state.simulatedUsd,
      reservedUsd,
      persistence,
    })
  );
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

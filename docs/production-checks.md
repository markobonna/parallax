# Production checks

How to verify wikicollide-live before calling anything done. Automated gates
first, then the manual checks that prove the running app.

## Gates

Run from the repo root. All four must pass.

| Command | Proves |
| ------- | ------ |
| `pnpm typecheck` (`tsc --noEmit`) | No type errors, including tests and routes |
| `pnpm lint` (`eslint`) | `core-web-vitals` + `typescript` clean |
| `pnpm test` (`tsx --test lib/*.test.ts`) | All unit suites green (see below) |
| `pnpm build` (`next build`) | Production build compiles, types check, routes validate |

## Test suites

| File | Covers |
| ---- | ------ |
| `lib/utils.test.ts` | `cn()` joins, conflict resolution, falsy drops |
| `lib/text.test.ts` | `parseWikiUrl` across editions/hosts/scripts, rejection copy; pair prompts share a model-text prefix without the variable marker; Arabic diacritic and fullwidth quote matching; whitespace/dash verbatim matching |
| `lib/ledger.test.ts` | Reserve past cap fails, release frees room; simulated spend never touches `spentUsd`; one run per client + hourly limit; commit consumes budget (`BudgetError`) |
| `lib/cost.test.ts` | `formatUsd` floors and magnitude-scaled decimals |

## Manual checks

- `pnpm dev`, open `http://127.0.0.1:4317`: 8px `#e23b14` stripe on the
  left edge, paper `#f3eadc` behind the type.
- Editions endpoint:
  `curl -s "http://127.0.0.1:4317/api/editions?url=https://fr.wikipedia.org/wiki/Londres"`
  returns `sourceLang: "fr"`, English among `selected: true`, French absent,
  at most 80 entries.
- Every AI call in the app goes to Muse Ember (`muse-ember-1.0`) via
  `MODEL_API_BASE` (default `https://api.meta.ai/v1`). No other models.
  Key comes from `MODEL_API_KEY` in `.env.local` (see `.env.example` for
  the optional `WIKICOLLIDE_*` overrides).

## Environment notes

- `tsx --test` and the Turbopack build spawn local IPC (unix socket / port).
  In a sandboxed shell those fail with `EPERM`/`Operation not permitted`;
  that is environmental, not a code failure. Fallbacks that prove the same
  content: `node --import tsx --test lib/*.test.ts` and
  `next build --webpack`. In a normal shell, run the spec commands as-is.

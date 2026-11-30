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
| `lib/cost.test.ts` | `Ember pricing`: base rates, cached-as-subset, 3x tier past 200K, worst-case reserves, safety ceiling under the tier |
| `lib/ledger.test.ts` | `spend ledger`: reserve/release, simulated isolation, overlapping runs, failing closed at a full cap |
| `lib/pipeline.test.ts` | `check pipeline`: verbatim year clash + free re-check, three mock-heuristic negatives, cross-language verbatim gating |
| `lib/text.test.ts` | `quotes and prompts`: verbatim/dash/curly/non-Latin normalization, year-clash detection, shared prefix, URL editions |

20 tests total. `pnpm test` must report 20 passing, 0 failing.

## Manual checks

- `pnpm dev`, open `http://127.0.0.1:4317`: 8px `#e23b14` stripe on the
  left edge, paper `#f3eadc` behind the type.
- Status endpoint:
  `curl -s http://127.0.0.1:4317/api/status` shows `"mode":"mock"` with no
  key set, `"spentUsd":0`, `"totalCapUsd":7`.
- Editions endpoint:
  `curl -s "http://127.0.0.1:4317/api/editions?url=https://fr.wikipedia.org/wiki/Londres"`
  returns `sourceLang: "fr"`, `title`, English among `selected: true`,
  French absent, at most 80 entries.
- Check endpoint rejects bad input as JSON, not SSE:
  `curl -s -X POST http://127.0.0.1:4317/api/check -H 'Content-Type: application/json' -d '{"url":"https://example.com/wiki/Nope"}'`
  returns 400 with an `error` field. A valid URL returns
  `text/event-stream` frames ending in `{ type: "done", result }`.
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

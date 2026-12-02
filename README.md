# Parallax Live

Paste a Wikipedia article. Get the top facts other Wikipedia pages
contradict, as short cards you can share.

Stanford's CLAIRE paper (EMNLP 2025) estimated at least 3.3% of English
Wikipedia facts are contradicted somewhere else on Wikipedia. Parallax
Live turns that research result into a product: paste any article URL, get
back concrete contradictions with verbatim quotes from both sides, each
clickable back to the live page.

Built for the Meta Muse Ember Hackathon — competing for both **Best Frontier
Build** and **Scale the Real World**.

## Constraint: Ember only

Every AI call in this app goes to Muse Ember (`muse-ember-1.0`) via the Meta
Model API. No other models, anywhere.

## Local

Requires Node 20+ and pnpm.

```sh
pnpm install
cp .env.example .env.local
pnpm run dev    # http://127.0.0.1:4317
pnpm test
pnpm run typecheck
```

Checks need `MODEL_API_KEY` — without it `/api/check` refuses with 503.
`PARALLAX_MODE=mock` keeps scripts and tests runnable without a key. Mock
output is never served or published: the scripts publish live runs only, the
pages read live data only, and mock mode never reports cross-language findings.

The accuracy benchmark is built from Stanford's real WikiCollide dev split:
`node scripts/build-benchmark.mjs`, then `pnpm run eval`.

`data/runtime/` appears on the first check (spend ledger, caches, results)
and is gitignored. `data/published/` holds committed eval results, the
Stanford benchmark cards, and shareable results.

## Vercel

```sh
npx vercel
```

A plan that stops functions at 10 seconds will not finish a live article
check — `/api/check` allows up to 60 seconds (`maxDuration = 60`).

On Vercel, `dataDir()` is `/tmp/parallax`, which is not shared across
instances and disappears. `persistenceKind()` is `ephemeral` unless
`BLOB_READ_WRITE_TOKEN` is set, and live checks are refused there:

`Live Ember checks are refused here because the spend ledger would not persist. Set BLOB_READ_WRITE_TOKEN to a private Vercel Blob store, or run locally.`

Set the Blob token before `MODEL_API_KEY` if the deployment should spend.
Published JSON under `data/published/` is part of the deployment and is what
the home page and card pages read; it is not the live ledger.

## Scripts

| Script          | Command                       |
| --------------- | ----------------------------- |
| `pnpm dev`      | `next dev --port 4317`        |
| `pnpm build`    | `next build`                  |
| `pnpm start`    | `next start --port 4317`      |
| `pnpm lint`     | `eslint`                      |
| `pnpm typecheck` | `tsc --noEmit`               |
| `pnpm test`     | `tsx --test lib/*.test.ts`    |
| `pnpm run eval` | `tsx scripts/eval.ts`         |
| `pnpm run debug -- "Henry Ford"` | `tsx scripts/debug.ts`: runs a check like the site, prints every stage, what the screen shows, and checks each card against Wikipedia (`--free`: no Ember; `--saved`: debug the saved check) |
| `pnpm run cards` | `tsx scripts/research-cards.ts` (plan only; `--live` to spend) |
| `pnpm run score` | `tsx scripts/score-cards.ts` (no spend) |
| `pnpm run clashes` | `tsx scripts/clash-stats.ts` (what our code finds alone, no spend) |
| `pnpm run ledger` | `tsx scripts/ledger.ts`     |

## Budget

Ember is $0.10/M input and $0.50/M output tokens up to 200K tokens per
prompt, 3x above that. Prompts are refused past a 150K-token safety ceiling
so checks stay in the base tier. The default budget cap is $7 with a $0.05
per-run cap; staying under the $10 credit is part of the challenge, so every
call's tokens and cost are logged for the submission trace.

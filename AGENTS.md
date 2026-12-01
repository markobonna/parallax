# AGENTS.md

Working rules for this repo (Next.js + pnpm + Tailwind v4).

- AI calls: Muse Ember (`muse-ember-1.0`) only, through `lib/ember.ts`. No
  other models, anywhere.
- Gates: `pnpm typecheck`, `pnpm lint`, and `pnpm test` (36 tests) must pass;
  `pnpm build` must complete.
- `cacheComponents` is on. `GET /api/status`, `GET /api/editions`, and the
  dynamic pages call `connection()` before reading the ledger or disk. Never
  export `runtime` from a route segment: Cache Components requires the
  default Node.js runtime and rejects the `runtime` segment config.
- Budget: never spend past caps. Default budget cap $7, per-run cap $0.25,
  150K-token safety ceiling per prompt. Live checks are refused on ephemeral
  persistence. Scripts spend only with an explicit `--live` flag, and `--live`
  without a key refuses.
- Secrets: `.env.local`, never committed. `data/runtime/` is gitignored;
  `data/published/` is committed.
- Share cards: `pnpm run cards -- --live` judges every Stanford-labeled contradiction with the live pair judge and card gate (`lib/card.ts`) and writes `data/published/research-cards.json`; `pnpm run score` reports the result by tune/holdout split without spending. Never tune prompts on holdout items.

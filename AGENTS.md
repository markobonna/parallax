# AGENTS.md

Working rules for this repo (Next.js + pnpm + Tailwind v4).

- AI calls: Muse Ember (`muse-ember-1.0`) only, through `lib/ember.ts`. No
  other models, anywhere.
- Gates: `pnpm typecheck`, `pnpm lint`, and `pnpm test` (20 tests) must pass;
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

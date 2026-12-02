# AGENTS.md

Working rules for this repo (Next.js + pnpm + Tailwind v4).

- AI calls: Muse Ember (`muse-ember-1.0`) only, through `lib/ember.ts`. No
  other models, anywhere.
- Gates: `pnpm typecheck`, `pnpm lint`, and `pnpm test` (47 tests) must pass;
  `pnpm build` must complete.
- `cacheComponents` is on. `GET /api/status` and the
  dynamic pages call `connection()` before reading the ledger or disk. Never
  export `runtime` from a route segment: Cache Components requires the
  default Node.js runtime and rejects the `runtime` segment config.
- Budget: never spend past caps. Default budget cap $7, per-run cap $0.05,
  150K-token safety ceiling per prompt. Live checks are refused on ephemeral
  persistence. Scripts spend only with an explicit `--live` flag, and `--live`
  without a key refuses.
- Secrets: `.env.local`, never committed. `data/runtime/` is gitignored;
  `data/published/` is committed.
- How a check works: our code finds clashes (`lib/clash.ts`: same subject, different year/date/number, values copied verbatim); Muse Ember only referees each one and writes the short question (`refereeClash`). Code also pairs sentences that give the same specific date and share a name (`findSameEvents`); Ember reads both passages and says whether the accounts conflict (`judgeEvent`). If code finds nothing, Ember is never called. An optional hunch ("his birth year", max 80 chars) adds sentence pairs matching it (`findHintPairs`), read first; a hunch always runs fresh. Every Ember "yes" gets a second, more careful call (`CONFIRM_EFFORT`) and a card needs both. Ember calls run in parallel under one budget hold. Every card passes `lib/card.ts`.
- Surfaces: home (input, every confirmed card, 3 example cards), `/explore` (every card from every saved check plus Stanford's, searchable), `/wiki/<Title>` (an article's latest saved check, served with no fetch and no Ember calls; `?debug=1` shows the stage trace), `/c/<check>/<card>` and `/c/stanford/<id>` (one card, its own share image), `/accuracy` (Frontier Research, fixed text, no live data). A repeat check of an article is served from the saved one; `fresh` reruns.
- Debugging: every check records a stage trace (`lib/trace.ts`). `pnpm run debug -- "Henry Ford"` runs a check like the site and prints every stage, the screen, and a check of each card against today's Wikipedia (`--free` skips Ember, `--saved` debugs the saved check). Traces are saved under `data/runtime/debug/`. A card shows category, date, question, two answers, share. No quotes, no explanations.
- Share cards: `pnpm run cards -- --live` runs the same code-first path over Stanford's labeled contradictions and writes `data/published/research-cards.json`; `pnpm run score` reports it by tune/holdout split; `pnpm run clashes` measures the clash finder alone. All but `cards --live` are free. Never tune on holdout items.

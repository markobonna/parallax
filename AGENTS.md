# AGENTS.md

Working rules for this repo (Next.js + pnpm + Tailwind v4).

- AI calls: Muse Ember (`muse-ember-1.0`) only, through `lib/ember.ts`. No
  other models, anywhere.
- Gates: `pnpm typecheck`, `pnpm lint`, and `pnpm test` (66 tests) must pass;
  `pnpm build` must complete.
- `cacheComponents` is on. `GET /api/status` and the
  dynamic pages call `connection()` before reading the ledger or disk. Never
  export `runtime` from a route segment: Cache Components requires the
  default Node.js runtime and rejects the `runtime` segment config.
- Budget: never spend past caps. Per-run cap $0.05 (no site-wide budget: Meta's API handles billing),
  150K-token safety ceiling per prompt. Live checks are refused on ephemeral
  persistence. Scripts spend only with an explicit `--live` flag, and `--live`
  without a key refuses.
- Secrets: `.env.local`, never committed. `data/runtime/` is gitignored;
  `data/published/` is committed.
- How a check works (Stanford CLAIRE's retrieve-and-verify, `lib/pipeline.ts`): Ember extracts up to 25 self-contained facts and writes two Wikipedia searches per fact (`extractClaims`); Wikipedia's search runs them across all of Wikipedia, excluding the article, and code keeps the 15 best passages per fact (`lib/retrieve.ts`); Ember scores each fact against its passages, one call per fact in parallel (`verifyFact`), flagged at 0.6; each flag gets a second check with more reasoning (`CONFIRM_EFFORT`); code checks quotes word for word and the card rules (`lib/card.ts`). A hunch puts matching facts first and always runs fresh. Set `WIKIPEDIA_ACCESS_TOKEN` (owner-only OAuth 2.0 token) for 10,000 Wikipedia requests/hour.
- Surfaces: home (input, every confirmed card, 3 example cards), `/explore` (every card from every saved check plus Stanford's, searchable), `/wiki/<Title>` (an article's latest saved check, served with no fetch and no Ember calls; `?debug=1` shows the stage trace), `/c/<check>/<card>` and `/c/stanford/<id>` (one card, its own share image), `/accuracy` (Frontier Research, fixed text, no live data). A repeat check of an article is served from the saved one; `fresh` reruns.
- Debugging: every check records a stage trace (`lib/trace.ts`). `pnpm run debug -- "Henry Ford"` runs a check like the site and prints every stage, the screen, and a check of each card against today's Wikipedia (`--free` skips Ember, `--saved` debugs the saved check). Traces are saved under `data/runtime/debug/`. A card shows category, date, question, two answers, share. No quotes, no explanations.
- Share cards: `pnpm run cards -- --live` runs the same code-first path over Stanford's labeled contradictions and writes `data/published/research-cards.json`; `pnpm run score` reports it by tune/holdout split; `pnpm run clashes` measures the clash finder alone. All but `cards --live` are free. Never tune on holdout items.

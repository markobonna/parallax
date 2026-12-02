# Parallax Live

Paste a Wikipedia article. Get the top facts other Wikipedia pages
contradict, as short cards you can share.

In 2025, Monica Lam's Stanford lab built CLAIRE, an AI combining
language-model reasoning with retrieval to hunt contradictions across
English Wikipedia. Tested with professional editors, it helped them find
65% more errors; the team then measured at least 3.3% of facts — 38 to
122 million — contradicting another fact (peer-reviewed at EMNLP 2025,
arXiv 2509.23233). Parallax Live turns that result into a product, built
on their public WIKICOLLIDE benchmark and retrieve-then-judge method:
paste any article URL, get back concrete contradictions with verbatim
quotes from both sides, each clickable back to the live page.

**How to read this page.** Judging the hackathon? Install once (10 minutes,
"Run it locally" below), then open the four links under "Start here" —
that's the whole product in 2 minutes with no key and no spending. Running
your own copy? Follow "Run it locally" top to bottom. Checking our honesty?
Read "How spending works" and the numbers under "Start here."

Built for the Meta Muse Ember Hackathon — competing for both **Best Frontier
Build** and **Scale the Real World**. New work for the event: first commit
Nov 30, 2026, everything in this repo built Nov 30–Dec 2.

The checker's rule, stated plainly: **a contradiction without two verbatim
quotes counts as nothing.** Every finding the model proposes is checked in
code against the fetched pages, and whatever isn't quoted word for word is
thrown out and counted on screen.

## Start here (2 minutes once the server runs, no key)

With the server up from step 4 below, these four links show finished,
real output — no key, no spending, nothing to type:

- [When did Broccoli, You Too? win Best Modern Rock Song?](http://localhost:4317/c/stanford/dev-001) — 2010 vs 2011, from a winners table.
- [Who led the Sennar army at Dindar River?](http://localhost:4317/c/stanford/dev-055) — King Badi IV vs Hamis.
- [Until when was Hyacinthe Libelli Archbishop of Avignon?](http://localhost:4317/c/stanford/dev-036) — 1684 vs 1686.
- [One full live check](http://localhost:4317/r/ir8kpcD9): Henry Ford,
  29 Ember calls, 1.2¢, one card kept — *when did Ford switch to a five-day
  workweek?*

Why believe the cards above? Because most candidates fail. 129 Stanford
benchmark items went in, Ember confirmed 87 against a specific passage with
both quotes verified, and 65 passed the shareable-card gate into the feed.
The rest stay out, each with its miss reasons recorded in
`data/published/research-cards.json`.

## Constraint: Ember only

The hackathon requires Ember-only builds. Proof: every AI call in this app
goes to Muse Ember (`muse-ember-1.0`) at `https://api.meta.ai/v1`, both
hardcoded. No other models, no overrides.

## Run it locally (recommended)

Six steps to your own running copy. Works on macOS and Linux; about 10
minutes, most of it installing.

### 1. Prerequisites

Gather these four things first so nothing fails halfway:

- **Git** — `git --version` should print something. If not, install the
  Xcode Command Line Tools (`xcode-select --install`) on macOS, or
  `sudo apt install git` on Ubuntu/Debian.
- **Node.js 20.9 or newer** — check with `node --version`. If older or
  missing, install the current LTS from [nodejs.org](https://nodejs.org)
  and confirm the version again in a fresh terminal.
- **pnpm 12** — check with `pnpm --version`. If missing: `npm install -g pnpm`
  (npm ships with Node), then confirm.
- **A Meta Model API key** — free account at
  [dev.meta.ai](https://dev.meta.ai). Open API Keys, create one, copy it.
  Only live checks spend from it (cents each); the feed, the tour above,
  tests, and the build all work without a key.

### 2. Clone and install

Get the code and its dependencies:

```sh
git clone https://github.com/markobonna/parallax.git
cd parallax
pnpm install
```

### 3. Configure

Two keys go in `.env.local`: one that spends (Meta, required for live
checks) and one that reads (Wikipedia, recommended so demos never
throttle):

```sh
cp .env.example .env.local
```

Open `.env.local` and set the required value:

```sh
MODEL_API_KEY=paste-your-key-here
```

Then the Wikipedia token. Without it you share a few hundred requests/hour
with all anonymous traffic and a busy demo can throttle; with it you get
10,000/hour of your own:

1. Log into (or create) a free account at
   [meta.wikimedia.org](https://meta.wikimedia.org).
2. Open the OAuth consumer form:
   [Special:OAuthConsumerRegistration/propose/oauth2](https://meta.wikimedia.org/wiki/Special:OAuthConsumerRegistration/propose/oauth2?wpownerOnly=1).
3. Check **"This consumer is for use only by …"** (owner-only — needs no
   review), give it any name, submit.
4. Copy the **access token** shown on the confirmation screen into
   `.env.local`:

```sh
WIKIPEDIA_ACCESS_TOKEN=paste-your-token-here
```

Skipping the token is fine for a look around: a full check uses roughly a
hundred Wikipedia requests, which fits inside the anonymous quota for a
demo or two per hour. If throttled, the app retries each request, and
whatever still fails only trims that check's results — fewer passages,
maybe fewer cards — instead of failing the check.

### 4. Start

Run the app:

```sh
pnpm run dev
```

Open [http://localhost:4317](http://localhost:4317) in a browser (use
`localhost`, not `127.0.0.1` — some browsers disable sharing on the numeric
address). Keep the terminal running; Ctrl+C stops the server.

### 5. Try it

Three runs, escalating from free to paid:

1. **Browse (no key needed).** The homepage feed and `/explore` show 65
   shareable contradiction cards with search, topic tabs, and share
   buttons. This works with an empty key.
2. **Paste London.** `https://en.wikipedia.org/wiki/London` — if Stanford's
   benchmark covered the article, results return instantly and free from the
   built-in cache.
3. **Paste your hometown's article.** Anything not in the cache runs a real
   live check: Ember reads the article and its neighborhood and streams
   cards as contradictions survive verbatim verification. Expect to spend a
   few cents, hard-capped at $0.05 per check.
4. **Don't hunt blind.** Most articles contradict nothing, so random pasting
   burns money finding that out. Start with a suspected one: Arthur Bunster
   (`https://en.wikipedia.org/wiki/Arthur_Bunster`) with hunch `birth year`
   — a known hit (born 1831 vs 1827). The repo holds [40 suspected articles
   with hunches](docs/potential_contradictions.csv); in the app they're one
   click under the search box, or run them in bulk with
   `pnpm run submit -- docs/potential_contradictions.csv --go` (drop `--go`
   for a spend plan first).

### 6. Verify

Prove to yourself the copy works:

```sh
pnpm test        # unit suite — expect zero failures
pnpm run typecheck
pnpm run build
pnpm run ledger  # shows spent / remaining / caps
```

Where the app keeps things on disk: `data/runtime/` appears on the first
check (spend ledger, caches, results) and is gitignored.
`data/published/` holds committed eval results, the Stanford benchmark
cards, and shareable results.

## How spending works

Why a check costs cents, what caps it, and where every token is recorded —
the hackathon requires a prompt/token trace, and this is how ours works.
Ember is $0.10/M input and $0.50/M output tokens up to 200K tokens per
prompt, 3x above that. Prompts are refused past a 150K-token safety ceiling
so checks stay in the base tier. Each check is capped at $0.05; there is no
site-wide budget (billing is handled by Meta's API). Every call's tokens and cost are committed to the local
spend ledger (`pnpm run ledger`), which plus the Meta usage page forms the
prompt/token trace for the submission.

No key on hand? `PARALLAX_MODE=mock` keeps scripts and tests runnable
without one. Mock output is never served or published: the scripts publish
live runs only, the pages read live data only, and mock mode never reports
cross-language findings.

## Scripts

Command reference for digging deeper than the steps above:

| Script                | Command                        |
| --------------------- | ------------------------------ |
| `pnpm dev`            | `next dev --port 4317`         |
| `pnpm build`          | `next build`                   |
| `pnpm start`          | `next start --port 4317`       |
| `pnpm lint`           | `eslint`                       |
| `pnpm typecheck`      | `tsc --noEmit`                 |
| `pnpm test`           | `tsx --test lib/*.test.ts`     |
| `pnpm run eval`       | `tsx scripts/eval.ts`          |
| `pnpm run ledger`     | `tsx scripts/ledger.ts`        |
| `pnpm run cards`      | `tsx scripts/research-cards.ts` (plan only; `--live` to spend) |
| `pnpm run score`      | `tsx scripts/score-cards.ts` (no spend) |
| `pnpm run clashes`    | `tsx scripts/clash-stats.ts` (no spend) |
| `pnpm run debug`      | `tsx scripts/debug.ts` (runs a check like the site, prints every stage) |
| `pnpm run probe-search` | `tsx scripts/probe-search.ts` |
| `pnpm run submit`     | `tsx scripts/submit.ts`        |

To rebuild the published accuracy numbers yourself from Stanford's real
WikiCollide dev split: `node scripts/build-benchmark.mjs`, then
`pnpm run eval -- --live` to spend.

## Troubleshooting

If anything above fails, match your symptom here:

- **Port 4317 busy:** another copy of the server is running. Stop it
  (Ctrl+C in its terminal) and start again.
- **Checks fail with 503:** `MODEL_API_KEY` is empty or missing in
  `.env.local`. The feed still works; only live checks need the key.
- **`EPERM` / socket errors from tests or build:** the shell is sandboxed.
  Re-run outside the sandbox, or run tests via
  `node --import tsx --test lib/*.test.ts`.
- **Slow first check:** the app fetches the live article plus its linked
  pages from Wikipedia on every fresh check. Cached revisions return
  instantly with no new spend.

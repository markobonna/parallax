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

Every AI call in this app goes to Muse Ember (`muse-ember-1.0`) at
`https://api.meta.ai/v1`, both hardcoded. No other models, no overrides.

## Run it locally (recommended)

Works on macOS and Linux. Takes about 10 minutes, most of it installing.

### 1. Prerequisites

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
  Live checks cost a few cents each out of the account's credits; everything
  else on the site works without a key.

### 2. Clone and install

```sh
git clone https://github.com/markobonna/parallax.git
cd parallax
pnpm install
```

### 3. Configure

```sh
cp .env.example .env.local
```

Open `.env.local` and set the one required value:

```sh
MODEL_API_KEY=paste-your-key-here
```

Then add the Wikipedia token (strongly recommended — without it you share
a few hundred requests/hour with all anonymous traffic and a busy demo can
throttle; with it you get 10,000/hour of your own):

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

You can skip the token and the app still runs through: a full check uses
roughly a hundred Wikipedia requests, which fits inside the anonymous quota
for a demo or two per hour. If throttled, the app retries each request, and
whatever still fails only trims that check's results — fewer passages, maybe
fewer cards — instead of failing the check.



### 4. Start

```sh
pnpm run dev
```

Open [http://127.0.0.1:4317](http://127.0.0.1:4317) in a browser. Keep the
terminal running; Ctrl+C stops the server.

### 5. Try it

1. **Browse (no key needed).** The homepage feed and `/explore` show 129
   Stanford-labeled contradiction cards with search, topic tabs, and share
   buttons. This works with an empty key.
2. **Paste London.** `https://en.wikipedia.org/wiki/London` — if Stanford's
   benchmark covered the article, results return instantly and free from the
   built-in cache.
3. **Paste your hometown's article.** Anything not in the cache runs a real
   live check: Ember reads the article and its neighborhood and streams
   cards as contradictions survive verbatim verification. Expect to spend a
   few cents, hard-capped at $0.05 per check.

### 6. Verify

```sh
pnpm test        # unit suite — expect zero failures
pnpm run typecheck
pnpm run build
pnpm run ledger  # shows spent / remaining / caps
```

`data/runtime/` appears on the first check (spend ledger, caches, results)
and is gitignored. `data/published/` holds committed eval results, the
Stanford benchmark cards, and shareable results.

## How spending works

Ember is $0.10/M input and $0.50/M output tokens up to 200K tokens per
prompt, 3x above that. Prompts are refused past a 150K-token safety ceiling
so checks stay in the base tier. Each check is capped at $0.05; there is no
site-wide budget (billing is handled by Meta's API). Every call's tokens and cost are committed to the local
spend ledger (`pnpm run ledger`), which plus the Meta usage page forms the
prompt/token trace for the submission.

`PARALLAX_MODE=mock` keeps scripts and tests runnable without a key. Mock
output is never served or published: the scripts publish live runs only, the
pages read live data only, and mock mode never reports cross-language findings.

## Scripts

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

The accuracy benchmark is built from Stanford's real WikiCollide dev split:
`node scripts/build-benchmark.mjs`, then `pnpm run eval -- --live` to spend.

## Troubleshooting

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

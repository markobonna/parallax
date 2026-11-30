# Parallax

Paste a Wikipedia article. See where Wikipedia contradicts itself — across
linked articles and across language editions.

A parallax is the apparent shift in an object's position when viewed from two
different vantage points. Wikipedia is treated as the source of truth, but its
articles and language editions are written independently and disagree.
Stanford's CLAIRE paper (EMNLP 2025) estimated at least 3.3% of English
Wikipedia facts are contradicted somewhere else on Wikipedia. Parallax turns
that research result into a product: paste any article URL, get back concrete
contradictions with verbatim quotes from both sides, each clickable back to
the live page.

Built for the Meta Muse Ember Hackathon — competing for both **Best Frontier
Build** and **Scale the Real World**.

## Constraint: Ember only

Every AI call in this app goes to Muse Ember (`muse-ember-1.0`) via the Meta
Model API. No other models, anywhere.

## Setup

Requires Node 20+ and pnpm.

```sh
pnpm install
cp .env.example .env.local   # then put your Meta Model API key in it
pnpm dev                     # http://localhost:4317
```

## Scripts

| Script            | Command                    |
| ----------------- | -------------------------- |
| `pnpm dev`        | `next dev --port 4317`     |
| `pnpm build`      | `next build`               |
| `pnpm start`      | `next start --port 4317`   |
| `pnpm lint`       | `eslint`                   |
| `pnpm typecheck`  | `tsc --noEmit`             |
| `pnpm test`       | `tsx --test lib/*.test.ts` |

## Budget

Ember is $0.10/M input and $0.50/M output tokens up to 200K tokens per
prompt (3x above that). Staying under the $10 credit is part of the
challenge: keep prompts small, cache fetches, and log every call's tokens
and cost for the submission trace.

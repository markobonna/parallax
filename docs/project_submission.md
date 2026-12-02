# Parallax — Hackathon Submission Materials

Meta Muse Ember Hackathon. Prizes: Best Frontier Build + Scale the Real World.

## Demo video (3:00) — script and shot list

Record at 1080p, browser zoomed to 125%, mic close. Paste URLs before
filming so links autocomplete. Built for one continuous take (~380 words).

**0:00–0:20 — Hook (face or title card, then homepage)**
Say: *"Wikipedia contradicts itself — about 80 million times. That's
Stanford's number, from the CLAIRE paper at EMNLP 2025. But that research
sat in a PDF nobody reads. I built Parallax to turn it into something you
can use: paste any Wikipedia article, and see exactly where the rest of
Wikipedia disagrees — both sides quoted, both sides linked."*

**0:20–1:05 — Live check (the core demo)**
Paste your hometown's article (forces a real live check, not the cache).
Say: *"Watch a real check. Ember pulls out the article's top facts,
searches all of Wikipedia for each one — the way Stanford's own pipeline
does — then judges every pair. Cards stream in as contradictions survive
verification."* When cards land: *"Every card is a question both articles
answer differently, with the two answers and the exact quotes. A
contradiction only shows if both sentences appear word for word on the live
pages — anything else is thrown out and counted."* Click both Wikipedia
links on one card: *"Ten seconds to verify either side yourself."*

**1:05–1:45 — The feed (breadth + distribution)**
Scroll the homepage feed, click two topic tabs, type one search. Say:
*"The feed ships with 129 of Stanford's own hand-labeled contradictions,
searchable by topic. And every card renders as a shareable photo —
question, both answers, link back — built for spreading."* Hit Share on
one card.

**1:45–2:25 — Under the hood (judges' section)**
Show three things, 15 seconds each. (1) `lib/ember.ts` on screen: *"Ember
only, hardcoded — muse-ember-1.0, no other model exists in the code."*
(2) Terminal, run the test suite: *"64 tests, all green."* (3) `pnpm run
ledger` or `/api/status`: *"Every token is tracked — a 5-cent fuse per
check, $7 total budget. That real check you just watched made 27 Ember
calls in 16 seconds for a few cents."*

**2:25–2:55 — Why it matters (back to face or homepage)**
Say: *"This only works because of Ember: a million-token window holds the
whole article neighborhood in one cached prompt, it reads every language
edition natively, and at ten cents per million input tokens, one check
costs less than a gumball. The same pipeline could sweep all of Wikipedia
for thousands of dollars instead of millions of editor hours. As AI
becomes where people check facts, the least we can do is fact-check
Wikipedia itself."*

**2:55–3:00 — Close**
Say: *"Parallax — built entirely during this hackathon, repo and prompt
trace linked below."* Hold the repo URL on screen 5 seconds.

## X post

> Paste a Wikipedia article. See where Wikipedia contradicts itself. Parallax turns Stanford's CLAIRE research into a live Ember-only checker — every finding quoted on both sides, max 5¢ a check. Built for the Muse Ember hackathon 🪂 @MetaForDevs @cerebral_valley

(Add repo link + demo video link as replies or quote-post attachments.)

## Submission answers (all well under 3,000 characters)

### Project Description

Parallax answers an unsettling question: what if Wikipedia contradicts
itself? Stanford's CLAIRE paper (EMNLP 2025, arXiv 2509.23233) estimated at
least 3.3% of English Wikipedia facts — roughly 80 million — are
contradicted somewhere else on Wikipedia. But that finding lived in a
research prototype nobody could use. Parallax turns it into a product:
paste any Wikipedia article URL and get back concrete contradictions with
verbatim quotes from both sides, each clickable to the live page and
pinned revision.

A check works like Stanford's own pipeline. Ember extracts the article's
top facts and writes search queries for each; plain code searches all of
Wikipedia per fact and ranks passages BM25-style; Ember then judges
claim/passage pairs twice over (extraction plus pairwise verdicts with
confidence, inconsistency type, a minimal question, and short answers). A
contradiction only survives if both quotes appear word-for-word on the
fetched pages — everything else is thrown out and counted on screen, so
the app cannot fabricate a finding. The rule, stated plainly: a
contradiction without two verbatim quotes counts as nothing. Results
stream live as cards: one
question, two answers, two quotes, two links, shareable as a rendered
photo.

The site ships with 129 of Stanford's hand-labeled benchmark contradictions
as an instant free cache (searching a covered article returns in seconds at
zero cost), topic tabs, search, an Explore page, cross-language edition
checks, a public accuracy page, and a full spend ledger enforcing a
$0.05-per-check / $7-total budget. Readers get the truth behind the
article; editors get errors handed to them quoted; and AI systems that
treat Wikipedia as ground truth get a way to check the ground.

### Describe your use of Meta products to build the submitted project

All AI in Parallax runs on Muse Ember (`muse-ember-1.0`) through the Meta
Model API — the model ID and API host are hardcoded, with no override
anywhere in the code, so no other model can be called. Ember does four
jobs: (1) extracting atomic facts plus per-fact search queries from the
pasted article; (2) judging claim/passage pairs with structured JSON-schema
verdicts (contradiction verdict, confidence, inconsistency type, question,
short answers); (3) a one-time backfill that worded minimal question
headlines and verbatim short answers for the 129 benchmark cards; (4)
reading non-English editions natively for cross-language checks. The
pipeline exploits Ember-specific features: a stable article prefix shared
across all pair prompts for prompt caching, strict structured output for
reliable verdict parsing, and minimal/low reasoning effort tiers to hold
each check to cents.

The app itself was built start to finish inside Muse Code in agentic
sessions — architecture, pipeline, verification harness, benchmark
tooling, UI, and this submission's trace discipline were all written and
iterated there, and the exported trajectory JSON is attached. Spend is
proven two ways: the app's own per-call token ledger (queryable in-app)
and the Meta Usage page for Nov 23–Dec 2 filtered to Muse Ember.

### Why are Meta's models important to your solution?

Without Ember this product cannot exist at any price a demo can afford.
One real check makes 27 Ember calls in about 16 seconds — extraction,
per-fact judging across a 60-page evidence set — for a few cents,
hard-capped at a nickel. At frontier-model prices the same check costs
dollars, which kills both the interactive experience and the premise; at
Ember's $0.10/M input tokens the unit economics flip and volume becomes
the feature. Three Ember capabilities carry the design: the million-token
window, which holds the entire article neighborhood in one cached prompt so
per-pair judgments stay cheap; native multilingual reading, which makes
cross-language contradiction checks possible at all (nothing else in the
pipeline translates); and fast small-model inference, which lets 12
judgments fly in parallel and stream results live. Structured output with
strict schemas makes machine-checked verdicts reliable enough to gate on.
The result scales beyond the demo: the identical pipeline could sweep
Wikipedia's high-traffic articles for thousands of dollars instead of
millions of editor hours — a frontier research result, commercialized,
only because the smallest Muse model exists.

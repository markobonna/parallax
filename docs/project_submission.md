# Parallax — Hackathon Submission Materials

Meta Muse Ember Hackathon. Prizes: Best Frontier Build + Scale the Real World.

## Demo video (3:00) — script and shot list

**0:00–0:25 — Hook (a contradiction card on screen from second one)**

Shown on Screen: http://localhost:4317/c/ir8kpcD9/card-1

Say: *"Wikipedia contradicts itself — about 80 million times.

Shown on Screen: http://localhost:4317/accuracy 

Stanford's OVAL Lab published a research paper titled 'Detecting Corpus-Level Knowledge Inconsistencies in Wikipedia. They found that at least 1 in 30 wikipedia articles contradict another article.  

I work with creators — YouTubers, founders, politicians — and every one of them has been burned by a Wikipedia fact that wasn't true. So I built Parallax: paste any article, and see exactly if and where Wikipedia disagrees with itself

**0:25–1:10 — Live check (the core demo; a guaranteed hit, not a gamble)**

Shown on Screen: http://localhost:4317/

Paste Wiki article and Hunch

Say: Past a wikipedia article, and add a keyword if you want to focus on one subject area. 

Show: click "find the contradictions" and let it work 

Say: Watch as it works: Ember examines the article's claims, searches Wikipedia for contradictory statements,  then judges every pair.  

Show & Say: When  card lands, read its numbers off the finished result page (calls, cost, pairs). Click both Wikipedia links:  and read of wehre we find the contradiciton. 



Then go
check your hometown — that's the fun part."*

**1:10–1:45 — The feed (breadth + distribution)**

Shown on Screen: the homepage feed at http://localhost:4317/#feed — topic tabs, search box, card grid. Click two tabs, type one search, then open the Share menu on one card. 

Scroll the homepage feed, click two topic tabs, type one search. Say:
*"The feed ships with 65 of Stanford's hand-labeled contradictions that
survived our own verification — searchable by topic. And every card
renders as a shareable photo — question, both answers, link back — built
for spreading."* Hit Share on one card.

**1:45–2:05 — Under the hood (20 seconds, zero code on screen)**

Shown on Screen: no navigation — the finished Arthur Bunster result page stays up, cost/calls/thrown-out tiles visible. Then cut to a fullscreen text card, one line appearing per clause: "129 Stanford items in" / "87 confirmed with both quotes verified" / "65 clean enough to show." The same card holds for the honest beat. 

Say: *"Ember reads the facts, plain code searches all of Wikipedia, Ember
judges, and code admits only word-for-word quotes."* Visual: keep the
finished result page up — its cost, calls, and thrown-out count are the
proof. No code files, no terminal; tests and code are linked below for
judges who want them.
Then cut to a fullscreen text card, one line appearing per clause as you
say it: *"129 Stanford items in — 87 confirmed with both quotes verified
— 65 clean enough to show. We throw out more than we keep."* Honest beat
over the same card: *"And most articles contradict nothing. When that's
the answer, the checker says so instead of inventing."*

**2:25–2:55 — Why it matters (face to camera)**

Shown on Screen: webcam full-screen, talking head. No browser. 

Say: *"This only works because of Ember, through the Meta Model API: a
million-token window holds the
whole article neighborhood in one cached prompt, it reads every language
edition natively, and at ten cents per million input tokens, one check
costs less than a gumball. The same pipeline could sweep all of Wikipedia
for thousands of dollars instead of millions of editor hours. As AI
becomes where people check facts, the least we can do is fact-check
Wikipedia itself."*

**2:55–3:00 — Close**

Shown on Screen: `github.com/markobonna/parallax` fullscreen, held 5 seconds. Nothing else. 

Say: *"Parallax — built entirely during this hackathon. The feed needs
no key and no account — open it and try it. Repo and prompt trace linked
below."* Hold the repo URL on screen 5 seconds.

## X post

> Paste a Wikipedia article. See where Wikipedia contradicts itself. Parallax turns Stanford's CLAIRE research into a live Ember-only checker — every finding quoted on both sides, max 5¢ a check. Built for the Muse Ember hackathon 🪂 @MetaForDevs @cerebral_valley

(Add repo link + demo video link as replies or quote-post attachments.)

## Submission answers (all well under 3,000 characters)

### Project Description

Parallax answers an unsettling question: what if Wikipedia contradicts
itself? In 2025, Monica Lam's Stanford lab built CLAIRE, an AI combining
language-model reasoning with retrieval to hunt contradictions across
English Wikipedia (arXiv 2509.23233, peer-reviewed at EMNLP). Tested with
professional Wikipedia editors, it helped them find 65% more errors; the
team then measured the encyclopedia and found at least 3.3% of facts —
38 to 122 million — contradict another fact, with contradictions leaking
into 7.3% of the FEVEROUS AI benchmark. But that finding lived in a
research prototype nobody could use. Parallax turns it into a product,
built on their public WIKICOLLIDE benchmark and their retrieve-then-judge
method: paste any Wikipedia article URL and get back concrete
contradictions with verbatim quotes from both sides, each clickable to
the live page and pinned revision.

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

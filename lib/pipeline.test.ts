import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { Ledger } from "./ledger";
import { mockCrossJudgment } from "./mock-ember";
import { runCheck } from "./pipeline";
import { MemoryStore } from "./store";
import type { Article } from "./wikipedia";

describe("check pipeline", () => {
test("mock mode never invents a cross-language finding", () => {
  // Test input only: two editions that disagree on a number.
  const verdict = mockCrossJudgment({
    articleLang: "en",
    articleTitle: "Testville",
    sourceExtract: "Testville had 100 residents in 2020.",
    claimText: "Testville had 100 residents in 2020.",
    claimQuote: "Testville had 100 residents in 2020.",
    targetLang: "de",
    targetExtract: "Testville hatte 2020 200 Einwohner.",
  });
  assert.equal(verdict, null);
});

test("keeps a verbatim year clash and serves the same revision again for free", async () => {
  const article: Article = {
    lang: "en",
    title: "London",
    pageid: 1,
    revid: 100,
    timestamp: "2026-01-01T00:00:00Z",
    url: "https://en.wikipedia.org/wiki/London",
    extract:
      "London is the capital of England. " +
      "Charles Dickens was born in Portsmouth in 1812. " +
      "The city is very old and full of history.",
    wikitext: "",
    sections: [
      {
        heading: "Lead",
        paragraphs: [
          "London is the capital of England. " +
            "Charles Dickens was born in Portsmouth in 1812. " +
            "The city is very old and full of history.",
        ],
      },
    ],
  };
  const linked: Article = {
    lang: "en",
    title: "Charles Dickens",
    pageid: 2,
    revid: 200,
    timestamp: "2026-01-01T00:00:00Z",
    url: "https://en.wikipedia.org/wiki/Charles_Dickens",
    extract:
      "Charles Dickens was born in London in 1815. " +
      "He wrote many famous novels in his long career.",
    wikitext: "",
    sections: [
      {
        heading: "Lead",
        paragraphs: [
          "Charles Dickens was born in London in 1815. " +
            "He wrote many famous novels in his long career.",
        ],
      },
    ],
  };
  const store = new MemoryStore();
  const ledger = new Ledger({ store, capUsd: 10 });
  const opts = {
    input: "https://en.wikipedia.org/wiki/London",
    mode: "mock" as const,
    store,
    ledger,
    fetchBundle: async () => ({ article, linked: [linked] }),
  };
  const first = await runCheck(opts);
  assert.equal(first.cached, false);
  assert.equal(first.contradictions.length, 1);
  assert.ok(first.contradictions[0].quoteB.includes("1815"));
  assert.equal(first.contradictions[0].source, "mock");
  assert.equal(first.scope, "links");
  assert.equal(first.pairsChecked, 1);
  assert.equal(first.pairsDropped, 0);
  assert.equal(first.claims.length, 1);
  // Code found the clash, so Ember made one referee call and no extraction call.
  assert.equal(first.cost.calls, 1);
  assert.equal(first.contradictions[0].answerA, "1812");
  assert.equal(first.contradictions[0].answerB, "1815");
  assert.equal(first.contradictions[0].shareable, true);
  assert.equal(first.truncated, false);
  assert.equal(first.stoppedReason, null);
  assert.equal((await ledger.read()).spentUsd, 0);
  const simulatedAfterFirst = (await ledger.read()).simulatedUsd;
  assert.ok(simulatedAfterFirst > 0);

  const second = await runCheck(opts);
  assert.equal(second.cached, true);
  assert.equal(second.cost.usd, 0);
  assert.ok(second.notes[0].startsWith("No new spend."));
  assert.equal((await ledger.read()).simulatedUsd, simulatedAfterFirst);
});

function makeArticle(o: {
  title: string;
  extract: string;
  pageid?: number;
  revid?: number;
}): Article {
  return {
    lang: "en",
    title: o.title,
    pageid: o.pageid ?? 1,
    revid: o.revid ?? 100,
    timestamp: "2026-01-01T00:00:00Z",
    url: `https://en.wikipedia.org/wiki/${o.title.replace(/ /g, "_")}`,
    extract: o.extract,
    wikitext: "",
    sections: [{ heading: "Lead", paragraphs: [o.extract] }],
  };
}

function mockRun(article: Article, linked: Article) {
  const store = new MemoryStore();
  return runCheck({
    input: `https://en.wikipedia.org/wiki/${article.title.replace(/ /g, "_")}`,
    mode: "mock",
    store,
    ledger: new Ledger({ store, capUsd: 10 }),
    fetchBundle: async () => ({ article, linked: [linked] }),
  });
}

test("does not call two works from the same publisher a contradiction", async () => {
  const result = await mockRun(
    makeArticle({
      title: "Zenda Annals",
      extract: "Marlowe House published the Zenda Annals in 1887.",
    }),
    makeArticle({
      title: "Strelsau Gazette",
      pageid: 2,
      revid: 200,
      extract: "Marlowe House published the Strelsau Gazette in 1889.",
    })
  );
  // Different works, different events: checked, and not called a contradiction.
  assert.equal(result.pairsChecked, 1);
  assert.equal(result.contradictions.length, 0);
  assert.equal(result.pairsDropped, 0);
});

test("does not treat a different UK population fact as a London clash", async () => {
  const result = await mockRun(
    makeArticle({
      title: "London",
      extract: "London held 8 million residents in 1900, a UK record.",
    }),
    makeArticle({
      title: "Manchester",
      pageid: 2,
      revid: 200,
      extract: "Manchester held 9 million residents in 1910.",
    })
  );
  assert.ok(result.pairsChecked >= 1);
  assert.equal(result.contradictions.length, 0);
  assert.equal(result.pairsDropped, 0);
});

test("does not treat two teammates with different birthdays as one person", async () => {
  const result = await mockRun(
    makeArticle({
      title: "Victor Marlowe",
      extract: "Victor Marlowe was born in Zenda in 1887.",
    }),
    makeArticle({
      title: "Tomas Rill",
      pageid: 2,
      revid: 200,
      extract: "Tomas Rill was born in Zenda in 1889.",
    })
  );
  assert.ok(result.pairsChecked >= 1);
  assert.equal(result.contradictions.length, 0);
  assert.equal(result.pairsDropped, 0);
});

test("records every stage, and a free debug run makes no Ember calls and saves nothing", async () => {
  const article = makeArticle({
    title: "Charles Dickens",
    extract: "Charles Dickens was born in Portsmouth in 1812. He wrote many novels.",
  });
  const linked = makeArticle({
    title: "John Dickens",
    pageid: 2,
    revid: 200,
    extract: "His son Charles Dickens was born in Portsmouth in 1811.",
  });
  const store = new MemoryStore();
  const trace: import("./trace").StageTrace[] = [];
  const free = await runCheck({
    input: "https://en.wikipedia.org/wiki/Charles_Dickens",
    mode: "mock",
    store,
    ledger: new Ledger({ store, capUsd: 10 }),
    fetchBundle: async () => ({ article, linked: [linked] }),
    stopBeforeEmber: true,
    trace,
  });
  assert.deepEqual(
    trace.map((t) => t.stage),
    ["fetch", "ember-facts", "evidence", "ember-verify", "result"]
  );
  assert.equal(free.cost.calls, 0);
  const evidence = trace.find((t) => t.stage === "evidence")!;
  assert.match(evidence.summary, /1 of 1 facts have evidence/);
  assert.equal(await store.get(`result_${free.id}`), null);
});

test("a repeat check of the same article is served from the saved check with no fetch", async () => {
  const article = makeArticle({
    title: "Charles Dickens",
    extract: "Charles Dickens was born in Portsmouth in 1812. He wrote many novels.",
  });
  const linked = makeArticle({
    title: "John Dickens",
    pageid: 2,
    revid: 200,
    extract: "His son Charles Dickens was born in Portsmouth in 1811.",
  });
  const store = new MemoryStore();
  let fetches = 0;
  const opts = {
    input: "https://en.wikipedia.org/wiki/Charles_Dickens",
    mode: "mock" as const,
    store,
    ledger: new Ledger({ store, capUsd: 10 }),
    fetchBundle: async () => {
      fetches += 1;
      return { article, linked: [linked] };
    },
  };
  const first = await runCheck(opts);
  const again = await runCheck({ ...opts, input: "Charles Dickens" });
  assert.equal(fetches, 1);
  assert.equal(again.cached, true);
  assert.equal(again.id, first.id);
  assert.equal(again.cost.calls, 0);
  const fresh = await runCheck({ ...opts, fresh: true });
  assert.equal(fetches, 2);
  assert.equal(fresh.cached, false);
});

test("a hunch the saved check answers is played back; any other hunch is checked fresh", async () => {
  const article = makeArticle({
    title: "Charles Dickens",
    extract: "Charles Dickens was born in Portsmouth in 1812. He wrote many novels.",
  });
  const linked = makeArticle({
    title: "John Dickens",
    pageid: 2,
    revid: 200,
    extract: "His son Charles Dickens was born in Portsmouth in 1811.",
  });
  const store = new MemoryStore();
  let fetches = 0;
  const opts = {
    input: "https://en.wikipedia.org/wiki/Charles_Dickens",
    mode: "mock" as const,
    store,
    ledger: new Ledger({ store, capUsd: 10 }),
    fetchBundle: async () => {
      fetches += 1;
      return { article, linked: [linked] };
    },
  };
  process.env.PARALLAX_REPLAY_MS = "0";
  const first = await runCheck(opts);
  assert.ok(first.contradictions.some((c) => c.shareable), "the first check finds the birth-year card");

  // The saved check already has a card about the hunch: played back, nothing fetched.
  const events: string[] = [];
  const replayed = await runCheck({ ...opts, hint: "his birth year", onEvent: (e) => events.push(e.type) });
  assert.equal(fetches, 1, "a hunch the saved check answers is served from it");
  assert.equal(replayed.cached, true);
  assert.equal(replayed.cost.calls, 0);
  assert.equal(replayed.hint?.text, "his birth year");
  assert.ok((replayed.hint?.cards ?? 0) >= 1);
  assert.ok(replayed.contradictions.some((c) => c.fromHint));
  for (const type of ["stage", "suspect", "checks", "verdict", "contradiction"]) {
    assert.ok(events.includes(type), `the waiting screen gets "${type}" events`);
  }

  // A hunch the saved check doesn't answer runs a fresh check.
  const other = await runCheck({ ...opts, hint: "number of novels" });
  assert.equal(fetches, 2, "a hunch with no matching saved card is checked fresh");
  assert.equal(other.cached, false);
  assert.equal(other.hint?.text, "number of novels");
});
});


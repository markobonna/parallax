import { test } from "node:test";
import assert from "node:assert/strict";

import { CROSS_FIXTURES } from "./cross-fixtures";
import { Ledger } from "./ledger";
import { mockCrossJudgment } from "./mock-ember";
import { runCheck } from "./pipeline";
import { MemoryStore } from "./store";
import type { Article, LangLink } from "./wikipedia";

test("keeps a cross-language sample only when both quotes are verbatim", () => {
  const de = CROSS_FIXTURES.find((f) => f.targetLang === "de");
  assert.ok(de);
  const base = {
    articleLang: "en",
    articleTitle: "London",
    sourceExtract: `London is a large city. ${de.quoteA} It rains there often.`,
    claimText: "London population was 9.8 million in 2021.",
    claimQuote: "London population was 9.8 million in 2021.",
    targetLang: "de",
    targetExtract: `London ist groß. ${de.quoteB} Es regnet dort oft.`,
  };
  const hit = mockCrossJudgment(base);
  assert.equal(hit?.contradicts, true);
  assert.ok(hit?.quoteBTranslation.includes("8.9 million"));
  assert.ok(hit?.explanation.startsWith("Sample mock finding:"));
  const miss = mockCrossJudgment({
    ...base,
    targetExtract: "London ist groß. Es regnet dort oft.",
  });
  assert.equal(miss, null);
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
  assert.equal(first.cost.calls, 2);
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

test("editions mode falls back to major languages when none are picked", async () => {
  const article: Article = {
    lang: "en",
    title: "London",
    pageid: 1,
    revid: 100,
    timestamp: "2026-01-01T00:00:00Z",
    url: "https://en.wikipedia.org/wiki/London",
    extract: "London is a large city with a long history.",
    wikitext: "",
    sections: [
      {
        heading: "Lead",
        paragraphs: ["London is a large city with a long history."],
      },
    ],
  };
  const link = (lang: string, title: string): LangLink => ({
    lang,
    title,
    url: `https://${lang}.wikipedia.org/wiki/${title}`,
    name: lang,
    autonym: lang,
  });
  const seen: string[][] = [];
  const result = await runCheck({
    input: "https://en.wikipedia.org/wiki/London",
    mode: "mock",
    editionLangs: [],
    store: new MemoryStore(),
    ledger: new Ledger({ store: new MemoryStore(), capUsd: 10 }),
    fetchBundle: async () => ({ article, linked: [] }),
    fetchLanglinks: async () => [
      link("ab", "X"),
      link("de", "London"),
      link("fr", "Londres"),
    ],
    fetchEditions: async (_links, codes) => {
      seen.push(codes);
      return [];
    },
  });
  assert.deepEqual(result.languages, ["fr", "de"]);
  assert.deepEqual(seen, [["fr", "de"]]);
  assert.equal(result.scope, "editions");
});

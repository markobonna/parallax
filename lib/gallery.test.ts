import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  buildResearchCard,
  findSeedCards,
  normalizeTitle,
  pickResearchQuote,
} from "./gallery";

describe("research cards", () => {
  test("picks the table row that shares the claim's facts, not the first row", () => {
    const passage =
      '| Year | Winner | Song |\n| --- | --- | --- |\n| 2024 | Silica Gel | "Machine Boy" |\n| 2010 | "Universal Song" |';
    const claim =
      'Broccoli, You Too? won the Best Modern Rock Song at the 2010 Korean Music Awards for "Song is Universal."';
    const quote = pickResearchQuote(passage, claim);
    assert.match(quote, /2010/);
    assert.match(quote, /Universal Song/);
    assert.doesNotMatch(quote, /2024/);
  });

  test("falls back to the claim text when the benchmark has no reasoning", () => {
    const card = buildResearchCard(
      {
        claim_id: "x",
        claim_text: "Some claim.",
        label: "inconsistent",
        label_reasoning: "",
        source: { title: "A" },
        passages: [{ title: "B", content: "Some other text here." }],
      },
      0
    );
    assert.ok(card);
    assert.equal(card.explanation, "Some claim.");
  });

  test("matches seed titles case-insensitively", () => {
    assert.equal(normalizeTitle("  Broccoli,  You Too?"), "broccoli, you too?");
  });

  test("attaches a backfilled question headline when present", () => {
    const item = {
      claim_id: "x",
      claim_text: "Some claim.",
      label: "inconsistent",
      source: { title: "A" },
      passages: [{ title: "B", content: "Some other text here." }],
    };
    const withMap = buildResearchCard(item, 0, {
      x: { question: "What is the claim?", answerA: "Some", answerB: "other" },
    });
    assert.equal(withMap?.question, "What is the claim?");
    assert.equal(withMap?.answerA, "Some");
    assert.equal(withMap?.answerB, "other");
    const badSlice = buildResearchCard(item, 0, {
      x: { question: "What is the claim?", answerA: "banana", answerB: "other" },
    });
    assert.equal(badSlice?.answerA, undefined);
    assert.equal(badSlice?.answerB, "other");
    const withoutMap = buildResearchCard(item, 0);
    assert.equal(withoutMap?.question, undefined);
  });

  test("finds seeded contradictions for a benchmarked article", async () => {
    const seeds = await findSeedCards("broccoli, you too?");
    assert.ok(seeds.length >= 1);
    assert.equal(seeds[0].source, "wikicollide");
  });
});

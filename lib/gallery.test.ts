import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { buildResearchCard, findSeedCards, normalizeTitle, type ResearchCardEntry } from "./gallery";

// Test inputs only; never published.
const item = {
  claim_id: "x",
  claim_text: "The bridge opened to traffic in 1843.",
  label: "inconsistent",
  label_reasoning: "",
  source: { title: "Test Bridge", url: "https://example.org/a" },
  passages: [
    { title: "Unrelated Page", url: "https://example.org/b", content: "Nothing about the bridge here." },
    { title: "Test County", url: "https://example.org/c", content: "The bridge was completed and opened in 1847." },
  ],
};

const confirmed: ResearchCardEntry = {
  found: true,
  split: "tune",
  passageIndex: 1,
  quoteA: "The bridge opened to traffic in 1843.",
  quoteB: "The bridge was completed and opened in 1847.",
  question: "When did the bridge open?",
  answerA: "1843",
  answerB: "1847",
  answerKind: "year",
  shareable: true,
  problems: [],
  confidence: 0.9,
  explanation: "The two pages give different opening years.",
};

describe("research cards", () => {
  test("hides a benchmark item Ember has not confirmed", () => {
    assert.equal(buildResearchCard(item, 0), null);
    assert.equal(
      buildResearchCard(item, 0, { x: { found: false, split: "tune", shareable: false, problems: ["not confirmed"] } }),
      null
    );
  });

  test("builds the card from the exact passage and sentence Ember confirmed", () => {
    const card = buildResearchCard(item, 0, { x: confirmed });
    assert.ok(card);
    assert.equal(card.titleB, "Test County");
    assert.equal(card.quoteB, "The bridge was completed and opened in 1847.");
    assert.equal(card.question, "When did the bridge open?");
    assert.equal(card.answerA, "1843");
    assert.equal(card.answerB, "1847");
    assert.equal(card.shareable, true);
  });

  test("keeps a confirmed card that failed the gate, without question or answers", () => {
    const card = buildResearchCard(item, 0, {
      x: { ...confirmed, shareable: false, question: "", answerA: "", answerB: "", problems: ["answers are different kinds"] },
    });
    assert.ok(card);
    assert.equal(card.shareable, false);
    assert.equal(card.question, undefined);
    assert.equal(card.answerA, undefined);
  });

  test("matches seed titles case-insensitively", () => {
    assert.equal(normalizeTitle("  Broccoli,  You Too?"), "broccoli, you too?");
  });

  test("finds no seed cards for an article outside the benchmark", async () => {
    assert.deepEqual(await findSeedCards("an article that is not in the benchmark"), []);
  });
});

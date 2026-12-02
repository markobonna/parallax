import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { answerShape, checkCard, normalizeAnswer, splitFor } from "./card";

// Each failing case below is a real card the old pipeline published.
describe("card gate", () => {
  test("rejects answers of different kinds (a year against a name)", () => {
    const r = checkCard(
      { question: "When was The Vanity of Human Wishes written?", answerA: "1749", answerB: "Samuel Johnson" },
      'The poem "The Vanity of Human Wishes" was written in 1749.',
      "The Vanity of Human Wishes is a poem by the English author Samuel Johnson."
    );
    assert.equal(r.shareable, false);
    assert.ok(r.problems.includes("answers are different kinds"));
    assert.equal(r.question, "");
  });

  test("rejects a year against a count, and a team against a span of years", () => {
    assert.equal(
      checkCard(
        { question: "How many children did Infanta Amalia have?", answerA: "1865", answerB: "five" },
        "Infanta Amalia moved to Munich after marrying in 1865.",
        "Isabella was one of five children born to Prince Adalbert and Infanta Amalia."
      ).shareable,
      false
    );
    assert.ok(
      checkCard(
        { question: "Which team did Saad Abdulrahman play for?", answerA: "Al-Rayyan", answerB: "2005–2016" },
        "Saad Abdulrahman played for Al-Rayyan at the FIBA Asia Champions Cup.",
        "Saad Abdulrahman played from 2005–2016."
      ).problems.includes("answers are different kinds")
    );
  });

  test("rejects the same value written two ways", () => {
    assert.ok(
      checkCard(
        { question: "How many herbs and spices are in the recipe?", answerA: "eleven", answerB: "11" },
        "The recipe uses eleven herbs and spices.",
        "The recipe has 11 herbs and spices."
      ).problems.includes("answers are the same")
    );
    assert.ok(
      checkCard(
        { question: "When was the treatise published?", answerA: "1802 to 1817", answerB: "1802–1817" },
        "The treatise was published from 1802 to 1817.",
        "It appeared in volumes, 1802–1817."
      ).problems.includes("answers are the same")
    );
  });

  test("rejects an answer that only adds detail to the other", () => {
    assert.ok(
      checkCard(
        { question: "When was the party renamed?", answerA: "1946", answerB: "October 1946" },
        "The party was renamed in 1946.",
        "The party took its new name in October 1946."
      ).problems.includes("one answer contains the other")
    );
  });

  test("rejects answers at different detail (first live run)", () => {
    const date = checkCard(
      { question: "When did Prince Adalbert marry Infanta Amalia?", answerA: "1865", answerB: "25 August 1856" },
      "Prince Adalbert married Infanta Amalia of Spain in 1865.",
      "On 25 August 1856 he married Infanta Amalia of Spain."
    );
    assert.ok(date.problems.includes("answers at different detail"));
    const ordinal = checkCard(
      { question: "What place did Cosmin Radu finish at Euro 2018?", answerA: "10th place", answerB: "11" },
      "Radu helped the team to 10th place at Euro 2018.",
      "Romania finished 11 at the 2018 European Championships."
    );
    assert.ok(ordinal.problems.includes("answers at different detail"));
    const fixed = checkCard(
      { question: "When did Prince Adalbert marry Infanta Amalia?", answerA: "1865", answerB: "1856" },
      "Prince Adalbert married Infanta Amalia of Spain in 1865.",
      "On 25 August 1856 he married Infanta Amalia of Spain."
    );
    assert.equal(fixed.shareable, true);
  });

  test("accepts a clean two-value conflict", () => {
    const r = checkCard(
      { question: "Until when did Hyacinthe Libelli serve as Archbishop of Avignon?", answerA: "1684", answerB: "1686", answerKind: "year" },
      "Hyacinthe Libelli served as Archbishop of Avignon until 1684.",
      "Libelli remained archbishop until his death in 1686."
    );
    assert.equal(r.shareable, true);
    assert.deepEqual(r.problems, []);
    assert.equal(r.answerKind, "year");
  });

  test("keeps single-letter differences distinct", () => {
    const r = checkCard(
      { question: "Which battery served in the airborne division?", answerA: "Battery C", answerB: "Battery A" },
      "Battery C of the 320th Artillery served in the airborne division.",
      "Battery A of the 320th served with the airborne division."
    );
    assert.equal(r.shareable, true);
  });

  test("rejects invented, long, or leaking answers and questions", () => {
    const quoteA = "The bridge opened to traffic in 1843.";
    const quoteB = "The bridge was completed and opened in 1847.";
    assert.ok(
      checkCard({ question: "When did the bridge open?", answerA: "1843", answerB: "1849" }, quoteA, quoteB).problems.includes(
        "answer not copied from its quote"
      )
    );
    assert.ok(
      checkCard(
        { question: "In which exact year did the long-planned bridge over the river finally open to traffic?", answerA: "1843", answerB: "1847" },
        quoteA,
        quoteB
      ).problems.includes("question too long")
    );
    assert.ok(
      checkCard({ question: "Did the bridge open in 1843?", answerA: "1843", answerB: "1847" }, quoteA, quoteB).problems.includes(
        "question gives away an answer"
      )
    );
    assert.ok(checkCard({ question: "", answerA: "", answerB: "" }, quoteA, quoteB).problems.includes("no question"));
  });

  test("normalizes and classifies answers in plain code", () => {
    assert.equal(normalizeAnswer("St. Columba"), "saint columba");
    assert.equal(normalizeAnswer("1,200"), "1200");
    assert.equal(answerShape("late 2017"), "time");
    assert.equal(answerShape("five"), "number");
    assert.equal(answerShape("Red Bull"), "text");
  });

  test("splits cards into stable tune and holdout halves", () => {
    assert.equal(splitFor("dev-001"), splitFor("dev-001"));
    const halves = new Set(Array.from({ length: 40 }, (_, i) => splitFor(`dev-${i}`)));
    assert.deepEqual([...halves].sort(), ["holdout", "tune"]);
  });

  test("a year range against a year is the same detail (live run: Ford hydraulic brakes)", () => {
    const r = checkCard(
      { question: "When did Ford cars get hydraulic brakes?", answerA: "1935–1936", answerB: "1939" },
      "Ford automobiles did not adopt hydraulic brakes and all-metal roofs until 1935–1936.",
      "Hydraulic brakes were added to Ford cars in 1939."
    );
    assert.equal(r.shareable, true, r.problems.join("; "));
  });
});


import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { findClashes, sentencesOf, valuesOf, type ClashSentence } from "./clash";

const side = (texts: string[], page: number): ClashSentence[] =>
  texts.map((text) => ({ text, section: "Lead", page }));

describe("clash finder", () => {
  test("pulls exact values: full dates over bare years, ordinals, counts", () => {
    const v = valuesOf("On 25 August 1856 he married Infanta Amalia, and the team finished 10th with 7 league titles.");
    assert.deepEqual(
      v.map((x) => [x.text, x.kind]),
      [
        ["25 August 1856", "day"],
        ["10th", "ordinal"],
        ["7", "number"],
      ]
    );
  });

  test("skips ranges, decades, lifespans and counts that look like years", () => {
    const kinds = (s: string) => valuesOf(s).map((x) => `${x.text}:${x.kind}`);
    assert.deepEqual(kinds("He was a professor from 1964 to 1987."), []);
    assert.deepEqual(kinds("It ran 1802–1817 and peaked in the 1990s."), []);
    assert.deepEqual(kinds("Jean Rondelet (4 June 1743 – 25 September 1829) was a theorist."), []);
    assert.deepEqual(kinds("The army had 1500 troops."), ["1500:number"]);
  });

  test("finds a same-subject year clash and copies both values", () => {
    const clashes = findClashes(
      side(["Charles Dickens was born in Portsmouth in 1812."], -1),
      side(["Charles Dickens was born in London in 1815.", "He wrote many novels."], 0),
      { limit: 5 }
    );
    assert.equal(clashes.length, 1);
    assert.equal(clashes[0].valueA.text, "1812");
    assert.equal(clashes[0].valueB.text, "1815");
  });

  test("finds a count clash only when both count the same thing", () => {
    const same = findClashes(
      side(["Rhinolophus has about 106 species."], -1),
      side(["The family Rhinolophidae has a single genus, Rhinolophus, containing 92 species."], 0),
      { limit: 5 }
    );
    assert.equal(same.length, 1);
    assert.deepEqual([same[0].valueA.text, same[0].valueB.text], ["106", "92"]);
    const different = findClashes(
      side(["Mainz Central Station is one of the 21 busiest stations in Germany."], -1),
      side(["Mainz Central Station serves 350,000 passengers each day."], 0),
      { limit: 5 }
    );
    assert.equal(different.length, 0);
  });

  test("ignores sentences with no shared name, and dates of unrelated events", () => {
    assert.equal(
      findClashes(
        side(["London held 8 million residents in 1900."], -1),
        side(["Manchester held 9 million residents in 1910."], 0),
        { limit: 5 }
      ).length,
      0
    );
    assert.equal(
      findClashes(
        side(["Howard Brown appeared on the show Hypothetical in 2021."], -1),
        side(["Kenneth Howard Brown wrote the play The Brig in 1963."], 0),
        { limit: 5 }
      ).length,
      0
    );
  });

  test("splits sentences without breaking on abbreviations or initials", () => {
    assert.deepEqual(
      sentencesOf("St. Paul's Cathedral was rebuilt by Sir Christopher Wren after 1666. J. R. R. Tolkien was born in 1892 in Bloemfontein."),
      [
        "St. Paul's Cathedral was rebuilt by Sir Christopher Wren after 1666.",
        "J. R. R. Tolkien was born in 1892 in Bloemfontein.",
      ]
    );
  });

  test("pairs two accounts that give the same date for the same event", async () => {
    const { findSameEvents } = await import("./clash");
    const events = findSameEvents(
      side(["The Major Henderson incident occurred on 30 June 1975 at the Joint Security Area."], -1),
      side(
        [
          "Major Henderson Incident – On June 30, 1975, a North Korean journalist verbally accosted Major W. D. Henderson.",
          "On 18 August 1976 the axe murder incident took place at the Joint Security Area.",
        ],
        0
      ),
      { limit: 4 }
    );
    assert.equal(events.length, 1);
    assert.equal(events[0].date.text, "30 June 1975");
    assert.match(events[0].b.text, /June 30, 1975/);
  });

  test("a hunch finds the matching sentences on both pages, widened to related words", async () => {
    const { findHintPairs, hintTerms } = await import("./clash");
    assert.ok(hintTerms("his birth year").includes("born"));
    const pairs = findHintPairs(
      "his birth year",
      side(["Charles Dickens was born in Portsmouth.", "Charles Dickens wrote fifteen novels."], -1),
      side(["Charles Dickens was born on 7 February 1812.", "Charles Dickens lived in London."], 0),
      { limit: 4 }
    );
    assert.equal(pairs.length, 1);
    assert.match(pairs[0].a.text, /born in Portsmouth/);
    assert.match(pairs[0].b.text, /born on 7 February 1812/);
  });
});


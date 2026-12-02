import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { retrieveFromPages, searchQueryFor } from "./retrieve";
import type { Article } from "./wikipedia";

function page(title: string, text: string): Article {
  return {
    lang: "en",
    title,
    pageid: 1,
    revid: 1,
    timestamp: "",
    url: `https://en.wikipedia.org/wiki/${title.replace(/ /g, "_")}`,
    extract: text,
    wikitext: "",
    sections: [{ heading: "Lead", paragraphs: [text] }],
  };
}

describe("evidence retrieval", () => {
  test("the backup search keeps what identifies the event, years included", () => {
    const q = searchQueryFor("Michael Jordan played for the Chicago Bulls in 1996.");
    assert.match(q, /1996/);
    assert.match(q, /Jordan/);
    assert.match(q, /Bulls/);
  });

  test("ranks the passage about the same fact first", () => {
    const { perFact } = retrieveFromPages(
      [{ text: "Rhinolophus has about 106 species of horseshoe bats." }],
      [
        page("Bat", "Bats are mammals of the order Chiroptera. They are the only mammals capable of true flight."),
        page(
          "List of rhinolophids",
          "The family Rhinolophidae consists of a single genus, Rhinolophus, containing 92 species of horseshoe bats."
        ),
      ]
    );
    assert.equal(perFact[0][0].title, "List of rhinolophids");
    assert.equal(perFact[0][0].n, 1);
  });
});

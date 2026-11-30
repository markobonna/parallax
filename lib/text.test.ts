import { test } from "node:test";
import assert from "node:assert/strict";

import { defaultEditionLangs } from "./langs";
import { parseWikiUrl, revisionUrl } from "./wikipedia";

test("accepts any Wikipedia language edition", () => {
  assert.deepEqual(parseWikiUrl("https://en.wikipedia.org/wiki/Ada_Lovelace"), {
    lang: "en",
    title: "Ada Lovelace",
  });
  assert.deepEqual(
    parseWikiUrl("https://en.m.wikipedia.org/wiki/World_War_I#Casualties"),
    { lang: "en", title: "World War I" }
  );
  assert.deepEqual(parseWikiUrl("https://fr.wikipedia.org/wiki/Londres"), {
    lang: "fr",
    title: "Londres",
  });
  assert.equal(
    parseWikiUrl("https://zh.wikipedia.org/wiki/%E4%BC%A6%E6%95%A6").lang,
    "zh"
  );
  assert.equal(
    parseWikiUrl("https://ja.wikipedia.org/wiki/%E3%83%AD%E3%83%B3%E3%83%89%E3%83%B3").title,
    "ロンドン"
  );
  assert.throws(
    () => parseWikiUrl("https://example.com/wiki/Paris"),
    /Wikipedia article URL/
  );
  assert.deepEqual(
    defaultEditionLangs(["ja", "fr", "en", "de", "xx"], "en", 8),
    ["fr", "de", "ja"]
  );
  assert.ok(
    revisionUrl("https://de.wikipedia.org/wiki/London", 12).startsWith(
      "https://de.wikipedia.org/w/index.php?oldid=12"
    )
  );
});

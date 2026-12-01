import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { defaultEditionLangs } from "./langs";
import { heuristicJudgment } from "./mock-ember";
import { pairPrompt, pairVariable, stableArticlePrefix } from "./prompts";
import { answerAppears, normalizeQuote, quoteAppears } from "./text";
import { parseWikiUrl, revisionUrl } from "./wikipedia";

describe("quotes and prompts", () => {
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

test("keeps the article text as a shared prefix", () => {
  const article = {
    lang: "en",
    title: "Ada Lovelace",
    url: "https://en.wikipedia.org/wiki/Ada_Lovelace",
    modelText: "Ada Lovelace wrote the first algorithm.\nShe worked with Charles Babbage.",
  };
  const prefix = stableArticlePrefix(article, { crossLingual: false });
  const claimA = {
    text: "Lovelace wrote the first algorithm.",
    quote: "wrote the first algorithm",
    section: "Lead",
  };
  const passageA = {
    text: "Babbage designed the Analytical Engine in 1837.",
    title: "Charles Babbage",
    url: "https://en.wikipedia.org/wiki/Charles_Babbage",
  };
  const first = pairPrompt(article, { crossLingual: false }, claimA, passageA);
  const second = pairPrompt(
    article,
    { crossLingual: false },
    {
      text: "Lovelace worked with Babbage.",
      quote: "worked with Charles Babbage",
      section: "Lead",
    },
    {
      text: "The Analytical Engine was never completed.",
      title: "Analytical Engine",
      url: "https://en.wikipedia.org/wiki/Analytical_Engine",
    }
  );
  assert.equal(first, `${prefix}\n\n${pairVariable(claimA, passageA)}`);
  assert.notEqual(first, second);
  assert.ok(first.startsWith(prefix));
  assert.ok(second.startsWith(prefix));
  assert.ok(prefix.includes(article.modelText));
  assert.ok(!prefix.includes("PAIR TO JUDGE"));
  assert.ok(first.includes("PAIR TO JUDGE"));
});

test("matches non-Latin quotes after Arabic and fullwidth normalization", () => {
  const pageAr =
    "يعيش في المدينة حوالي 8.4 مليون نسمة، منهم حوالي 2.7 في أحياء لندن الداخلية.";
  assert.equal(quoteAppears(pageAr.replace("لندن", "لَندن"), pageAr), true);
  const pageJa =
    "ロンドン大都市圏は2018年時点で約890万8千人の人口を擁している。";
  assert.equal(quoteAppears(pageJa.replace("8", "８"), pageJa), true);
  assert.equal(normalizeQuote("８"), "8");
});

test("accepts a verbatim quote after whitespace and dash normalization", () => {
  const page = "The tower — completed in 1889 — stands in Paris.";
  assert.equal(
    quoteAppears("tower   -\ncompleted\tin 1889  -  stands", page),
    true
  );
  assert.equal(
    quoteAppears("the eiffel tower was built in 1925 instead", page),
    false
  );
  assert.equal(quoteAppears("too short", "this page says too short words"), false);
});

test("normalizes curly quotes", () => {
  assert.equal(normalizeQuote("‘single’"), "'single'");
  assert.equal(normalizeQuote("“double”"), '"double"');
  assert.equal(normalizeQuote("‛prime′"), "'prime'");
});

test("detects a single-year clash and ignores a shared year", () => {
  const clash = heuristicJudgment(
    "Victor Marlowe founded the club in 1887.",
    "Victor Marlowe founded the club in 1889."
  );
  assert.equal(clash.contradicts, true);
  const agreed = heuristicJudgment(
    "Victor Marlowe founded the club in 1887.",
    "Victor Marlowe founded the club in 1887."
  );
  assert.equal(agreed.contradicts, false);
});

test("accepts a short answer only when it is a verbatim slice of its quote", () => {
  const quote = "Broccoli, You Too? won the award for “Song is Universal.”";
  assert.equal(answerAppears("Song is Universal", quote), true);
  assert.equal(answerAppears("Universal Song", quote), false);
  assert.equal(answerAppears("", quote), false);
  assert.equal(answerAppears("song is universal and everybody knows it " + "x".repeat(60), quote), false);
});
});

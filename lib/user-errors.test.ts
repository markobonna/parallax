import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { explainError } from "./user-errors";

// Real messages the server or the browser can produce.
describe("user errors", () => {
  const cases: [string, RegExp, boolean, boolean][] = [
    ["Muse Ember could not read the article's facts: Ember retryable status 404: The requested model was not found.", /refusing requests/, true, true],
    ['"example.com" is not a Wikipedia edition host. Not a Wikipedia article URL. Try …', /isn't a Wikipedia article link/, false, false],
    ["Paste a Wikipedia article URL.", /isn't a Wikipedia article link/, false, false],
    ['No en.wikipedia article titled "Xyzzy".', /couldn't find that article/, false, false],
    ["A run is already running for this client.", /already have a check running/, true, false],
    ["The hourly run limit (10) was reached, try again later.", /limit of checks per hour/, false, true],
    ["Live Ember checks need MODEL_API_KEY. Add it to .env.local", /switched off/, false, true],
    ["Ember rejected MODEL_API_KEY. Check the key on dev.meta.ai.", /switched off/, false, true],
    ["The check was cut off before it finished.", /longer than our web host allows/, true, true],
    ["Wikipedia API HTTP 429", /Wikipedia is busy/, true, false],
    ["Ember retryable status 503: overloaded", /had a hiccup/, true, true],
    ["Ember returned invalid JSON: {", /had a hiccup/, true, true],
    ["Failed to fetch", /couldn't reach the site/, true, false],
    ["Check failed (500).", /Something went wrong/, true, false],
  ];
  for (const [raw, expected, retry, download] of cases) {
    test(raw.slice(0, 50), () => {
      const e = explainError(raw);
      assert.match(e.message, expected);
      assert.equal(e.retry, retry);
      assert.equal(e.download, download, "download sentence");
    });
  }
});

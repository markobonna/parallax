import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { cn } from "./utils";

describe("cn", () => {
  it("joins class names", () => {
    assert.equal(cn("a", "b"), "a b");
  });

  it("lets tailwind-merge resolve conflicts", () => {
    assert.equal(cn("px-2", "px-4"), "px-4");
  });

  it("drops falsy conditionals", () => {
    assert.equal(cn("a", false && "b", "c"), "a c");
  });
});

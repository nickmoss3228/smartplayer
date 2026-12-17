import { describe, expect, it } from "vitest";
import { isRightPick } from "./gapFill";

describe("isRightPick", () => {
  it("matches the lowercase option to the answer as written", () => {
    expect(isRightPick("london", "London")).toBe(true);
    expect(isRightPick("flat", "flat")).toBe(true);
  });
  it("rejects another option", () => {
    expect(isRightPick("shop", "flat")).toBe(false);
  });
  it("ignores surrounding spaces", () => {
    expect(isRightPick("flat", " Flat ")).toBe(true);
  });
});

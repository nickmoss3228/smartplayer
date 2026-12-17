import { describe, expect, it } from "vitest";
import { editDistance, judgeDictation, normalizeSpelling } from "./dictation";

describe("normalizeSpelling", () => {
  it("trims, lowercases and collapses spaces", () => {
    expect(normalizeSpelling("  Local   SHOP ")).toBe("local shop");
  });

  it("ignores . , ! ?", () => {
    expect(normalizeSpelling("Flat!")).toBe("flat");
    expect(normalizeSpelling("hello, world.")).toBe("hello world");
  });

  it("treats curly and straight apostrophes alike", () => {
    expect(normalizeSpelling("it’s")).toBe(normalizeSpelling("it's"));
  });
});

describe("editDistance", () => {
  it("counts single-letter edits", () => {
    expect(editDistance("flat", "flat")).toBe(0);
    expect(editDistance("flat", "flit")).toBe(1);
    expect(editDistance("flat", "flats")).toBe(1);
    expect(editDistance("flat", "fat")).toBe(1);
    expect(editDistance("flat", "fiat")).toBe(1);
    expect(editDistance("kitten", "sitting")).toBe(3);
    expect(editDistance("", "abc")).toBe(3);
  });
});

describe("judgeDictation", () => {
  it("accepts an exact answer, whatever the case, spacing or punctuation", () => {
    expect(judgeDictation("Local  shop.", "local shop").kind).toBe("exact");
    expect(judgeDictation("it's", "it’s").kind).toBe("exact");
  });

  it("calls an empty answer wrong", () => {
    expect(judgeDictation("   ", "flat").kind).toBe("wrong");
  });

  it("accepts one wrong letter in a word of 5+ letters, and marks it", () => {
    expect(judgeDictation("aparment", "apartment")).toEqual({ kind: "close", mark: 4 });
    expect(judgeDictation("kitchin", "kitchen")).toEqual({ kind: "close", mark: 5 });
  });

  it("marks a missing letter at the place it belongs", () => {
    expect(judgeDictation("aprtment", "apartment")).toEqual({ kind: "close", mark: 2 });
  });

  it("accepts an extra letter but has nothing to mark", () => {
    expect(judgeDictation("kitchens", "kitchen")).toEqual({ kind: "close", mark: null });
  });

  it("does not forgive a typo in a short word", () => {
    expect(judgeDictation("flit", "flat").kind).toBe("wrong");
    expect(judgeDictation("flaat", "flat").kind).toBe("wrong");
  });

  it("does not forgive two letters", () => {
    expect(judgeDictation("kotchon", "kitchen").kind).toBe("wrong");
  });

  it("maps the mark to the original string when it has capitals or punctuation", () => {
    expect(judgeDictation("Londn", "London!")).toEqual({ kind: "close", mark: 4 });
  });

  it("counts letters, not spaces, for the typo rule", () => {
    expect(judgeDictation("local shap", "local shop")).toEqual({ kind: "close", mark: 8 });
    expect(judgeDictation("a b", "a c").kind).toBe("wrong");
  });
});

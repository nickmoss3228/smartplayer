import { describe, expect, it } from "vitest";
import { segmentFor } from "./usePhraseReplay";

const markers = [0.1, 2.5, 4.5, 6.4, 9.4];

describe("segmentFor", () => {
  it("runs from the question's marker to the next one", () => {
    expect(segmentFor(4.5, markers)).toEqual({ start: 4.5, end: 6.4 });
  });

  it("runs to the end of the track from the last marker", () => {
    expect(segmentFor(9.4, markers)).toEqual({ start: 9.4, end: null });
  });

  it("treats 0 as not set", () => {
    expect(segmentFor(0, markers)).toBeNull();
    expect(segmentFor(undefined, markers)).toBeNull();
  });

  it("does not depend on marker order", () => {
    expect(segmentFor(2.5, [6.4, 0.1, 4.5, 2.5])).toEqual({ start: 2.5, end: 4.5 });
  });
});

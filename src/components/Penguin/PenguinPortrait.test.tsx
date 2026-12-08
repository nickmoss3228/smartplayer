import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PenguinPortrait from "./PenguinPortrait";
import { portraitUrl } from "./portraits";

const look = { color: "pink", hat: "crown", shoes: null, outfit: null };

describe("PenguinPortrait", () => {
  it("picks the portrait of the colour and hat", () => {
    expect(portraitUrl(look)).toContain("pink_crown");
    expect(portraitUrl({ color: "black", hat: null })).toContain("black_none");
  });

  it("ignores shoes and clothes", () => {
    expect(portraitUrl({ ...look, shoes: "skates", outfit: "cape" })).toBe(portraitUrl(look));
  });

  it("falls back to the plain portrait of the colour, then to blue", () => {
    expect(portraitUrl({ color: "white", hat: "nosuchhat" })).toContain("white_none");
    expect(portraitUrl({ color: "green", hat: null })).toContain("blue_none");
    expect(portraitUrl(null)).toContain("blue_none");
  });

  it("renders an image of it", () => {
    const html = renderToStaticMarkup(<PenguinPortrait look={look} size={40} />);
    expect(html).toContain("pink_crown");
    expect(html).toContain("width:40px");
  });
});

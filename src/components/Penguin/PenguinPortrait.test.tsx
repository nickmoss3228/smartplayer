import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PenguinPortrait from "./PenguinPortrait";
import { levelPortraitUrl, portraitUrl } from "./portraits";

const look = { color: "pink", hat: "crown", shoes: null, outfit: null };

describe("PenguinPortrait", () => {
  it("shows the plain new penguin whatever he was dressed in ", () => {
    expect(portraitUrl(look)).toContain("penguin_portrait");
    expect(portraitUrl(null)).toBe(portraitUrl(look));
  });

  it("shows the avatar of a level, and a different one for each", () => {
    const urls = Array.from({ length: 13 }, (_, n) => levelPortraitUrl(n));
    expect(new Set(urls).size).toBe(13);
    expect(levelPortraitUrl(99)).toBe(urls[12]);
    expect(renderToStaticMarkup(<PenguinPortrait look={look} level={9} />)).toContain("level_9");
  });

  it("renders an image of it", () => {
    const html = renderToStaticMarkup(<PenguinPortrait look={look} size={40} />);
    expect(html).toContain("penguin_portrait");
    expect(html).toContain("width:40px");
  });
});

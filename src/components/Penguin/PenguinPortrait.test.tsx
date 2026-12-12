import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PenguinPortrait from "./PenguinPortrait";
import { portraitUrl } from "./portraits";

const look = { color: "pink", hat: "crown", shoes: null, outfit: null };

describe("PenguinPortrait", () => {
  it("shows the plain new penguin whatever he was dressed in (the wardrobe is off)", () => {
    expect(portraitUrl(look)).toContain("penguin_portrait");
    expect(portraitUrl(null)).toBe(portraitUrl(look));
  });

  it("renders an image of it", () => {
    const html = renderToStaticMarkup(<PenguinPortrait look={look} size={40} />);
    expect(html).toContain("penguin_portrait");
    expect(html).toContain("width:40px");
  });
});

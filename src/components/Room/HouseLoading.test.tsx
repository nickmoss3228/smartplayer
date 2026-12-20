// @vitest-environment jsdom
//
// The /house loading screen: a known progress shows as a filled bar and a
// percentage, an unknown one as a running bar, and "leaving" fades it out.

import { describe, it, expect, afterEach } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "../../locales/en/translation.json";
import HouseLoading from "./HouseLoading";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

i18n.use(initReactI18next).init({
  lng: "en",
  resources: { en: { translation: en } },
  interpolation: { escapeValue: false },
});

let root: Root | null = null;
let host: HTMLDivElement | null = null;

function show(el: React.ReactElement) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root!.render(el));
  return host;
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

describe("HouseLoading", () => {
  it("shows the progress it is given", () => {
    const el = show(<HouseLoading progress={42.4} />);
    const bar = el.querySelector('[role="progressbar"]')!;
    expect(bar.getAttribute("aria-valuenow")).toBe("42");
    expect(el.textContent).toContain("42%");
    expect(el.textContent).toContain("Getting the house ready");
    expect(el.querySelector('[role="status"]')!.className).toContain("opacity-100");
  });

  it("runs the bar on its own while nothing is known", () => {
    const el = show(<HouseLoading />);
    const bar = el.querySelector('[role="progressbar"]')!;
    expect(bar.hasAttribute("aria-valuenow")).toBe(false);
    expect(el.querySelector(".house-loading-run")).not.toBeNull();
    expect(el.textContent).not.toContain("%");
  });

  it("fades out when leaving", () => {
    const el = show(<HouseLoading progress={100} leaving />);
    const status = el.querySelector('[role="status"]')!;
    expect(status.className).toContain("opacity-0");
    expect(status.getAttribute("aria-busy")).toBe("false");
  });
});

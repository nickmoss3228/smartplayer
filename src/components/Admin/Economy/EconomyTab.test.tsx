// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_ECONOMY, type Economy } from "../../../modules/experience/math";
import EconomyTab from "./EconomyTab";
import { setLanguage } from "../../../i18n";
import "../../../i18nStudio";

const api = vi.hoisted(() => ({
  fetchAdminEconomy: vi.fn(),
  saveAdminEconomy: vi.fn(),
  fetchEconomyParts: vi.fn(),
}));
vi.mock("../../../services/adminServices", () => api);

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, container: HTMLDivElement;

const saved: Economy = { ...DEFAULT_ECONOMY, sentenceXp: { short: 12, long: 20 } };
const response = (economy: Economy) => ({
  economy, defaults: DEFAULT_ECONOMY, updatedAt: "2026-12-20T10:00:00.000Z", updatedBy: "nick",
});

const input = (name: string) => container.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
const button = (label: string) =>
  [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === label)!;
const cells = (row: string) =>
  [...container.querySelectorAll(`tr[data-row="${row}"] td`)].map((cell) => cell.textContent);
const type = async (el: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

beforeEach(async () => {
  await setLanguage("en");
  api.fetchAdminEconomy.mockResolvedValue(response(saved));
  api.saveAdminEconomy.mockImplementation(async (_token: string, economy: Economy) => response(economy));
  api.fetchEconomyParts.mockResolvedValue([
    {
      difficulty: "easy", storyId: "leo", title: "Leo", partNumber: 1, sentenceSeconds: [2, 6],
      markerCount: 3, quizzes: { audio: true, vocab: false, comic: false },
    },
    {
      difficulty: "easy", storyId: "leo", title: "Leo", partNumber: 2, sentenceSeconds: [],
      markerCount: 0, quizzes: { audio: false, vocab: false, comic: false },
    },
  ]);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(<EconomyTab token="tok" />));
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.clearAllMocks();
});

describe("EconomyTab", () => {
  it("renders the saved values and the maths of each part", () => {
    expect(input("shortXp").value).toBe("12");
    expect(input("level-12-xp").value).toBe("12000");
    expect(input("sosXp").value).toBe("10");
    expect(input("sosMilk").value).toBe("1");
    expect(container.textContent).toContain("by nick");
    expect(container.querySelector('[data-testid="ladder-total"]')!.textContent).toContain("78,000 XP");
    expect(container.textContent).toContain("1 short, 2 long");
    expect(container.textContent).toContain("no markers: counts as one sentence");
    expect(button("Save changes").disabled).toBe(true);
  });

  it("recomputes the maths as soon as a value changes", async () => {
    expect(cells("short-2")).toEqual(["24", "36", "60"]);
    await type(input("shortXp"), "30");
    expect(cells("short-2")).toEqual(["60", "90", "150"]);
    expect(cells("xp-sos")).toEqual(["10", "15", "25"]);
    expect(cells("milk-sos")).toEqual(["1", "2", "3"]);
    await type(input("sosXp"), "20");
    await type(input("sosMilk"), "2");
    expect(cells("xp-sos")).toEqual(["20", "30", "50"]);
    expect(cells("milk-sos")).toEqual(["2", "3", "5"]);
    expect(api.saveAdminEconomy).not.toHaveBeenCalled();
  });

  it("disables Save while a value is invalid", async () => {
    await type(input("shortXp"), "1.5");
    expect(button("Save changes").disabled).toBe(true);
    expect(container.textContent).toContain("Whole numbers only.");
    await type(input("shortXp"), "");
    expect(button("Save changes").disabled).toBe(true);
    await type(input("shortXp"), "11");
    expect(button("Save changes").disabled).toBe(false);
    await type(input("sosMilk"), "1.5");
    expect(button("Save changes").disabled).toBe(true);
    await type(input("sosMilk"), "1");
    await type(input("laterMin"), "9");
    expect(button("Save changes").disabled).toBe(true);
  });

  it("sends the whole economy on Save", async () => {
    await type(input("shortXp"), "15");
    await type(input("sosXp"), "12");
    await act(async () => button("Save changes").click());
    expect(api.saveAdminEconomy).toHaveBeenCalledWith("tok", {
      ...saved,
      sentenceXp: { short: 15, long: 20 },
      sos: { xp: 12, milk: 1 },
    });
    expect(container.querySelector('[role="status"]')!.textContent).toBe("Saved");
    expect(button("Save changes").disabled).toBe(true);
  });

  it("fills the form with the defaults and still needs Save", async () => {
    await act(async () => button("Reset to defaults").click());
    expect(input("shortXp").value).toBe("10");
    expect(api.saveAdminEconomy).not.toHaveBeenCalled();
    expect(button("Save changes").disabled).toBe(false);
    await act(async () => button("Discard changes").click());
    expect(input("shortXp").value).toBe("12");
  });
});

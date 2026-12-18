// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TestItem, TestItemSummary } from "../../../services/testBankServices";
import TestBankTab from "./TestBankTab";
import { setLanguage } from "../../../i18n";
import "../../../i18nStudio";

const api = vi.hoisted(() => ({
  fetchTestItems: vi.fn(),
  fetchTestItem: vi.fn(),
  createTestItem: vi.fn(),
  saveTestItem: vi.fn(),
  uploadTestItemAudio: vi.fn(),
  setTestItemStatus: vi.fn(),
  deleteTestItem: vi.fn(),
}));
vi.mock("../../../services/testBankServices", async () => ({
  ...(await vi.importActual<typeof import("../../../services/testBankServices")>("../../../services/testBankServices")),
  ...api,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, container: HTMLDivElement;

const summary = (over: Partial<TestItemSummary> = {}): TestItemSummary => ({
  id: "i1", level: "A1", status: "draft", source: "manual", title: "At the cafe", genre: "dialogue",
  topic: "food", hasAudio: true, durationSeconds: 75, taskCount: 1, problemCount: 2,
  approvedAt: null, approvedBy: null, createdAt: "2026-12-01", updatedAt: "2026-12-01", ...over,
});
const full = (over: Partial<TestItem> = {}): TestItem => ({
  ...summary(), script: "Hello", audioUrl: "https://x.test/a.mp3", problems: [],
  tasks: [{ id: "q1", kind: "quiz", question: "Why?", options: ["a", "b", "c", "d"], answer: 0 }],
  ...over,
});

const setup = async (item: TestItem) => {
  api.fetchTestItems.mockResolvedValue({
    items: [summary({ id: item.id, status: item.status, problemCount: item.problems.length })],
    counts: [{ level: "A1", status: item.status, count: 4 }],
  });
  api.fetchTestItem.mockResolvedValue(item);
  await act(async () => root.render(<TestBankTab token="tok" />));
};
const openFirst = async () => {
  const button = container.querySelector<HTMLButtonElement>("div.space-y-2 button")!;
  await act(async () => button.click());
};
const button = (label: string) =>
  [...container.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);
const type = async (el: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

beforeEach(async () => {
  await setLanguage("en");
  Object.values(api).forEach((f) => f.mockReset());
  vi.stubGlobal("confirm", vi.fn(() => true));
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("TestBankTab", () => {
  it("lists items with the counts table and the problem count of a draft", async () => {
    await setup(full({ problems: [{ task: null, code: "noAudio" }, { task: null, code: "noTitle" }] }));
    expect(api.fetchTestItems).toHaveBeenCalledWith("tok", { level: undefined, status: undefined });
    const text = container.textContent ?? "";
    expect(text).toContain("At the cafe");
    expect(text).toContain("1:15");
    expect(text).toContain("2 problems");
    expect(container.querySelector("table")?.textContent).toContain("4");
  });

  it("shows a draft's problems as translated text and blocks Approve", async () => {
    await setup(full({
      problems: [
        { task: null, code: "noAudio" },
        { task: null, code: "tooFewTasks", params: { min: 3, count: 1, level: "A1", kinds: "quiz, words" } },
      ],
    }));
    await openFirst();
    expect(api.fetchTestItem).toHaveBeenCalledWith("tok", "i1");
    const text = container.textContent ?? "";
    expect(text).toContain("There is no audio.");
    expect(text).toContain("Level A1 needs at least 3 tasks");
    expect(text).not.toContain("tooFewTasks");
    expect((button("Approve") as HTMLButtonElement).disabled).toBe(true);
  });

  it("approves a draft with no problems", async () => {
    await setup(full());
    api.setTestItemStatus.mockResolvedValue(full({ status: "approved" }));
    await openFirst();
    expect(container.textContent).toContain("ready to approve");
    const approve = button("Approve") as HTMLButtonElement;
    expect(approve.disabled).toBe(false);
    await act(async () => approve.click());
    expect(api.setTestItemStatus).toHaveBeenCalledWith("tok", "i1", "approved");
  });

  it("makes an approved item read-only", async () => {
    await setup(full({ status: "approved", approvedAt: "2026-12-02" }));
    await openFirst();
    expect(container.textContent).toContain("read-only");
    expect(button("Return to draft")).toBeDefined();
    expect(button("Save")).toBeUndefined();
    const fields = [...container.querySelectorAll<HTMLInputElement>('input[type="text"], textarea')];
    expect(fields.length).toBeGreaterThan(0);
    expect(fields.every((f) => f.disabled)).toBe(true);
  });

  it("saves the edited title", async () => {
    await setup(full());
    api.saveTestItem.mockResolvedValue(full({ title: "New title" }));
    await openFirst();
    expect((button("Save") as HTMLButtonElement).disabled).toBe(true);
    const title = container.querySelector<HTMLInputElement>('input[type="text"]')!;
    await type(title, "New title");
    const save = button("Save") as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    await act(async () => save.click());
    expect(api.saveTestItem).toHaveBeenCalledTimes(1);
    const [token, id, patch] = api.saveTestItem.mock.calls[0];
    expect([token, id, patch.title]).toEqual(["tok", "i1", "New title"]);
  });
});

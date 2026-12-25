// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Attempt, Certificate } from "../services/testingServices";
import TestAttempt from "./TestAttempt";
import { setLanguage } from "../i18n";

// The 3D penguin needs WebGL; the page only has to place it.
vi.mock("../components/Mascot/Mascot", () => ({
  default: ({ action }: { action?: string }) => <div data-testid="mascot" data-action={action} />,
}));

const api = vi.hoisted(() => ({
  fetchTestAttempt: vi.fn(),
  playTestClip: vi.fn(),
  saveTestAnswers: vi.fn(),
  submitTestAttempt: vi.fn(),
  setCertificateName: vi.fn(),
}));
vi.mock("../services/testingServices", async () => ({
  ...(await vi.importActual<typeof import("../services/testingServices")>("../services/testingServices")),
  ...api,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, container: HTMLDivElement;

const inProgress = (over: Partial<Attempt> = {}): Attempt => ({
  id: "a1",
  level: "B1",
  status: "in_progress",
  startedAt: "2026-12-18T10:00:00Z",
  deadlineAt: new Date(Date.now() + 20 * 60_000).toISOString(),
  playsPerClip: 2,
  answers: {},
  result: null,
  sections: [
    {
      clip: "c1",
      durationSeconds: 90,
      playsLeft: 2,
      tasks: [
        { key: "q1", kind: "quiz", question: "Why did he leave?", options: ["Rain", "Work", "Fun", "Fear"] },
        { key: "g1", kind: "gapFill", sentence: "He ___ home early.", options: ["went", "go", "goes", "going"] },
        { key: "d1", kind: "dictation", clip: "d1clip", clipSeconds: 6, playsLeft: 0 },
      ],
    },
  ],
  ...over,
});

const submitted = (): Attempt => ({
  ...inProgress({ status: "submitted", answers: { q1: 0, g1: 0, d1: "he went" } }),
  result: { score: 1, maxScore: 3, percent: 33, passed: false, passPercent: 70, timedOut: false, submittedAt: "2026-12-18T10:10:00Z" },
  sections: [
    {
      clip: "c1",
      durationSeconds: 90,
      playsLeft: 0,
      title: "The long walk",
      script: "He went home early because of work.",
      tasks: [
        { key: "q1", kind: "quiz", question: "Why did he leave?", options: ["Rain", "Work", "Fun", "Fear"], correct: 1, points: 0, maxPoints: 1 },
        { key: "g1", kind: "gapFill", sentence: "He ___ home early.", options: ["went", "go", "goes", "going"], correct: 0, points: 1, maxPoints: 1 },
        { key: "d1", kind: "dictation", clip: "d1clip", clipSeconds: 6, playsLeft: 0, correct: "he went home", points: 0, maxPoints: 1 },
      ],
    },
  ],
});

const certificate = (over: Partial<Certificate> = {}): Certificate => ({
  code: "MLK-7Q4K-2M9X", level: "B1", holderName: null, score: 3, maxScore: 3, percent: 100,
  issuedAt: "2026-12-18T10:10:00Z", updatedAt: "2026-12-18T10:10:00Z", valid: true, revokedAt: null, mine: true, ...over,
});
const passedAttempt = (): Attempt => {
  const a = submitted();
  return { ...a, result: { ...a.result!, passed: true, percent: 80, score: 2, maxScore: 3 } };
};

const render = async (attempt: Attempt, cert: Certificate | null = null) => {
  api.fetchTestAttempt.mockResolvedValue({ attempt, certificate: cert });
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={["/testing/a1"]}>
        <Routes>
          <Route path="/testing/:attemptId" element={<TestAttempt />} />
        </Routes>
      </MemoryRouter>,
    ),
  );
};
const button = (label: string) =>
  [...container.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === label || b.getAttribute("aria-label") === label,
  );
// An option button's text starts with its letter (A, B, ...).
const option = (label: string) =>
  [...container.querySelectorAll<HTMLButtonElement>("button[role=radio]")].find((b) =>
    b.textContent?.trim().endsWith(label),
  );
const next = async () => act(async () => button("Next")!.click());

beforeEach(async () => {
  await setLanguage("en");
  Object.values(api).forEach((f) => f.mockReset());
  api.saveTestAnswers.mockResolvedValue({});
  vi.stubGlobal("confirm", vi.fn(() => true));
  window.localStorage.setItem("token", "tok");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("TestAttempt", () => {
  it("shows one task at a time with its recording and moves with Back and Next", async () => {
    await render(inProgress());
    expect(api.fetchTestAttempt).toHaveBeenCalledWith("tok", "a1");
    const text = container.textContent ?? "";
    expect(text).toContain("Recording 1 of 1");
    expect(text).toContain("Plays left: 2");
    expect(text).toContain("Task 1 of 3");
    expect(text).toContain("Why did he leave?");
    expect((button("Back") as HTMLButtonElement).disabled).toBe(true);
    await next();
    expect(container.querySelector('[aria-label="gap"]')).not.toBeNull();
    expect(container.textContent).toContain("Task 2 of 3");
    await next();
    expect(container.querySelector("input[type=text]")).not.toBeNull();
    expect(button("Next")).toBeUndefined();
    expect(button("Finish the test")).toBeDefined();
    await act(async () => button("Back")!.click());
    expect(container.textContent).toContain("Task 2 of 3");
  });

  it("saves the index of the chosen option right away", async () => {
    await render(inProgress());
    await act(async () => option("Work")!.click());
    expect(api.saveTestAnswers).toHaveBeenCalledWith("tok", "a1", { q1: 1 });
    expect(option("Work")!.getAttribute("aria-checked")).toBe("true");
  });

  it("disables a play button with no plays left", async () => {
    await render(inProgress());
    await next();
    await next();
    // The dictation clip has no plays left; the recording's panel above it still has two.
    const noPlays = button("No plays left") as HTMLButtonElement;
    expect(noPlays.disabled).toBe(true);
  });

  it("asks the server for a play, then plays the clip", async () => {
    const instances: { src: string; currentTime: number }[] = [];
    class FakeAudio {
      currentTime = 0;
      duration = 90;
      constructor(public src: string) {
        instances.push(this);
      }
      addEventListener() {}
      pause() {}
      play = vi.fn().mockResolvedValue(undefined);
    }
    vi.stubGlobal("Audio", FakeAudio);
    api.playTestClip.mockResolvedValue({ url: "https://x.test/a.mp3", start: 0, end: null, playsLeft: 1 });
    await render(inProgress());
    await act(async () => button("Play")!.click());
    expect(api.playTestClip).toHaveBeenCalledWith("tok", "a1", "c1");
    expect(instances[0].src).toBe("https://x.test/a.mp3");
    expect(container.textContent).toContain("Plays left: 1");
  });

  it("asks before leaving a running test, and stays when told to", async () => {
    await render(inProgress());
    const cross = container.querySelector<HTMLButtonElement>('button[aria-label="Leave the test"]')!;
    await act(async () => cross.click());
    expect(container.textContent).toContain("the clock keeps running");
    await act(async () => button("Stay")!.click());
    expect(container.textContent).not.toContain("the clock keeps running");
    expect(container.textContent).toContain("Task 1 of 3");
  });

  it("asks too when a link around the test is tapped", async () => {
    const tab = document.createElement("a");
    tab.href = "/home";
    document.body.appendChild(tab);
    await render(inProgress());
    await act(async () => tab.click());
    tab.remove();
    expect(container.textContent).toContain("Leave the test?");
  });

  it("submits after confirmation and shows the result", async () => {
    api.submitTestAttempt.mockResolvedValue({ attempt: submitted(), certificate: null });
    await render(inProgress());
    await next();
    await next();
    await act(async () => button("Finish the test")!.click());
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("3 unanswered tasks"));
    expect(api.submitTestAttempt).toHaveBeenCalledWith("tok", "a1", undefined);
    expect(container.textContent).toContain("Test B1 not passed");
    expect(container.textContent).toContain("1 of 3 points");
  });

  it("shows the score, a bar per kind and a sad penguin for a failed attempt", async () => {
    await render(submitted());
    const text = container.textContent ?? "";
    expect(text).toContain("Test B1 not passed");
    expect(text).toContain("33%");
    expect(text).toContain("you needed 70%");
    expect(text).toContain("1 of 3 points");
    expect(text).toContain("Questions about the recording");
    expect(text).toContain("0/1");
    expect(container.querySelector('[data-testid="mascot"]')!.getAttribute("data-action")).toBe("sad");
    expect(button("Back to testing") ?? null).not.toBeNull();
  });

  it("keeps the review of each answer behind the Review answers button", async () => {
    await render(submitted());
    expect(container.textContent).not.toContain("The long walk");
    await act(async () => button("Review answers")!.click());
    const text = container.textContent ?? "";
    expect(text).toContain("The long walk");
    expect(text).toContain("He went home early because of work.");
    expect(text).toContain("he went home");
    expect(text).toContain("0 / 1");
  });

  it("links to the next level after a pass", async () => {
    await render(passedAttempt());
    expect(container.querySelector('a[href="/testing?level=B2"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="mascot"]')!.getAttribute("data-action")).toBe("present");
  });

  it("shows the certificate link and the best-result note for a passed attempt", async () => {
    await render(passedAttempt(), certificate({ holderName: "Anna", percent: 95 }));
    const text = container.textContent ?? "";
    expect(text).toContain("You earned the B1 certificate");
    expect(text).toContain("Your certificate shows your best result: 95%");
    expect(container.querySelector('a[href="/certificate/MLK-7Q4K-2M9X"]')).not.toBeNull();
    expect(container.querySelector("form")).toBeNull();
  });

  it("asks for the name when there is none and saves it", async () => {
    api.setCertificateName.mockResolvedValue(certificate({ holderName: "Anna Ivanova" }));
    await render(passedAttempt(), certificate({ percent: 80 }));
    const input = container.querySelector<HTMLInputElement>("form input")!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    await act(async () => {
      setter.call(input, "Anna Ivanova");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => button("Save name")!.click());
    expect(api.setCertificateName).toHaveBeenCalledWith("tok", "MLK-7Q4K-2M9X", "Anna Ivanova");
    expect(container.querySelector("form")).toBeNull();
  });

  it("shows a short message with a way back when the test cannot be loaded", async () => {
    api.fetchTestAttempt.mockRejectedValue(new Error("404"));
    await act(async () =>
      root.render(
        <MemoryRouter initialEntries={["/testing/zzz"]}>
          <Routes>
            <Route path="/testing/:attemptId" element={<TestAttempt />} />
          </Routes>
        </MemoryRouter>,
      ),
    );
    expect(container.textContent).toContain("This test could not be opened.");
    expect(button("Back to testing") ?? null).not.toBeNull();
  });
});

// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { advanceRun, startRun } from "./freeRun";
import {
  clearGuestExperience,
  guestExperiencePayload,
  guestListen,
  guestPartListening,
  guestQuiz,
  guestReplay,
  guestSos,
  guestWords,
  guestXp,
  hasGuestExperience,
} from "./guestExperience";
import { DEFAULT_ECONOMY as E, listeningXp, levelThresholds, recordingXp, scaled } from "./math";
import { sentenceList } from "./sentenceList";
import { nextPageVisitMs, nextPlayerVisit, pickLine } from "./visits";

const part = { difficulty: "easy" as const, storyId: "leo", partNumber: 1 };
// 3 s, 7 s and, with 20 s of audio, 10 s
const markers = [0, 3, 10];
const heard = (repeats: 1 | 2 | 3, recorded = false) => markers.map((_, index) => ({ index, repeats, recorded }));

describe("the owner's rules", () => {
  it("a short sentence gives 10, 20, 30 XP and a long one twice that", () => {
    const xp = (seconds: number, repeats: 1 | 2 | 3) => listeningXp(E, { difficulty: "easy", seconds, repeats, fullPay: true });
    expect([1, 2, 3].map((r) => xp(3, r as 1 | 2 | 3))).toEqual([10, 20, 30]);
    expect([1, 2, 3].map((r) => xp(7, r as 1 | 2 | 3))).toEqual([20, 40, 60]);
  });

  it("medium is worth 1.5 times as much and hard 2.5 times", () => {
    const xp = (difficulty: "easy" | "medium" | "hard") => listeningXp(E, { difficulty, seconds: 3, repeats: 1, fullPay: true });
    expect([xp("easy"), xp("medium"), xp("hard")]).toEqual([10, 15, 25]);
    expect([scaled(E, 1, "easy"), scaled(E, 1, "medium"), scaled(E, 1, "hard")]).toEqual([1, 2, 3]);
  });

  it("from the third listen each repetition gives 2 to 4", () => {
    const xp = (random: number) => listeningXp(E, { difficulty: "easy", seconds: 7, repeats: 3, fullPay: false }, () => random);
    expect([xp(0), xp(0.999)]).toEqual([6, 12]);
  });

  it("saying a sentence yourself gives three times its XP", () => {
    expect(recordingXp(E, { difficulty: "easy", seconds: 3, fullPay: true })).toBe(30);
    expect(recordingXp(E, { difficulty: "hard", seconds: 7, fullPay: true })).toBe(150);
  });

  it("twelve levels take 78,000 XP, the first 1,000 and the last 12,000", () => {
    const steps = levelThresholds(E);
    expect(steps).toHaveLength(12);
    expect(steps[0]).toBe(1000);
    expect(steps[11]).toBe(78_000);
    expect(steps[11] - steps[10]).toBe(12_000);
  });
});

describe("a guest's experience", () => {
  beforeEach(() => localStorage.clear());

  it("adds up sentences and words, with milk only when the whole part is heard", () => {
    const some = guestListen(E, { ...part, duration: 20, sentences: heard(2).slice(0, 2) }, markers);
    expect(some.reward.xp).toBe(20 + 40);
    expect(some.reward.milk).toEqual([]);
    expect(some.finished).toBeNull();
    const rest = guestListen(E, { ...part, duration: 20, sentences: heard(2).slice(2) }, markers);
    expect(rest.reward.milk).toEqual([{ reason: "listen", amount: 1 }]);
    expect(rest.finished?.listen).toBe(1);
    expect(guestWords(E, 3).xp).toBe(3);
    expect(guestXp().xp).toBe(20 + 40 + 40 + 3);
    expect(guestPartListening(part, 3).best).toEqual([2, 2, 2]);
  });

  it("pays a quiz's XP for passing and its milk for no mistakes, each once", () => {
    const pass = guestQuiz(E, part, "audio", { passed: true, perfect: false });
    expect([pass.xp, pass.milk]).toEqual([250, []]);
    const perfect = guestQuiz(E, part, "audio", { passed: true, perfect: true });
    expect([perfect.xp, perfect.milk]).toEqual([0, [{ reason: "audioQuiz", amount: 1 }]]);
    expect(guestQuiz(E, part, "audio", { passed: true, perfect: true }).milk).toEqual([]);
  });

  it("pays five glasses for a whole recording that was listened back to", () => {
    expect(guestReplay(E, part, 3).milk).toEqual([]);
    guestListen(E, { ...part, duration: 20, sentences: heard(1, true) }, markers);
    expect(guestReplay(E, part, 3).milk).toEqual([{ reason: "recording", amount: 5 }]);
  });

  it("pays each SOS clip in full once, and milk when all the clips there are were heard", () => {
    const clips = [0, 2];
    expect(guestSos(E, part, 0, clips).reward).toMatchObject({ xp: 10, milk: [] });
    const again = guestSos(E, part, 0, clips).reward.xp;
    expect(again).toBeGreaterThanOrEqual(2);
    expect(again).toBeLessThanOrEqual(4);
    const last = guestSos(E, part, 2, clips);
    expect(last).toMatchObject({ sosHeard: [0, 2], sosPaid: true });
    expect(last.reward.milk).toEqual([{ reason: "sos", amount: 1 }]);
    expect(guestSos(E, part, 2, clips).reward.milk).toEqual([]);
    expect(guestPartListening(part, 3)).toMatchObject({ sosHeard: [0, 2], sosPaid: true });
    // a part where only the clips were heard is sent along too
    expect(guestExperiencePayload().parts).toEqual([{ ...part, fullListens: 0, heard: [], best: [], sosHeard: [0, 2] }]);
  });

  it("is sent along at sign-up and then forgotten", () => {
    expect(hasGuestExperience()).toBe(false);
    guestListen(E, { ...part, duration: 20, sentences: heard(1) }, markers);
    expect(hasGuestExperience()).toBe(true);
    const sent = guestExperiencePayload();
    expect(sent.xp.listening).toBe(50);
    expect(sent.parts).toEqual([{ ...part, fullListens: 1, heard: [], best: [1, 1, 1], sosHeard: [] }]);
    clearGuestExperience();
    expect(guestXp().xp).toBe(0);
  });
});

describe("playing straight through", () => {
  const bounds = [{ start: 0, end: 3 }, { start: 3, end: 10 }];

  it("counts each sentence once, as its end is passed", () => {
    let run = startRun(0, 0);
    const heardNow: number[][] = [];
    for (const at of [1, 2, 3, 4, 7, 10]) {
      const step = advanceRun(run, at, at * 1000, 1, bounds);
      run = step.run;
      heardNow.push(step.heard);
    }
    expect(heardNow).toEqual([[], [], [0], [], [], [1]]);
  });

  it("does not count a sentence that was jumped over", () => {
    const step = advanceRun(startRun(0, 0), 9, 1000, 1, bounds);
    expect(step.heard).toEqual([]);
    expect(advanceRun(step.run, 10, 2000, 1, bounds).heard).toEqual([]);
  });

  it("is not fooled by a faster speed or a sleeping tab", () => {
    expect(advanceRun(startRun(0, 0), 3, 2000, 1.5, bounds).heard).toEqual([0]);
    expect(advanceRun(startRun(0, 0), 10, 10_000, 1, bounds).heard).toEqual([0, 1]);
  });
});

describe("the missing sentences, in words", () => {
  it("joins runs", () => {
    expect(sentenceList([3])).toBe("4");
    expect(sentenceList([3, 4])).toBe("4, 5");
    expect(sentenceList([8, 3, 4, 5])).toBe("4–6, 9");
  });
});

describe("the penguin's visits", () => {
  it("come after 5 to 9 sentences, or 40 to 100 seconds on a page", () => {
    expect([nextPlayerVisit(() => 0), nextPlayerVisit(() => 0.999)]).toEqual([5, 9]);
    expect([nextPageVisitMs(() => 0), nextPageVisitMs(() => 0.999)]).toEqual([40_000, 100_000]);
  });

  it("do not repeat a line until all have been said", () => {
    const lines = ["a", "b", "c"];
    const first = [1, 2, 3].map(() => pickLine("test", lines));
    expect(new Set(first).size).toBe(3);
    expect(pickLine("test", lines)).not.toBe(first[2]);
  });
});

// modules/experience/freeRun.ts
//
// Which sentences were heard while the part plays straight through («Подряд»).
// There is no sentence engine in that mode, only the position, so a sentence
// counts when playback has run through all of it without a jump. A jump is told
// from ordinary playing by the clock: the position cannot move further than the
// time that passed, times the speed. That holds in a background tab too, where
// the page is woken seldom but the audio really did play on.

/** Starting this much into a sentence still counts as hearing it. */
const START_SLACK = 0.35;
const END_SLACK = 0.1;
/** How far the position may run ahead of the clock before it is a jump. */
const JUMP_SLACK = 0.5;

export interface FreeRun {
  /** Where this unbroken stretch of playing began, and where it is now (seconds). */
  from: number;
  at: number;
  /** When `at` was read (milliseconds). */
  clock: number;
  /** Sentences of this stretch already counted. */
  counted: readonly number[];
}

export const startRun = (at: number, clock: number): FreeRun => ({ from: at, at, clock, counted: [] });

/** Moves the run to `at` and says which sentences that finished. */
export const advanceRun = (
  run: FreeRun,
  at: number,
  clock: number,
  rate: number,
  bounds: readonly { start: number; end: number }[],
): { run: FreeRun; heard: number[] } => {
  const passed = Math.max(0, (clock - run.clock) / 1000) * rate;
  if (at < run.at - 0.05 || at > run.at + passed + JUMP_SLACK) return { run: startRun(at, clock), heard: [] };
  const heard = bounds.flatMap(({ start, end }, i) =>
    !run.counted.includes(i) && run.from <= start + START_SLACK && at >= end - END_SLACK ? [i] : [],
  );
  return {
    run: { from: run.from, at, clock, counted: heard.length > 0 ? [...run.counted, ...heard] : run.counted },
    heard,
  };
};

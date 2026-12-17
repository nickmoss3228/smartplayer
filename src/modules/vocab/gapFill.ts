// modules/vocab/gapFill.ts
// The pure part of the gap-fill round: is a pick the right word.

/** The server's options are lowercase; the answer is as written in the phrase. */
export function isRightPick(option: string, answer: string): boolean {
  return option.trim().toLowerCase() === answer.trim().toLowerCase();
}

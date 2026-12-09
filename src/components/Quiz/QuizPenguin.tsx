import { useEffect, useState } from "react";
import Mascot, { type MascotAction, type MascotExpression, type MascotProp } from "../Mascot/Mascot";
import { usePenguin } from "../../context/PenguinContext";

/**
 * The penguin keeping the learner company in a quiz, dressed as they dressed
 * him (context/PenguinContext). Beside the question he listens in headphones
 * and reacts to each answer; on the result he drinks the milk just earned,
 * dances, or is sad with them.
 */
export type QuizMood =
  /** a question is waiting to be played or answered */
  | "waiting"
  /** the question is playing */
  | "listening"
  | "right"
  | "wrong"
  /** passed, and milk was paid for it */
  | "passedMilk"
  | "passed"
  | "failed";

const MOODS: Record<QuizMood, { action: MascotAction; expression: MascotExpression; wear: readonly MascotProp[]; closedEyes?: boolean }> = {
  waiting: { action: "idle", expression: "neutral", wear: ["headphones"] },
  listening: { action: "listen", expression: "neutral", wear: ["headphones"], closedEyes: true },
  right: { action: "cheer", expression: "happy", wear: ["headphones"] },
  wrong: { action: "sad", expression: "sad", wear: ["headphones"] },
  passedMilk: { action: "drink", expression: "smiling", wear: ["glass"] },
  passed: { action: "dance", expression: "excited", wear: [] },
  failed: { action: "sad", expression: "sad", wear: [] },
};

interface Props {
  mood: QuizMood;
  /** Bump to replay the mood's action (a cheer for each right answer in a row). */
  replay?: number;
  className?: string;
}

export default function QuizPenguin({ mood, replay = 0, className = "" }: Props) {
  const { look } = usePenguin();
  const m = MOODS[mood];
  // the glass empties as he drinks, a moment after the sip starts
  const [glassFill, setGlassFill] = useState(1);
  useEffect(() => {
    if (mood !== "passedMilk") return;
    setGlassFill(1);
    const id = window.setTimeout(() => setGlassFill(0), 700);
    return () => window.clearTimeout(id);
  }, [mood]);

  return (
    <Mascot
      action={m.action}
      expression={m.expression}
      wear={m.wear}
      closedEyes={m.closedEyes ?? false}
      glassFill={glassFill}
      replay={replay}
      look={look}
      className={className}
    />
  );
}

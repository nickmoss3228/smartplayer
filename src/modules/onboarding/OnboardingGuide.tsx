// modules/onboarding/OnboardingGuide.tsx
//
// The penguin hosting /welcome: he stands at the top of each step with a
// line in a speech bubble, waves hello on the first one, listens in
// headphones on the second, and is pleased each time an answer is picked.
// Decorative for screen readers: the step's heading carries the question.

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Mascot, { type MascotAction, type MascotExpression, type MascotProp } from '../../components/Mascot/Mascot';
import { usePenguin } from '../../context/PenguinContext';

type GuideStep = 'level' | 'listening' | 'tour';

const POSE: Record<GuideStep, { enter: MascotAction; rest: MascotAction; wear: readonly MascotProp[] }> = {
  // a wave to say hello, then he waits
  level: { enter: 'wave', rest: 'idle', wear: [] },
  // headphones on: this one is about listening
  listening: { enter: 'curious', rest: 'listen', wear: ['headphones'] },
  // all set: a cheer, then a happy little dance while they read
  tour: { enter: 'cheer', rest: 'happy', wear: [] },
};

export const OnboardingGuide: React.FC<{
  step: GuideStep;
  /** Changes whenever the learner picks an answer: he reacts to it. */
  answer?: string | null;
}> = ({ step, answer }) => {
  const { t } = useTranslation();
  const { look } = usePenguin();
  const pose = POSE[step];
  const [action, setAction] = useState<MascotAction>(pose.enter);
  const [expression, setExpression] = useState<MascotExpression>('talking');
  const [replay, setReplay] = useState(0);

  // a new step: its entrance, talking while the bubble is read
  useEffect(() => {
    setAction(POSE[step].enter);
    setExpression('talking');
    setReplay((r) => r + 1);
    const id = window.setTimeout(() => setExpression('smiling'), 2200);
    return () => window.clearTimeout(id);
  }, [step]);

  // an answer picked: pleased, with a little jump (not for the first render)
  const seen = useRef(answer);
  useEffect(() => {
    if (!answer || answer === seen.current) return;
    seen.current = answer;
    setAction('jump');
    setExpression('happy');
    setReplay((r) => r + 1);
  }, [answer]);

  return (
    <div className="mb-5 flex items-end gap-3" aria-hidden="true">
      <Mascot
        action={action}
        expression={expression}
        replay={replay}
        wear={pose.wear}
        look={look}
        onActionEnd={(done) => {
          // after the entrance or a reaction he settles into the step's resting pose
          if (done === action && action !== pose.rest) setAction(pose.rest);
        }}
        className="w-[78px] flex-none sm:w-[92px]"
      />
      <p className="relative mb-6 rounded-[18px] rounded-bl-[6px] border border-line bg-white px-4 py-3 text-[15px] font-semibold leading-snug text-ink shadow-sm">
        {t(`onboarding.guide.${step}`)}
      </p>
    </div>
  );
};

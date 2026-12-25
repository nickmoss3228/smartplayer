import { useCallback, useEffect, useState } from 'react';
import type { MascotAction, MascotExpression } from '../Mascot/Mascot';
import { useTranslation } from 'react-i18next';
import HeroMark from './HeroMark';
import { Actor, useNear } from './StepActor';

/**
 * NOT ON THE PAGE since 2026-12-25: kept, with its styles (.dv-milk) and its line
 * (iceberg.steps.milkLine), to be put somewhere else later. Render <MilkIntro />.
 *
 * It was the top of "what to do about it": the penguin is back, now leading. In a loop
 * while it is on screen: the iceberg from the logo turns into a glass and fills
 * with milk; he reaches out, takes the glass (the logo's glass dims as it leaves
 * and it appears in his flipper), drinks it in three gulps as the milk drains;
 * "it is as simple as a glass of milk!"; then it all resets to the berg.
 */
type MilkStep = 'turn' | 'drink' | 'say' | 'rest';
/** How long each step after the pour lasts, ms ('turn' ends when the glass is full). */
const MILK_MS: Record<Exclude<MilkStep, 'turn'>, number> = { drink: 3400, say: 2600, rest: 900 };
/**
 * Inside the "drink" clip (v2, 132 frames, 4.4 s; penguin_rig.py): he has the glass by about
 * frame 28, and gulps at frames 62, 74 and 86. [ms into the clip, milk left after it].
 */
const TAKE_MS = 930;
const GULPS: [number, number][] = [[2070, 0.68], [2470, 0.36], [2870, 0.04]];
const GLASS = ['glass'] as const;

export function MilkIntro() {
  const { t } = useTranslation();
  const [ref, near] = useNear<HTMLDivElement>('-20% 0px');
  const [step, setStep] = useState<MilkStep>('turn');
  const [run, setRun] = useState(0);
  const [taken, setTaken] = useState(false);
  const [fill, setFill] = useState(1);
  const onFull = useCallback(() => setStep((s) => (s === 'turn' ? 'drink' : s)), []);

  // off screen it waits at the berg; back on screen it starts from there
  useEffect(() => {
    if (!near) {
      setStep('turn');
      setTaken(false);
      setFill(1);
      return;
    }
    if (step === 'turn') return;
    const next: Record<Exclude<MilkStep, 'turn'>, MilkStep> = { drink: 'say', say: 'rest', rest: 'turn' };
    const ids: number[] = [];
    if (step === 'drink') {
      ids.push(window.setTimeout(() => setTaken(true), TAKE_MS));
      for (const [at, left] of GULPS) ids.push(window.setTimeout(() => setFill(left), at));
    }
    if (step === 'rest') ids.push(window.setTimeout(() => setTaken(false), 300));
    ids.push(window.setTimeout(() => {
      const to = next[step];
      if (to === 'turn') {
        setFill(1);
        setRun((n) => n + 1);
      }
      setStep(to);
    }, MILK_MS[step]));
    return () => ids.forEach((id) => window.clearTimeout(id));
  }, [near, step]);

  const action: MascotAction = step === 'drink' || step === 'say' ? 'drink' : 'idle';
  const expression: MascotExpression = step === 'turn' ? 'surprised' : step === 'drink' ? 'excited' : 'happy';
  return (
    <div ref={ref} className={`dv-milk is-${step}${taken ? ' is-taken' : ''}`}>
      <HeroMark className="dv-milk-glass" play={near} run={run} onFull={onFull} />
      <div className="dv-milk-host">
        <p className="dv-milk-say" aria-hidden={step !== 'say'}>{t('iceberg.steps.milkLine')}</p>
        <Actor
          action={action}
          expression={expression}
          wear={taken ? GLASS : undefined}
          glassFill={fill}
          className="dv-milk-penguin"
        />
      </div>
    </div>
  );
}

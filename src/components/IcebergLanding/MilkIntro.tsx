import { useCallback, useEffect, useRef, useState } from 'react';
import type { MascotAction, MascotExpression } from '../Mascot/Mascot';
import { useTranslation } from 'react-i18next';
import HeroMark from './HeroMark';
import { Actor, useNear } from './StepActor';
import { SlowDemo, SplitDemo, ThriceDemo, thriceStepMs } from './PartDemos';
import { SPEED_SEQUENCES } from '../Player/hooks/constants';

/**
 * The top of "what to do about it": the penguin is back, now leading. In a loop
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

const GEAR = ['headphones', 'phone'] as const;
const HEADPHONES = ['headphones'] as const;

/**
 * The second card's parts, each led by the penguin, its picture beside him:
 * - split:  he uses his phone the way people do, looking at the screen (eyes open);
 * - slow:   he listens slowly, phone in hand, eyes shut;
 * - thrice: he holds his headphones and listens hard, eyes shut, three times at the
 *           app's rising speeds, then cheers.
 */
export type PartKind = 'split' | 'slow' | 'thrice';

export function PartLead({ kind }: { kind: PartKind }) {
  const [ref, near] = useNear<HTMLDivElement>('-15% 0px');
  return (
    <div ref={ref} className="dv-part-lead">
      {kind === 'thrice' ? (
        <ThriceLead playing={near} />
      ) : kind === 'split' ? (
        <>
          <Actor action="phone" wear={GEAR} className="dv-part-penguin" />
          <SplitDemo play={near} />
        </>
      ) : (
        <>
          <Actor action="phone" wear={GEAR} speed={0.65} closedEyes className="dv-part-penguin" />
          <SlowDemo play={near} />
        </>
      )}
    </div>
  );
}

/** The three listens' speeds, as the app plays them (player hooks/constants.ts). */
const THRICE_SPEEDS = SPEED_SEQUENCES[3];
/** The happy moment after the third, ms. */
const HAPPY_MS = 2600;

/** Three times in a row: slower, quicker, normal speed, one listen at a time; after the third he is happy. */
function ThriceLead({ playing }: { playing: boolean }) {
  const [step, setStep] = useState<0 | 1 | 2 | 3>(0);
  const [cheer, setCheer] = useState(0);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.clearTimeout(timer.current);
    if (!playing) {
      setStep(0);
      return;
    }
    timer.current = window.setTimeout(() => {
      if (step < 3) {
        const next = (step + 1) as 1 | 2 | 3;
        setStep(next);
        if (next === 3) setCheer((n) => n + 1);
      } else {
        setStep(0);
      }
    }, step < 3 ? thriceStepMs(step, THRICE_SPEEDS) : HAPPY_MS);
    return () => window.clearTimeout(timer.current);
  }, [playing, step]);

  const done = step === 3;
  return (
    <>
      <Actor
        action={done ? 'cheer' : 'listen'}
        expression={done ? 'happy' : 'neutral'}
        // he nods to each listen at its own speed
        speed={done ? 1 : THRICE_SPEEDS[step]}
        closedEyes={!done}
        replay={cheer}
        wear={HEADPHONES}
        className="dv-part-penguin"
      />
      <ThriceDemo step={step} speeds={THRICE_SPEEDS} />
    </>
  );
}

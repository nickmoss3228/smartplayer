// components/PenguinGuide/guideModel.ts
//
// The penguin guide's pure parts: how far (if at all) to scroll so the lit
// card and the speech card both fit on screen, where the speech card goes
// beside the lit card, which gesture the penguin makes for a step, and whether
// a guide was already seen on this device. Kept apart from React so it is
// tested directly.

import type { MascotAction, MascotExpression } from '../Mascot/mascotClips';

export interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface View {
  width: number;
  height: number;
  /** the floating tab bar's share of the bottom of the screen */
  bottomInset?: number;
  /** the strip at the top the Skip button sits in */
  topInset?: number;
}

/** Room kept between the lit card, the speech card and the screen's edges. */
export const GAP = 14;
export const EDGE = 12;
/** Space around the lit card inside the spotlight. */
export const SPOT_PAD = 6;
/** From this width the speech card may sit beside the lit card. */
export const SIDE_MIN = 900;

export type CardSide = 'below' | 'above' | 'left' | 'right' | 'bottom';

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

const frame = (view: View) => {
  const top = view.topInset ?? EDGE;
  const floor = view.height - (view.bottomInset ?? 0) - EDGE;
  return { top, floor };
};

/**
 * How far to scroll (px, + is down) so the step fits on screen, and 0 when it
 * already does: never a scroll for its own sake. On a wide screen only the lit
 * card has to be in view (the speech card goes beside it); on a phone the
 * speech card needs its room above or below it too, and of the two the
 * shorter scroll wins. A lit card taller than the screen shows its top.
 */
export function scrollFor(target: Box, view: View, card: { height: number }): number {
  const { top, floor } = frame(view);
  const spotTop = target.top - SPOT_PAD;
  const spotBottom = target.top + target.height + SPOT_PAD;
  const toShow = () => {
    if (spotBottom - spotTop > floor - top || spotTop < top) return spotTop - top;
    if (spotBottom > floor) return spotBottom - floor;
    return 0;
  };
  if (view.width >= SIDE_MIN) return toShow();
  const room = GAP + card.height;
  if (spotBottom - spotTop + room > floor - top) return toShow();
  // A scroll d puts the speech card below when spotBottom - d + room <= floor
  // and keeps the lit card in view while spotTop - d >= top; above, likewise.
  const below = clamp(0, spotBottom + room - floor, spotTop - top);
  const above = clamp(0, spotBottom - floor, spotTop - room - top);
  return Math.abs(below) <= Math.abs(above) ? below : above;
}

/**
 * Where the speech card goes. On a wide screen beside the lit card (right,
 * else left) when there is room; otherwise under it, else over it, else (a
 * lit card filling the screen) pinned to the bottom of the screen.
 */
export function placeCard(
  target: Box | null,
  view: View,
  card: { width: number; height: number },
): { side: CardSide; top: number; left: number } {
  const { top, floor } = frame(view);
  const centred = (x: number) => clamp(x - card.width / 2, EDGE, view.width - EDGE - card.width);
  const bottom = (x: number) => ({ side: 'bottom' as const, top: Math.max(top, floor - card.height), left: centred(x) });
  if (!target) return bottom(view.width / 2);

  const middle = target.left + target.width / 2;
  if (view.width >= SIDE_MIN) {
    const beside = clamp(target.top + target.height / 2 - card.height / 2, top, floor - card.height);
    const right = target.left + target.width + SPOT_PAD + GAP;
    if (right + card.width <= view.width - EDGE) return { side: 'right', top: beside, left: right };
    const left = target.left - SPOT_PAD - GAP - card.width;
    if (left >= EDGE) return { side: 'left', top: beside, left };
  }
  const below = target.top + target.height + SPOT_PAD + GAP;
  if (below + card.height <= floor) return { side: 'below', top: below, left: centred(middle) };
  const above = target.top - SPOT_PAD - GAP - card.height;
  if (above >= top) return { side: 'above', top: above, left: centred(middle) };
  return bottom(middle);
}

export interface GuideBeat {
  action: MascotAction;
  expression: MascotExpression;
}

/**
 * What the penguin does on a step: waves hello on a step with nothing lit,
 * points up at the card lit above him, explains a card he can't point at,
 * and presents the last one with a ta-da. He talks while a step's words come
 * in, then smiles.
 */
export function beatFor(step: { hasTarget: boolean; side: CardSide; first: boolean; last: boolean }, talking: boolean): GuideBeat {
  const expression: MascotExpression = talking ? 'talking' : 'smiling';
  if (!step.hasTarget) return { action: step.first ? 'wave' : 'present', expression: talking ? 'talking' : 'happy' };
  if (step.last) return { action: 'present', expression };
  if (step.side === 'below') return { action: 'point', expression };
  return { action: 'explain', expression };
}

const storageKey = (id: string) => `malako.guide.${id}`;

export function guideSeen(id: string): boolean {
  try {
    return localStorage.getItem(storageKey(id)) === '1';
  } catch {
    // Storage blocked: say seen, so the guide never nags on every visit.
    return true;
  }
}

export function markGuideSeen(id: string) {
  try {
    localStorage.setItem(storageKey(id), '1');
  } catch {
    /* private mode: it may show again next time, nothing worse */
  }
}

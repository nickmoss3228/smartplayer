// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { beatFor, guideSeen, markGuideSeen, placeCard, scrollFor } from './guideModel';

const phone = { width: 375, height: 800, topInset: 64, bottomInset: 80 };
const desk = { width: 1280, height: 800, topInset: 64 };
const card = { width: 351, height: 220 };
const box = (top: number, height: number, left = 16, width = 343) => ({ top, left, width, height });

describe('penguin guide: scrolling', () => {
  it('does not scroll when the step already fits', () => {
    expect(scrollFor(box(100, 200), phone, card)).toBe(0); // card fits below
    expect(scrollFor(box(400, 200), phone, card)).toBe(0); // card fits above
    expect(scrollFor(box(500, 200, 300, 600), desk, card)).toBe(0);
  });

  it('scrolls a phone only as far as the speech card needs', () => {
    // a card at 300..500: 220px fits neither below (to 708) nor above (from 64); 4px up makes room above
    expect(scrollFor(box(300, 200), phone, card)).toBe(-4);
  });

  it('brings an off-screen card into view, by the shortest way', () => {
    expect(scrollFor(box(900, 170), phone, card)).toBe(900 + 170 + 6 - 708); // just into view, card above
    expect(scrollFor(box(900, 170, 300, 600), desk, card)).toBe(900 + 170 + 6 - (800 - 12));
    expect(scrollFor(box(-300, 170, 300, 600), desk, card)).toBe(-300 - 6 - 64);
  });

  it('shows the top of a card taller than the screen', () => {
    expect(scrollFor(box(200, 900), phone, card)).toBe(200 - 6 - 64);
  });
});

describe('penguin guide: placing the card', () => {
  it('puts it beside the lit card on a wide screen', () => {
    expect(placeCard(box(200, 300, 100, 500), desk, card)).toEqual({ side: 'right', top: 240, left: 620 });
    expect(placeCard(box(200, 300, 800, 460), desk, card)).toEqual({ side: 'left', top: 240, left: 429 });
  });

  it('on a phone: under it, else over it, else at the bottom', () => {
    expect(placeCard(box(100, 200), phone, card).side).toBe('below');
    expect(placeCard(box(450, 200), phone, card).side).toBe('above');
    expect(placeCard(box(40, 700), phone, card)).toEqual({ side: 'bottom', top: 488, left: 12 });
    expect(placeCard(null, phone, card).side).toBe('bottom');
  });

  it('keeps the card off the tab bar and out from under the Skip button', () => {
    expect(placeCard(box(450, 50), phone, card).side).toBe('above'); // below would reach 740 > 708
    expect(placeCard(box(280, 400), phone, card).side).toBe('bottom'); // above would start at 40 < 64
  });
});

describe('penguin guide: gestures and memory', () => {
  it('picks a gesture for the step', () => {
    const step = { hasTarget: true, side: 'below' as const, first: false, last: false };
    expect(beatFor({ ...step, hasTarget: false, first: true }, true)).toEqual({ action: 'wave', expression: 'talking' });
    expect(beatFor(step, true)).toEqual({ action: 'point', expression: 'talking' });
    expect(beatFor({ ...step, side: 'right' }, false)).toEqual({ action: 'explain', expression: 'smiling' });
    expect(beatFor({ ...step, last: true }, false).action).toBe('present');
  });

  afterEach(() => localStorage.clear());
  it('remembers a guide on this device', () => {
    expect(guideSeen('home')).toBe(false);
    markGuideSeen('home');
    expect(guideSeen('home')).toBe(true);
    expect(guideSeen('kopilka')).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { comicPage, panelCover, planShelf, spread, type PageForm } from './comicPage';

const forms: PageForm[] = ['wide', 'stack', 'full', 'half', 'phone'];

describe('spread', () => {
  it('keeps every panel and never leaves a row empty', () => {
    expect(spread(10, 4)).toEqual([3, 2, 3, 2]);
    expect(spread(10, 2)).toEqual([5, 5]);
    expect(spread(7, 3)).toEqual([3, 2, 2]);
    expect(spread(5, 2)).toEqual([3, 2]);
  });
});

describe('planShelf', () => {
  it('puts a short story beside the long one before it', () => {
    expect(planShelf([10, 2])).toEqual([
      { form: 'wide', span: 4 },
      { form: 'stack', span: 2, height: 412 },
    ]);
  });

  it('gives a long story the whole row when nothing short follows', () => {
    expect(planShelf([10]).map((s) => s.form)).toEqual(['full']);
    expect(planShelf([10, 10]).map((s) => s.form)).toEqual(['full', 'full']);
  });

  it('sets short stories two to a row, and returns a slot per story', () => {
    expect(planShelf([2, 2]).map((s) => s.span)).toEqual([3, 3]);
    expect(planShelf([2, 10, 2, 2, 5]).map((s) => s.form)).toEqual(['half', 'wide', 'stack', 'half', 'full']);
    expect(planShelf([])).toEqual([]);
  });
});

describe('comicPage', () => {
  it('draws one panel per part, inside the page, for any length and form', () => {
    for (const form of forms) {
      for (let parts = 1; parts <= 14; parts += 1) {
        const page = comicPage(parts, form);
        expect(page.panels, `${form} ${parts}`).toHaveLength(parts);
        for (const p of page.panels) {
          expect(p.width).toBeGreaterThan(0);
          expect(p.height).toBeGreaterThan(0);
          expect(p.left).toBeGreaterThanOrEqual(0);
          expect(p.top).toBeGreaterThanOrEqual(0);
          expect(p.left + p.width).toBeLessThanOrEqual(100.001);
          expect(p.top + p.height).toBeLessThanOrEqual(100.001);
        }
      }
    }
  });

  it('makes the stack exactly as tall as the long page beside it', () => {
    const [wide, stack] = planShelf([10, 2]);
    expect(comicPage(2, stack.form, stack.height).height).toBe(comicPage(10, wide.form).height);
  });
});

describe('panelCover', () => {
  const pct = (v: string) => parseFloat(v) / 100;
  it('covers the box with the panel whichever is the wider shape', () => {
    const focus = { x: 0.5, y: 0.25, w: 0.5, h: 0.25, aspect: 2 / 3 };
    for (const box of [0.4, 0.65, 1, 1.33, 1.8, 3]) {
      const c = panelCover(focus, box);
      const left = pct(c.left) + focus.x * pct(c.width);
      const top = pct(c.top) + focus.y * pct(c.height);
      expect(left).toBeLessThanOrEqual(1e-9);
      expect(top).toBeLessThanOrEqual(1e-9);
      expect(left + focus.w * pct(c.width)).toBeGreaterThanOrEqual(1 - 1e-9);
      expect(top + focus.h * pct(c.height)).toBeGreaterThanOrEqual(1 - 1e-9);
      // and the page is not stretched
      expect((pct(c.width) * box) / pct(c.height)).toBeCloseTo(focus.aspect, 6);
    }
  });
});

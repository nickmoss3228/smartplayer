import type { ComicFocus } from '../../modules/comics/useComicFocus';

/**
 * The geometry of a story card drawn as a comic page: one panel per part, so
 * how long a story is can be seen before a word is read. Pure, and it works
 * for any number of parts: 2 and 10 are only what the catalogue holds today.
 *
 * All sizes are in the card's own units (roughly its CSS px at full width);
 * panels come out in percentages, so the page scales with the card.
 */

/** Where a card stands on the shelf, which decides the shape of its page. */
export type PageForm =
  | 'wide' // a long story with a short one beside it
  | 'stack' // that short one: panels one above another, as tall as its neighbour
  | 'full' // a long story alone in its row
  | 'half' // short stories, two to a row
  | 'phone';

export interface Slot {
  form: PageForm;
  /** Columns out of 6 on the desktop grid. */
  span: 2 | 3 | 4 | 6;
  /** 'stack' only: the page height to match, in units. */
  height?: number;
}

type Point = [number, number];

export interface Panel {
  left: number;
  top: number;
  width: number;
  height: number;
  /** clip-path for the panel's own box: the slanted gutters. */
  clip: string;
  /** Width / height of the box. */
  aspect: number;
  /** How far in the slants reach, in % of the box, for what is set inside it. */
  inset: { badgeLeft: number; badgeTop: number; left: number; right: number; bottom: number };
  /** The four corners on the page, for an outline drawn over it. */
  corners: Point[];
}

export interface ComicPage {
  width: number;
  height: number;
  panels: Panel[];
}

/** Stories with this many parts or more get the big card. */
export const LONG_STORY = 5;

const GUTTER = 5;
const WIDTH: Record<PageForm, number> = { wide: 632, stack: 303, full: 962, half: 468, phone: 344 };
const WIDE_ROW = 206;
const FULL_ROW = 236;
const HALF_ROW = 250;
/** A phone row's height by how many panels share it. */
const phoneRow = (panels: number) => (panels === 1 ? 170 : panels === 2 ? 128 : 116);

/** Splits n panels over the rows as evenly as they go: 10 over 4 is 3·2·3·2. */
export const spread = (n: number, rows: number): number[] =>
  Array.from({ length: rows }, (_, i) => Math.ceil((n * (i + 1)) / rows) - Math.ceil((n * i) / rows));

const wideHeight = (parts: number) => Math.max(2, Math.ceil(parts / 5)) * WIDE_ROW;

function rowsFor(parts: number, form: PageForm, height?: number): { panels: number; height: number }[] {
  const even = (rows: number, rowHeight: number) =>
    spread(parts, Math.min(rows, parts)).map((panels) => ({ panels, height: rowHeight }));
  switch (form) {
    case 'wide':
      return even(Math.max(2, Math.ceil(parts / 5)), WIDE_ROW);
    case 'full':
      return even(Math.ceil(parts / 5), FULL_ROW);
    case 'half':
      return even(1, HALF_ROW);
    case 'stack': {
      const rows = parts <= 3 ? parts : Math.ceil(parts / 2);
      return even(rows, (height ?? 2 * WIDE_ROW) / rows);
    }
    case 'phone': {
      const rows = Math.max(1, Math.round(parts / 2.5));
      if (rows === 1) return even(1, 170);
      return spread(parts, rows).map((panels) => ({ panels, height: phoneRow(panels) }));
    }
  }
}

/**
 * Lays a shelf out in reading order. A long story takes two thirds of a row
 * when a short one follows to fill the last third, and the whole row when
 * none does; short stories otherwise go two to a row.
 */
export function planShelf(partCounts: number[]): Slot[] {
  const slots: Slot[] = [];
  for (let i = 0; i < partCounts.length; i += 1) {
    if (partCounts[i] < LONG_STORY) {
      slots.push({ form: 'half', span: 3 });
      continue;
    }
    const next = partCounts[i + 1];
    if (next !== undefined && next < LONG_STORY) {
      slots.push({ form: 'wide', span: 4 }, { form: 'stack', span: 2, height: wideHeight(partCounts[i]) });
      i += 1;
    } else {
      slots.push({ form: 'full', span: 6 });
    }
  }
  return slots;
}

/** The panels of a story's page, in part order. */
export function comicPage(partCount: number, form: PageForm, stackHeight?: number): ComicPage {
  const parts = Math.max(1, partCount);
  const W = WIDTH[form];
  const rows = rowsFor(parts, form, stackHeight);
  const H = rows.reduce((sum, row) => sum + row.height, 0);
  const g = GUTTER / 2;

  // The line between row r-1 and row r, as its y at the left and right edge.
  // Only the stack tilts it: elsewhere the slanted uprights are enough.
  const rowLine = (r: number): Point => {
    if (r === 0) return [0, 0];
    if (r === rows.length) return [H, H];
    const y = rows.slice(0, r).reduce((sum, row) => sum + row.height, 0);
    const tilt = form === 'stack' ? (r % 2 ? 7 : -7) : 0;
    return [y - tilt, y + tilt];
  };
  const at = ([l, r]: Point, x: number) => l + ((r - l) * x) / W;

  const panels = rows.flatMap((row, r) => {
    const column = W / row.panels;
    // The upright between panel k-1 and k: leaning one way, then the other, and
    // a little off the even split, the way a drawn page is. Never random, so a
    // card looks the same on every visit.
    const upright = (k: number): Point => {
      if (k === 0) return [0, 0];
      if (k === row.panels) return [W, W];
      const x = column * k + ((((k * 37 + r * 53) % 7) - 3) / 3) * column * 0.05;
      const lean = Math.min(column * 0.09, 14) * ((k + r) % 2 ? 1 : -1);
      return [x + lean, x - lean];
    };
    const top = rowLine(r);
    const bottom = rowLine(r + 1);

    return Array.from({ length: row.panels }, (_, k): Panel => {
      const [lt, lb] = upright(k).map((x) => (k === 0 ? x : x + g));
      const [rt, rb] = upright(k + 1).map((x) => (k + 1 === row.panels ? x : x - g));
      const yTop = (x: number) => at(top, x) + (r === 0 ? 0 : g);
      const yBottom = (x: number) => at(bottom, x) - (r + 1 === rows.length ? 0 : g);
      const corners: Point[] = [[lt, yTop(lt)], [rt, yTop(rt)], [rb, yBottom(rb)], [lb, yBottom(lb)]];

      const x0 = Math.min(lt, lb);
      const x1 = Math.max(rt, rb);
      const y0 = Math.min(corners[0][1], corners[1][1]);
      const y1 = Math.max(corners[2][1], corners[3][1]);
      const w = x1 - x0;
      const h = y1 - y0;
      return {
        left: (x0 / W) * 100,
        top: (y0 / H) * 100,
        width: (w / W) * 100,
        height: (h / H) * 100,
        aspect: w / h,
        clip: `polygon(${corners
          .map(([x, y]) => `${(((x - x0) / w) * 100).toFixed(2)}% ${(((y - y0) / h) * 100).toFixed(2)}%`)
          .join(', ')})`,
        inset: {
          // Badges sit near the top, where the left edge has barely leaned yet.
          badgeLeft: ((Math.max(lt, lt * 0.8 + lb * 0.2) - x0) / w) * 100,
          badgeTop: ((Math.max(corners[0][1], corners[1][1]) - y0) / h) * 100,
          left: ((Math.max(lt, lb) - x0) / w) * 100,
          right: ((x1 - Math.min(rt, rb)) / w) * 100,
          bottom: ((y1 - Math.min(corners[2][1], corners[3][1])) / h) * 100,
        },
        corners,
      };
    });
  });

  return { width: W, height: H, panels };
}

/**
 * Places a whole comic page so that one of its panels (found by comicFocus)
 * covers a box of the given shape, in percentages of that box. Where the panel
 * is taller than the box it is held nearer the top, which is where faces are.
 */
export function panelCover(page: ComicFocus, boxAspect: number) {
  // A sliver inside the found edge, or a drawn border shows along one side.
  const trim = 0.015;
  const focus = {
    aspect: page.aspect,
    x: page.x + page.w * trim,
    y: page.y + page.h * trim,
    w: page.w * (1 - 2 * trim),
    h: page.h * (1 - 2 * trim),
  };
  const panelAspect = (focus.w / focus.h) * focus.aspect;
  const fitsHeight = panelAspect > boxAspect;
  // Page size as a multiple of the box.
  const width = fitsHeight ? focus.aspect / focus.h / boxAspect : 1 / focus.w;
  const height = fitsHeight ? 1 / focus.h : boxAspect / focus.w / focus.aspect;
  const spareY = focus.h * height - 1;
  return {
    width: `${width * 100}%`,
    height: `${height * 100}%`,
    left: `${(0.5 - (focus.x + focus.w / 2) * width) * 100}%`,
    top: `${(-focus.y * height - spareY * 0.25) * 100}%`,
  };
}

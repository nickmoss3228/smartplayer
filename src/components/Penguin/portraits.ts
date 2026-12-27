// components/Penguin/portraits.ts: which portrait shows a look.
//
// A learner's own avatar goes by level; anyone else is the plain penguin.
import type { PenguinLook } from '../../config/wardrobeCatalog';
import portrait from '../../assets/penguin/penguin_portrait.webp';

/** The penguin at each level, dressed in what it gives: assets/penguin/levels/level_<n>.webp. */
const LEVEL_PORTRAITS = import.meta.glob<string>('../../assets/penguin/levels/level_*.webp', {
  eager: true,
  import: 'default',
  query: '?url',
});

/** The avatar of a level; a level without a drawing of its own wears the last one before it. */
export function levelPortraitUrl(level: number): string {
  for (let n = level; n >= 0; n--) {
    const url = LEVEL_PORTRAITS[`../../assets/penguin/levels/level_${n}.webp`];
    if (url) return url;
  }
  return portrait;
}

/** The portrait of someone whose level is not known: the plain penguin, whatever he wears. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function portraitUrl(_look?: Pick<PenguinLook, 'color' | 'hat'> | null): string {
  return portrait;
}

const ITEM_PICTURES = import.meta.glob<string>('../../assets/penguin/items/*.webp', {
  eager: true,
  import: 'default',
  query: '?url',
});

/** A wardrobe piece as he wears it, for the wardrobe's tiles; null for a colour. */
export const itemPictureUrl = (id: string): string | null =>
  ITEM_PICTURES[`../../assets/penguin/items/${id}.webp`] ?? null;

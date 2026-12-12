// components/Penguin/portraits.ts: which portrait shows a look.
//
// For now there is one: the new penguin's head, plain. The old per-colour and
// per-hat portraits were of the old penguin; hats and colours come back with
// the wardrobe (see WARDROBE_ON in context/PenguinContext.tsx).
import type { PenguinLook } from '../../config/wardrobeCatalog';
import portrait from '../../assets/penguin/penguin_portrait.webp';

/** The portrait for a look. Every look shows the plain penguin until the wardrobe returns. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function portraitUrl(_look?: Pick<PenguinLook, 'color' | 'hat'> | null): string {
  return portrait;
}

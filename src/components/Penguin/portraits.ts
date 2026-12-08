// components/Penguin/portraits.ts: which portrait file shows a look.
//
// Portraits are his head and hat in each colour (assets/penguin/portraits/
// {color}_{hat|none}.webp); shoes and clothes are not in the picture.
import type { PenguinLook } from '../../config/wardrobeCatalog';

const FILES = import.meta.glob('../../assets/penguin/portraits/*.webp', { eager: true, import: 'default' }) as Record<string, string>;
const file = (name: string) => FILES[`../../assets/penguin/portraits/${name}.webp`];

const FALLBACK = 'blue_none';

/** The portrait for a look; a colour or hat with no picture falls back to the plain blue one. */
export function portraitUrl(look: Pick<PenguinLook, 'color' | 'hat'> | null | undefined): string {
  const name = `${look?.color ?? 'blue'}_${look?.hat ?? 'none'}`;
  return file(name) ?? file(`${look?.color ?? 'blue'}_none`) ?? file(FALLBACK);
}

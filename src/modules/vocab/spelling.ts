// modules/vocab/spelling.ts
//
// The app hides English spelling until a word is proven (it sits in the
// копилка). Then the spelling may be shown; this says what to show.

const CYRILLIC = /[Ѐ-ӿ]/;

/**
 * The English as written, from a vocab item's audioKey (or the копилка's
 * lowercased key, which is the same text). Null when there is nothing to show:
 * no key, or a key that fell back to the Russian word.
 */
export const englishSpelling = (audioKey: string | null | undefined): string | null => {
  const text = audioKey?.trim();
  return text && !CYRILLIC.test(text) ? text : null;
};

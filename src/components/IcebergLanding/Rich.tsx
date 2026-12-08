import { Fragment } from 'react';

/**
 * A locale string that may carry <b>…</b> around the phrase a reader should
 * catch while skimming. Only <b> is understood; everything else stays text.
 * For strings read with returnObjects (arrays of cards), where <Trans> with an
 * i18nKey does not fit.
 */
export default function Rich({ text }: { text: string | undefined }) {
  if (!text) return null;
  const parts = text.split(/<b>(.*?)<\/b>/);
  return (
    <>
      {parts.map((part, i) => (i % 2 ? <b key={i}>{part}</b> : <Fragment key={i}>{part}</Fragment>))}
    </>
  );
}

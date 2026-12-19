// components/Kopilka/WordSheet.tsx
//
// One word of the копилка, opened by a tap on its row: the English large (once
// the word is proven; until then the Russian only), the clip at normal speed
// and slowed down, the bookmark, how far through the spaced review it is, and
// every place it is heard, each a way back into that part.

import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { IoBookmark, IoBookmarkOutline, IoChevronForward, IoVolumeHigh } from 'react-icons/io5';
import { LuSnail } from 'react-icons/lu';
import Sheet from '../Sheet/Sheet';
import { englishSpelling } from '../../modules/vocab/spelling';
import { MASTERED_STAGE, bucketOf } from '../../modules/vocab/kopilkaModel';
import type { VocabPlace, VocabStage } from '../../services/vocabProgressServices';
import { dueText } from '../Review/dueText';
import { StageDot } from './KopilkaCards';

const SLOW_RATE = 0.75;

interface WordSheetProps {
  /** Every place this word is heard, in story order. */
  places: VocabPlace[];
  learned: boolean;
  stage: VocabStage | undefined;
  marked: boolean;
  onToggleMark: () => void;
  onPlay: (url: string) => HTMLAudioElement | null;
  coverFor: (place: VocabPlace) => string | null;
  pick: (text: { en: string; ru: string } | null | undefined) => string;
  onClose: () => void;
}

const WordSheet = ({ places, learned, stage, marked, onToggleMark, onPlay, coverFor, pick, onClose }: WordSheetProps) => {
  const { t } = useTranslation();
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Escape to close, focus on the close button while open, and back on the
  // row that opened it: the same contract as the Dashboard's sheets.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  const first = places[0];
  if (!first) return null;
  const clip = places.find((p) => p.audioUrl)?.audioUrl ?? null;
  const spelled = learned ? englishSpelling(first.key) : null;
  const bucket = bucketOf(stage?.stage);
  const passed = Math.min(stage?.stage ?? 0, MASTERED_STAGE);
  const when = dueText(t, stage?.nextReviewAt);

  const play = (rate: number) => {
    if (!clip) return;
    const audio = onPlay(clip);
    if (audio) audio.playbackRate = rate;
  };

  const action =
    'flex min-h-[52px] items-center justify-center gap-2 rounded-card text-[15px] font-bold transition-opacity disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal';

  return createPortal(
    <Sheet onClose={onClose} labelledBy={titleId}>
      <div className="flex max-h-[85dvh] flex-col gap-5 overflow-y-auto p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="m-0 font-mono text-[10px] uppercase tracking-[0.16em] text-dim">{t('kopilka.sheet.eyebrow')}</p>
            <h2 id={titleId} className="m-0 mt-1.5 break-words text-[32px] font-extrabold leading-[1.05] tracking-[-0.03em] text-ink">
              {spelled ?? first.word}
            </h2>
            {spelled ? (
              <p className="m-0 mt-1.5 text-base text-dim">{first.word}</p>
            ) : (
              !learned && <p className="m-0 mt-1.5 text-[13px] text-dim">{t('kopilka.spellingLocked')}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onToggleMark}
            aria-pressed={marked}
            aria-label={marked ? t('words.bookmarked') : t('words.bookmark')}
            className="flex h-11 w-11 flex-none items-center justify-center rounded-full border border-line text-ink transition-colors hover:border-line-strong
              focus-visible:outline-2 focus-visible:outline-signal"
          >
            {marked ? <IoBookmark size={18} /> : <IoBookmarkOutline size={18} />}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => play(1)} disabled={!clip} className={`${action} bg-ink text-white`}>
            <IoVolumeHigh size={18} aria-hidden="true" />
            {t('kopilka.sheet.listen')}
          </button>
          <button type="button" onClick={() => play(SLOW_RATE)} disabled={!clip} className={`${action} border border-line-strong bg-white text-ink`}>
            <LuSnail size={18} aria-hidden="true" />
            {t('kopilka.sheet.slow')}
          </button>
        </div>

        {learned && stage && (
          <div className="rounded-card border border-line p-3.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex items-center gap-2 text-[14px] font-extrabold text-ink">
                <StageDot bucket={bucket} />
                {t(`kopilka.filter.${bucket}`)}
              </span>
              <span className="text-right text-[12px] text-dim">
                {bucket === 'mastered' ? t('kopilka.sheet.masteredNote') : when ? t('kopilka.sheet.next', { when }) : ''}
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-1.5" aria-hidden="true">
              {[1, 2, 3].map((n) => (
                <span key={n} className={`h-1.5 rounded-full ${n <= passed ? 'bg-ink' : 'bg-line'}`} />
              ))}
            </div>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-[11px] font-semibold text-dim">
              {[1, 2, 3].map((n) => (
                <span key={n} className={n <= passed ? 'text-ink' : undefined}>
                  {t(`kopilka.sheet.step${n}`)}
                </span>
              ))}
            </div>
          </div>
        )}

        <div>
          <p className="m-0 mb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-dim">{t('kopilka.sheet.where')}</p>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {places.map((p) => {
              const cover = coverFor(p);
              const partTitle = pick(p.partTitleLocalized) || p.partTitle;
              return (
                <li key={`${p.difficulty}/${p.storyId}/${p.partNumber}`}>
                  <Link
                    to={`/levels/${p.difficulty}/${p.storyId}/${p.partNumber}`}
                    className="flex items-center gap-3 rounded-card border border-line p-2.5 no-underline transition-colors hover:border-line-strong
                      focus-visible:outline-2 focus-visible:outline-signal"
                  >
                    {cover ? (
                      <img src={cover} alt="" className="h-16 w-[52px] flex-none rounded-[6px] object-cover grayscale" />
                    ) : (
                      <span className="h-16 w-[52px] flex-none rounded-[6px] bg-room" aria-hidden="true" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-extrabold text-ink">{partTitle || pick(p.storyTitle)}</span>
                      <span className="mt-0.5 block truncate text-[13px] text-dim">
                        {pick(p.storyTitle)} · {t('kopilka.part', { n: p.partNumber })}
                      </span>
                      <span className="mt-1 block text-[13px] font-bold text-ink">{t('kopilka.sheet.inStory')}</span>
                    </span>
                    <IoChevronForward size={18} aria-hidden="true" className="flex-none text-muted" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          className="h-11 w-full text-sm text-dim transition-colors hover:text-ink"
        >
          {t('kopilka.close')}
        </button>
      </div>
    </Sheet>,
    document.body,
  );
};

export default WordSheet;

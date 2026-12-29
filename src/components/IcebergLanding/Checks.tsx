import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IoVolumeHigh } from 'react-icons/io5';
import type { LeoPart1 } from '../Landing/leoPart1';
import type { PhraseDemo } from '../LandingVariants/usePhraseDemo';
import { say } from './speech';

/**
 * One of the app's own ways to practise, as its own element and not a picture of it: the
 * word tiles (their words come from the two sentences the visitor has just played).
 * The other, recording your voice, is VoicePractice.tsx.
 */

/** Words of the part: how they sound (the clip's file name in the part's vocabulary) and what they mean. */
const WORDS = [
  { en: 'near', ru: 'около' },
  { en: 'convenient', ru: 'удобный' },
  { en: 'local shop', ru: 'местный магазин' },
];
/** The tiles in their order on screen: the three words among others of the same part. */
const TILES = ['квартира', 'удобный', 'только', 'местный магазин', 'около', 'добрый'];
/** Says a word: its clip from the story, or the browser's voice while the story is not loaded. */
function useWord(demo: PhraseDemo, leo: LeoPart1 | null) {
  const [spoken, setSpoken] = useState<string | null>(null);
  return {
    on: (id: string) => spoken === id || (demo.playing && demo.source === id),
    play: (id: string, en: string, ru: string) => {
      const url = leo?.words.find((w) => w.word === ru)?.audioUrl;
      if (url && demo.ready) return demo.playClip(id, url);
      setSpoken(id);
      say(en, 'en-US', () => setSpoken((s) => (s === id ? null : s)));
    },
  };
}
type Word = ReturnType<typeof useWord>;

/** The bars drawn on the listen button, in %: a picture of sound, not of one word. */
const BARS = [22, 40, 70, 48, 88, 62, 100, 74, 46, 82, 58, 34, 66, 44, 26];

/** The first step, so the largest thing on the panel: a wide button that says what it does. It beckons until it is pressed. */
function Listen({ on, heard, onPlay }: { on: boolean; heard: boolean; onPlay: () => void }) {
  const { t } = useTranslation();
  return (
    <button type="button" className={`ck-listen${on ? ' on' : ''}${heard ? '' : ' is-first'}`} onClick={onPlay}>
      <IoVolumeHigh aria-hidden="true" />
      <span>{heard ? t('iceberg.two.checks.wordsAgain') : t('iceberg.two.checks.wordsHear')}</span>
      <span className="ck-bars" aria-hidden="true">{BARS.map((h, k) => <i key={k} style={{ height: `${h}%`, animationDelay: `${(k % 5) * -0.17}s` }} />)}</span>
    </button>
  );
}

function WordTiles({ word }: { word: Word }) {
  const { t } = useTranslation();
  const [at, setAt] = useState(0);
  const [missed, setMissed] = useState<string | null>(null);
  const [heard, setHeard] = useState(false);
  const done = at >= WORDS.length;
  const now = WORDS[Math.min(at, WORDS.length - 1)];
  const found = WORDS.slice(0, at).map((w) => w.ru);
  const listen = () => {
    setHeard(true);
    word.play('ck-word', now.en, now.ru);
  };
  const pick = (tile: string) => {
    // a tile pressed before the word was heard is no answer: it plays the word instead
    if (!heard) return listen();
    if (tile !== now.ru) {
      setMissed(tile);
      word.play('ck-word', now.en, now.ru);
      return;
    }
    setMissed(null);
    setAt(at + 1);
    const next = WORDS[at + 1];
    if (next) word.play('ck-word', next.en, next.ru);
  };
  const title = done ? t('iceberg.two.checks.wordsDone') : missed ? t('iceberg.two.checks.wordsMiss') : t('iceberg.two.checks.wordsAsk');
  return (
    <div className="ck-panel">
      <Listen on={word.on('ck-word')} heard={heard} onPlay={listen} />
      <div className="ck-head">
        {/* the question waits for the word; its place is kept, so the tiles do not jump when it appears */}
        <p className={`ck-head-title${heard ? '' : ' is-waiting'}`} aria-live="polite">{title}</p>
        <p className="ck-head-text">{t('iceberg.two.checks.wordsCount', { n: Math.min(at, WORDS.length), total: WORDS.length })}</p>
      </div>
      <ul className={`ck-tiles${heard ? '' : ' is-waiting'}`}>
        {TILES.map((tile) => (
          <li key={tile}>
            <button type="button" lang="ru" className={found.includes(tile) ? 'is-right' : missed === tile ? 'is-wrong' : ''} disabled={done || found.includes(tile)} onClick={() => pick(tile)}>
              {tile}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The word practice: hear a word, find what it means. */
export function WordPractice({ demo, leo }: { demo: PhraseDemo; leo: LeoPart1 | null }) {
  const { t } = useTranslation();
  const word = useWord(demo, leo);
  return (
    <div className="ck-row">
      <div className="ck-text">
        <h4>{t('landingV.c.more.words.title')}</h4>
        <p>{t('landingV.c.more.words.text')}</p>
      </div>
      <WordTiles word={word} />
    </div>
  );
}

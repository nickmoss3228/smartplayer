import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IoMicOutline, IoVolumeHigh } from 'react-icons/io5';
import type { LeoPart1 } from '../Landing/leoPart1';
import type { PhraseDemo } from '../LandingVariants/usePhraseDemo';
import { say } from './speech';
import { TRY_PEAKS } from './TryPlayer';

/**
 * Two of the app's own ways to practise, as its own elements and not pictures of
 * them: the word tiles, which work (their words come from the two sentences the
 * visitor has just played), and a voice recording beside the narrator's.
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

function Head({ on, onPlay, title, text }: { on: boolean; onPlay: () => void; title: string; text: string }) {
  const { t } = useTranslation();
  return (
    <div className="ck-head">
      <button type="button" className={`ck-play${on ? ' on' : ''}`} onClick={onPlay} aria-label={t('iceberg.two.checks.listen')}>
        <IoVolumeHigh aria-hidden="true" />
      </button>
      <div>
        <p className="ck-head-title">{title}</p>
        <p className="ck-head-text">{text}</p>
      </div>
    </div>
  );
}

function WordTiles({ word }: { word: Word }) {
  const { t } = useTranslation();
  const [at, setAt] = useState(0);
  const [missed, setMissed] = useState<string | null>(null);
  const done = at >= WORDS.length;
  const now = WORDS[Math.min(at, WORDS.length - 1)];
  const found = WORDS.slice(0, at).map((w) => w.ru);
  const pick = (tile: string) => {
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
      <Head on={word.on('ck-word')} onPlay={() => word.play('ck-word', now.en, now.ru)} title={title} text={t('iceberg.two.checks.wordsCount', { n: Math.min(at, WORDS.length), total: WORDS.length })} />
      <ul className="ck-tiles">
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

/** Recording your own voice: the narrator's phrase, and yours under it. */
export function VoicePractice({ demo }: { demo: PhraseDemo }) {
  const { t } = useTranslation();
  const on = demo.playing && demo.source === 'ck-voice';
  // the visitor's own take is drawn a little off the narrator's: same shape, own rhythm
  const mine = TRY_PEAKS[1].map((p, k, all) => Math.max(4, Math.round(0.75 * (all[k + 1] ?? p) + 12 * Math.abs(Math.sin(k)))));
  const row = (peaks: number[], cls: string) => (
    <span className={`ck-wave ${cls}`} aria-hidden="true">{peaks.map((p, k) => <i key={k} style={{ height: `${Math.max(6, p)}%` }} />)}</span>
  );
  return (
    <div className="ck-panel ck-voice">
      <div>
        <button type="button" className={`ck-play${on ? ' on' : ''}`} disabled={!demo.ready} onClick={() => (on ? demo.stop() : demo.playOnce('ck-voice', 1, [1]))} aria-label={t('iceberg.two.checks.listen')}><IoVolumeHigh aria-hidden="true" /></button>
        <p>{t('landingV.a.voice.them')}</p>
        {row(TRY_PEAKS[1], on ? 'on' : '')}
      </div>
      <div>
        <span className="ck-play ck-mic" aria-hidden="true"><IoMicOutline /></span>
        <p>{t('landingV.a.voice.you')}</p>
        {row(mine, 'ck-wave-me')}
      </div>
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

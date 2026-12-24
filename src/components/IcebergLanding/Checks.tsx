import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { IoBulbOutline, IoCheckmark, IoMicOutline, IoVolumeHigh } from 'react-icons/io5';
import type { LeoPart1 } from '../Landing/leoPart1';
import type { PhraseDemo } from '../LandingVariants/usePhraseDemo';
import { say } from './speech';
import { TRY_PEAKS } from './TryPlayer';

/**
 * How malako checks what was heard and makes it stay, one under another: the
 * word tiles, the dictation, repeating aloud and the text that opens at the
 * end. They are the app's own elements, not pictures of them, and the first two
 * work: the words come from the two sentences the visitor has just played.
 */

/** Words of the part: how they sound (the clip's file name in the part's vocabulary) and what they mean. */
const WORDS = [
  { en: 'near', ru: 'около' },
  { en: 'convenient', ru: 'удобный' },
  { en: 'local shop', ru: 'местный магазин' },
];
/** The tiles in their order on screen: the three words among others of the same part. */
const TILES = ['квартира', 'удобный', 'только', 'местный магазин', 'около', 'добрый'];
const DICTATION = { en: 'near', ru: 'около' };
/** The two sentences and their translation, as in the PDF of the part. */
const TEXT = [
  { en: 'I’m a student and I’m studying designing now.', ru: 'Я студент и сейчас учусь на дизайнера.' },
  { en: 'Because the local shop is near my house, it is convenient for me to work here.', ru: 'Местный магазин рядом с моим домом, поэтому мне удобно здесь работать.' },
];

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

function Dictation({ word }: { word: Word }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [hint, setHint] = useState(false);
  const right = text.trim().toLowerCase() === DICTATION.en;
  return (
    <div className="ck-panel">
      <Head on={word.on('ck-dict')} onPlay={() => word.play('ck-dict', DICTATION.en, DICTATION.ru)} title={t('iceberg.two.checks.dictAsk')} text={t('iceberg.two.checks.dictText')} />
      <input
        className={`ck-input${right ? ' is-right' : ''}`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label={t('iceberg.two.checks.dictText')}
        placeholder={hint ? `${DICTATION.en[0]}${' _'.repeat(DICTATION.en.length - 1)}` : ''}
        maxLength={24}
        lang="en"
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
      />
      <p className="ck-foot" role="status">
        {right ? (
          <span className="ck-ok"><IoCheckmark aria-hidden="true" />{t('landingV.quiz.right')} <span lang="en">{DICTATION.en}</span> — <span lang="ru">{DICTATION.ru}</span></span>
        ) : (
          <button type="button" className="ck-ghost" onClick={() => { setHint(true); setText(''); }}><IoBulbOutline aria-hidden="true" />{t('iceberg.two.checks.hint')}</button>
        )}
      </p>
    </div>
  );
}

function Voice({ demo }: { demo: PhraseDemo }) {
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

function PdfPage() {
  const { t } = useTranslation();
  return (
    <div className="ck-page">
      <p className="ck-page-title">{t('landingV.player.title')}</p>
      {TEXT.map((l) => (
        <div key={l.en}>
          <p lang="en">{l.en}</p>
          <p lang="ru">{l.ru}</p>
        </div>
      ))}
    </div>
  );
}

export default function Checks({ demo, leo }: { demo: PhraseDemo; leo: LeoPart1 | null }) {
  const { t } = useTranslation();
  const word = useWord(demo, leo);
  const rows: [string, ReactNode][] = [
    ['words', <WordTiles word={word} />],
    ['dictation', <Dictation word={word} />],
    ['voice', <Voice demo={demo} />],
    ['pdf', <PdfPage />],
  ];
  return (
    <ul className="ck">
      {rows.map(([key, el]) => (
        <li key={key} className="ck-row">
          <div className="ck-text">
            <h4>{t(`landingV.c.more.${key}.title`)}</h4>
            <p>{t(`landingV.c.more.${key}.text`)}</p>
          </div>
          {el}
        </li>
      ))}
    </ul>
  );
}

import { useTranslation } from 'react-i18next';
import { IoMic, IoPlay, IoRefresh, IoStop, IoVolumeHigh } from 'react-icons/io5';
import type { PhraseDemo } from '../LandingVariants/usePhraseDemo';
import { TRY_PEAKS } from './TryPlayer';
import { useVoiceTake } from './useVoiceTake';

/** Which of the demo's two sentences is repeated, and how long the narrator takes over it. */
const PHRASE = 1;
const SECONDS = TRY_PEAKS[PHRASE].length / 11;
const SILENT = TRY_PEAKS[PHRASE].map(() => 0);

const Wave = ({ peaks, cls }: { peaks: number[]; cls: string }) => (
  <span className={`ck-wave ${cls}`} aria-hidden="true">{peaks.map((p, k) => <i key={k} style={{ height: `${Math.max(6, p)}%` }} />)}</span>
);

/**
 * Your own voice, for real: hear the narrator's sentence, say it after them, then hear
 * the two one after the other. The recording never leaves the browser (useVoiceTake).
 */
export function VoicePractice({ demo }: { demo: PhraseDemo }) {
  const { t } = useTranslation();
  const { state, problem, take, live, start, finish } = useVoiceTake(SECONDS);
  const on = (source: string) => demo.playing && demo.source === source;
  const recording = state === 'recording';
  const busy = recording || state === 'asking';

  const mine = () => take && demo.playClip('ck-mine', take.url);
  const narrator = (then?: () => void) => demo.playOnce('ck-voice', PHRASE, [1], then);
  const record = () => {
    demo.stop(); // or the microphone would hear the narrator
    void start();
  };

  const hint = state === 'asking' ? 'asking' : recording ? 'speak' : problem ?? (take ? 'done' : 'hint');
  return (
    <div className="ck-panel ck-voice">
      <div className="ck-voice-call">
        <p className="ck-head-title">{t('iceberg.two.voice.title')}</p>
        <p className="ck-head-text" aria-live="polite">{t(`iceberg.two.voice.${hint}`)}</p>
      </div>

      <div className="ck-voice-row">
        <button type="button" className={`ck-play${on('ck-voice') ? ' on' : ''}`} disabled={!demo.ready || busy} onClick={() => (on('ck-voice') ? demo.stop() : narrator())} aria-label={t('iceberg.two.voice.hearNarrator')}>
          <IoVolumeHigh aria-hidden="true" />
        </button>
        <p>{t('landingV.a.voice.them')}</p>
        <Wave peaks={TRY_PEAKS[PHRASE]} cls={on('ck-voice') ? 'on' : ''} />
      </div>

      <div className="ck-voice-row">
        {take && !busy ? (
          <button type="button" className={`ck-play${on('ck-mine') ? ' on' : ''}`} disabled={!demo.ready} onClick={() => (on('ck-mine') ? demo.stop() : mine())} aria-label={t('iceberg.two.voice.hearMe')}>
            <IoVolumeHigh aria-hidden="true" />
          </button>
        ) : (
          <span className={`ck-play ck-mic${recording ? ' is-live' : ''}`} aria-hidden="true"><IoMic /></span>
        )}
        <p>{t('landingV.a.voice.you')}</p>
        {busy ? <Wave peaks={[...live, ...SILENT].slice(0, SILENT.length)} cls="ck-wave-me" /> : <Wave peaks={take?.peaks ?? SILENT} cls={take ? 'ck-wave-me' : 'ck-wave-none'} />}
      </div>

      {recording ? (
        <button type="button" className="ck-listen is-rec" onClick={finish}><IoStop aria-hidden="true" /><span>{t('iceberg.two.voice.stop')}</span></button>
      ) : take && !busy ? (
        <div className="ck-voice-after">
          <button type="button" className="ck-listen" disabled={!demo.ready} onClick={() => narrator(mine as () => void)}><IoPlay aria-hidden="true" /><span>{t('iceberg.two.voice.compare')}</span></button>
          <button type="button" className="ck-again" onClick={record}><IoRefresh aria-hidden="true" />{t('iceberg.two.voice.again')}</button>
        </div>
      ) : (
        <button type="button" className="ck-listen" disabled={busy} onClick={record}><IoMic aria-hidden="true" /><span>{t('iceberg.two.voice.record')}</span></button>
      )}
      <p className="ck-voice-note">{t('iceberg.two.voice.private')}</p>
    </div>
  );
}

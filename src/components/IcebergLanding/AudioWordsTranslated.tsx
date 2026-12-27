import { useEffect, useRef, useState } from 'react';
import { IoVolumeHigh } from 'react-icons/io5';
import { canSpeak, hush, say } from './speech';

/**
 * The other version of the vocabulary tiles, not shown now (LANDING_WORDS in
 * config/features.ts; the live one is AudioWords).
 *
 * The audio vocabulary as a picture: what is kept is the meaning and the sound,
 * never the English spelling. Each tile has a word in Russian; it steps up, and
 * its atoms stream down into the waveform of the English word. Pressed, the tile
 * says the word in English and the waveform fills as it sounds. Left alone, the
 * tiles take turns showing the same thing without a sound.
 *
 * Drawn on one canvas per tile: the word is rasterised once and points of its ink
 * become the atoms, each with a bar of the waveform to land in. Each word has its
 * own waveform, built from rough segments of its real sound (General American):
 * vowels swell, fricatives and bursts are low noise, stops are short gaps, so no
 * two look alike. The loop runs only while the tiles are on screen; with reduced
 * motion each tile shows the word over its waveform, still. The words are language
 * data, so they stay in code.
 */

/** A piece of a word's sound: a vowel or sonorant (swells), noise (fricative/burst), or a gap (stop closure). */
type Seg = [kind: 'v' | 'n' | 'g', len: number, amp: number];
/** `ru` is on the tile, `en` is only ever said. */
const WORDS: { ru: string; en: string; segs: Seg[] }[] = [
  // θ ɔ t
  { ru: 'мысль', en: 'thought', segs: [['n', 0.22, 0.28], ['v', 0.5, 1], ['g', 0.1, 0], ['n', 0.1, 0.42]] },
  // k j u k ʌ m b ɚ
  { ru: 'огурец', en: 'cucumber', segs: [['n', 0.05, 0.45], ['v', 0.24, 1], ['g', 0.05, 0], ['n', 0.04, 0.4], ['v', 0.17, 0.62], ['v', 0.1, 0.38], ['g', 0.04, 0], ['v', 0.24, 0.5]] },
  // k ɝ n ə l
  { ru: 'полковник', en: 'colonel', segs: [['n', 0.06, 0.4], ['v', 0.42, 0.95], ['v', 0.14, 0.42], ['v', 0.3, 0.58]] },
  // k w aɪ ɚ
  { ru: 'хор', en: 'choir', segs: [['n', 0.07, 0.5], ['v', 0.12, 0.5], ['v', 0.46, 1], ['v', 0.35, 0.55]] },
];

/** One tile's loop, in ms; the tiles are a quarter of it apart, so they take turns. */
const LOOP = 10000;
/** The loop's timeline, in ms: the word alone, its atoms on their way, the waveform, and back. */
const T = { go: 2200, there: 3900, back: 8900 };
/** About how long a word sounds, in ms: how fast its waveform fills. */
const SPOKEN = 850;

/** A steady pseudo-random 0–1 sequence. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1103515245 + 12345) >>> 0;
    return (s >>> 8) / 0xffffff;
  };
}
const hash = (w: string) => [...w].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Bar heights (0–1) for a word's waveform, `n` bars wide. */
function waveBars(word: string, segs: Seg[], n: number): number[] {
  const rnd = seeded(hash(word) ^ 0x9e37);
  const total = segs.reduce((s, x) => s + x[1], 0);
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * total;
    let acc = 0;
    let h = 0.04;
    for (const [kind, len, amp] of segs) {
      if (x < acc + len) {
        const local = (x - acc) / len;
        if (kind === 'v') h = amp * (0.2 + 0.8 * Math.sin(Math.PI * local) ** 0.7) * (0.82 + 0.18 * rnd());
        else if (kind === 'n') h = amp * (0.35 + 0.65 * rnd());
        break;
      }
      acc += len;
    }
    out.push(Math.max(0.04, h));
  }
  return out;
}

/** A point of the word's ink, and where in the waveform it lands. */
interface Atom { x: number; y: number; tx: number; ty: number; delay: number; bend: number; size: number }

/** At most this many atoms a tile. */
const ATOMS = 320;

function atomise(word: string, font: string, w: number, h: number, step: number, bars: Bar[]): Atom[] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return [];
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#000';
  g.fillText(word, w / 2, h / 2, w * 0.9);
  const data = g.getImageData(0, 0, w, h).data;
  const ink: [number, number][] = [];
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      if (data[(Math.floor(y) * w + Math.floor(x)) * 4 + 3] > 110) ink.push([x, y]);
    }
  }
  if (!ink.length) return [];
  const rnd = seeded(hash(word));
  const every = Math.max(1, ink.length / ATOMS);
  const atoms: Atom[] = [];
  // the ink is sorted left to right, and so are the bars: the word pours down, it does not cross over itself
  ink.sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < ink.length; i += every) {
    const [x, y] = ink[Math.floor(i)];
    const along = i / ink.length;
    const bar = bars[Math.min(bars.length - 1, Math.floor(along * bars.length))];
    atoms.push({ x, y, tx: bar.x, ty: h * WAVE_Y + (rnd() - 0.5) * bar.h, delay: along * 0.35 + rnd() * 0.25, bend: (rnd() - 0.5) * w * 0.16, size: step });
  }
  return atoms;
}

interface Bar { x: number; w: number; h: number }
/** Where the word and its waveform stand once both are there, as parts of the tile's height. */
const WORD_Y = 0.27;
const WAVE_Y = 0.66;

type Tile = { ctx: CanvasRenderingContext2D; w: number; h: number; dpr: number; word: string; small: number; atoms: Atom[]; bars: Bar[]; font: string; ink: string; green: string };

/** The word: in the middle of its tile, or (`up` = 1) smaller at the top. */
function drawWord(t: Tile, up: number) {
  const { ctx } = t;
  const size = 1 - (1 - t.small) * up;
  ctx.save();
  ctx.translate(t.w / 2, t.h * (0.5 + (WORD_Y - 0.5) * up));
  ctx.scale(size, size);
  ctx.font = t.font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = t.ink;
  ctx.fillText(t.word, 0, 0, t.w * 0.9); // never wider than the tile, whatever the font did
  ctx.restore();
}

/** The waveform, `grow` tall; while the word is being said, what has not sounded yet (past `said`) is pale. */
function drawWave(t: Tile, grow: number, said: number) {
  const { ctx, h, bars } = t;
  ctx.fillStyle = t.green;
  bars.forEach((b, k) => {
    const bh = Math.max(1.5, b.h * grow);
    ctx.globalAlpha = Math.min(1, grow * 1.5) * (k / bars.length < said ? 1 : 0.3);
    ctx.beginPath();
    ctx.roundRect(b.x - b.w / 2, h * WAVE_Y - bh / 2, b.w, bh, Math.min(1.5, b.w / 2));
    ctx.fill();
  });
  ctx.globalAlpha = 1;
}

/** The atoms on their way from the word to the waveform (`p` 0 to 1). */
function drawAtoms(t: Tile, p: number) {
  const { ctx } = t;
  for (const a of t.atoms) {
    const local = clamp((p - a.delay) / 0.4);
    if (local <= 0 || local >= 1) continue;
    const e = easeInOut(local);
    ctx.globalAlpha = Math.min(1, local * 6, (1 - local) * 4);
    ctx.fillStyle = local > 0.35 ? t.green : t.ink;
    ctx.fillRect(a.x + (a.tx - a.x) * e + a.bend * Math.sin(Math.PI * local), a.y + (a.ty - a.y) * e, a.size, a.size);
  }
  ctx.globalAlpha = 1;
}

export default function AudioWordsTranslated() {
  const [playing, setPlaying] = useState<number | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  /** When each tile's loop began, and when the word now being said was pressed. */
  const began = useRef<number[]>([]);
  const said = useRef<{ i: number; at: number } | null>(null);

  const press = (i: number) => {
    const now = performance.now();
    // straight to its waveform, from wherever its loop was
    const at = (now - began.current[i]) % LOOP;
    began.current[i] = now - (at >= T.go && at < T.back ? at : T.go);
    const mine = { i, at: now };
    said.current = mine;
    setPlaying(i);
    say(WORDS[i].en, 'en-US', () => {
      if (said.current !== mine) return; // another word has cut it off
      said.current = null;
      began.current[i] = performance.now() - T.there; // the waveform stays a while after the word
      setPlaying(null);
    });
  };

  useEffect(() => () => hush(), []);

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let visible = false;
    const start = performance.now();
    // the first word waits its full turn; the others are already a quarter, a half... on their way
    began.current = WORDS.map((_, i) => start - ((WORDS.length - i) % WORDS.length) * (LOOP / WORDS.length));
    let tiles: Tile[] = [];

    const setup = () => {
      tiles = [];
      canvasRefs.current.forEach((cv, i) => {
        if (!cv) return;
        const r = cv.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.max(1, Math.round(r.width));
        const h = Math.max(1, Math.round(r.height));
        cv.width = w * dpr;
        cv.height = h * dpr;
        const ctx = cv.getContext('2d');
        if (!ctx) return;
        const cs = getComputedStyle(cv);
        // the CSS size is the most we want; shrink (all tiles alike) only if the longest word would not fit
        ctx.font = `800 100px ${cs.fontFamily}`;
        const widest = Math.max(...WORDS.map((x) => ctx.measureText(x.ru).width)) / 100;
        const fit = Math.min(parseFloat(cs.fontSize), (w * 0.8) / widest, h * 0.46);
        const px = Math.floor(fit) - 2;
        const font = `800 ${px}px ${cs.fontFamily}`;
        const { ru: word, en, segs } = WORDS[i];
        const heights = waveBars(en, segs, Math.max(14, Math.floor((w * 0.8) / 5)));
        const pitch = (w * 0.8) / heights.length;
        const bars = heights.map((b, k) => ({ x: w * 0.1 + (k + 0.5) * pitch, w: pitch * 0.6, h: b * h * 0.5 }));
        tiles[i] = {
          ctx, w, h, dpr, word, font,
          small: Math.min(1, Math.max(0.62, 14 / px)), // over its waveform it is smaller, but still to be read
          ink: cs.color,
          green: cs.getPropertyValue('--green').trim() || '#00c951',
          atoms: atomise(word, font, w, h, Math.max(1.5, px / 15), bars),
          bars,
        };
      });
    };

    const render = (now: number) => {
      frame = 0;
      tiles.forEach((t, i) => {
        if (!t) return;
        const { ctx, w, h, dpr } = t;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        if (still) {
          drawWord(t, 1);
          drawWave(t, 1, 1);
          return;
        }
        const speaking = said.current?.i === i ? now - said.current.at : null;
        const at = speaking === null ? (now - began.current[i]) % LOOP : Math.min(T.back, now - began.current[i]);
        // while the word is being said its waveform holds, however long the voice takes
        const go = clamp((at - T.go) / (T.there - T.go));
        const back = speaking === null ? clamp((at - T.back) / (LOOP - T.back)) : 0;
        drawWord(t, easeInOut(clamp(go * 2)) * (1 - easeInOut(back)));
        if (go > 0) {
          const rate = speaking === null ? 1 : clamp((speaking - 150) / SPOKEN);
          drawWave(t, easeInOut(clamp((go - 0.35) / 0.65)) * (1 - easeInOut(clamp(back * 2))), rate);
          if (go < 1) drawAtoms(t, go);
        }
      });
      if (visible && !still) frame = requestAnimationFrame(render);
    };

    const redo = () => { setup(); render(performance.now()); };
    redo();

    const io = new IntersectionObserver((entries) => {
      visible = entries.some((e) => e.isIntersecting);
      if (visible && !frame && !still) frame = requestAnimationFrame(render);
    });
    io.observe(list);
    const ro = new ResizeObserver(redo);
    ro.observe(list);
    // the canvas measures the word to fit it; a heavy face that loads later is wider than the fallback
    // it was measured in, so wait for that exact face (nothing else on the page may have asked for it)
    let alive = true;
    const whenFont = async () => {
      const cv = canvasRefs.current.find(Boolean);
      if (!cv || !document.fonts) return;
      const cs = getComputedStyle(cv);
      await document.fonts.load(`800 ${cs.fontSize} ${cs.fontFamily}`, WORDS.map((x) => x.ru).join(''));
      await document.fonts.ready;
      if (alive) redo();
    };
    whenFont().catch(() => {});

    return () => {
      alive = false;
      io.disconnect();
      ro.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <ul ref={listRef} className="dv-aw">
      {WORDS.map(({ ru }, i) => {
        const canvas = <canvas ref={(el) => { canvasRefs.current[i] = el; }} className="dv-aw-canvas" aria-hidden="true" />;
        return (
          <li key={ru} className="dv-aw-tile" lang="ru">
            {canSpeak ? (
              <button type="button" className={`dv-aw-btn${playing === i ? ' ib-playing' : ''}`} aria-label={ru} onClick={() => press(i)}>
                {canvas}
                <IoVolumeHigh className="dv-aw-say" aria-hidden="true" />
              </button>
            ) : (
              <span className="dv-aw-btn" role="img" aria-label={ru}>{canvas}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

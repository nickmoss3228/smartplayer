/**
 * The room's sound, all made in the browser (Web Audio, no files): the fire's
 * crackle, the wind outside the window (stronger while it snows), and a soft
 * jazz trio (electric piano, walking bass, brushes) that plays a cosy loop of
 * chords with little made-up tunes over it, never quite the same twice.
 *
 * And the penguin's own sounds (`play`): slapping footsteps, hops and landings,
 * flipper flaps, belly pats, gulps, snores, and a little chirpy voice for his
 * moods (happy, excited, surprised, curious, sad, a yawn, a contented "ahh"),
 * plus the fridge door and the surprise present. Panned to where he is.
 *
 * Browsers only let sound start after a tap: call `start()` from one. Music,
 * ambience and the penguin each have a switch and a volume, and fade when changed.
 */

import { getPrefs } from '../../modules/settings/preferences';

/** Each channel's loudness at full volume (the slider's 0-1 is squared: it feels even). */
const FULL: Record<SoundChannel, number> = { music: 0.33, ambience: 2.2, penguin: 0.9 };

export type SoundChannel = 'music' | 'ambience' | 'penguin';
export type SoundMix = Record<SoundChannel, { on: boolean; volume: number }>;
export const DEFAULT_MIX: SoundMix = {
  music: { on: true, volume: 0.7 },
  ambience: { on: true, volume: 0.7 },
  penguin: { on: true, volume: 0.7 },
};

/** The penguin's sounds, and the room's little ones. */
export type Sfx =
  | 'step'
  | 'hop'
  | 'land'
  | 'flap'
  | 'swish'
  | 'pat'
  | 'plop'
  | 'rub'
  | 'snore'
  | 'snoreOut'
  | 'gulp'
  | 'fridgeOpen'
  | 'fridgeClose'
  | 'twinkle'
  | 'tada'
  | 'whoosh'
  | 'logIn'
  | 'shiver'
  | 'door'
  | Voice;
export type Voice = 'happy' | 'excited' | 'surprised' | 'curious' | 'sad' | 'yawn' | 'ahh' | 'giggle' | 'hi' | 'content';
/** Beats a minute, and how late the swung eighth lands (2/3 of the beat). */
const BPM = 76;
const SWING = 2 / 3;
const LOOKAHEAD = 0.25;

const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12);
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];

/** Eight bars: root (MIDI), a rootless voicing for the piano, tones for the bass and the tunes. */
const CHORDS: readonly { root: number; voicing: number[]; tones: number[] }[] = [
  { root: 41, voicing: [64, 67, 69, 72], tones: [65, 69, 72, 76, 79] }, // Fmaj9
  { root: 38, voicing: [60, 64, 65, 69], tones: [62, 65, 69, 72, 76] }, // Dm9
  { root: 43, voicing: [65, 69, 70, 74], tones: [67, 70, 74, 77, 81] }, // Gm9
  { root: 36, voicing: [64, 69, 70, 74], tones: [67, 70, 72, 76, 79] }, // C13
  { root: 45, voicing: [64, 67, 72, 76], tones: [64, 67, 69, 72, 76] }, // Am7
  { root: 38, voicing: [63, 66, 72, 75], tones: [62, 66, 69, 72, 74] }, // D7b9
  { root: 43, voicing: [65, 69, 70, 74], tones: [67, 70, 74, 77, 79] }, // Gm9
  { root: 36, voicing: [64, 65, 70, 74], tones: [65, 67, 70, 72, 77] }, // C9sus
];

export class RoomSound {
  private ctx: AudioContext | null = null;
  private music: GainNode | null = null;
  private ambience: GainNode | null = null;
  private penguin: GainNode | null = null;
  private wind: { gain: GainNode; band: BiquadFilterNode; whistle: BiquadFilterNode; whistleGain: GainNode } | null = null;
  private fireBed: GainNode | null = null;
  /** The fire's sounds, through the wall when he is in the kitchen; and the kitchen's fridge hum. */
  private fireOut: GainNode | null = null;
  private fireWall: BiquadFilterNode | null = null;
  private hum: GainNode | null = null;
  private room: 'living' | 'kitchen' = 'living';
  private noise: AudioBuffer | null = null;
  private reverb: ConvolverNode | null = null;
  private timer = 0;
  private mix: SoundMix = DEFAULT_MIX;
  private snow = 0;
  /** How well the fire burns (0-1+): its crackle and roar follow it. */
  private fire = 1;
  // the band's clock
  private nextBeat = 0;
  private beat = 0;
  private bassNext = 0;
  private tune: { at: number; notes: number[] } | null = null;
  // the ambience's clock
  private nextCrackle = 0;
  private nextGust = 0;

  get started() {
    return this.ctx !== null;
  }

  /** From a tap: make the sound and start it (again, if the page was left). */
  start() {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const ctx = new Ctx();
    this.ctx = ctx;
    const master = ctx.createDynamicsCompressor();
    master.threshold.value = -18;
    master.ratio.value = 3;
    master.connect(ctx.destination);
    this.music = ctx.createGain();
    this.ambience = ctx.createGain();
    this.penguin = ctx.createGain();
    this.penguin.gain.value = 0;
    this.penguin.connect(master);
    this.music.gain.value = 0;
    this.ambience.gain.value = 0;
    this.music.connect(master);
    this.ambience.connect(master);
    this.noise = this.makeNoise(4);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.makeImpulse(2.4);
    const wet = ctx.createGain();
    wet.gain.value = 0.28;
    this.reverb.connect(wet);
    wet.connect(this.music);
    this.fireOut = ctx.createGain();
    const wall = ctx.createBiquadFilter();
    wall.type = 'lowpass';
    wall.frequency.value = 20000;
    this.fireOut.connect(wall);
    wall.connect(this.ambience);
    this.fireWall = wall;
    this.makeHum();
    this.makeFireBed();
    this.setRoom(this.room);
    this.makeWind();
    this.nextBeat = ctx.currentTime + 0.3;
    this.nextCrackle = ctx.currentTime + 0.1;
    this.nextGust = ctx.currentTime + 1;
    this.setMix(this.mix);
    this.timer = window.setInterval(() => this.schedule(), 80);
  }

  /** The switches and volumes (eased, so a slider glides). */
  setMix(mix: SoundMix) {
    this.mix = mix;
    const ctx = this.ctx;
    if (!ctx) return;
    for (const ch of ['music', 'ambience', 'penguin'] as const) {
      const node = this[ch];
      const { on, volume } = mix[ch];
      node?.gain.setTargetAtTime(on ? FULL[ch] * volume * volume : 0, ctx.currentTime, 0.15);
    }
  }

  /** How well the fire burns (Cabin's `fire`): it dies to a faint tick of embers, and roars when stoked. */
  setFire(k: number) {
    const was = this.fire;
    this.fire = k;
    if (!this.ctx || !this.fireBed) return;
    // dying: over half a minute, like the flames; caught: at once
    this.fireBed.gain.setTargetAtTime(0.1 * Math.max(0.08, k), this.ctx.currentTime, k > was ? 0.3 : 7);
  }

  /** Which room he is in: from the kitchen the fire is faint, muffled by the wall, and the fridge hums. */
  setRoom(room: 'living' | 'kitchen') {
    this.room = room;
    const ctx = this.ctx;
    if (!ctx || !this.fireOut || !this.fireWall || !this.hum) return;
    const t = ctx.currentTime;
    const kitchen = room === 'kitchen';
    this.fireOut.gain.setTargetAtTime(kitchen ? 0.2 : 1, t, 0.25);
    this.fireWall.frequency.setTargetAtTime(kitchen ? 700 : 20000, t, 0.25);
    this.hum.gain.setTargetAtTime(kitchen ? 0.02 : 0, t, 0.4);
  }

  /** The fridge's low electric hum, with its faint buzz. */
  private makeHum() {
    const ctx = this.ctx!;
    this.hum = ctx.createGain();
    this.hum.gain.value = 0;
    for (const [f, g] of [
      [50, 1],
      [100, 0.5],
      [150, 0.15],
    ] as const) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = g;
      o.connect(og);
      og.connect(this.hum);
      o.start();
    }
    this.hum.connect(this.ambience!);
  }

  /** How hard it snows, 0-1: the wind rises with it. */
  setSnow(k: number) {
    this.snow = k;
    if (!this.ctx || !this.wind) return;
    const t = this.ctx.currentTime;
    this.wind.gain.gain.setTargetAtTime(0.08 + 0.16 * k, t, 2.5);
    this.wind.whistleGain.gain.setTargetAtTime(0.004 + 0.02 * k, t, 2.5);
  }

  /** The page is hidden: hush (and stop the clock); shown again: carry on. */
  pause(paused: boolean) {
    if (!this.ctx) return;
    if (paused) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  dispose() {
    window.clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }

  // ---------------------------------------------------------------- building blocks

  private makeNoise(secs: number) {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * secs), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  /** A soft room for the band: decaying stereo noise. */
  private makeImpulse(secs: number) {
    const ctx = this.ctx!;
    const n = Math.floor(ctx.sampleRate * secs);
    const buf = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
    }
    return buf;
  }

  private loopNoise() {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.loopStart = Math.random();
    src.start();
    return src;
  }

  /** The fire's low roar under the crackles. */
  private makeFireBed() {
    const ctx = this.ctx!;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    this.fireBed = ctx.createGain();
    this.fireBed.gain.value = 0.1;
    this.loopNoise().connect(lp);
    lp.connect(this.fireBed);
    this.fireBed.connect(this.fireOut!);
  }

  /** The wind outside: noise through a slowly wandering band, muffled by the glass, and a faint whistle in the gusts. */
  private makeWind() {
    const ctx = this.ctx!;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 400;
    band.Q.value = 0.9;
    const glass = ctx.createBiquadFilter();
    glass.type = 'lowpass';
    glass.frequency.value = 1300;
    const gain = ctx.createGain();
    gain.gain.value = 0.08;
    this.loopNoise().connect(band);
    band.connect(glass);
    glass.connect(gain);
    gain.connect(this.ambience!);
    const whistle = ctx.createBiquadFilter();
    whistle.type = 'bandpass';
    whistle.frequency.value = 1100;
    whistle.Q.value = 14;
    const whistleGain = ctx.createGain();
    whistleGain.gain.value = 0.004;
    this.loopNoise().connect(whistle);
    whistle.connect(whistleGain);
    whistleGain.connect(this.ambience!);
    this.wind = { gain, band, whistle, whistleGain };
  }

  // ---------------------------------------------------------------- the clock

  private schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const until = ctx.currentTime + LOOKAHEAD;
    // the fire: crackles in little clusters, now and then a pop; its roar breathes
    while (this.nextCrackle < until) {
      const t = this.nextCrackle;
      const k = Math.max(0.06, Math.min(1.4, this.fireNow(t)));
      const pop = Math.random() < 0.06 * k;
      this.crackle(t, pop, k);
      if (Math.random() < 0.3 * k) for (let i = 1; i < 4; i++) this.crackle(t + i * rand(0.01, 0.04), false, k);
      this.nextCrackle = t + rand(0.04, 0.32) / k;
      if (Math.random() < 0.15 && k > 0.5) this.fireBed?.gain.setTargetAtTime(rand(0.07, 0.14) * k, t, 0.4);
    }
    // the wind: a gust every few seconds, its pitch wandering
    while (this.nextGust < until && this.wind) {
      const t = this.nextGust;
      const k = this.snow;
      this.wind.band.frequency.setTargetAtTime(rand(260, 520) + 260 * k * Math.random(), t, rand(0.8, 2));
      this.wind.whistle.frequency.setTargetAtTime(rand(900, 1500), t, 1.2);
      this.wind.gain.gain.setTargetAtTime((0.07 + 0.16 * k) * rand(0.6, 1.4), t, rand(0.6, 1.6));
      this.nextGust = t + rand(1.5, 4.5) * (1 - 0.4 * k);
    }
    // the band, a beat at a time
    const spb = 60 / BPM;
    while (this.nextBeat < until) {
      this.playBeat(this.nextBeat, spb);
      this.nextBeat += spb;
      this.beat++;
    }
  }

  // ---------------------------------------------------------------- the fire

  /** The fire's strength as heard: eased like the flames (down slowly, up fast). */
  private fireHeard = 1;
  private fireHeardAt = 0;
  private fireNow(t: number) {
    const dt = Math.max(0, t - this.fireHeardAt);
    this.fireHeardAt = t;
    const d = this.fire - this.fireHeard;
    this.fireHeard += d * (1 - Math.exp(-dt / (d > 0 ? 0.35 : 7)));
    return this.fireHeard;
  }

  private crackle(t: number, pop: boolean, k = 1) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = pop ? rand(500, 1100) : rand(1800, 6000);
    bp.Q.value = pop ? 2 : rand(1, 4);
    const g = ctx.createGain();
    const peak = (pop ? rand(0.5, 0.9) : rand(0.08, 0.35)) * Math.min(1, 0.4 + 0.6 * k);
    const len = pop ? rand(0.04, 0.08) : rand(0.006, 0.025);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.fireOut!);
    src.start(t, Math.random() * 3, len + 0.02);
  }

  // ---------------------------------------------------------------- the band

  private playBeat(t: number, spb: number) {
    const bar = Math.floor(this.beat / 4);
    const b = this.beat % 4;
    const chord = CHORDS[bar % CHORDS.length];
    const next = CHORDS[(bar + 1) % CHORDS.length];
    const swung = t + spb * SWING;

    // brushes: a sweep every beat, a tap on 2 and 4; the ride's "ding, ding-a ding"
    this.brush(t, spb, b % 2 === 1);
    this.ride(t, b % 2 === 1 ? 0.5 : 0.35);
    if (b % 2 === 1) this.ride(swung, 0.22);

    // walking bass: the root on 1, chord tones, a step into the next chord on 4
    let note: number;
    if (b === 0) note = chord.root;
    else if (b === 3) note = next.root + pick([-1, 1, 2, -2]);
    else note = chord.root + pick([3, 4, 7, 10, 12, 5, 9]) - (Math.random() < 0.3 ? 12 : 0);
    while (note < 33) note += 12;
    while (note > 52) note -= 12;
    if (b === 0 && Math.abs(note - this.bassNext) > 9 && this.bassNext) note += note > this.bassNext ? -12 : 12;
    this.bassNext = note;
    this.bass(t, mtof(note), spb * 0.92);

    // piano comping: the chord on 1 now and then, pushed onto the "and" of 2 or 4
    if (b === 0 && Math.random() < 0.55) this.chord(t, chord.voicing, spb * rand(1.2, 2.2), 0.5);
    if ((b === 1 || b === 3) && Math.random() < 0.45) this.chord(swung, b === 3 ? next.voicing : chord.voicing, spb * rand(0.6, 1.4), 0.42);

    // now and then a little tune over two bars, then rest
    if (b === 0 && bar % 2 === 0) this.tune = Math.random() < 0.6 ? { at: bar, notes: this.makeTune(chord) } : null;
    if (this.tune && bar - this.tune.at < 2) {
      const pos = (bar - this.tune.at) * 4 + b;
      for (const half of [0, 1]) {
        const n = this.tune.notes[pos * 2 + half];
        if (n) this.ep(half ? swung : t, mtof(n), spb * rand(0.5, 1.1), 0.34, 1.4);
      }
    }
  }

  /** Sixteen eighths over two bars: chord tones stepping about, with rests (0). */
  private makeTune(chord: { tones: number[] }) {
    const out: number[] = [];
    let i = Math.floor(chord.tones.length / 2);
    for (let k = 0; k < 16; k++) {
      if (k > 12 || Math.random() < 0.45) {
        out.push(0);
        continue;
      }
      i = Math.max(0, Math.min(chord.tones.length - 1, i + pick([-1, -1, 1, 1, 0, 2, -2])));
      out.push(chord.tones[i] + 12 * (Math.random() < 0.15 ? 1 : 0));
    }
    return out;
  }

  /** A voiced chord on the piano, the notes rolled a hair apart. */
  private chord(t: number, notes: number[], len: number, vel: number) {
    notes.forEach((m, i) => this.ep(t + i * 0.012, mtof(m), len, vel * 0.55, 1));
  }

  /** An electric piano note: a sine with a sine bell on it (FM) that fades, and a soft tail into the room. */
  private ep(t: number, f: number, len: number, vel: number, bright: number) {
    const ctx = this.ctx!;
    const car = ctx.createOscillator();
    const mod = ctx.createOscillator();
    const modGain = ctx.createGain();
    const amp = ctx.createGain();
    car.frequency.value = f;
    mod.frequency.value = f * 1.0;
    modGain.gain.setValueAtTime(f * 1.6 * bright, t);
    modGain.gain.exponentialRampToValueAtTime(f * 0.15, t + 0.35);
    mod.connect(modGain);
    modGain.connect(car.frequency);
    const end = t + len + 0.6;
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(vel * 0.25, t + 0.006);
    const decay = Math.min(0.5, len * 0.8);
    amp.gain.exponentialRampToValueAtTime(vel * 0.09, t + decay);
    amp.gain.setTargetAtTime(0.0001, t + Math.max(len, decay + 0.01), 0.18);
    car.connect(amp);
    amp.connect(this.music!);
    amp.connect(this.reverb!);
    car.start(t);
    mod.start(t);
    car.stop(end);
    mod.stop(end);
  }

  /** The upright: a round low note, plucked. */
  private bass(t: number, f: number, len: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = f;
    const sub = ctx.createOscillator();
    sub.frequency.value = f;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + 0.25);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.5, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.18, t + 0.3);
    g.gain.setTargetAtTime(0.0001, t + len * 0.85, 0.06);
    o.connect(lp);
    sub.connect(lp);
    lp.connect(g);
    g.connect(this.music!);
    o.start(t);
    sub.start(t);
    o.stop(t + len + 0.4);
    sub.stop(t + len + 0.4);
  }

  /** Brushes on the snare: a soft sweep, and a tap on the backbeat. */
  private brush(t: number, spb: number, tap: boolean) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = tap ? 2400 : 4200;
    bp.Q.value = 0.7;
    const g = ctx.createGain();
    const peak = tap ? 0.09 : 0.03;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + (tap ? 0.004 : spb * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + (tap ? 0.18 : spb * 0.9));
    src.connect(bp);
    bp.connect(g);
    g.connect(this.music!);
    src.start(t, Math.random() * 3, spb);
  }

  /** The ride cymbal, very quiet: a few detuned square waves, high-passed, ringing out. */
  private ride(t: number, vel: number) {
    const ctx = this.ctx!;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.035 * vel, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    hp.connect(g);
    g.connect(this.music!);
    for (const r of [1, 1.342, 1.2312, 1.6532]) {
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.value = 520 * r;
      o.connect(hp);
      o.start(t);
      o.stop(t + 0.72);
    }
  }

  // ---------------------------------------------------------------- the penguin and the room's little sounds

  /** Play one of the penguin's (or the room's) sounds now; pan -1 (left) to 1 (right). */
  play(kind: Sfx, pan = 0) {
    const ctx = this.ctx;
    if (!getPrefs().penguinSounds) return; // Settings: «Звуки пингвина»
    if (!ctx || ctx.state !== 'running' || !this.penguin || !this.mix.penguin.on) return;
    const out = ctx.createStereoPanner();
    out.pan.value = Math.max(-0.85, Math.min(0.85, pan));
    out.connect(this.penguin);
    const t = ctx.currentTime + 0.01;
    const v = rand(0.85, 1.15); // no two quite alike
    switch (kind) {
      case 'step':
        // a slap: a flat wet webbed foot on the boards. The crack of skin meeting wood (a sharp
        // band of noise), the foot's thump under it, and a short smacky tail as it peels off
        this.burst(out, t, { type: 'bandpass', f: 1700 * v, q: 1.1 }, 0.95, 0.001, 0.035);
        this.burst(out, t, { type: 'highpass', f: 3200 * v, q: 0.6 }, 0.35, 0.0008, 0.012);
        this.tone(out, t, 210 * v, 95 * v, 0.05, 0.42, 'sine', 0.001);
        this.burst(out, t + 0.028 * v, { type: 'bandpass', f: 900 * v, q: 2.2 }, 0.16, 0.002, 0.03);
        break;
      case 'hop':
        this.sweep(out, t, 600, 1900, 0.18, 0.22);
        break;
      case 'land':
        this.tone(out, t, 120 * v, 50, 0.14, 0.7, 'sine');
        this.burst(out, t, { type: 'lowpass', f: 380, q: 0.7 }, 0.5, 0.003, 0.06);
        break;
      case 'flap':
        this.burst(out, t, { type: 'bandpass', f: 1300 * v, q: 1.2 }, 0.32, 0.006, 0.05);
        this.burst(out, t + 0.03, { type: 'bandpass', f: 1100 * v, q: 1.2 }, 0.22, 0.006, 0.05);
        break;
      case 'swish':
        this.sweep(out, t, 900, 2600, 0.16, 0.16);
        break;
      case 'pat':
        this.tone(out, t, 95 * v, 70, 0.09, 0.55, 'sine');
        this.burst(out, t, { type: 'lowpass', f: 700, q: 0.7 }, 0.25, 0.003, 0.04);
        break;
      case 'plop':
        this.tone(out, t, 85 * v, 45, 0.18, 0.6, 'sine');
        this.burst(out, t, { type: 'lowpass', f: 420, q: 0.7 }, 0.35, 0.01, 0.14);
        break;
      case 'rub':
        this.burst(out, t, { type: 'bandpass', f: 2600 * v, q: 0.8 }, 0.07, 0.09, 0.22);
        break;
      case 'snore': {
        // a soft rumbling breath in through the beak
        const src = this.noiseSrc();
        const lp = this.filter('lowpass', 320, 0.8);
        const g = ctx.createGain();
        const am = ctx.createOscillator();
        const amGain = ctx.createGain();
        am.type = 'sawtooth';
        am.frequency.value = 28;
        amGain.gain.value = 0.06;
        am.connect(amGain);
        amGain.connect(g.gain);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.12, t + 0.6);
        g.gain.linearRampToValueAtTime(0, t + 1.2);
        src.connect(lp);
        lp.connect(g);
        g.connect(out);
        src.start(t, Math.random() * 2, 1.3);
        am.start(t);
        am.stop(t + 1.3);
        break;
      }
      case 'snoreOut':
        this.tone(out, t, 1150, 1500, 0.55, 0.035, 'sine', 0.2);
        break;
      case 'gulp':
        this.tone(out, t, 320 * v, 120, 0.12, 0.4, 'sine');
        this.burst(out, t + 0.02, { type: 'bandpass', f: 900, q: 3 }, 0.12, 0.003, 0.03);
        break;
      case 'fridgeOpen':
        // the seal letting go, the hum of the light
        this.burst(out, t, { type: 'bandpass', f: 420, q: 1.5 }, 0.5, 0.005, 0.09);
        this.tone(out, t + 0.05, 120, 120, 0.9, 0.04, 'sine', 0.3);
        break;
      case 'fridgeClose':
        this.tone(out, t, 95, 48, 0.16, 0.65, 'sine');
        this.burst(out, t, { type: 'lowpass', f: 500, q: 0.7 }, 0.45, 0.003, 0.08);
        // the bottles in the door clink
        this.tone(out, t + 0.07, 3100 * v, 3100 * v, 0.25, 0.05, 'sine');
        this.tone(out, t + 0.12, 3600 * v, 3600 * v, 0.2, 0.035, 'sine');
        break;
      case 'twinkle':
        [1568, 2093, 2637].forEach((f, i) => this.bell(out, t + i * 0.09, f, 0.09));
        break;
      case 'tada':
        this.burst(out, t, { type: 'highpass', f: 1200, q: 0.7 }, 0.5, 0.002, 0.05);
        [523, 659, 784, 1047, 1319].forEach((f, i) => this.bell(out, t + 0.05 + i * 0.07, f, 0.12));
        break;
      case 'whoosh': {
        // the fire catching: a rising roar of air
        const src = this.noiseSrc();
        const lp = this.filter('lowpass', 200, 0.8);
        lp.frequency.exponentialRampToValueAtTime(1800, t + 0.35);
        lp.frequency.exponentialRampToValueAtTime(500, t + 1.4);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.9, t + 0.3);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
        src.connect(lp);
        lp.connect(g);
        g.connect(out);
        src.start(t, Math.random() * 2, 1.6);
        for (let i = 0; i < 7; i++) this.crackleTo(out, t + 0.15 + Math.random() * 0.9);
        break;
      }
      case 'logIn':
        // wood on the grate: a hollow knock and a rattle
        this.tone(out, t, 210 * v, 140, 0.12, 0.5, 'triangle');
        this.burst(out, t, { type: 'bandpass', f: 900, q: 1.5 }, 0.35, 0.002, 0.05);
        this.tone(out, t + 0.09, 260 * v, 180, 0.08, 0.25, 'triangle');
        break;
      case 'door':
        // the latch, a short wooden creak, the door bumping shut
        this.burst(out, t, { type: 'bandpass', f: 2400, q: 4 }, 0.3, 0.002, 0.02);
        this.tone(out, t + 0.05, 380 * v, 300 * v, 0.28, 0.06, 'sawtooth', 0.05);
        this.tone(out, t + 0.36, 110, 60, 0.14, 0.55, 'sine');
        this.burst(out, t + 0.36, { type: 'lowpass', f: 500, q: 0.7 }, 0.4, 0.003, 0.07);
        break;
      case 'shiver':
        // teeth (beak) chattering: a quick run of little clicks
        for (let i = 0; i < 9; i++) this.burst(out, t + i * rand(0.045, 0.06), { type: 'bandpass', f: rand(2500, 3400), q: 6 }, 0.22, 0.001, 0.012);
        break;
      default:
        this.voice(out, t, kind);
    }
  }

  /** A crackle into a given output (the fire catching, heard with his sounds). */
  private crackleTo(out: AudioNode, t: number) {
    this.burst(out, t, { type: 'bandpass', f: rand(1800, 5000), q: 2 }, rand(0.15, 0.4), 0.002, rand(0.006, 0.02));
  }

  private noiseSrc() {
    const src = this.ctx!.createBufferSource();
    src.buffer = this.noise;
    return src;
  }

  private filter(type: BiquadFilterType, f: number, q: number) {
    const b = this.ctx!.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }

  /** A short shaped burst of filtered noise. */
  private burst(out: AudioNode, t: number, f: { type: BiquadFilterType; f: number; q: number }, peak: number, attack: number, len: number) {
    const ctx = this.ctx!;
    const src = this.noiseSrc();
    const bf = this.filter(f.type, f.f, f.q);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + len);
    src.connect(bf);
    bf.connect(g);
    g.connect(out);
    src.start(t, Math.random() * 3, attack + len + 0.02);
  }

  /** Noise through a band that slides: a whoosh. */
  private sweep(out: AudioNode, t: number, f0: number, f1: number, len: number, peak: number) {
    const ctx = this.ctx!;
    const src = this.noiseSrc();
    const bf = this.filter('bandpass', f0, 1.4);
    bf.frequency.exponentialRampToValueAtTime(f1, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + len * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(bf);
    bf.connect(g);
    g.connect(out);
    src.start(t, Math.random() * 3, len + 0.02);
  }

  /** A tone gliding from f0 to f1: thumps (low), clinks and whistles (high). */
  private tone(out: AudioNode, t: number, f0: number, f1: number, len: number, peak: number, type: OscillatorType, attack = 0.004) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + len + 0.02);
  }

  /** A little bell: a sine and its octave, ringing out. */
  private bell(out: AudioNode, t: number, f: number, peak: number) {
    this.tone(out, t, f, f, 0.9, peak, 'sine', 0.003);
    this.tone(out, t, f * 2.01, f * 2.01, 0.4, peak * 0.3, 'sine', 0.003);
  }

  /**
   * His voice: chirps, each a glide from one pitch to another, through a nasal
   * formant with a wobble of vibrato (a small, squeaky, friendly bird).
   */
  private voice(out: AudioNode, t: number, mood: Voice) {
    const ctx = this.ctx!;
    const LINES: Record<Voice, [number, number, number][]> = {
      happy: [[700, 1000, 0.1], [900, 1300, 0.14]],
      excited: [[800, 1200, 0.07], [900, 1350, 0.07], [1000, 1550, 0.13]],
      surprised: [[480, 1150, 0.24]],
      curious: [[620, 580, 0.1], [640, 930, 0.17]],
      sad: [[720, 430, 0.5]],
      yawn: [[640, 300, 0.95]],
      ahh: [[760, 520, 0.55]],
      giggle: [[900, 1000, 0.05], [960, 1060, 0.05], [1020, 1120, 0.05], [1080, 1250, 0.07]],
      hi: [[700, 1100, 0.12], [1100, 880, 0.13]],
      content: [[430, 500, 0.28]],
    };
    const lift = rand(0.94, 1.08);
    let at = t;
    for (const [f0, f1, len] of LINES[mood]) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f0 * lift, at);
      o.frequency.exponentialRampToValueAtTime(f1 * lift, at + len);
      const vib = ctx.createOscillator();
      const vibGain = ctx.createGain();
      vib.frequency.value = mood === 'sad' || mood === 'yawn' ? 5 : 9;
      vibGain.gain.value = f0 * lift * 0.025;
      vib.connect(vibGain);
      vibGain.connect(o.frequency);
      const formant = this.filter('bandpass', 1500, 2.2);
      const body = this.filter('lowpass', 3200, 0.7);
      const g = ctx.createGain();
      const peak = mood === 'content' || mood === 'yawn' ? 0.35 : 0.5;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(peak, at + Math.min(0.03, len * 0.3));
      g.gain.setValueAtTime(peak, at + len * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      o.connect(formant);
      o.connect(body);
      formant.connect(g);
      body.connect(g);
      g.connect(out);
      o.start(at);
      vib.start(at);
      o.stop(at + len + 0.02);
      vib.stop(at + len + 0.02);
      at += len + 0.025;
    }
    // a yawn is half breath
    if (mood === 'yawn') this.burst(out, t, { type: 'bandpass', f: 900, q: 0.8 }, 0.08, 0.3, 0.7);
  }
}

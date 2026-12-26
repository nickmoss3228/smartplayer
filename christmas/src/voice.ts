// English speech from the device's own voices, plus two tiny sounds.
// To use recorded audio instead, only `say` has to change.
let on = true;
let ctx: AudioContext | null = null;
let current: SpeechSynthesisUtterance | null = null;

const synth = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
const GOOD = [/natural/i, /Google UK English Female/i, /Samantha|Serena|Kate|Martha/i, /Google/i, /Zira|Hazel/i];

function bestVoice(): SpeechSynthesisVoice | undefined {
  const english = (synth?.getVoices() ?? []).filter((v) => /^en[-_]/i.test(v.lang));
  for (const re of GOOD) {
    const hit = english.find((v) => re.test(v.name));
    if (hit) return hit;
  }
  return english[0];
}
synth?.getVoices(); // Chrome loads the list lazily; asking once starts it

export function say(text: string, slow = false) {
  if (!on || !synth) return;
  // Chrome can swallow a sentence that follows a needless cancel, or one that nothing refers to any more
  if (synth.speaking || synth.pending) synth.cancel();
  const u = (current = new SpeechSynthesisUtterance(text));
  u.lang = "en-GB";
  const voice = bestVoice();
  if (voice) {
    u.voice = voice;
    u.lang = voice.lang;
  }
  u.rate = slow ? 0.55 : 0.88;
  u.pitch = 1.08;
  u.onend = () => {
    if (current === u) current = null;
  };
  synth.speak(u);
}

export function setSound(value: boolean) {
  on = value;
  if (!value) synth?.cancel();
}

function note(freq: number, at: number, len: number, gain: number) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.value = freq;
  amp.gain.setValueAtTime(0, ctx.currentTime + at);
  amp.gain.linearRampToValueAtTime(gain, ctx.currentTime + at + 0.01);
  amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + len);
  osc.connect(amp).connect(ctx.destination);
  osc.start(ctx.currentTime + at);
  osc.stop(ctx.currentTime + at + len);
}

export type Sound = "pop" | "win" | "knock" | "tweet" | "munch" | "bells";

export function sound(kind: Sound) {
  if (!on) return;
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    if (kind === "pop") note(520, 0, 0.12, 0.08);
    else if (kind === "knock") note(190, 0, 0.09, 0.2);
    else if (kind === "munch") [240, 200].forEach((f, i) => note(f, i * 0.09, 0.07, 0.14));
    else if (kind === "tweet") [2300, 2900, 2500, 3100].forEach((f, i) => note(f, i * 0.12, 0.1, 0.05));
    else if (kind === "bells") [0, 1, 2, 3, 4, 5, 6, 7].forEach((i) => note(i % 2 ? 2093 : 1760, i * 0.17, 0.25, 0.05));
    else [784, 988, 1175, 1568].forEach((f, i) => note(f, i * 0.09, 0.5, 0.09));
  } catch {
    // no audio on this device: the game is playable without it
  }
}

import { audioGraph } from '../../engine/audio';

/**
 * The shop's own sounds, synthesised on the shared audio graph: a cracked
 * door bell, the till, the press slamming down, a sad "no" buzz, and the
 * rattle of junk going into your pocket.
 */
function tone(type: OscillatorType, from: number, to: number, dur: number, vol: number, delay = 0) {
  const a = audioGraph();
  if (!a) return;
  const { ctx, master } = a;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function noise(dur: number, vol: number, freq: number, q = 1, delay = 0, type: BiquadFilterType = 'bandpass') {
  const a = audioGraph();
  if (!a) return;
  const { ctx, master, noiseBuffer } = a;
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(gain).connect(master);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.05);
}

/** A metallic hit: a few inharmonic partials that ring and die. */
function clank(base: number, vol: number, delay = 0, ring = 0.5) {
  for (const [ratio, v] of [
    [1, 1],
    [2.76, 0.6],
    [5.4, 0.35],
    [8.93, 0.2],
  ]) {
    tone('sine', base * ratio, base * ratio * 0.995, ring / Math.sqrt(ratio), vol * v, delay);
  }
  noise(0.05, vol * 1.2, base * 6, 0.8, delay);
}

export const shopSfx = {
  /** Junk rattles into your pocket. */
  junk() {
    for (let i = 0; i < 3; i++) clank(900 + Math.random() * 900, 0.05, i * 0.045, 0.15);
    tone('triangle', 520, 1040, 0.12, 0.06, 0.12);
  },
  /** The bell over the door, slightly cracked. */
  bell() {
    clank(1320, 0.07, 0, 1.1);
    clank(1342, 0.05, 0.004, 0.9);
  },
  /** Opening a menu: a drawer sliding out. */
  open() {
    noise(0.18, 0.12, 900, 0.7, 0, 'lowpass');
    tone('square', 220, 330, 0.06, 0.03, 0.12);
  },
  move() {
    tone('square', 880, 880, 0.025, 0.035);
  },
  /** Till drawer: ka-CHING. */
  buy() {
    noise(0.08, 0.2, 2500, 1.2);
    clank(2093, 0.06, 0.07, 0.7);
    clank(2637, 0.05, 0.12, 0.8);
  },
  /** Not enough Chits, or not enough parts. */
  denied() {
    tone('sawtooth', 140, 110, 0.18, 0.08);
    tone('sawtooth', 147, 115, 0.18, 0.06);
  },
  /** The press slamming down, then a hiss of steam. */
  press() {
    tone('sine', 110, 40, 0.35, 0.4);
    noise(0.25, 0.35, 400, 0.6, 0, 'lowpass');
    clank(420, 0.12, 0.01, 0.9);
    clank(610, 0.08, 0.03, 0.6);
    noise(0.9, 0.1, 5000, 0.5, 0.25, 'highpass');
  },
  /** Something new comes out of the press. */
  reveal() {
    [523, 659, 784, 1047, 1319].forEach((f, i) => tone('triangle', f, f, 0.22, 0.07, 0.45 + i * 0.07));
    clank(2093, 0.04, 0.85, 1.2);
  },
};

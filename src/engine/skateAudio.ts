// Jet skate sounds, synthesised: a looping wheel roll and jet hum whose
// levels follow the skating, plus one-shots for deploying and braking.
import { audioGraph } from './audio';

interface Loop {
  roll: GainNode;
  rollFilter: BiquadFilterNode;
  jet: GainNode;
  jetOsc: OscillatorNode;
  jetOsc2: OscillatorNode;
  jetFilter: BiquadFilterNode;
  hiss: GainNode;
  screech: GainNode;
  screechOsc: OscillatorNode;
}

let loop: Loop | null = null;

function build(): Loop | null {
  const g = audioGraph();
  if (!g) return null;
  const { ctx, sfx: master, noiseBuffer } = g;
  const noiseSrc = () => {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuffer;
    s.loop = true;
    s.loopStart = Math.random() * 0.5;
    s.start();
    return s;
  };
  // Wheels: band-passed noise with a slow wobble, like urethane on stone.
  const rollFilter = ctx.createBiquadFilter();
  rollFilter.type = 'bandpass';
  rollFilter.frequency.value = 500;
  rollFilter.Q.value = 0.8;
  const roll = ctx.createGain();
  roll.gain.value = 0;
  noiseSrc().connect(rollFilter).connect(roll).connect(master);

  // Jet: a detuned saw pair through a low-pass, plus airy hiss.
  const jetFilter = ctx.createBiquadFilter();
  jetFilter.type = 'lowpass';
  jetFilter.frequency.value = 400;
  jetFilter.Q.value = 3;
  const jet = ctx.createGain();
  jet.gain.value = 0;
  const jetOsc = ctx.createOscillator();
  jetOsc.type = 'sawtooth';
  jetOsc.frequency.value = 70;
  const jetOsc2 = ctx.createOscillator();
  jetOsc2.type = 'sawtooth';
  jetOsc2.frequency.value = 70;
  jetOsc2.detune.value = 18;
  jetOsc.connect(jetFilter);
  jetOsc2.connect(jetFilter);
  jetFilter.connect(jet).connect(master);
  jetOsc.start();
  jetOsc2.start();
  const hissFilter = ctx.createBiquadFilter();
  hissFilter.type = 'highpass';
  hissFilter.frequency.value = 3000;
  const hiss = ctx.createGain();
  hiss.gain.value = 0;
  noiseSrc().connect(hissFilter).connect(hiss).connect(master);

  // Brake: a narrow squeal over grinding noise.
  const screech = ctx.createGain();
  screech.gain.value = 0;
  const screechOsc = ctx.createOscillator();
  screechOsc.type = 'triangle';
  screechOsc.frequency.value = 2300;
  screechOsc.connect(screech);
  const grind = ctx.createBiquadFilter();
  grind.type = 'bandpass';
  grind.frequency.value = 2600;
  grind.Q.value = 4;
  noiseSrc().connect(grind).connect(screech);
  screech.connect(master);
  screechOsc.start();

  return { roll, rollFilter, jet, jetOsc, jetOsc2, jetFilter, hiss, screech, screechOsc };
}

export interface SkateSound {
  /** 0..1, deployed and on the ground. */
  rolling: number;
  /** Forward speed in m/s. */
  speed: number;
  /** 0..1 jet push. */
  thrust: number;
  braking: boolean;
}

/** Call every frame; silent until audio has been unlocked. */
export function updateSkateSound(s: SkateSound) {
  if (!loop) loop = build();
  if (!loop) return;
  const ctx = loop.roll.context;
  const t = ctx.currentTime;
  const v = Math.min(1, s.speed / 15);
  const ease = 0.06;
  const wobble = 1 + 0.25 * Math.sin(t * (6 + v * 30));
  loop.roll.gain.setTargetAtTime(s.rolling * v * 0.32 * wobble, t, ease);
  loop.rollFilter.frequency.setTargetAtTime(300 + v * 1400, t, ease);
  loop.jet.gain.setTargetAtTime(s.thrust * (0.05 + v * 0.07), t, ease);
  const pitch = 55 + v * 90 + s.thrust * 25;
  loop.jetOsc.frequency.setTargetAtTime(pitch, t, ease);
  loop.jetOsc2.frequency.setTargetAtTime(pitch, t, ease);
  loop.jetFilter.frequency.setTargetAtTime(250 + s.thrust * 900 + v * 600, t, ease);
  loop.hiss.gain.setTargetAtTime(s.thrust * 0.05 + v * 0.025 * s.rolling, t, ease);
  const brake = s.braking && s.rolling > 0.5 && s.speed > 2.5 ? Math.min(1, s.speed / 10) : 0;
  loop.screech.gain.setTargetAtTime(brake * 0.06, t, 0.03);
  loop.screechOsc.frequency.setTargetAtTime(1900 + v * 900 + Math.random() * 120, t, 0.02);
}

function blip(type: OscillatorType, from: number, to: number, dur: number, vol: number, delay = 0) {
  const g = audioGraph();
  if (!g) return;
  const { ctx, sfx: master } = g;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function burst(dur: number, vol: number, from: number, to: number, delay = 0) {
  const g = audioGraph();
  if (!g) return;
  const { ctx, sfx: master, noiseBuffer } = g;
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 1.2;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(gain).connect(master);
  src.start(t);
  src.stop(t + dur + 0.02);
}

export const skateSfx = {
  /** Clamps snap shut, then the jets light with a rising whoosh. */
  deploy() {
    blip('square', 1300, 900, 0.04, 0.12);
    blip('square', 1700, 1200, 0.04, 0.1, 0.05);
    burst(0.45, 0.4, 400, 3200, 0.06);
    blip('sawtooth', 90, 260, 0.35, 0.08, 0.06);
  },
  /** Jets cut and the frames fold. */
  stow() {
    burst(0.25, 0.25, 2400, 300);
    blip('square', 900, 600, 0.05, 0.1, 0.08);
  },
  /** Thump of hitting a wall at speed. */
  bonk(strength: number) {
    const v = Math.min(1, strength / 12);
    burst(0.2, 0.5 * v, 900, 120);
    blip('sine', 140, 40, 0.2, 0.5 * v);
  },
  /** Wheels touching down after a jump. */
  land(strength: number) {
    const v = Math.min(1, strength / 10);
    burst(0.12, 0.35 * v + 0.1, 1800, 500);
    blip('triangle', 260, 120, 0.08, 0.15 * v + 0.05);
  },
};

// Endless suspense music, generated live with the Web Audio API (no audio files).
//
// Layers:
//   - a dark, slowly breathing drone
//   - a heartbeat thump on every beat
//   - a quiet clock-like tick between beats
//   - a long pad note every 8 beats (chosen at random, so it never repeats exactly)
//   - a high shimmer every 16 beats, and a rising noise sweep every 32 beats
//
// Because the pad notes are random and the layers repeat at different lengths,
// the music evolves instead of looping obviously.

import { getAudio } from "./sounds";

const BPM = 62;
const BEAT = 60 / BPM;
const LEVEL = 0.55; // overall music volume
const DUCKED = 0.12; // volume while an alert jingle or voice is playing
const LOOKAHEAD = 2.5; // schedule this many seconds ahead
const NOTES = [110, 130.81, 164.81, 98, 123.47, 146.83]; // A2 C3 E3 G2 B2 D3

let running = false;
let master: GainNode | null = null;
let held: AudioScheduledSourceNode[] = []; // nodes that run for as long as the music does
let timer: number | null = null;
let nextBeat = 0;
let beat = 0;
let noise: AudioBuffer | null = null;

function noiseBuffer(c: AudioContext): AudioBuffer {
  if (!noise) {
    noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noise;
}

// Fade a gain node in and out so notes never click.
function envelope(g: GainNode, t: number, attack: number, peak: number, end: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + end);
}

function thump(c: AudioContext, dest: AudioNode, t: number, level: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(78, t);
  o.frequency.exponentialRampToValueAtTime(36, t + 0.3);
  envelope(g, t, 0.01, level, 0.34);
  o.connect(g).connect(dest);
  o.start(t);
  o.stop(t + 0.4);
}

function tick(c: AudioContext, dest: AudioNode, t: number) {
  const s = c.createBufferSource();
  s.buffer = noiseBuffer(c);
  const f = c.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = 4500;
  const g = c.createGain();
  envelope(g, t, 0.003, 0.03, 0.05);
  s.connect(f).connect(g).connect(dest);
  s.start(t, Math.random() * 2);
  s.stop(t + 0.08);
}

function pad(c: AudioContext, dest: AudioNode, t: number, freq: number) {
  const f = c.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = 700;
  const g = c.createGain();
  envelope(g, t, 2.5, 0.05, 7);
  f.connect(g).connect(dest);
  for (const detune of [-8, 8]) {
    const o = c.createOscillator();
    o.type = "triangle";
    o.frequency.value = freq;
    o.detune.value = detune;
    o.connect(f);
    o.start(t);
    o.stop(t + 7.2);
  }
}

function shimmer(c: AudioContext, dest: AudioNode, t: number) {
  const o = c.createOscillator();
  o.type = "sine";
  o.frequency.value = 659.25;
  const vib = c.createOscillator(); // gentle wobble in pitch
  vib.frequency.value = 5;
  const depth = c.createGain();
  depth.gain.value = 6;
  vib.connect(depth).connect(o.frequency);
  const g = c.createGain();
  envelope(g, t, 1.2, 0.012, 4);
  o.connect(g).connect(dest);
  o.start(t);
  vib.start(t);
  o.stop(t + 4.2);
  vib.stop(t + 4.2);
}

function riser(c: AudioContext, dest: AudioNode, t: number) {
  const s = c.createBufferSource();
  s.buffer = noiseBuffer(c);
  s.loop = true;
  const f = c.createBiquadFilter();
  f.type = "bandpass";
  f.Q.value = 3;
  f.frequency.setValueAtTime(300, t);
  f.frequency.exponentialRampToValueAtTime(3000, t + 4);
  const g = c.createGain();
  envelope(g, t, 3.6, 0.035, 4.1);
  s.connect(f).connect(g).connect(dest);
  s.start(t);
  s.stop(t + 4.3);
}

// Called twice a second: queue up every beat that falls in the next couple of seconds.
function schedule() {
  const a = getAudio();
  if (!a || !master) return;
  const c = a.ctx;
  if (nextBeat < c.currentTime - 0.5) nextBeat = c.currentTime + 0.1; // catch up after a pause
  while (nextBeat < c.currentTime + LOOKAHEAD) {
    const t = nextBeat;
    thump(c, master, t, 0.5); // "lub"
    thump(c, master, t + 0.22, 0.28); // "dub"
    tick(c, master, t + BEAT / 2);
    if (beat % 8 === 0) pad(c, master, t, NOTES[Math.floor(Math.random() * NOTES.length)]);
    if (beat % 16 === 6) shimmer(c, master, t);
    if (beat % 32 === 24) riser(c, master, t);
    nextBeat += BEAT;
    beat++;
  }
}

/** Start the music (fades in over 4 seconds). Does nothing until the browser has allowed sound. */
export function startMusic() {
  const a = getAudio();
  if (!a || running || a.ctx.state !== "running") return;
  const { ctx: c, out } = a;
  running = true;

  master = c.createGain();
  master.gain.setValueAtTime(0.0001, c.currentTime);
  master.gain.exponentialRampToValueAtTime(LEVEL, c.currentTime + 4);
  master.connect(out);

  // The drone: four low sawtooth tones through a filter that slowly opens and closes.
  const filter = c.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 240;
  filter.Q.value = 3;
  const lfo = c.createOscillator();
  lfo.frequency.value = 0.07;
  const depth = c.createGain();
  depth.gain.value = 110;
  lfo.connect(depth).connect(filter.frequency);
  const droneGain = c.createGain();
  droneGain.gain.value = 0.08;
  for (const [freq, detune] of [[55, -8], [55, 8], [82.41, 0], [110, -4]]) {
    const o = c.createOscillator();
    o.type = "sawtooth";
    o.frequency.value = freq;
    o.detune.value = detune;
    o.connect(filter);
    o.start();
    held.push(o);
  }
  filter.connect(droneGain).connect(master);
  lfo.start();
  held.push(lfo);

  nextBeat = c.currentTime + 0.3;
  beat = 0;
  timer = window.setInterval(schedule, 500);
  schedule();
}

/** Fade the music out and stop it. */
export function stopMusic() {
  if (!running) return;
  running = false;
  if (timer !== null) {
    window.clearInterval(timer);
    timer = null;
  }
  const m = master;
  const nodes = held;
  master = null;
  held = [];
  const a = getAudio();
  if (m && a) {
    const now = a.ctx.currentTime;
    m.gain.cancelScheduledValues(now);
    m.gain.setValueAtTime(Math.max(m.gain.value, 0.0001), now);
    m.gain.exponentialRampToValueAtTime(0.0001, now + 0.8);
  }
  window.setTimeout(() => {
    nodes.forEach((n) => {
      try {
        n.stop();
      } catch {
        /* already stopped */
      }
    });
    m?.disconnect(); // also silences any notes that were queued but have not played yet
  }, 900);
}

/** Turn the music down while a jingle or voice plays (true), then back up (false). */
export function duckMusic(on: boolean) {
  const a = getAudio();
  if (!a || !master) return;
  const g = master.gain;
  const now = a.ctx.currentTime;
  g.cancelScheduledValues(now);
  g.setTargetAtTime(on ? DUCKED : LEVEL, now, 0.25);
}

// Alert sounds made with the browser's Web Audio API. There are no sound files:
// we build each noise from simple tones, which also avoids any licensing problems.

let ctx: AudioContext | null = null;
let out: AudioNode | null = null;
let analyser: AnalyserNode | null = null;

export function getContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    // A compressor keeps several overlapping tones from getting harshly loud.
    const comp = ctx.createDynamicsCompressor();
    comp.connect(ctx.destination);
    // A silent listener on the output, used only to measure loudness while testing.
    analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    comp.connect(analyser);
    out = comp;
  }
  return ctx;
}

/** The audio context and the shared output every sound should connect to. */
export function getAudio(): { ctx: AudioContext; out: AudioNode } | null {
  const c = getContext();
  return c && out ? { ctx: c, out } : null;
}

/** Current loudness (0 to 1) of everything being played. Used for testing. */
export function getOutputLevel(): { rms: number; peak: number } {
  if (!analyser) return { rms: 0, peak: 0 };
  const buf = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(buf);
  let sum = 0;
  let peak = 0;
  for (const v of buf) {
    sum += v * v;
    peak = Math.max(peak, Math.abs(v));
  }
  return { rms: Math.sqrt(sum / buf.length), peak };
}

/**
 * Browsers only allow sound after the visitor has clicked or tapped the page.
 * Call this from a click handler. Returns true when sound is ready.
 */
export async function unlockAudio(): Promise<boolean> {
  const c = getContext();
  if (!c) return false;
  if (c.state === "suspended") {
    try {
      await c.resume();
    } catch {
      return false;
    }
  }
  return c.state === "running";
}

type ToneOptions = {
  freq: number;
  freqEnd?: number; // glide to this pitch by the end
  start: number; // seconds from now
  dur: number;
  type?: OscillatorType;
  gain?: number;
  lowpass?: number; // cut high frequencies for a darker, warmer sound
};

function tone(c: AudioContext, o: ToneOptions) {
  const t0 = c.currentTime + o.start;
  const osc = c.createOscillator();
  const amp = c.createGain();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.freq, t0);
  if (o.freqEnd) osc.frequency.exponentialRampToValueAtTime(o.freqEnd, t0 + o.dur);

  // Fade in quickly and out smoothly so there are no clicks.
  const peak = o.gain ?? 0.2;
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);

  let node: AudioNode = osc;
  if (o.lowpass) {
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = o.lowpass;
    osc.connect(f);
    node = f;
  }
  node.connect(amp);
  amp.connect(out ?? c.destination);
  osc.start(t0);
  osc.stop(t0 + o.dur + 0.05);
}

/** A short, soft two-note chime. Plays for every new development. */
export function playChime() {
  const c = getContext();
  if (!c || c.state !== "running") return;
  tone(c, { freq: 784, start: 0, dur: 0.35, gain: 0.16 });
  tone(c, { freq: 1175, start: 0.12, dur: 0.5, gain: 0.14 });
}

/** A low boom, a rising chord and three alarm pulses. Plays for every brand new story. */
export function playAlert() {
  const c = getContext();
  if (!c || c.state !== "running") return;
  // Deep impact
  tone(c, { freq: 120, freqEnd: 35, start: 0, dur: 0.8, gain: 0.5 });
  // Dark chord that swells
  for (const f of [220, 330, 440]) {
    tone(c, { freq: f, freqEnd: f * 1.06, start: 0.05, dur: 1.3, type: "sawtooth", gain: 0.06, lowpass: 1100 });
  }
  // Three urgent pulses
  for (let i = 0; i < 3; i++) {
    tone(c, { freq: 880, start: 0.4 + i * 0.3, dur: 0.2, type: "square", gain: 0.06, lowpass: 2500 });
  }
}

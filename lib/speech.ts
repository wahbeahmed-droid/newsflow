// Reading headlines aloud with the browser's built-in text-to-speech.
// It costs nothing and needs no account, but the voices come from the visitor's
// device and browser, so they differ between computers.

type VoiceLike = { name: string; lang: string };

// Voice names to look for, best first. Mostly British, since those sound most like a news reader.
const PREFERRED = [
  "Google UK English Male",
  "Daniel", // macOS and iOS, en-GB
  "Microsoft George",
  "Microsoft Ryan",
  "Arthur",
  "Oliver",
  "Google UK English Female",
  "Microsoft Hazel",
  "Kate",
  "Serena",
  "Martha",
];

const isBritish = (v: VoiceLike) => /^en[-_]GB$/i.test(v.lang);
const isEnglish = (v: VoiceLike) => /^en/i.test(v.lang);

/**
 * Pick a voice. A name you chose wins; otherwise the best-scoring British voice,
 * then any English voice, then nothing (the browser's default).
 */
export function pickVoice<T extends VoiceLike>(voices: T[], chosenName = ""): T | null {
  if (chosenName) {
    const exact = voices.find((v) => v.name === chosenName);
    if (exact) return exact;
  }
  let best: T | null = null;
  let bestScore = 0;
  for (const v of voices) {
    let score = 0;
    if (isBritish(v)) score = 100;
    else if (isEnglish(v)) score = 20;
    else continue;
    const rank = PREFERRED.findIndex((p) => v.name.includes(p));
    if (rank >= 0) score += 50 - rank;
    if (score > bestScore) {
      best = v;
      bestScore = score;
    }
  }
  return best;
}

const supported = () => typeof window !== "undefined" && "speechSynthesis" in window;

/** The voices available on this device. They load a moment after the page does. */
export function listVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!supported()) return Promise.resolve([]);
  const synth = window.speechSynthesis;
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => {
      synth.removeEventListener("voiceschanged", done);
      resolve(synth.getVoices());
    };
    synth.addEventListener("voiceschanged", done);
    window.setTimeout(done, 1500);
  });
}

let current: SpeechSynthesisUtterance | null = null; // keep a reference so the browser doesn't drop it mid-speech

/** Say the text, and resolve when it has finished (or right away if no voice is available). */
export async function speak(text: string, chosenName = ""): Promise<void> {
  if (!supported()) return;
  const voices = await listVoices();
  if (voices.length === 0) return; // nothing could be spoken, so don't wait for it
  const synth = window.speechSynthesis;
  const voice = pickVoice(voices, chosenName);

  return new Promise<void>((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    } else {
      u.lang = "en-GB";
    }
    u.rate = 0.95; // a touch slower and lower sounds more official
    u.pitch = 0.9;
    current = u;

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(failsafe);
      resolve();
    };
    const failsafe = window.setTimeout(() => {
      synth.cancel();
      finish();
    }, 20_000);
    u.onend = finish;
    u.onerror = finish;
    synth.cancel(); // clear anything stuck from before
    synth.speak(u);
  });
}

export function stopSpeaking() {
  if (supported()) window.speechSynthesis.cancel();
}

/**
 * What staff hear and feel for each card (TAP-03), so they need not look at the phone for every child. Each differs
 * from the others in rhythm, not only in pitch, for a noisy bus. iPhones do not let web pages vibrate.
 */
export type TapSignal = "accepted" | "already" | "not_on_route" | "blocked" | "unknown";

/** [pitch in Hz, length in ms], one after another; and vibration, on and off in ms. */
export const TAP_SIGNALS: Record<TapSignal, { tones: [number, number][]; vibrate: number[] }> = {
  accepted: { tones: [[1320, 140]], vibrate: [80] },
  already: {
    tones: [
      [880, 90],
      [880, 90],
    ],
    vibrate: [50, 80, 50],
  },
  not_on_route: {
    tones: [
      [660, 160],
      [495, 260],
    ],
    vibrate: [250, 100, 80],
  },
  blocked: {
    tones: [
      [330, 200],
      [330, 200],
      [330, 200],
    ],
    vibrate: [200, 100, 200, 100, 200],
  },
  unknown: { tones: [[220, 600]], vibrate: [600] },
};

const GAP_MS = 70;
let audio: AudioContext | null = null;

/** Phones allow sound only after a tap on the page: call this from one. */
export function readySound() {
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") void audio.resume();
  } catch {
    // No sound on this phone: the result is still shown.
  }
}

export function signal(kind: TapSignal) {
  const { tones, vibrate } = TAP_SIGNALS[kind];
  navigator.vibrate?.(vibrate);
  if (audio?.state !== "running") return;
  let at = audio.currentTime;
  for (const [pitch, ms] of tones) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = pitch;
    volume.gain.setValueAtTime(0.4, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + ms / 1000);
    tone.connect(volume).connect(audio.destination);
    tone.start(at);
    tone.stop(at + ms / 1000);
    at += (ms + GAP_MS) / 1000;
  }
}

/** The bars drawn in a voice-note bubble and while recording. Pure, shared by both. */

/** `count` bars (0–100) from any number of loudness samples: averaged down, or stretched up. */
export function resample(samples: number[], count: number): number[] {
  if (samples.length === 0) return [];
  return Array.from({ length: count }, (_, i) => {
    const from = Math.floor((i * samples.length) / count);
    const to = Math.max(from + 1, Math.floor(((i + 1) * samples.length) / count));
    const slice = samples.slice(from, to);
    return Math.round(slice.reduce((a, b) => a + b, 0) / slice.length);
  });
}

/**
 * Bars for a voice note. WhatsApp's own shape when the sender's phone sent one;
 * otherwise a made-up but stable one from the message id, so it doesn't jump on every poll.
 */
export function voiceBars(waveform: number[] | null, seed: string, count: number): number[] {
  if (waveform?.some((n) => n > 0)) {
    const bars = resample(waveform, count);
    const peak = Math.max(...bars);
    return bars.map((n) => Math.round((n / peak) * 100));
  }
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return Array.from({ length: count }, () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
    return 25 + ((h >>> 0) % 70);
  });
}

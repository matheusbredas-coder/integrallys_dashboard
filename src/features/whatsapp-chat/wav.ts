/**
 * Voice notes leave the browser as plain WAV. iPhone records fragmented MP4, and
 * Evolution's converter keeps only its first second; a WAV says its own length up
 * front, so nothing gets cut. Pure, so the tests run without a browser.
 */

/** Loudest point after the boost: just under full scale. */
export const TARGET_PEAK = 0.9;
/** Never boost more than this (+24 dB), or a silent take turns into hiss. */
export const MAX_GAIN = 16;

/**
 * One fixed volume for the whole note, so the loudest point lands on `targetPeak`.
 * Not an auto-volume: quiet parts stay quiet relative to loud ones, nothing is gated.
 */
export function normalizeGain(samples: Float32Array, targetPeak = TARGET_PEAK, maxGain = MAX_GAIN): Float32Array {
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  if (peak === 0) return samples;
  const gain = Math.min(maxGain, targetPeak / peak);
  if (gain <= 1) return samples;
  return samples.map((v) => v * gain);
}

/** Mono 16-bit PCM WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);
  const ascii = (at: number, s: string) => { for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i)); };
  ascii(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // bytes per second
  view.setUint16(32, 2, true); // bytes per frame
  view.setUint16(34, 16, true); // bits per sample
  ascii(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  return bytes;
}

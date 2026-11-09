"use client";

import { MAX_UPLOAD_BYTES } from "./upload";
import { encodeWav, normalizeGain } from "./wav";

/** Plenty for a voice (sounds up to 12 kHz) at half the size of 48 kHz: ~2.9 MB a minute. */
const RATE = 24_000;

type Win = typeof window & { webkitAudioContext?: typeof AudioContext; webkitOfflineAudioContext?: typeof OfflineAudioContext };

/**
 * Any audio the browser can play → a mono WAV voice note at one even volume (see wav.ts
 * for why WAV). Null when the browser can't decode it or the WAV would be too big;
 * the caller then sends the original file.
 */
export async function toVoiceWav(blob: Blob, name: string): Promise<{ file: File; seconds: number } | null> {
  const w = window as Win;
  const Ctx = w.AudioContext ?? w.webkitAudioContext;
  const Offline = w.OfflineAudioContext ?? w.webkitOfflineAudioContext;
  if (!Ctx || !Offline) return null;
  try {
    const ctx = new Ctx();
    let decoded: AudioBuffer;
    try {
      decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
    } finally {
      void ctx.close().catch(() => {});
    }
    const length = Math.ceil(decoded.duration * RATE);
    if (!length || 44 + length * 2 > MAX_UPLOAD_BYTES) return null;
    // Rendering into one channel at RATE does the stereo→mono mix and the resampling.
    const offline = new Offline(1, length, RATE);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const mono = (await offline.startRendering()).getChannelData(0);
    const bytes = encodeWav(normalizeGain(mono), RATE);
    return { file: new File([bytes], `${name.replace(/\.[^.]*$/, "")}.wav`, { type: "audio/wav" }), seconds: decoded.duration };
  } catch (e) {
    console.warn("[whatsapp-chat] voice note not converted, sending the original", e);
    return null;
  }
}

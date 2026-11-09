"use client";

import { useEffect, useRef, useState } from "react";
import { toVoiceWav } from "./voice-wav";

/** First format this browser can record in — Chrome: webm, Firefox: ogg, Safari: mp4. */
function recordingMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
}

const extFor = (mime: string) => (mime.includes("ogg") ? "ogg" : mime.includes("mp4") ? "m4a" : "webm");

/** A finished recording, ready to listen to (`url`) or send (`file`). */
export type Recording = { file: File; url: string; seconds: number; levels: number[] };

type Live = {
  mr: MediaRecorder;
  stream: MediaStream;
  ctx: AudioContext | null;
  chunks: Blob[];
  levels: number[];
  started: number;
  timer: ReturnType<typeof setInterval>;
};

function release(l: Live) {
  clearInterval(l.timer);
  l.stream.getTracks().forEach((t) => t.stop());
  void l.ctx?.close().catch(() => {});
}

/**
 * The microphone for voice notes. While recording it reports the seconds and how
 * loud each 0.1s was (the moving bars); stop() hands back the file.
 */
export function useVoiceRecorder() {
  const [seconds, setSeconds] = useState<number | null>(null);
  const [levels, setLevels] = useState<number[]>([]);
  const live = useRef<Live | null>(null);
  // Bumped by cancel(), so a start still waiting on the permission prompt knows to give up.
  const attempt = useRef(0);

  // Leaving the chat mid-recording: release the microphone, keep nothing.
  useEffect(() => () => {
    attempt.current++;
    if (live.current) { live.current.mr.onstop = null; live.current.mr.stop(); release(live.current); live.current = null; }
  }, []);

  /** Resolves with an error message to show, or null once recording (or when cancelled meanwhile). */
  async function start(): Promise<string | null> {
    if (live.current) return null;
    const mimeType = recordingMime();
    if (!mimeType || !navigator.mediaDevices?.getUserMedia) return "Este navegador não grava áudio.";
    const mine = ++attempt.current;
    // Made inside the tap, before any await, or iOS keeps it silent.
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    const ctx = Ctx ? new Ctx() : null;

    let stream: MediaStream;
    try {
      // Raw voice, like WhatsApp: the browser's call-style cleanup (noise gate, echo
      // cancelling, auto volume) cut the gaps between words to dead silence and made it sound processed.
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    } catch (e) {
      void ctx?.close().catch(() => {});
      return (e as DOMException).name === "NotFoundError"
        ? "Nenhum microfone encontrado."
        : "Sem permissão para usar o microfone. Libere no cadeado da barra de endereço.";
    }
    if (mine !== attempt.current) {
      stream.getTracks().forEach((t) => t.stop());
      void ctx?.close().catch(() => {});
      return null;
    }

    let analyser: AnalyserNode | null = null;
    if (ctx) {
      void ctx.resume().catch(() => {});
      analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      ctx.createMediaStreamSource(stream).connect(analyser);
    }
    const samples = new Uint8Array(analyser?.fftSize ?? 0);

    // Evolution re-encodes it for WhatsApp anyway; start from a clean copy, not the ~32k default.
    const mr = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 128_000 });
    const chunks: Blob[] = [];
    const lv: number[] = [];
    mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    mr.start();
    const started = Date.now();
    const timer = setInterval(() => {
      if (analyser) {
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const v of samples) sum += ((v - 128) / 128) ** 2;
        // sqrt: speech sits around 0.05–0.2 RMS; this spreads it over the bar height.
        lv.push(Math.min(100, Math.round(Math.sqrt(Math.sqrt(sum / samples.length)) * 180)));
      }
      setSeconds((Date.now() - started) / 1000);
      setLevels(lv.slice(-80));
    }, 100);
    live.current = { mr, stream, ctx, chunks, levels: lv, started, timer };
    setSeconds(0);
    setLevels([]);
    return null;
  }

  /** Finish and hand back the recording (null if nothing was captured). */
  function stop(): Promise<Recording | null> {
    const l = live.current;
    if (!l) return Promise.resolve(null);
    live.current = null;
    setSeconds(null);
    return new Promise((resolve) => {
      l.mr.onstop = async () => {
        release(l);
        if (l.chunks.length === 0) { resolve(null); return; }
        const mime = l.mr.mimeType || "audio/webm";
        const recorded = new File(l.chunks, `audio-${Date.now()}.${extFor(mime)}`, { type: mime.split(";")[0] });
        // What the browser recorded (iPhone: fragmented MP4) isn't safe to hand Evolution; send WAV.
        const wav = await toVoiceWav(recorded, recorded.name);
        const file = wav?.file ?? recorded;
        resolve({ file, url: URL.createObjectURL(file), seconds: wav?.seconds ?? (Date.now() - l.started) / 1000, levels: l.levels });
      };
      l.mr.stop();
    });
  }

  /** Throw the recording away (also stops a start still waiting for permission). */
  function cancel() {
    attempt.current++;
    const l = live.current;
    live.current = null;
    setSeconds(null);
    if (!l) return;
    l.mr.onstop = null;
    l.mr.stop();
    release(l);
  }

  return {
    recording: seconds !== null,
    seconds: seconds ?? 0,
    levels,
    /** Read inside event listeners, where `recording` may be a render old. */
    isLive: () => live.current !== null,
    start,
    stop,
    cancel,
  };
}

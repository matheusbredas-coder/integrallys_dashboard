"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MicIcon, PauseFilledIcon, PlayFilledIcon } from "./icons";
import { formatSeconds } from "./parse-message";
import { voiceBars } from "./waveform";

const BARS = 34;
const SPEEDS = [1, 1.5, 2];

// One voice note plays at a time, like WhatsApp.
let current: HTMLAudioElement | null = null;

type Props = {
  src: string;
  /** Length when known up front: WhatsApp says it, and a fresh recording's file often doesn't. */
  seconds: number | null;
  waveform: number[] | null;
  /** Keeps the made-up bars the same for the same message. */
  seed: string;
};

/**
 * A voice note the WhatsApp way: play, bars that fill as it plays (tap or drag them
 * to jump), the time, and 1× / 1.5× / 2×. The audio is only fetched on the first play.
 */
export function VoiceNote({ src, seconds, waveform, seed }: Props) {
  const audio = useRef<HTMLAudioElement>(null);
  const [state, setState] = useState<"idle" | "loading" | "playing" | "paused" | "error">("idle");
  const [at, setAt] = useState(0);
  const [length, setLength] = useState<number | null>(null);
  const [speed, setSpeed] = useState(1);
  const seekTo = useRef<number | null>(null);
  const bars = useMemo(() => voiceBars(waveform, seed, BARS), [waveform, seed]);

  const total = length ?? seconds ?? 0;
  const progress = total ? Math.min(1, at / total) : 0;
  const started = state !== "idle" && state !== "error";

  // timeupdate fires ~4 times a second; follow the frame instead so the bars fill smoothly.
  useEffect(() => {
    if (state !== "playing") return;
    let frame = 0;
    const tick = () => {
      if (audio.current) setAt(audio.current.currentTime);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [state]);

  useEffect(() => () => { if (current === audio.current) current = null; }, []);

  function play() {
    const a = audio.current;
    if (!a) return;
    if (current && current !== a) current.pause();
    current = a;
    a.playbackRate = speed;
    if (a.readyState < 3) setState("loading");
    a.play().catch(() => setState("error"));
  }

  function toggle() {
    const a = audio.current;
    if (a && !a.paused) a.pause();
    else play();
  }

  function jump(t: number) {
    const a = audio.current;
    if (!a || !total) return;
    const clamped = Math.max(0, Math.min(total, t));
    setAt(clamped);
    if (a.readyState >= 1) a.currentTime = clamped;
    else { seekTo.current = clamped; play(); } // not loaded yet: start from there
  }

  function jumpToPointer(e: React.PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    jump(((e.clientX - box.left) / box.width) * total);
  }

  return (
    <div className="voice-note">
      <button type="button" className="voice-play" onClick={toggle} aria-label={state === "playing" ? "Pausar áudio" : "Ouvir áudio"}>
        {state === "loading" ? <span className="voice-spinner" aria-hidden /> : state === "playing" ? <PauseFilledIcon /> : <PlayFilledIcon />}
      </button>
      <div className="voice-main">
        <div
          className="voice-bars"
          role="slider"
          tabIndex={0}
          aria-label="Posição do áudio"
          aria-valuemin={0}
          aria-valuemax={Math.round(total)}
          aria-valuenow={Math.round(at)}
          aria-valuetext={formatSeconds(at)}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); jumpToPointer(e); }}
          onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) jumpToPointer(e); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") { e.preventDefault(); jump(at + 5); }
            if (e.key === "ArrowLeft") { e.preventDefault(); jump(at - 5); }
          }}
        >
          {bars.map((h, i) => (
            <span key={i} className={(i + 0.5) / BARS <= progress ? "on" : undefined} style={{ height: `${Math.max(12, h)}%` }} />
          ))}
          <span className="voice-knob" style={{ left: `${progress * 100}%` }} aria-hidden />
        </div>
        <span className="voice-time">
          {state === "error" ? "Não deu para tocar. Toque para tentar de novo." : formatSeconds(started && at > 0 ? at : total)}
        </span>
      </div>
      {started ? (
        <button
          type="button"
          className="voice-speed"
          onClick={() => {
            const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
            setSpeed(next);
            if (audio.current) audio.current.playbackRate = next;
          }}
          aria-label={`Velocidade ${String(speed).replace(".", ",")}×, tocar para mudar`}
        >
          {String(speed).replace(".", ",")}×
        </button>
      ) : (
        <span className="voice-mic" aria-hidden><MicIcon /></span>
      )}
      <audio
        ref={audio}
        src={src}
        preload="none"
        onLoadedMetadata={(e) => {
          const a = e.currentTarget;
          if (Number.isFinite(a.duration) && a.duration > 0) setLength(a.duration);
          if (seekTo.current != null) { a.currentTime = seekTo.current; seekTo.current = null; }
        }}
        onPlaying={() => setState("playing")}
        onWaiting={() => setState("loading")}
        onPause={(e) => { if (!e.currentTarget.ended) setState("paused"); }}
        onEnded={() => { setState("idle"); setAt(0); }}
        onError={() => setState("error")}
      />
    </div>
  );
}

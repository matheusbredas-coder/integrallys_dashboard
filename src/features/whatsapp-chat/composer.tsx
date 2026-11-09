"use client";

import { useImperativeHandle, useRef, useState, type Ref } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { createUploadUrl, sendFile, sendText } from "./actions";
import { BackIcon, CloseIcon, FileIcon, MicIcon, PauseIcon, PlusIcon, SendIcon, TrashIcon } from "./icons";
import { formatSeconds } from "./parse-message";
import type { ChatMessage, MessageKind } from "./types";
import { MAX_UPLOAD_BYTES, UPLOAD_BUCKET, kindForFile, type OutgoingKind } from "./upload";
import { useVoiceRecorder, type Recording } from "./use-voice-recorder";
import { VoiceNote } from "./voice-note";
import { toVoiceWav } from "./voice-wav";
import { resample } from "./waveform";

/** Held at least this long, letting go sends; a shorter tap keeps recording hands-free. */
const HOLD_MS = 350;
/** Slide this far left while holding (a third of the row, never less than 80px) and the recording is thrown away. */
const CANCEL_SHARE = 0.3;
const CANCEL_MIN_PX = 80;
/** Already this far left when the phone takes the gesture away: she meant to cancel. */
const SLID_PX = 20;
const LIVE_BARS = 48;

let pendingSeq = 0;

const sizeLabel = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;

/** Lets the "Mensagens prontas" column put a text in the box. */
export type ComposerHandle = { insert: (text: string) => void };

type Props = {
  phone: string;
  handle?: Ref<ComposerHandle>;
  /** Draw it now, greyed out, until the next poll brings the real one. */
  onOptimistic: (m: ChatMessage) => void;
  onSent: () => void;
};

export function Composer({ phone, handle, onOptimistic, onSent }: Props) {
  const [text, setText] = useState("");
  // `url` plays an audio file back before it goes.
  const [file, setFile] = useState<{ file: File; url: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useVoiceRecorder();
  // "hold": finger/mouse still on the mic. "locked": tapped, recording hands-free.
  const [mode, setMode] = useState<"hold" | "locked">("locked");
  const [slide, setSlide] = useState(0);
  const [cancelPx, setCancelPx] = useState(CANCEL_MIN_PX);
  const [review, setReview] = useState<Recording | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const textArea = useRef<HTMLTextAreaElement>(null);

  // A ready message goes in the box, not out: staff read it and press send.
  // A second one goes under the first, on its own line.
  useImperativeHandle(handle, () => ({
    insert(snippet) {
      setText((cur) => (cur.trim() ? `${cur.replace(/\s+$/, "")}\n${snippet}` : snippet));
      requestAnimationFrame(() => {
        const el = textArea.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      });
    },
  }), []);

  const optimistic = (kind: MessageKind, body: string | null, fileName: string | null = null) =>
    onOptimistic({ id: `pending-${Date.now()}-${++pendingSeq}`, fromMe: true, at: Date.now(), kind, text: body, fileName, mimetype: null, seconds: null, waveform: null, status: "pending", label: null });

  async function uploadAndSend(f: File, kind: OutgoingKind, caption?: string) {
    if (f.size > MAX_UPLOAD_BYTES) throw new Error("Arquivo maior que 50 MB — o WhatsApp não aceita.");
    const up = await createUploadUrl(phone, f.name);
    if ("error" in up) throw new Error(up.error);
    const { error: upErr } = await createSupabaseBrowserClient().storage
      .from(UPLOAD_BUCKET)
      .uploadToSignedUrl(up.path, up.token, f, { contentType: f.type || "application/octet-stream" });
    if (upErr) throw new Error("O envio do arquivo falhou. Tente de novo.");
    const res = await sendFile(phone, { path: up.path, kind, mimetype: f.type, fileName: f.name, caption });
    if ("error" in res) throw new Error(res.error);
  }

  async function run(work: () => Promise<void>) {
    setBusy(true); setError(null);
    try {
      await work();
      onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível enviar.");
      onSent(); // drop the greyed-out bubble
    } finally {
      setBusy(false);
      textArea.current?.focus();
    }
  }

  function clearFile() {
    if (file?.url) URL.revokeObjectURL(file.url);
    setFile(null);
  }

  function submit() {
    if (busy) return;
    if (file) {
      const f = file.file, caption = text.trim() || undefined, kind = kindForFile(f.type);
      clearFile(); setText("");
      if (kind === "voice") {
        // A voice note can't carry a caption: the text follows it as its own message.
        optimistic("audio", null);
        if (caption) optimistic("text", caption);
        return run(async () => {
          // An .m4a from an iPhone would be cut to 1s by Evolution, same as a recording.
          await uploadAndSend((await toVoiceWav(f, f.name))?.file ?? f, "voice");
          if (caption) {
            const res = await sendText(phone, caption);
            if ("error" in res) { setText(caption); throw new Error(res.error); }
          }
        });
      }
      optimistic(kind, caption ?? null, f.name);
      return run(() => uploadAndSend(f, kind, caption));
    }
    const body = text.trim();
    if (!body) return;
    setText("");
    optimistic("text", body);
    return run(async () => {
      const res = await sendText(phone, body);
      if ("error" in res) { setText(body); throw new Error(res.error); }
    });
  }

  function sendVoice(r: Recording) {
    URL.revokeObjectURL(r.url);
    optimistic("audio", null);
    void run(() => uploadAndSend(r.file, "voice"));
  }

  /** Mic pressed. Holding records until let go; a quick tap records hands-free. */
  function pressMic(e: React.PointerEvent<HTMLButtonElement>) {
    const btn = e.currentTarget, id = e.pointerId, x = e.clientX, t0 = Date.now();
    const limit = Math.max(CANCEL_MIN_PX, (btn.parentElement?.clientWidth ?? 0) * CANCEL_SHARE);
    setError(null);
    setMode("hold");
    setSlide(0);
    setCancelPx(limit);
    // Moves and the release keep coming to the button even once the finger leaves it.
    try { btn.setPointerCapture(id); } catch { /* window listeners still see them */ }
    let dx = 0;
    let over = false;
    const end = () => {
      over = true;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", taken);
      btn.removeEventListener("lostpointercapture", taken);
      setSlide(0);
    };
    const throwAway = () => {
      end();
      rec.cancel();
      if ("vibrate" in navigator) navigator.vibrate(30);
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id || over) return;
      dx = Math.min(0, ev.clientX - x);
      setSlide(dx);
      if (dx <= -limit) throwAway();
    };
    // Let go after holding: send (unless it was too short to be on purpose).
    const up = (ev: PointerEvent) => {
      if (ev.pointerId !== id || over) return;
      // Halfway to cancelling is not "send": throwing away what she meant to send is the smaller mistake.
      if (dx <= -limit / 2) { throwAway(); return; }
      end();
      if (Date.now() - t0 < HOLD_MS || !rec.isLive()) { setMode("locked"); return; }
      void rec.stop().then((r) => {
        if (!r) return;
        if (r.seconds < 1) { URL.revokeObjectURL(r.url); setError("Áudio curto demais. Segure o microfone enquanto fala."); return; }
        sendVoice(r);
      });
    };
    // The phone took the gesture (a call, a system swipe). Mid-slide she was cancelling;
    // otherwise keep what's being recorded, hands-free.
    const taken = (ev: PointerEvent) => {
      if (ev.pointerId !== id || over) return;
      if (dx <= -SLID_PX) { throwAway(); return; }
      end();
      setMode("locked");
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", taken);
    // lostpointercapture also follows every normal release; `up` has run by then and `over` is set.
    btn.addEventListener("lostpointercapture", taken);
    void rec.start().then((err) => {
      if (err) { if (!over) end(); setError(err); }
    });
  }

  async function finishToReview() {
    const r = await rec.stop();
    if (r) setReview(r);
  }

  async function finishAndSend() {
    const r = await rec.stop();
    if (r) sendVoice(r);
  }

  function discardReview() {
    if (review) URL.revokeObjectURL(review.url);
    setReview(null);
  }

  function pickFile(f: File | undefined | null) {
    if (!f) return;
    if (f.size > MAX_UPLOAD_BYTES) { setError("Arquivo maior que 50 MB — o WhatsApp não aceita."); return; }
    setError(null);
    if (file?.url) URL.revokeObjectURL(file.url);
    setFile({ file: f, url: kindForFile(f.type) === "voice" ? URL.createObjectURL(f) : null });
    textArea.current?.focus();
  }

  const holding = rec.recording && mode === "hold";
  const showMic = holding || (!review && !rec.recording && !text.trim() && !file);
  const liveBars = resample(rec.levels, Math.min(LIVE_BARS, rec.levels.length));

  return (
    <div className="composer">
      {error && <div className="composer-error" role="alert">{error}</div>}
      {file && (
        <div className="composer-file">
          {file.url ? (
            <VoiceNote src={file.url} seconds={null} waveform={null} seed={file.file.name} />
          ) : (
            <>
              <FileIcon />
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file.file.name}</span>
            </>
          )}
          <span className="muted" style={{ fontSize: 11.5, whiteSpace: "nowrap" }}>{sizeLabel(file.file.size)}</span>
          <button type="button" className="icon-btn" onClick={clearFile} aria-label="Tirar arquivo"><CloseIcon /></button>
        </div>
      )}
      <div className="composer-row">
        {review ? (
          // Stopped: listen first, then send or throw away.
          <>
            <button type="button" className="icon-btn" onClick={discardReview} aria-label="Apagar áudio" title="Apagar"><TrashIcon /></button>
            <div className="composer-review">
              <VoiceNote src={review.url} seconds={review.seconds} waveform={review.levels} seed={review.url} />
            </div>
            <button type="button" className="send-btn go" onClick={() => { const r = review; setReview(null); sendVoice(r); }} disabled={busy} aria-label="Enviar áudio" title="Enviar"><SendIcon /></button>
          </>
        ) : holding ? (
          // Holding the mic: let go to send, slide left to cancel.
          <>
            <div className="composer-recording">
              <span className="rec-dot" aria-hidden />
              <span className="rec-time">{formatSeconds(rec.seconds)}</span>
              <span className="rec-cancel-hint" style={{ transform: `translateX(${slide}px)`, opacity: Math.max(0.35, 1 + (slide / cancelPx) * 0.65) }}>
                <BackIcon /> Deslize para cancelar
              </span>
            </div>
          </>
        ) : rec.recording ? (
          // Hands-free: bin, live bars, pause to listen, send.
          <>
            <button type="button" className="icon-btn" onClick={rec.cancel} aria-label="Descartar áudio" title="Descartar"><TrashIcon /></button>
            <div className="composer-recording">
              <span className="rec-dot" aria-hidden />
              <span className="rec-time">{formatSeconds(rec.seconds)}</span>
              <span className="rec-bars" aria-hidden>
                {liveBars.map((h, i) => <span key={i} style={{ height: `${Math.max(8, h)}%` }} />)}
              </span>
            </div>
            <button type="button" className="icon-btn rec-pause" onClick={() => void finishToReview()} aria-label="Parar e ouvir antes de enviar" title="Parar e ouvir"><PauseIcon /></button>
            <button type="button" className="send-btn go" onClick={() => void finishAndSend()} aria-label="Enviar áudio" title="Enviar"><SendIcon /></button>
          </>
        ) : (
          <>
            <button type="button" className="icon-btn" onClick={() => fileInput.current?.click()} disabled={busy} aria-label="Anexar foto, áudio ou arquivo" title="Foto, vídeo, áudio ou arquivo"><PlusIcon /></button>
            <input ref={fileInput} type="file" hidden onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
            <textarea
              ref={textArea}
              className="composer-input"
              rows={1}
              value={text}
              placeholder={file ? (file.url ? "Mensagem (vai depois do áudio)" : "Legenda (opcional)") : "Digite uma mensagem"}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends on a computer; on a phone it's a new line and the button sends, like WhatsApp.
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && !window.matchMedia("(pointer: coarse)").matches) {
                  e.preventDefault();
                  void submit();
                }
              }}
              onPaste={(e) => {
                const pasted = [...e.clipboardData.files][0];
                if (pasted) { e.preventDefault(); pickFile(pasted); }
              }}
            />
            {(text.trim() || file) && (
              <button type="button" className="send-btn go" onClick={() => void submit()} disabled={busy} aria-label="Enviar" title="Enviar (Enter)"><SendIcon /></button>
            )}
          </>
        )}
        {/* Same element idle and held, so a phone keeps following the finger once recording starts. */}
        {showMic && (
          <button
            type="button"
            className={`send-btn mic${holding ? " rec-hold" : ""}`}
            disabled={busy}
            aria-label="Gravar áudio"
            title="Clique para gravar, ou segure e solte para enviar"
            // Held: the button follows the finger to the left, like WhatsApp.
            style={holding && slide ? { transform: `translateX(${slide}px) scale(1.2)`, transition: "none" } : undefined}
            onPointerDown={(e) => { if (e.button !== 0 || holding) return; e.preventDefault(); pressMic(e); }}
            onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && !holding) { e.preventDefault(); setMode("locked"); void rec.start().then((err) => err && setError(err)); } }}
            onContextMenu={(e) => e.preventDefault()}
          >
            <MicIcon />
          </button>
        )}
      </div>
    </div>
  );
}

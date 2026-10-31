"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { createUploadUrl, sendFile, sendText } from "./actions";
import { CloseIcon, FileIcon, MicIcon, PlusIcon, SendIcon, StopIcon, TrashIcon } from "./icons";
import { formatSeconds } from "./parse-message";
import type { ChatMessage, MessageKind } from "./types";
import { MAX_UPLOAD_BYTES, UPLOAD_BUCKET, kindForFile, type OutgoingKind } from "./upload";

/** First format this browser can record in — Chrome: webm, Firefox: ogg, Safari: mp4. */
function recordingMime(): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return ["audio/ogg;codecs=opus", "audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));
}

const extFor = (mime: string) => (mime.includes("ogg") ? "ogg" : mime.includes("mp4") ? "m4a" : "webm");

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
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recSeconds, setRecSeconds] = useState<number | null>(null);
  const recorder = useRef<{ mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; timer: ReturnType<typeof setInterval> } | null>(null);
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

  // Leaving the chat mid-recording: release the microphone, send nothing.
  useEffect(() => () => {
    const r = recorder.current;
    if (!r) return;
    clearInterval(r.timer);
    r.mr.onstop = () => r.stream.getTracks().forEach((t) => t.stop());
    r.mr.stop();
  }, []);

  const optimistic = (kind: MessageKind, body: string | null, fileName: string | null = null) =>
    onOptimistic({ id: `pending-${Date.now()}`, fromMe: true, at: Date.now(), kind, text: body, fileName, mimetype: null, seconds: null, status: "pending", label: null });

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

  function submit() {
    if (busy) return;
    if (file) {
      const f = file, caption = text.trim() || undefined, kind = kindForFile(f.type);
      setFile(null); setText("");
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

  async function startRecording() {
    setError(null);
    const mimeType = recordingMime();
    if (!mimeType || !navigator.mediaDevices?.getUserMedia) {
      setError("Este navegador não grava áudio.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("Sem permissão para usar o microfone. Libere no cadeado da barra de endereço.");
      return;
    }
    const mr = new MediaRecorder(stream, { mimeType });
    const chunks: Blob[] = [];
    mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    mr.start();
    const started = Date.now();
    setRecSeconds(0);
    const timer = setInterval(() => setRecSeconds(Math.floor((Date.now() - started) / 1000)), 250);
    recorder.current = { mr, stream, chunks, timer };
  }

  function stopRecording(send: boolean) {
    const r = recorder.current;
    if (!r) return;
    recorder.current = null;
    clearInterval(r.timer);
    setRecSeconds(null);
    r.mr.onstop = () => {
      r.stream.getTracks().forEach((t) => t.stop());
      if (!send || r.chunks.length === 0) return;
      const mime = r.mr.mimeType || "audio/webm";
      const voice = new File(r.chunks, `audio-${Date.now()}.${extFor(mime)}`, { type: mime.split(";")[0] });
      optimistic("audio", null);
      void run(() => uploadAndSend(voice, "voice"));
    };
    r.mr.stop();
  }

  function pickFile(f: File | undefined | null) {
    if (!f) return;
    if (f.size > MAX_UPLOAD_BYTES) { setError("Arquivo maior que 50 MB — o WhatsApp não aceita."); return; }
    setError(null);
    setFile(f);
    textArea.current?.focus();
  }

  const recording = recSeconds !== null;

  return (
    <div className="composer">
      {error && <div className="composer-error" role="alert">{error}</div>}
      {file && (
        <div className="composer-file">
          <FileIcon />
          <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file.name}</span>
          <span className="muted" style={{ fontSize: 11.5 }}>{(file.size / 1024 / 1024).toFixed(1)} MB</span>
          <button type="button" className="icon-btn" onClick={() => setFile(null)} aria-label="Tirar arquivo"><CloseIcon /></button>
        </div>
      )}
      <div className="composer-row">
        {recording ? (
          <>
            <button type="button" className="icon-btn" onClick={() => stopRecording(false)} aria-label="Descartar áudio" title="Descartar"><TrashIcon /></button>
            <div className="composer-recording"><span className="rec-dot" aria-hidden /> Gravando {formatSeconds(recSeconds)}</div>
            <button type="button" className="send-btn go" onClick={() => stopRecording(true)} aria-label="Enviar áudio" title="Parar e enviar"><StopIcon /></button>
          </>
        ) : (
          <>
            <button type="button" className="icon-btn" onClick={() => fileInput.current?.click()} disabled={busy} aria-label="Anexar foto ou arquivo" title="Foto, vídeo ou arquivo"><PlusIcon /></button>
            <input ref={fileInput} type="file" hidden onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
            <textarea
              ref={textArea}
              className="composer-input"
              rows={1}
              value={text}
              placeholder={file ? "Legenda (opcional)" : "Digite uma mensagem"}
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
            {text.trim() || file ? (
              <button type="button" className="send-btn go" onClick={() => void submit()} disabled={busy} aria-label="Enviar" title="Enviar (Enter)"><SendIcon /></button>
            ) : (
              <button type="button" className="send-btn" onClick={() => void startRecording()} disabled={busy} aria-label="Gravar áudio" title="Gravar áudio"><MicIcon /></button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

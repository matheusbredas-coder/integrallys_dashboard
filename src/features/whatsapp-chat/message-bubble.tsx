"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { clock } from "./format-time";
import { CloseIcon, DownloadIcon, FileIcon, Ticks } from "./icons";
import { formatSeconds } from "./parse-message";
import type { ChatMessage } from "./types";

const mediaUrl = (id: string, q = "") => `/api/whatsapp/media/${encodeURIComponent(id)}${q}`;

/** WhatsApp voice notes are ogg/opus; Safari can't play that, so ask Evolution for mp4 there. */
function audioSrc(id: string) {
  const ogg = typeof Audio !== "undefined" && new Audio().canPlayType("audio/ogg; codecs=opus") !== "";
  return mediaUrl(id, ogg ? "" : "?audio=1");
}

export function MessageBubble({ m, pending, tail }: { m: ChatMessage; pending?: boolean; tail?: boolean }) {
  const [zoom, setZoom] = useState(false);
  const caption = m.kind !== "text" && m.text ? <div className="bubble-text">{m.text}</div> : null;

  let body: React.ReactNode;
  // A file still on its way has no media to load yet.
  if (pending && m.kind !== "text") {
    body = <div className="bubble-text muted">Enviando {m.kind === "audio" ? "áudio" : m.fileName ?? "arquivo"}…</div>;
  } else switch (m.kind) {
    case "text":
      body = <div className="bubble-text">{m.text}<span className="meta-spacer" aria-hidden /></div>;
      break;
    case "image":
    case "sticker":
      body = (
        <>
          <button type="button" className="bubble-media-btn" onClick={() => setZoom(true)} aria-label="Ampliar foto">
            {/* eslint-disable-next-line @next/next/no-img-element -- bytes come from our own media route */}
            <img src={mediaUrl(m.id)} alt={m.text ?? (m.kind === "sticker" ? "Figurinha" : "Foto")} loading="lazy"
              className={m.kind === "sticker" ? "bubble-sticker" : "bubble-image"} />
          </button>
          {caption}
        </>
      );
      break;
    case "audio":
      body = (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <audio controls preload="none" src={audioSrc(m.id)} className="bubble-audio" />
          {m.seconds ? <span className="muted" style={{ fontSize: 11 }}>{formatSeconds(m.seconds)}</span> : null}
        </div>
      );
      break;
    case "video":
      body = (
        <>
          <video controls preload="none" src={mediaUrl(m.id)} className="bubble-image" />
          {caption}
        </>
      );
      break;
    case "document": {
      const name = m.fileName ?? "arquivo";
      body = (
        <>
          <a className="bubble-doc" href={mediaUrl(m.id, `?download=1&name=${encodeURIComponent(name)}`)}>
            <FileIcon />
            <span style={{ minWidth: 0, flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={name}>{name}</span>
            <DownloadIcon />
          </a>
          {caption}
        </>
      );
      break;
    }
    default:
      body = <div className="bubble-text muted" style={{ fontStyle: "italic" }}>{m.label}</div>;
  }

  return (
    <div className={`bubble-row${m.fromMe ? " me" : ""}${tail ? " first" : ""}`}>
      <div className={`bubble${m.fromMe ? " me" : ""}${m.kind === "sticker" ? " bare" : tail ? " tail" : ""}${m.kind === "text" ? " inline-meta" : ""}`} style={pending ? { opacity: .6 } : undefined}>
        {body}
        <div className="bubble-meta">
          <span>{clock(m.at)}</span>
          {m.fromMe && <Ticks status={pending ? "pending" : m.status} />}
        </div>
      </div>
      {zoom && createPortal(
        <div className="media-zoom" role="dialog" aria-label="Foto ampliada" onClick={() => setZoom(false)}>
          <button type="button" aria-label="Fechar" className="media-zoom-close"><CloseIcon /></button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mediaUrl(m.id)} alt="" />
        </div>,
        document.body,
      )}
    </div>
  );
}

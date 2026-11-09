import type { ChatMessage, MessageKind, MessageStatus } from "./types";

/**
 * Evolution message record (from /chat/findMessages) → what the chat draws.
 * Returns null for things that aren't messages to a person: reactions, edits,
 * revokes, key distribution.
 */

type Rec = Record<string, unknown>;
const obj = (v: unknown): Rec | null => (v && typeof v === "object" ? (v as Rec) : null);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Same envelopes the bot unwraps (Lead Qualifier Bot/src/channels/evolution/parse.ts). */
const WRAPPERS = [
  "ephemeralMessage",
  "viewOnceMessage",
  "viewOnceMessageV2",
  "viewOnceMessageV2Extension",
  "documentWithCaptionMessage",
];

function unwrap(message: Rec): Rec {
  let m = message;
  for (let i = 0; i < 5; i++) {
    const inner = WRAPPERS.map((w) => obj(obj(m[w])?.message)).find(Boolean);
    if (!inner) return m;
    m = inner;
  }
  return m;
}

// albumMessage only announces a batch: the photos themselves arrive as their own messages.
// placeholder/secretEncrypted are stand-ins WhatsApp never filled in for this device.
const NOT_A_MESSAGE = new Set([
  "reactionMessage", "protocolMessage", "senderKeyDistributionMessage", "editedMessage",
  "albumMessage", "placeholderMessage", "secretEncryptedMessage",
]);

/** Text of buttons, templates and their replies (business accounts, ad greetings). */
function richText(m: Rec): string | null {
  return (
    str(obj(m.templateButtonReplyMessage)?.selectedDisplayText) ??
    str(obj(m.buttonsResponseMessage)?.selectedDisplayText) ??
    str(obj(m.listResponseMessage)?.title) ??
    str(obj(obj(m.interactiveMessage)?.body)?.text) ??
    str(obj(m.buttonsMessage)?.contentText) ??
    str(obj(obj(m.templateMessage)?.hydratedTemplate)?.hydratedContentText) ??
    str(obj(obj(m.templateMessage)?.hydratedFourRowTemplate)?.hydratedContentText)
  );
}

const LABELS: Record<string, string> = {
  locationMessage: "Localização",
  liveLocationMessage: "Localização em tempo real",
  contactMessage: "Contato",
  contactsArrayMessage: "Contatos",
  pollCreationMessage: "Enquete",
  pollCreationMessageV3: "Enquete",
};

const MEDIA: Record<string, MessageKind> = {
  imageMessage: "image",
  audioMessage: "audio",
  videoMessage: "video",
  ptvMessage: "video",
  documentMessage: "document",
  stickerMessage: "sticker",
};

/** WhatsApp ships a voice note's shape as 64 bytes (0–100), base64 in Evolution's JSON. */
function waveformOf(v: unknown): number[] | null {
  let bars: number[] = [];
  if (typeof v === "string" && v) {
    try { bars = Array.from(atob(v), (c) => c.charCodeAt(0)); } catch { return null; }
  } else if (obj(v)) {
    bars = Object.values(v as Rec).filter((n): n is number => typeof n === "number");
  }
  return bars.length ? bars.map((n) => Math.min(100, n)) : null;
}

const STATUS_RANK: Record<string, [number, MessageStatus]> = {
  ERROR: [0, "error"],
  PENDING: [1, "pending"],
  SERVER_ACK: [2, "sent"],
  DELIVERY_ACK: [3, "delivered"],
  READ: [4, "read"],
  PLAYED: [4, "read"],
};

/** Highest status seen across the record and its MessageUpdate history. */
export function statusOf(record: Rec): MessageStatus | null {
  const all = [str(record.status), ...((Array.isArray(record.MessageUpdate) ? record.MessageUpdate : []) as unknown[])
    .map((u) => str(obj(u)?.status))];
  let best: [number, MessageStatus] | null = null;
  for (const s of all) {
    const r = s ? STATUS_RANK[s] : undefined;
    if (r && (!best || r[0] > best[0])) best = r;
  }
  return best?.[1] ?? null;
}

export function parseMessage(record: unknown): ChatMessage | null {
  const r = obj(record);
  const key = obj(r?.key);
  const id = str(key?.id);
  const raw = obj(r?.message);
  if (!r || !key || !id || !raw) return null;

  const m = unwrap(raw);
  const fromMe = key.fromMe === true;
  const at = (num(r.messageTimestamp) ?? 0) * 1000;
  const base = { id, fromMe, at, fileName: null, mimetype: null, seconds: null, waveform: null, label: null };
  // In Evolution at all means WhatsApp took it. Sends from the API come with no
  // SERVER_ACK, and DELIVERY_ACK can take minutes: one tick, not the clock, meanwhile.
  const status = fromMe ? statusOf(r) ?? "sent" : null;

  const text = str(m.conversation) ?? str(obj(m.extendedTextMessage)?.text) ?? richText(m);
  if (text) return { ...base, kind: "text", text, status };

  for (const [field, kind] of Object.entries(MEDIA)) {
    const media = obj(m[field]);
    if (!media) continue;
    return {
      ...base,
      kind,
      text: str(media.caption),
      fileName: str(media.fileName) ?? str(media.title),
      mimetype: str(media.mimetype),
      seconds: num(media.seconds),
      waveform: kind === "audio" ? waveformOf(media.waveform) : null,
      status,
    };
  }

  const fields = Object.keys(m).filter((k) => k !== "messageContextInfo");
  if (fields.length === 0 || fields.every((f) => NOT_A_MESSAGE.has(f))) return null;
  const label = fields.map((f) => LABELS[f]).find(Boolean) ?? "Mensagem não suportada";
  return { ...base, kind: "other", text: null, label, status };
}

/** One-line description for the chat list. */
export function previewOf(m: ChatMessage): string {
  const withCaption = (label: string) => (m.text ? `${label}: ${m.text}` : label);
  switch (m.kind) {
    case "text": return m.text ?? "";
    case "image": return withCaption("Foto");
    case "audio": return m.seconds ? `Áudio (${formatSeconds(m.seconds)})` : "Áudio";
    case "video": return withCaption("Vídeo");
    case "document": return `Arquivo: ${m.fileName ?? "documento"}`;
    case "sticker": return "Figurinha";
    default: return m.label ?? "Mensagem";
  }
}

/** 83 → "1:23" */
export function formatSeconds(total: number): string {
  const s = Math.max(0, Math.round(total));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

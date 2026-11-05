export type MessageKind = "text" | "image" | "audio" | "video" | "document" | "sticker" | "other";

/** Delivery ticks, for messages we sent. */
export type MessageStatus = "pending" | "sent" | "delivered" | "read" | "error";

/** One WhatsApp message, as the chat UI draws it. */
export type ChatMessage = {
  /** WhatsApp message id (Evolution `key.id`) — also what the media route takes. */
  id: string;
  fromMe: boolean;
  /** ms epoch */
  at: number;
  kind: MessageKind;
  /** Text body, or the caption of a photo/video/document. */
  text: string | null;
  fileName: string | null;
  mimetype: string | null;
  /** Audio/video length. */
  seconds: number | null;
  /** Voice-note loudness, 0–100 per slice, as the sender's phone measured it. */
  waveform: number[] | null;
  status: MessageStatus | null;
  /** "Localização", "Contato", … for kinds the CRM shows only as a label. */
  label: string | null;
};

/** One row of the chat list. */
export type ChatSummary = {
  /** Digits with country code — the id the page uses for this chat. */
  phone: string;
  name: string;
  /** WhatsApp profile photo URL, when she has one. */
  avatar: string | null;
  /** Present when this person is a form/quiz/WhatsApp-ad lead. */
  formLead: { id: string; stage: string } | null;
  /** Wrote to the clinic for the first time recently (not a lead, not a patient). */
  firstContact: boolean;
  lastAt: number | null;
  preview: string | null;
  /** Ticks of the last message, when it was ours (null when it was hers). */
  lastStatus: MessageStatus | null;
  /** Last message was hers — someone owes her an answer. */
  awaitingReply: boolean;
  unread: number;
};

export type ThreadPage = {
  messages: ChatMessage[];
  /** Evolution has older messages than the ones returned. */
  hasMore: boolean;
};

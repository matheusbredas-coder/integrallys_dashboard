import { parseMessage } from "./parse-message";
import { isLidJid, jidPhone, phoneKey } from "./phone";
import type { ChatMessage } from "./types";

/**
 * Evolution's chat list (/chat/findChats) grouped per person.
 *
 * One person can own two chats: `<lid>@lid` (where WhatsApp now files most of
 * what she sends, and what staff type on the phone) and `<phone>@s.whatsapp.net`
 * (where API sends often land). The lid chat only reveals her number through its
 * last message's `key.remoteJidAlt`; a lid chat whose last message lacks it can't
 * be placed here and is found per phone instead (data.ts, lookupLid).
 */

export type IndexEntry = {
  /** Every JID this person's messages live under. */
  jids: string[];
  /** Number as WhatsApp spells it (with or without the 9th digit). */
  phone: string;
  pushName: string | null;
  /** Her WhatsApp profile photo (a signed WhatsApp CDN link that expires), when she shows one. */
  avatar: string | null;
  last: ChatMessage | null;
  lastAt: number | null;
  unread: number;
};

type Rec = Record<string, unknown>;
const obj = (v: unknown): Rec | null => (v && typeof v === "object" ? (v as Rec) : null);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export function buildChatIndex(chats: unknown): Map<string, IndexEntry> {
  const index = new Map<string, IndexEntry>();
  if (!Array.isArray(chats)) return index;

  for (const c of chats) {
    const chat = obj(c);
    const jid = str(chat?.remoteJid);
    if (!chat || !jid || !(isLidJid(jid) || jidPhone(jid))) continue; // groups, status, newsletters

    const lastRec = obj(chat.lastMessage);
    const phone = jidPhone(jid) ?? jidPhone(str(obj(lastRec?.key)?.remoteJidAlt));
    const key = phoneKey(phone);
    if (!phone || !key) continue;

    const last = parseMessage(lastRec);
    const updated = Date.parse(str(chat.updatedAt) ?? "");
    const lastAt = last?.at || (Number.isFinite(updated) ? updated : null);
    const unread = typeof chat.unreadCount === "number" ? chat.unreadCount : 0;
    // pushName on our own messages is "Você"; the chat's pushName is the contact's,
    // and when the chat has none, her own last message still carries it.
    const pushName = str(chat.pushName) ?? (last && !last.fromMe ? str(lastRec?.pushName) : null);

    const avatar = str(chat.profilePicUrl);

    const prev = index.get(key);
    if (!prev) {
      index.set(key, { jids: [jid], phone, pushName, avatar, last, lastAt, unread });
      continue;
    }
    if (!prev.jids.includes(jid)) prev.jids.push(jid);
    prev.unread += unread;
    prev.pushName ??= pushName;
    prev.avatar ??= avatar;
    // Keep the phone-JID spelling when we have it: that's what sends resolve to.
    if (jidPhone(jid)) prev.phone = phone;
    if (lastAt != null && (prev.lastAt == null || lastAt > prev.lastAt)) {
      prev.lastAt = lastAt;
      prev.last = last;
    }
  }
  return index;
}

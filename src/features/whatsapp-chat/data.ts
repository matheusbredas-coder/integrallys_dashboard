import "server-only";
import { unstable_cache } from "next/cache";
import { evolutionCall } from "@/lib/evolution";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { buildChatIndex, type IndexEntry } from "./chat-index";
import { buildContacts, type BotLeadLite, type Contact, type FormLeadLite } from "./contacts";
import { parseMessage, previewOf } from "./parse-message";
import { DAY_MS, minutesToWait, openedInLastHour } from "./pace";
import { phoneJidVariants, phoneKey } from "./phone";
import type { ChatMessage, ChatSummary, ThreadPage } from "./types";

/**
 * Evolution is the source of truth for the conversations: it already stores every
 * message the clinic's WhatsApp sends or receives (bot, staff on the phone, CRM).
 * Supabase only says WHO belongs in the list and what the bot is doing.
 */

// ── Evolution chat index ──────────────────────────────────────────────────────
// findChats with no limit returns all ~1.2k chats: ~1.4MB, ~1s. The page polls
// every few seconds, so the whole list is fetched at most every FULL_MS; in
// between, only the RECENT_TAKE most recently updated chats (~35KB, ~0.2s) are
// fetched and patched over it. Any new message moves its chat to the top of
// findChats, so the recent slice is all a poll needs to see.
const FULL_MS = 120_000;
const RECENT_MS = 2_500;
const RECENT_TAKE = 30;

type RawChat = { remoteJid?: unknown; updatedAt?: unknown; unreadCount?: unknown; profilePicUrl?: unknown; lastMessage?: { key?: { id?: unknown } } };
type ChatState = { fullAt: number; recentAt: number; byJid: Map<string, RawChat>; index: Map<string, IndexEntry> };

let chatState: ChatState | null = null;
let indexInflight: Promise<Map<string, IndexEntry>> | null = null;

const jidOf = (c: RawChat) => (typeof c.remoteJid === "string" ? c.remoteJid : null);
/** What a poll can change about a chat: a new last message, unread count or photo. */
const signature = (c: RawChat) => `${c.updatedAt}|${c.lastMessage?.key?.id}|${c.unreadCount}|${c.profilePicUrl}`;

async function fetchChats(body: object): Promise<RawChat[]> {
  const res = await evolutionCall<unknown>("/chat/findChats/{instance}", { body });
  return Array.isArray(res) ? (res as RawChat[]) : [];
}

async function refreshIndex(): Promise<Map<string, IndexEntry>> {
  const now = Date.now();
  if (!chatState || now - chatState.fullAt >= FULL_MS) {
    const all = await fetchChats({});
    const byJid = new Map<string, RawChat>();
    for (const c of all) { const j = jidOf(c); if (j) byJid.set(j, c); }
    chatState = { fullAt: now, recentAt: now, byJid, index: buildChatIndex([...byJid.values()]) };
    return chatState.index;
  }
  if (now - chatState.recentAt < RECENT_MS) return chatState.index;
  const state = chatState;
  const recent = await fetchChats({ take: RECENT_TAKE, skip: 0 });
  let changed = false;
  for (const c of recent) {
    const j = jidOf(c);
    if (!j) continue;
    const prev = state.byJid.get(j);
    if (!prev || signature(prev) !== signature(c)) { state.byJid.set(j, c); changed = true; }
  }
  state.recentAt = now;
  if (changed) state.index = buildChatIndex([...state.byJid.values()]);
  return state.index;
}

async function loadIndex(): Promise<Map<string, IndexEntry>> {
  indexInflight ??= refreshIndex().finally(() => { indexInflight = null; });
  return indexInflight;
}

type FindMessages = { messages?: { total?: number; pages?: number; records?: unknown[] } };

async function findMessages(where: unknown, page: number, offset = 50): Promise<{ records: unknown[]; pages: number }> {
  const res = await evolutionCall<FindMessages>("/chat/findMessages/{instance}", { body: { where, page, offset } });
  return { records: res.messages?.records ?? [], pages: res.messages?.pages ?? 0 };
}

/**
 * The lid a person's messages are filed under, found through any message that
 * carries her number in `key.remoteJidAlt`. Needed when her lid chat's LAST
 * message lacks the alt (true for ~1 in 3 lid chats), so the index missed it.
 */
const LID_TTL_MS = 10 * 60_000;
const lidCache = new Map<string, { at: number; lid: string | null }>();

async function lookupLid(phone: string): Promise<string | null> {
  const key = phoneKey(phone);
  if (!key) return null;
  const hit = lidCache.get(key);
  if (hit && Date.now() - hit.at < LID_TTL_MS) return hit.lid;
  let lid: string | null = null;
  for (const alt of phoneJidVariants(phone)) {
    const { records } = await findMessages({ key: { remoteJidAlt: alt } }, 1, 1);
    const jid = (records[0] as { key?: { remoteJid?: string } } | undefined)?.key?.remoteJid;
    if (jid?.endsWith("@lid")) { lid = jid; break; }
  }
  lidCache.set(key, { at: Date.now(), lid });
  return lid;
}

// ── Who is in the list ────────────────────────────────────────────────────────
// Form leads and patients change slowly; cache them (the "form-leads" tag is
// invalidated by the ingest routes, so a new lead shows up at once).
const getSlowLists = unstable_cache(
  async () => {
    const sb = createSupabaseServiceClient();
    const [forms, patients] = await Promise.all([
      sb.from("form_leads").select("id, name, phone, stage").order("created_at", { ascending: false }),
      sb.from("clientes_view").select("telefone").not("telefone", "is", null).range(0, 9999),
    ]);
    if (forms.error) throw forms.error;
    if (patients.error) throw patients.error;
    return {
      forms: (forms.data ?? []) as FormLeadLite[],
      patientPhones: (patients.data ?? []).map((p) => (p as { telefone: string | null }).telefone),
    };
  },
  ["whatsapp-chat-slow-lists"],
  { revalidate: 60, tags: ["form-leads"] },
);

// bot_leads (~38KB) only decides who is a first-time writer; half a minute late is fine.
const BOT_LEADS_MS = 30_000;
let botLeadsCache: { at: number; rows: BotLeadLite[] } | null = null;

async function getBotLeads(): Promise<BotLeadLite[]> {
  if (botLeadsCache && Date.now() - botLeadsCache.at < BOT_LEADS_MS) return botLeadsCache.rows;
  const sb = createSupabaseServiceClient();
  const { data, error } = await sb
    .from("bot_leads")
    .select("id, name, origin, created_at")
    .range(0, 9999);
  if (error) throw error;
  botLeadsCache = { at: Date.now(), rows: (data ?? []) as BotLeadLite[] };
  return botLeadsCache.rows;
}

async function getContacts(): Promise<Map<string, Contact>> {
  const [{ forms, patientPhones }, bots] = await Promise.all([getSlowLists(), getBotLeads()]);
  const alwaysShow = (process.env.CONVERSAS_ALWAYS_SHOW ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  return buildContacts(forms, bots, patientPhones, Date.now(), alwaysShow);
}

/**
 * A contact in /conversas by any spelling of her number, with the number to send
 * to (WhatsApp's own spelling when we've seen her chat). Null when she isn't in the list — the CRM only writes to
 * the people the list shows.
 */
export async function resolveChat(phone: string): Promise<{ contact: Contact; waPhone: string; lastAt: number | null } | null> {
  const key = phoneKey(phone);
  if (!key) return null;
  const [contacts, index] = await Promise.all([getContacts(), loadIndex()]);
  const contact = contacts.get(key);
  if (!contact) return null;
  const waPhone = index.get(key)?.phone ?? contact.phone;
  return { contact, waPhone, lastAt: index.get(key)?.lastAt ?? null };
}

/**
 * Minutes this person must wait before writing to a chat that has been silent for a day
 * (see pace.ts); 0 = go ahead. A chat already going is never limited. If the check itself
 * fails it lets the message through: one message by hand isn't the danger.
 */
export async function paceWait(phone: string, lastAt: number | null): Promise<number> {
  const now = Date.now();
  if (lastAt !== null && now - lastAt < DAY_MS) return 0;
  try {
    const { records } = await findMessages({}, 1, 500);
    const wait = minutesToWait(openedInLastHour(records, now), now);
    if (wait === 0) return 0;
    // About to refuse: make sure she really is silent. The chat list can't place about a
    // third of the lid chats, so `lastAt` may be missing for someone mid-conversation.
    const latest = (await getThread(phone)).messages.at(-1)?.at ?? 0;
    return now - latest < DAY_MS ? 0 : wait;
  } catch (e) {
    console.error("[whatsapp-chat] pace check failed", e);
    return 0;
  }
}

// ── Public reads ──────────────────────────────────────────────────────────────

export async function getChatList(): Promise<ChatSummary[]> {
  const [contacts, index] = await Promise.all([getContacts(), loadIndex()]);
  const rows: ChatSummary[] = [];
  for (const c of contacts.values()) {
    const e = index.get(c.key);
    rows.push({
      phone: e?.phone ?? c.phone,
      name: c.name ?? e?.pushName ?? c.phone,
      avatar: e?.avatar ?? null,
      formLead: c.formLead,
      firstContact: c.firstContact,
      lastAt: e?.lastAt ?? null,
      preview: e?.last ? previewOf(e.last) : null,
      lastStatus: e?.last?.fromMe ? e.last.status ?? "sent" : null,
      awaitingReply: !!e?.last && !e.last.fromMe,
      unread: e?.unread ?? 0,
    });
  }
  // Newest conversation first; leads nobody has written to yet go last.
  return rows.sort((a, b) => (b.lastAt ?? 0) - (a.lastAt ?? 0));
}

/** Every JID this person's messages may be filed under. */
async function jidsFor(phone: string): Promise<string[]> {
  const key = phoneKey(phone);
  const entry = key ? (await loadIndex()).get(key) : undefined;
  const jids = new Set([...(entry?.jids ?? []), ...phoneJidVariants(phone)]);
  if (![...jids].some((j) => j.endsWith("@lid"))) {
    const lid = await lookupLid(phone);
    if (lid) jids.add(lid);
  }
  return [...jids];
}

/**
 * Page `page` (1 = newest) of her conversation, oldest first. Each JID bucket is
 * paged on its own (Evolution caps a page at 50) and merged; the client keeps what
 * it already has and de-duplicates by id.
 */
export async function getThread(phone: string, page = 1): Promise<ThreadPage> {
  const jids = await jidsFor(phone);
  const buckets = await Promise.all(jids.map((j) => findMessages({ key: { remoteJid: j } }, page)));
  const byId = new Map<string, ChatMessage>();
  for (const b of buckets) {
    for (const r of b.records) {
      const m = parseMessage(r);
      if (m) byId.set(m.id, m);
    }
  }
  return {
    messages: [...byId.values()].sort((a, b) => a.at - b.at),
    hasMore: buckets.some((b) => b.pages > page),
  };
}

type Base64Media = { base64?: string; mimetype?: string; fileName?: string };

/** The bytes of one media message, straight from WhatsApp via Evolution. */
export async function getMedia(messageId: string, asMp4: boolean): Promise<{ bytes: Buffer; mimetype: string; fileName: string | null }> {
  const res = await evolutionCall<Base64Media>("/chat/getBase64FromMediaMessage/{instance}", {
    body: { message: { key: { id: messageId } }, convertToMp4: asMp4 },
    timeoutMs: 45_000,
  });
  if (!res.base64) throw new Error("Evolution não devolveu o arquivo");
  return {
    bytes: Buffer.from(res.base64.replace(/^data:[^,]*,/, ""), "base64"),
    mimetype: res.mimetype || "application/octet-stream",
    fileName: res.fileName ?? null,
  };
}

/** Make the next poll re-check the recent chats, so a message just sent shows up at once. */
export function forgetChatIndex() {
  if (chatState) chatState.recentAt = 0;
}

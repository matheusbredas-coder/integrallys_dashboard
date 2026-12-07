/**
 * The brake on starting conversations from the CRM.
 *
 * WhatsApp cut the clinic's number on 30/11 and 02/12/2026, both times right after
 * someone wrote to many people in a row. Answering is never limited; only writing to
 * people who haven't been talking to us, and it counts what left the number from ANY
 * device, because that is what WhatsApp sees. Same limits as the bot's alarm
 * (Lead Qualifier Bot, src/outboundGuard.ts).
 */
const MIN = 60_000;
export const DAY_MS = 24 * 60 * MIN;
export const MAX_PER_10_MIN = 6;
export const MAX_PER_HOUR = 12;

type Rec = { key?: { remoteJid?: string; remoteJidAlt?: string; fromMe?: boolean }; messageTimestamp?: number };

/** When each conversation WE started in the last hour began (nothing either way for 24h before). */
export function openedInLastHour(records: unknown[], now: number): number[] {
  const recs = (records as Rec[])
    .filter((r) => r.key?.remoteJid && r.messageTimestamp && /@(lid|s\.whatsapp\.net)$/.test(r.key.remoteJid))
    .sort((a, b) => a.messageTimestamp! - b.messageTimestamp!);
  // One person can be filed under a lid and a phone; some message names both.
  const person = new Map<string, string>();
  for (const r of recs) {
    const { remoteJid: a, remoteJidAlt: b } = r.key!;
    if (a && b) { const p = a.endsWith("@lid") ? b : a; person.set(a, p); person.set(b, p); }
  }
  const last = new Map<string, number>();
  const opened: number[] = [];
  for (const r of recs) {
    const who = person.get(r.key!.remoteJid!) ?? r.key!.remoteJid!;
    const at = r.messageTimestamp! * 1000;
    if (r.key!.fromMe && at - (last.get(who) ?? -Infinity) >= DAY_MS && now - at < 60 * MIN) opened.push(at);
    last.set(who, at);
  }
  return opened;
}

/** Minutes to wait before starting one more conversation; 0 = go ahead. */
export function minutesToWait(opened: number[], now: number): number {
  const waitFor = (windowMs: number, max: number): number => {
    const inWindow = opened.filter((at) => now - at < windowMs).sort((a, b) => a - b);
    // One more must stay UNDER the alarm: at most max-1 in the window, this one included.
    const over = inWindow.length - (max - 2);
    return over > 0 ? inWindow[over - 1]! + windowMs - now : 0;
  };
  return Math.ceil(Math.max(waitFor(10 * MIN, MAX_PER_10_MIN), waitFor(60 * MIN, MAX_PER_HOUR)) / MIN);
}

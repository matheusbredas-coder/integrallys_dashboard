/**
 * Matching one person across the places their number is written down.
 *
 * The same lead shows up as "(27) 99925-0338" in form_leads, "5527999250338" in
 * bot_leads, "(55 27) 99925-0338" in clientes_view, and as WhatsApp JIDs that may
 * or may not carry the 9th digit ("552799925 0338" vs "55279925 0338"). The key
 * is the area code plus the last 8 digits, which survives every one of those.
 */

/** "27" + last 8 digits, or null when it can't be a Brazilian phone. */
export function phoneKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return null;
  return d.slice(0, 2) + d.slice(-8);
}

/** Digits of a 1:1 phone JID ("5527…@s.whatsapp.net", device suffix allowed), else null. */
export function jidPhone(jid: string | null | undefined): string | null {
  const m = /^(\d+)(?::\d+)?@s\.whatsapp\.net$/.exec(jid ?? "");
  return m ? m[1] : null;
}

export const isLidJid = (jid: string | null | undefined) => /^\d+@lid$/.test(jid ?? "");

/** Both spellings WhatsApp may use for a Brazilian mobile: with and without the 9th digit. */
export function phoneJidVariants(phone: string): string[] {
  const key = phoneKey(phone);
  if (!key) return [];
  const ddd = key.slice(0, 2);
  const last8 = key.slice(2);
  return [`55${ddd}9${last8}@s.whatsapp.net`, `55${ddd}${last8}@s.whatsapp.net`];
}

/** Best number to hand Evolution for sending: digits with country code. */
export function sendableNumber(phone: string): string | null {
  let d = phone.replace(/\D/g, "");
  if (d.length === 10 || d.length === 11) d = "55" + d;
  return /^55\d{10,11}$/.test(d) ? d : null;
}

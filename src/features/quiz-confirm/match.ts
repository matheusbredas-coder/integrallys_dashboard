/**
 * Did this quiz lead write to the clinic's WhatsApp?
 *
 * The face quiz ends on a button that opens WhatsApp with a message ready to send
 * (Matheus, 07/12/2026). Finishing the quiz is no longer a `Lead` for Meta; this message is.
 * It proves the number is real and that she wants to talk, which a typed phone never did.
 *
 * Pure, no I/O. See match.test.ts.
 */

import { parseMessage } from "@/features/whatsapp-chat/parse-message";
import { jidPhone, phoneKey } from "@/features/whatsapp-chat/phone";

/** A message someone sent the clinic. `at` in unix seconds. */
export type Inbound = { phone: string; text: string | null; at: number };
export type Confirmation = { at: number; phone: string };

/**
 * How the site's ready-made message starts (src/quiz/RostoQuiz.tsx there). For someone who
 * typed one number in the quiz and has WhatsApp on another: change one, change both.
 */
function readyMessage(name: string | null): string | null {
  const first = name?.trim().split(/\s+/)[0];
  return first ? `sou ${first}, fiz o quiz do rosto`.toLowerCase() : null;
}

/** Past this, a first name is too little to say it is the same person. */
const READY_WITHIN_S = 60 * 60;

/** An Evolution record as a message to us, or null: our own sends, groups, reactions. */
export function inboundOf(record: unknown): Inbound | null {
  const message = parseMessage(record);
  if (!message || message.fromMe) return null;
  const key = (record as { key: { remoteJid?: string; remoteJidAlt?: string } }).key;
  // Chats are filed under an opaque @lid; the real number travels in remoteJidAlt.
  const phone = jidPhone(key.remoteJidAlt) ?? jidPhone(key.remoteJid);
  return phone ? { phone, text: message.text, at: Math.floor(message.at / 1000) } : null;
}

/** Her first message after the quiz, by the phone she left or by the ready-made message. */
export function findConfirmation(
  lead: { name: string | null; phone: string | null; created_at: string },
  messages: Inbound[],
): Confirmation | null {
  const since = Math.floor(Date.parse(lead.created_at) / 1000);
  const person = phoneKey(lead.phone);
  const ready = readyMessage(lead.name);

  let first: Confirmation | null = null;
  for (const m of messages) {
    if (m.at < since || (first && m.at >= first.at)) continue;
    const hers =
      (person !== null && phoneKey(m.phone) === person) ||
      (ready !== null && m.at - since <= READY_WITHIN_S && m.text?.toLowerCase().includes(ready) === true);
    if (hers) first = { at: m.at, phone: m.phone };
  }
  return first;
}

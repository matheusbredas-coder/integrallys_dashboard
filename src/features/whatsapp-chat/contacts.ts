import { phoneKey, sendableNumber } from "./phone";

/**
 * Who appears in /conversas: every CRM lead (form_leads — Meta form, site quiz,
 * WhatsApp ad), plus people writing to the clinic for the FIRST time — a bot_leads
 * row (the bot creates one for anyone who writes) from the last FIRST_CONTACT_DAYS,
 * that isn't a day-before-confirmation target and isn't a Gestek patient.
 * Everyone else on the clinic's WhatsApp (patients, suppliers, staff) stays out —
 * except numbers listed in CONVERSAS_ALWAYS_SHOW (e.g. a test phone).
 */

export const FIRST_CONTACT_DAYS = 30;

export type FormLeadLite = { id: string; name: string | null; phone: string | null; stage: string };
export type BotLeadLite = {
  id: string;
  name: string | null;
  origin: string | null;
  created_at: string;
};

export type Contact = {
  key: string;
  /** Best number we know for her, digits with country code. */
  phone: string;
  name: string | null;
  formLead: { id: string; stage: string } | null;
  firstContact: boolean;
};

export function buildContacts(
  formLeads: FormLeadLite[],
  botLeads: BotLeadLite[],
  patientPhones: Array<string | null>,
  now: number,
  alwaysShow: string[] = [],
): Map<string, Contact> {
  const botByKey = new Map<string, BotLeadLite>();
  for (const b of botLeads) {
    const k = phoneKey(b.id);
    if (k && !botByKey.has(k)) botByKey.set(k, b);
  }
  const patients = new Set(patientPhones.map(phoneKey).filter((k): k is string => !!k));
  const contacts = new Map<string, Contact>();

  for (const f of formLeads) {
    const key = phoneKey(f.phone);
    const phone = sendableNumber(f.phone ?? "");
    if (!key || !phone || contacts.has(key)) continue; // newest first: keep the latest form
    const bot = botByKey.get(key) ?? null;
    contacts.set(key, {
      key,
      phone: bot?.id ?? phone,
      name: f.name ?? bot?.name ?? null,
      formLead: { id: f.id, stage: f.stage },
      firstContact: false,
    });
  }

  const since = now - FIRST_CONTACT_DAYS * 24 * 60 * 60 * 1000;
  for (const [key, b] of botByKey) {
    if (contacts.has(key) || patients.has(key) || b.origin === "confirmation") continue;
    if (!(Date.parse(b.created_at) >= since)) continue;
    contacts.set(key, {
      key,
      phone: b.id,
      name: b.name,
      formLead: null,
      firstContact: true,
    });
  }

  for (const raw of alwaysShow) {
    const key = phoneKey(raw);
    const phone = sendableNumber(raw);
    if (!key || !phone || contacts.has(key)) continue;
    const b = botByKey.get(key) ?? null;
    contacts.set(key, {
      key, phone: b?.id ?? phone, name: b?.name ?? null, formLead: null, firstContact: false,
    });
  }
  return contacts;
}

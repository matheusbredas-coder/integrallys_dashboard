/**
 * One pass over the quiz leads still owing us a WhatsApp message. Everything it touches comes
 * in through `deps` (server.ts wires the real ones), so this stays testable. See confirm.test.ts.
 *
 * Safe to run as often as anyone likes: the `Lead` is deduplicated by capi_events and the
 * stage only moves forward.
 */

import { phoneKey } from "@/features/whatsapp-chat/phone";
import { findConfirmation, inboundOf } from "./match";

export type PendingLead = { id: string; name: string | null; phone: string | null; created_at: string };

export type ConfirmDeps = {
  /** Leads that haven't written yet: all of them, or just this one. */
  listPending: (onlyId?: string) => Promise<PendingLead[]>;
  /** Evolution records since then, any chat. */
  fetchMessages: (since: Date) => Promise<unknown[]>;
  reportLead: (id: string, atSeconds: number) => Promise<void>;
  markReplied: (id: string) => Promise<void>;
  noteOtherNumber: (id: string, phone: string) => Promise<void>;
};

export async function confirmQuizLeads(deps: ConfirmDeps, onlyId?: string): Promise<{ pending: number; confirmed: number }> {
  const leads = await deps.listPending(onlyId);
  if (leads.length === 0) return { pending: 0, confirmed: 0 };

  const oldest = new Date(Math.min(...leads.map((l) => Date.parse(l.created_at))));
  const messages = (await deps.fetchMessages(oldest)).map(inboundOf).filter((m) => m !== null);

  let confirmed = 0;
  for (const lead of leads) {
    const found = findConfirmation(lead, messages);
    if (!found) continue;
    try {
      if (phoneKey(found.phone) !== phoneKey(lead.phone)) await deps.noteOtherNumber(lead.id, found.phone);
      await deps.markReplied(lead.id);
      // Last, because it is what takes her off the pending list: if anything before it
      // fails, the next pass tries again.
      await deps.reportLead(lead.id, found.at);
      confirmed += 1;
    } catch (err) {
      console.error(`[quiz-confirm] lead ${lead.id}`, err);
    }
  }
  return { pending: leads.length, confirmed };
}

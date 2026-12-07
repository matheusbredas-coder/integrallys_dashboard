import "server-only";
import { revalidateTag } from "next/cache";
import { enqueueSiteLead } from "@/features/capi/queue";
import { SITE_QUIZ_SOURCE } from "@/features/form-leads/mapping";
import { CONFIRM_KEY, CONFIRM_WHATSAPP } from "@/features/form-leads/site-lead";
import { isForwardMove } from "@/features/form-leads/stage-order";
import { evolutionCall } from "@/lib/evolution";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { confirmQuizLeads, type ConfirmDeps, type PendingLead } from "./confirm";

/** Meta refuses events older than 7 days, so there is no point waiting longer for her. */
const WAIT_DAYS = 7;
const PAGE_SIZE = 500;
const MAX_PAGES = 20;

type FindMessages = { messages?: { pages?: number; records?: unknown[] } };

const deps: ConfirmDeps = {
  async listPending(onlyId) {
    const sb = createSupabaseServiceClient();
    let query = sb
      .from("form_leads")
      .select("id, name, phone, created_at")
      .eq("source", SITE_QUIZ_SOURCE)
      // Only leads from the new ending. Without this, an older lead who writes today would
      // be a second `Lead`: the site already sent one when she finished the quiz.
      .eq(`raw->>${CONFIRM_KEY}`, CONFIRM_WHATSAPP)
      .gte("created_at", new Date(Date.now() - WAIT_DAYS * 86_400_000).toISOString());
    if (onlyId) query = query.eq("id", onlyId);
    const { data, error } = await query.returns<PendingLead[]>();
    if (error) throw error;
    if (data.length === 0) return [];

    const { data: done, error: doneError } = await sb
      .from("capi_events")
      .select("form_lead_id")
      .eq("event_name", "Lead")
      .in("form_lead_id", data.map((l) => l.id));
    if (doneError) throw doneError;
    const counted = new Set(done.map((d) => d.form_lead_id as string));
    return data.filter((l) => !counted.has(l.id));
  },

  // Evolution's own database, so a message that landed while the bot was down still counts.
  async fetchMessages(since) {
    const where = { messageTimestamp: { gte: since.toISOString(), lte: new Date(Date.now() + 300_000).toISOString() } };
    const all: unknown[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await evolutionCall<FindMessages>("/chat/findMessages/{instance}", { body: { where, page, offset: PAGE_SIZE } });
      all.push(...(res.messages?.records ?? []));
      if (page >= (res.messages?.pages ?? 0)) break;
    }
    return all;
  },

  async reportLead(id, atSeconds) {
    const result = await enqueueSiteLead(id, atSeconds);
    // "Already recorded" is another pass getting here first. Anything else must be retried.
    if (!result.recorded) throw new Error(`Lead não registrado: ${result.reason}`);
  },

  // "Respondeu" pins her card to the top of its column, so the team sees who wrote.
  async markReplied(id) {
    const sb = createSupabaseServiceClient();
    const { data, error } = await sb.from("form_leads").select("stage").eq("id", id).single<{ stage: string }>();
    if (error) throw error;
    if (!isForwardMove("respondeu", data.stage)) return;
    const { error: updateError } = await sb
      .from("form_leads")
      .update({ stage: "respondeu", updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("stage", data.stage); // someone moving her by hand this instant wins
    if (updateError) throw updateError;
    revalidateTag("form-leads", { expire: 0 });
  },

  async noteOtherNumber(id, phone) {
    const sb = createSupabaseServiceClient();
    const { data, error } = await sb.from("form_leads").select("notes").eq("id", id).single<{ notes: string | null }>();
    if (error) throw error;
    const line = `Escreveu de outro WhatsApp: +${phone}`;
    if (data.notes?.includes(line)) return;
    const { error: updateError } = await sb
      .from("form_leads")
      .update({ notes: data.notes ? `${data.notes}\n${line}` : line })
      .eq("id", id);
    if (updateError) throw updateError;
  },
};

export function runQuizConfirm(onlyId?: string) {
  return confirmQuizLeads(deps, onlyId);
}

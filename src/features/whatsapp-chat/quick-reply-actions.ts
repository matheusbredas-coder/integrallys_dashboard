"use server";

import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { DEFAULT_CATEGORIES, type QuickReply, type QuickReplyCategory } from "./quick-replies";
import { isSignedIn } from "./route-auth";

/**
 * The editable "Mensagens prontas" list (migration 032). Service client: RLS keeps
 * the anon key out of these tables, and every action checks the session first.
 */

type Result<T = object> = ({ ok: true } & T) | { error: string };

const SESSION_EXPIRED = { error: "Sessão expirada. Entre novamente." };
const SAVE_FAILED = { error: "Não foi possível salvar. Tente de novo." };

/** PostgREST "table not in schema cache" / Postgres "undefined table": 032 not applied yet. */
const missingTable = (code: string | undefined) => code === "PGRST205" || code === "42P01";

type Row = { id: string; title: string; quick_replies: Array<{ id: string; body: string; position: number; created_at: string }> };

export async function loadQuickReplies(): Promise<Result<{ editable: boolean; categories: QuickReplyCategory[] }>> {
  if (!(await isSignedIn())) return SESSION_EXPIRED;
  const { data, error } = await createSupabaseServiceClient()
    .from("quick_reply_categories")
    .select("id, title, quick_replies(id, body, position, created_at)")
    .order("position")
    .order("created_at");
  if (error) {
    if (missingTable(error.code)) return { ok: true, editable: false, categories: DEFAULT_CATEGORIES };
    console.error("[quick-replies] load", error);
    return { error: "Não foi possível carregar as mensagens prontas." };
  }
  const categories = (data as Row[]).map((c) => ({
    id: c.id,
    title: c.title,
    replies: [...c.quick_replies]
      .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))
      .map(({ id, body }) => ({ id, body })),
  }));
  return { ok: true, editable: true, categories };
}

/** One past the last position in the table (or in one category), so new items go last. */
async function nextPosition(table: "quick_reply_categories" | "quick_replies", categoryId?: string): Promise<number> {
  let q = createSupabaseServiceClient().from(table).select("position").order("position", { ascending: false }).limit(1);
  if (categoryId) q = q.eq("category_id", categoryId);
  const { data } = await q;
  return ((data?.[0] as { position: number } | undefined)?.position ?? 0) + 1;
}

export async function addCategory(title: string): Promise<Result<{ category: QuickReplyCategory }>> {
  if (!(await isSignedIn())) return SESSION_EXPIRED;
  const clean = title.trim();
  if (!clean) return { error: "Dê um nome para a categoria." };
  const { data, error } = await createSupabaseServiceClient()
    .from("quick_reply_categories")
    .insert({ title: clean, position: await nextPosition("quick_reply_categories") })
    .select("id, title")
    .single();
  if (error || !data) { console.error("[quick-replies] add category", error); return SAVE_FAILED; }
  return { ok: true, category: { id: data.id, title: data.title, replies: [] } };
}

export async function renameCategory(id: string, title: string): Promise<Result> {
  if (!(await isSignedIn())) return SESSION_EXPIRED;
  const clean = title.trim();
  if (!clean) return { error: "A categoria precisa de um nome." };
  const { error } = await createSupabaseServiceClient().from("quick_reply_categories").update({ title: clean }).eq("id", id);
  if (error) { console.error("[quick-replies] rename category", error); return SAVE_FAILED; }
  return { ok: true };
}

/** Its messages go with it (on delete cascade). */
export async function deleteCategory(id: string): Promise<Result> {
  if (!(await isSignedIn())) return SESSION_EXPIRED;
  const { error } = await createSupabaseServiceClient().from("quick_reply_categories").delete().eq("id", id);
  if (error) { console.error("[quick-replies] delete category", error); return SAVE_FAILED; }
  return { ok: true };
}

export async function addReply(categoryId: string, body: string): Promise<Result<{ reply: QuickReply }>> {
  if (!(await isSignedIn())) return SESSION_EXPIRED;
  const clean = body.trim();
  if (!clean) return { error: "A mensagem está vazia." };
  const { data, error } = await createSupabaseServiceClient()
    .from("quick_replies")
    .insert({ category_id: categoryId, body: clean, position: await nextPosition("quick_replies", categoryId) })
    .select("id, body")
    .single();
  if (error || !data) { console.error("[quick-replies] add reply", error); return SAVE_FAILED; }
  return { ok: true, reply: { id: data.id, body: data.body } };
}

export async function updateReply(id: string, body: string): Promise<Result> {
  if (!(await isSignedIn())) return SESSION_EXPIRED;
  const clean = body.trim();
  if (!clean) return { error: "A mensagem não pode ficar vazia. Para tirar, use a lixeira." };
  const { error } = await createSupabaseServiceClient().from("quick_replies").update({ body: clean }).eq("id", id);
  if (error) { console.error("[quick-replies] update reply", error); return SAVE_FAILED; }
  return { ok: true };
}

export async function deleteReply(id: string): Promise<Result> {
  if (!(await isSignedIn())) return SESSION_EXPIRED;
  const { error } = await createSupabaseServiceClient().from("quick_replies").delete().eq("id", id);
  if (error) { console.error("[quick-replies] delete reply", error); return SAVE_FAILED; }
  return { ok: true };
}

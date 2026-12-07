"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import { BOT_ENABLED_KEY, QUIZ_FIRST_MESSAGE_KEY, RELEASED_KEY } from "./value";

/** Turn the bot on or off for everyone. */
export async function setBotEnabled(enabled: boolean): Promise<{ ok: true } | { error: string }> {
  return writeSwitch(BOT_ENABLED_KEY, enabled ? 1 : 0);
}

/** Turn the first message to quiz leads on (from this moment) or off. */
export async function setQuizFirstMessage(enabled: boolean): Promise<{ ok: true } | { error: string }> {
  return writeSwitch(QUIZ_FIRST_MESSAGE_KEY, enabled ? Date.now() : 0);
}

/** Let the bot send again after WhatsApp cut the number. */
export async function releaseBot(): Promise<{ ok: true } | { error: string }> {
  return writeSwitch(RELEASED_KEY, Date.now());
}

/** Same session guard as every other action here: the service-role client below bypasses
 *  RLS. Not exported, so it isn't reachable as a server action with an arbitrary key. */
async function writeSwitch(key: string, value: number): Promise<{ ok: true } | { error: string }> {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return { error: "Sessão expirada. Entre novamente." };

  // app_settings is writable by service_role only (see migration 003).
  const sb = createSupabaseServiceClient();
  const { error } = await sb
    .from("app_settings")
    .upsert({ key, value }, { onConflict: "key" });
  if (error) {
    console.error("[bot-switch] write failed", error);
    return { error: "Não foi possível mudar o bot. Tente de novo." };
  }

  console.log(`[bot-switch] ${key} = ${value} por ${user.email ?? user.id}`);
  revalidatePath("/marketing");
  return { ok: true };
}

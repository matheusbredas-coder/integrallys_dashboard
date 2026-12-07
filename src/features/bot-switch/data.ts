import "server-only";
import { evolutionCall } from "@/lib/evolution";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { BOT_ENABLED_KEY, botEnabledFrom, lockedSince, QUIZ_FIRST_MESSAGE_KEY, quizFirstMessageFrom, RELEASED_KEY } from "./value";

/** Whether the bot is switched on. A failed read shows "on" — the bot's own default. */
export async function getBotEnabled(): Promise<boolean> {
  const sb = createSupabaseServiceClient();
  const { data, error } = await sb.from("app_settings").select("value").eq("key", BOT_ENABLED_KEY).maybeSingle();
  if (error) console.error("[bot-switch] read failed", error);
  return botEnabledFrom(data);
}

/** Whether quiz leads get the bot's first message. */
export async function getQuizFirstMessage(): Promise<boolean> {
  const sb = createSupabaseServiceClient();
  const { data, error } = await sb.from("app_settings").select("value").eq("key", QUIZ_FIRST_MESSAGE_KEY).maybeSingle();
  if (error) console.error("[bot-switch] quiz read failed", error);
  return quizFirstMessageFrom(data);
}

/** When WhatsApp cut the number, if the bot is still locked because of it. Null also when
 *  Evolution can't be reached: the card is only the button, the lock itself is the bot's. */
export async function getLockedSince(): Promise<number | null> {
  try {
    const sb = createSupabaseServiceClient();
    const name = process.env.EVOLUTION_INSTANCE ?? "";
    const [instances, released] = await Promise.all([
      evolutionCall<Array<{ name?: string; disconnectionAt?: string | null }>>("/instance/fetchInstances?instanceName={instance}", { timeoutMs: 5_000 }),
      sb.from("app_settings").select("value").eq("key", RELEASED_KEY).maybeSingle(),
    ]);
    if (released.error) throw released.error;
    return lockedSince(instances.find((i) => i.name === name)?.disconnectionAt, released.data);
  } catch (e) {
    console.error("[bot-switch] lock read failed", e);
    return null;
  }
}

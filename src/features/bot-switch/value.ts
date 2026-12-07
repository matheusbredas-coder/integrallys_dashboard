/**
 * The "Bot ligado / desligado" switch on /marketing. It lives in app_settings as
 * `bot_enabled` (1 = on, 0 = off) because that table already exists and holds
 * numbers — no migration. The bot reads the same row (Lead Qualifier Bot,
 * src/botSwitch.ts), every 15 seconds at most.
 *
 * Off means the bot says nothing to anyone — except the day-before appointment
 * confirmations and the patient's "Combinado!" answer to them, which go out
 * whatever the switch says.
 */
export const BOT_ENABLED_KEY = "bot_enabled";

/** No row = on: that is how the bot behaved before the switch existed. */
export function botEnabledFrom(row: { value: unknown } | null | undefined): boolean {
  if (!row) return true;
  return Number(row.value) !== 0;
}

/**
 * The bot's first message to quiz leads (Lead Qualifier Bot, src/quiz/). 0 = off;
 * otherwise the moment it was turned on, in epoch ms — the bot only messages leads
 * that arrived after it, so switching on can never reach the old ones.
 */
export const QUIZ_FIRST_MESSAGE_KEY = "quiz_first_message_since";

/**
 * The moment someone pressed "Liberar o bot", in epoch ms. After WhatsApp cuts the number
 * the bot sends nothing until this is newer than the cut (Lead Qualifier Bot, src/cutLock.ts).
 */
export const RELEASED_KEY = "whatsapp_released_at";

/** When WhatsApp cut the number, if nobody has released the bot since; null = not locked. */
export function lockedSince(disconnectionAt: unknown, released: { value: unknown } | null | undefined): number | null {
  const cut = typeof disconnectionAt === "string" ? Date.parse(disconnectionAt) : NaN;
  if (Number.isNaN(cut)) return null;
  return cut > (Number(released?.value ?? 0) || 0) ? cut : null;
}

/** No row = off, the opposite of the bot switch: this one starts conversations. */
export function quizFirstMessageFrom(row: { value: unknown } | null | undefined): boolean {
  return Number(row?.value ?? 0) > 1;
}

/** Clock and day labels for the chat, always in the clinic's time zone. */

const TZ = "America/Sao_Paulo";
const dayFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const clockFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
const weekdayFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "long" });

export const clock = (ms: number) => clockFmt.format(ms);
export const sameDay = (a: number, b: number) => dayFmt.format(a) === dayFmt.format(b);

/** "Hoje", "Ontem", "terça-feira" (this week) or "28/10/2026" — the separator between days. */
export function dayLabel(ms: number, now = Date.now()): string {
  if (sameDay(ms, now)) return "Hoje";
  if (sameDay(ms, now - 86_400_000)) return "Ontem";
  if (now - ms < 6 * 86_400_000) return weekdayFmt.format(ms);
  return dayFmt.format(ms);
}

/** The chat list's corner: "14:32" today, "Ontem", or "28/10". */
export function listTime(ms: number, now = Date.now()): string {
  if (sameDay(ms, now)) return clock(ms);
  if (sameDay(ms, now - 86_400_000)) return "Ontem";
  return dayFmt.format(ms).slice(0, 5);
}

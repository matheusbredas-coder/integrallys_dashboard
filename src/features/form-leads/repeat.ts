/**
 * The same person arriving twice — the quiz filled again after a reload, or the quiz after the
 * Instant Form. One person must stay one row.
 *
 * Two rows would mean two of everything downstream: two cards to call, and every stage the
 * team moves her through (qualificado, agendado, ganho) reported to Meta once per row, since
 * capi_events only dedupes per row. It also closes the cheap trick of failing the quiz as
 * "fria", reloading, and picking a bigger budget: the FIRST answer stands, and the repeat is
 * written down beside it for the team to see.
 *
 * Pure, no I/O. See repeat.test.ts.
 */

/** How far back a phone counts as the same lead. Past this, a new form is a new lead. */
export const REPEAT_WINDOW_DAYS = 30;

/** The raw key the repeats are logged under, on the ORIGINAL row. */
export const REPEAT_KEY = "Enviou de novo";

export function repeatWindowStart(now: Date): string {
  return new Date(now.getTime() - REPEAT_WINDOW_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * The existing row's raw with this repeat appended — one line per repeat, newest last, so
 * the team can read "chose R$ 100, then came back with R$ 500" for themselves.
 */
export function withRepeatLogged(
  existingRaw: Record<string, string> | null | undefined,
  incoming: { raw: Record<string, string>; formName: string | null },
  now: Date
): Record<string, string> {
  const raw = { ...(existingRaw ?? {}) };
  const when = now.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });
  const parts = [when, incoming.formName ?? "formulário"];
  const tier = incoming.raw["Qualificação"];
  if (tier) parts.push(`qualificação: ${tier}`);
  const budget = incoming.raw["Investimento por mês"];
  if (budget) parts.push(`investimento: ${budget}`);
  const line = parts.join(" · ");
  raw[REPEAT_KEY] = raw[REPEAT_KEY] ? `${raw[REPEAT_KEY]}\n${line}` : line;
  return raw;
}

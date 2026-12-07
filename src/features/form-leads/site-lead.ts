/**
 * Leads posted straight from integrallysestetica.com.br: the contact form (`site_form`) and the
 * qualification quizzes at /avaliacao and /avaliacao-rosto (both `site_quiz`).
 *
 * The site is static, so whatever it sends is public — there is no secret it could hold (that
 * is why /api/leads/form, behind FORM_LEADS_SECRET, can't be its door). This module is the
 * substitute for a secret: it only lets through the exact shape the site sends, with a real
 * name and phone, and drops everything else. Anything that would steer the row (a Meta lead
 * id, a `fields` map, a `secret`) never gets past the allow-list.
 *
 * Pure, no I/O. See site-lead.test.ts.
 */

import { SITE_QUIZ_SOURCE } from "./mapping";

export const SITE_SOURCES = new Set(["site_form", SITE_QUIZ_SOURCE]);

/** Browsers may only post from the live site. Extra origins (local dev) come from env. */
const SITE_ORIGINS = ["https://integrallysestetica.com.br", "https://www.integrallysestetica.com.br"];

export function allowedOrigin(origin: string | null, extra = process.env.SITE_LEADS_EXTRA_ORIGINS): string | null {
  if (!origin) return null;
  const allowed = [...SITE_ORIGINS, ...(extra ?? "").split(",").map((o) => o.trim()).filter(Boolean)];
  return allowed.includes(origin) ? origin : null;
}

/**
 * Marks a lead whose `Lead` event waits for her WhatsApp message (features/quiz-confirm).
 * A lead without it already fired the Pixel `Lead` on the site.
 */
export const CONFIRM_KEY = "Confirmação";
export const CONFIRM_WHATSAPP = "whatsapp";

/**
 * Every label the site's `lead.ts` sends, and nothing else. Renaming a label on the site
 * without adding it here drops that answer silently — keep the two in step.
 */
const ALLOWED_KEYS = new Set([
  "source",
  "protocolo",
  "Nome completo",
  "WhatsApp",
  "Nome do formulário",
  "Protocolo de interesse",
  "Mensagem",
  // quiz
  "Qualificação",
  "O que mais incomoda",
  "Regiões",
  "Cidade",
  "Vem toda semana",
  "Investimento por mês",
  "Quando quer começar",
  // quiz do rosto (/avaliacao-rosto): sem "Investimento por mês"
  "Tratamento",
  "Já fez toxina",
  "Consegue vir à clínica",
  CONFIRM_KEY,
  // De qual anúncio veio (site/src/lib/attribution.ts). Ficam em `raw`, onde se cruza
  // lead → anúncio → gasto → venda; fbc/fbp servem para o CAPI casar etapas futuras.
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "utm_id",
  "fbclid",
  "fbc",
  "fbp",
]);

/** Every DDD Anatel has assigned. A made-up "(00) 9…" or "(20) 9…" is not a phone. */
const BR_DDDS = new Set(
  "11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99".split(" ")
);

/**
 * A Brazilian mobile someone could actually answer: real DDD, the 9 every mobile has carried
 * since 2016, and not a keyboard-mash subscriber number. Same rule as the site's
 * `src/lib/phone.ts` — the site checks first so the visitor sees why, this is the backstop.
 *
 * It matters beyond tidiness: a hot quiz lead fires the Pixel `Lead`, and a fake number
 * teaches Meta that whoever typed "(27) 99999-9999" is the kind of person to find more of.
 */
export function isValidBrMobile(input: string): boolean {
  let digits = input.replace(/\D/g, "");
  if (digits.length === 13 && digits.startsWith("55")) digits = digits.slice(2);
  if (digits.length !== 11) return false;
  if (!BR_DDDS.has(digits.slice(0, 2)) || digits[2] !== "9") return false;
  const subscriber = digits.slice(3);
  if (/^(\d)\1+$/.test(subscriber)) return false;
  return subscriber !== "12345678" && subscriber !== "87654321";
}

const MAX_VALUE = 1000;
const MAX_NAME = 120;

export type SiteLeadCheck = { ok: true; body: Record<string, string> } | { ok: false; error: string };

export function checkSiteLead(input: unknown, now: Date = new Date()): SiteLeadCheck {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return { ok: false, error: "Corpo inválido" };
  }

  const body: Record<string, string> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!ALLOWED_KEYS.has(key) || typeof value !== "string") continue;
    const text = value.trim();
    if (text !== "") body[key] = text.slice(0, MAX_VALUE);
  }

  if (!SITE_SOURCES.has(body.source ?? "")) return { ok: false, error: "Origem inválida" };

  const name = body["Nome completo"] ?? "";
  if (name.length < 2 || name.length > MAX_NAME) return { ok: false, error: "Nome inválido" };

  if (!isValidBrMobile(body.WhatsApp ?? "")) return { ok: false, error: "WhatsApp inválido" };

  // The browser's clock is not trusted for when the lead arrived.
  body.submitted_at = now.toISOString();
  return { ok: true, body };
}

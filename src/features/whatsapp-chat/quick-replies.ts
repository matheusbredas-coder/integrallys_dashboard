/**
 * The "Mensagens prontas" column in /conversas: one click puts the text in the
 * box, already addressed to her, and staff still read it and press send. Staff
 * edit the list right there; it lives in quick_reply_categories / quick_replies
 * (migration 032). QUICK_REPLIES below is what that migration seeds, and what the
 * column shows, read-only, until it's applied.
 *
 * Placeholders: {saudacao} → "Bom dia" / "Boa tarde" / "Boa noite" (Brasília time);
 * {nome} → her first name. Always write ", {nome}" — without a usable name the
 * comma goes with it ("Bom dia! Tudo bem?"). "___" marks what staff fill in by hand.
 */

export type QuickReplyGroup = { title: string; items: string[] };

export type QuickReply = { id: string; body: string };
export type QuickReplyCategory = { id: string; title: string; replies: QuickReply[] };

export const QUICK_REPLIES: QuickReplyGroup[] = [
  {
    title: "Primeiro contato",
    items: [
      "{saudacao}, {nome}! Sou a Gabriela da Clínica Integrallys. Posso te explicar como funciona a avaliação?",
      "{saudacao}, {nome}! Tentei te ligar agora, mas não consegui falar com você. Qual o melhor horário para eu te ligar?",
    ],
  },
  {
    title: "Valores",
    items: [
      "Nossa promoção do botox é 4 por 2: você aplica em 4 regiões e paga só 2. O valor é de 10x de R$94,90 no cartão ou R$899,00 no pix.",
    ],
  },
  {
    title: "Agendar",
    items: [
      "Vamos agendar a sua avaliação? Qual dia e período ficam melhor para você?",
      "Tenho este horário disponível: ___ às ___. Posso reservar para você?",
      "Pronto, sua avaliação ficou agendada para ___ às ___. Te esperamos aqui na clínica!",
    ],
  },
  {
    title: "Endereço",
    items: [
      "Nosso endereço é R. Prof. Telmo de Souza Torres, 255 - Sl 206 - Praia da Costa, Vila Velha.",
    ],
  },
];

/** The built-in list in the stored shape, for when the tables don't exist yet. */
export const DEFAULT_CATEGORIES: QuickReplyCategory[] = QUICK_REPLIES.map((g, i) => ({
  id: `default-${i}`,
  title: g.title,
  replies: g.items.map((body, j) => ({ id: `default-${i}-${j}`, body })),
}));

/** "Bom dia" until noon, "Boa tarde" until 6pm, then "Boa noite" — in Brasília time. */
export function greetingAt(now: Date): string {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "numeric", hourCycle: "h23" }).format(now));
  return hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
}

/** Her first name, "Maria" from "MARIA FERNANDA", or null when the list only has a number. */
export function firstNameOf(name: string | null | undefined): string | null {
  const first = (name ?? "").trim().split(/\s+/)[0] ?? "";
  if (!/^\p{L}{2,}$/u.test(first)) return null;
  return first[0].toUpperCase() + first.slice(1).toLowerCase();
}

export function fillQuickReply(template: string, name: string | null | undefined, now: Date): string {
  const first = firstNameOf(name);
  return template
    .replaceAll("{saudacao}", greetingAt(now))
    .replaceAll(", {nome}", first ? `, ${first}` : "")
    .replaceAll("{nome}", first ?? "");
}

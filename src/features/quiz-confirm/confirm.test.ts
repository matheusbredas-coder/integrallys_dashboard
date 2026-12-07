import { describe, expect, it } from "vitest";
import { confirmQuizLeads, type ConfirmDeps, type PendingLead } from "./confirm";

const T0 = Date.parse("2026-12-07T20:00:00.000Z");
const lead = (n: number, phone: string): PendingLead => ({
  id: `0000000${n}-0000-4000-8000-000000000000`,
  name: "Maria Souza",
  phone,
  created_at: new Date(T0 + n * 60_000).toISOString(),
});
const message = (phone: string, at: number) => ({
  key: { id: `M${at}`, fromMe: false, remoteJidAlt: `${phone}@s.whatsapp.net` },
  message: { conversation: "Oi" },
  messageTimestamp: at,
});

function setup(pending: PendingLead[], records: object[], over: Partial<ConfirmDeps> = {}) {
  const log: string[] = [];
  const sinces: number[] = [];
  const deps: ConfirmDeps = {
    listPending: async (id) => pending.filter((l) => !id || l.id === id),
    fetchMessages: async (since) => { sinces.push(since.getTime()); return records; },
    reportLead: async (id, at) => { log.push(`lead ${id[7]} ${at}`); },
    markReplied: async (id) => { log.push(`respondeu ${id[7]}`); },
    noteOtherNumber: async (id, phone) => { log.push(`outro ${id[7]} ${phone}`); },
    ...over,
  };
  return { deps, log, sinces };
}

describe("confirmQuizLeads", () => {
  it("conta ao Meta e move só quem escreveu", async () => {
    const at = T0 / 1000 + 600;
    const { deps, log } = setup([lead(1, "5527999887766"), lead(2, "5527988880000")], [message("5527999887766", at)]);
    expect(await confirmQuizLeads(deps)).toEqual({ pending: 2, confirmed: 1 });
    expect(log.sort()).toEqual([`lead 1 ${at}`, "respondeu 1"]);
  });

  it("anota quando ela escreveu de um número diferente", async () => {
    const at = T0 / 1000 + 600;
    const msg = { ...message("5521988887777", at), message: { conversation: "Olá! Sou Maria, fiz o quiz do rosto e quero garantir o Pague 2, leve 4." } };
    const { deps, log } = setup([lead(1, "5527999887766")], [msg]);
    await confirmQuizLeads(deps);
    expect(log).toContain("outro 1 5521988887777");
  });

  it("lê o WhatsApp desde a lead mais antiga", async () => {
    const { deps, sinces } = setup([lead(5, "5527999887766"), lead(2, "5527988880000")], []);
    await confirmQuizLeads(deps);
    expect(sinces).toEqual([T0 + 2 * 60_000]);
  });

  it("nem abre o WhatsApp quando ninguém está esperando", async () => {
    const { deps, sinces } = setup([], []);
    expect(await confirmQuizLeads(deps)).toEqual({ pending: 0, confirmed: 0 });
    expect(sinces).toEqual([]);
  });

  it("uma lead com erro não derruba as outras", async () => {
    const at = T0 / 1000 + 600;
    const { deps, log } = setup(
      [lead(1, "5527999887766"), lead(2, "5527988880000")],
      [message("5527999887766", at), message("5527988880000", at)],
    );
    const report = deps.reportLead;
    deps.reportLead = async (id, t) => { if (id[7] === "1") throw new Error("Supabase fora"); return report(id, t); };
    expect(await confirmQuizLeads(deps)).toEqual({ pending: 2, confirmed: 1 });
    expect(log).toContain(`lead 2 ${at}`);
  });

  // Contar ao Meta é o que a tira da fila: se acontecesse antes, uma falha ao mover o
  // cartão nunca mais seria tentada.
  it("só conta ao Meta depois de mover o cartão", async () => {
    const { deps, log } = setup([lead(1, "5527999887766")], [message("5527999887766", T0 / 1000 + 600)], {
      markReplied: async () => { throw new Error("Supabase fora"); },
    });
    expect((await confirmQuizLeads(deps)).confirmed).toBe(0);
    expect(log).toEqual([]);
  });
});

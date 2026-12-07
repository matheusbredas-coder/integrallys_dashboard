import { describe, expect, it } from "vitest";
import { findConfirmation, inboundOf } from "./match";

const lead = { id: "3f9a2c10-1111-4222-8333-444455556666", name: "Maria Souza", phone: "(27) 99988-7766", created_at: "2026-12-07T20:00:00.000Z" };
// A mensagem pronta que o site escreve (integrallys-estética-avançada/src/quiz/RostoQuiz.tsx).
const READY = "Olá! Sou Maria, fiz o quiz do rosto e quero garantir o Pague 2, leve 4.";
const T = Date.parse(lead.created_at) / 1000;

/** Como o Evolution guarda hoje: o chat é um @lid e o número de verdade vem em remoteJidAlt. */
const record = (o: { phone?: string; text?: string; at?: number; fromMe?: boolean; message?: object; jid?: string } = {}) => ({
  key: { id: "MSG1", fromMe: o.fromMe ?? false, remoteJid: o.jid ?? "123456789@lid", remoteJidAlt: o.jid ? undefined : `${o.phone ?? "5527999887766"}@s.whatsapp.net` },
  message: o.message ?? { conversation: o.text ?? "Oi" },
  messageTimestamp: o.at ?? T + 30,
});
const find = (...records: object[]) => findConfirmation(lead, records.map(inboundOf).filter((m) => m !== null));

describe("findConfirmation", () => {
  it("acha a mensagem pelo telefone que ela deixou", () => {
    expect(find(record())).toEqual({ at: T + 30, phone: "5527999887766" });
  });

  // O WhatsApp ainda trata muito celular antigo sem o nono dígito.
  it("acha mesmo sem o nono dígito", () => {
    expect(find(record({ phone: "552799887766" }))?.at).toBe(T + 30);
  });

  it("acha pela mensagem pronta quando ela escreve de outro número", () => {
    expect(find(record({ phone: "5521988887777", text: READY }))).toEqual({ at: T + 30, phone: "5521988887777" });
  });

  it("de outro número, só vale com o nome dela e logo depois do quiz", () => {
    expect(find(record({ phone: "5521988887777", text: READY.replace("Maria", "Mariana") }))).toBeNull();
    expect(find(record({ phone: "5521988887777", text: "Oi, quero saber do quiz do rosto" }))).toBeNull();
    expect(find(record({ phone: "5521988887777", text: READY, at: T + 2 * 3600 }))).toBeNull();
  });

  it("usa a primeira mensagem dela", () => {
    expect(find(record({ at: T + 90 }), record({ at: T + 40 }))?.at).toBe(T + 40);
  });

  it("não conta conversa de antes do quiz", () => {
    expect(find(record({ at: T - 60 }))).toBeNull();
  });

  it("não conta o que a clínica mandou para ela", () => {
    expect(find(record({ fromMe: true }))).toBeNull();
  });

  it("não conta outra pessoa, grupo ou reação", () => {
    expect(find(record({ phone: "5527988880000" }))).toBeNull();
    expect(find(record({ jid: "999@g.us", text: READY }))).toBeNull();
    expect(find(record({ message: { reactionMessage: { text: "👍" } } }))).toBeNull();
  });
});

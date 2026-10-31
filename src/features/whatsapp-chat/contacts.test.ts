import { describe, expect, it } from "vitest";
import { buildContacts, type BotLeadLite } from "./contacts";

const NOW = Date.parse("2026-10-30T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();
const bot = (id: string, over: Partial<BotLeadLite> = {}): BotLeadLite => ({
  id, name: null, origin: null, created_at: daysAgo(1), ...over,
});

describe("buildContacts", () => {
  it("lists every form lead, using the bot's spelling of the number when it has one", () => {
    const c = buildContacts(
      [{ id: "f1", name: "Ana", phone: "(27) 99925-0338", stage: "contatado" }],
      [bot("552799250338", { origin: "form_lead", created_at: daysAgo(90) })],
      [],
      NOW,
    );
    expect([...c.values()]).toEqual([
      expect.objectContaining({ phone: "552799250338", name: "Ana", formLead: { id: "f1", stage: "contatado" }, firstContact: false }),
    ]);
  });

  it("adds recent first-time writers, but not patients, confirmation targets or old contacts", () => {
    const c = buildContacts(
      [],
      [
        bot("5527911111111", { name: "Nova" }),
        bot("5527922222222"), // a patient
        bot("5527933333333", { origin: "confirmation" }),
        bot("5527944444444", { created_at: daysAgo(31) }),
      ],
      ["(55 27) 92222-2222"],
      NOW,
    );
    expect([...c.values()].map((x) => [x.phone, x.firstContact])).toEqual([["5527911111111", true]]);
  });

  it("keeps the newest form when a lead filled it twice", () => {
    const c = buildContacts(
      [
        { id: "new", name: "Ana", phone: "27999250338", stage: "novo" },
        { id: "old", name: "Ana", phone: "27999250338", stage: "perdido" },
      ],
      [],
      [],
      NOW,
    );
    expect(c.size).toBe(1);
    expect([...c.values()][0].formLead?.id).toBe("new");
  });

  it("always shows the numbers in CONVERSAS_ALWAYS_SHOW, even an old non-lead", () => {
    const c = buildContacts([], [bot("5527992033850", { created_at: daysAgo(80), name: "Matheus" })], [], NOW, ["27 99203-3850"]);
    expect([...c.values()]).toEqual([expect.objectContaining({ phone: "5527992033850", name: "Matheus" })]);
  });
});

import { describe, expect, it } from "vitest";
import { QUICK_REPLIES, fillQuickReply, firstNameOf, greetingAt } from "./quick-replies";

// 13:00 UTC = 10:00 in Brasília.
const MORNING = new Date("2026-10-30T13:00:00Z");

describe("greetingAt", () => {
  it("follows Brasília time, not the server's", () => {
    expect(greetingAt(MORNING)).toBe("Bom dia");
    expect(greetingAt(new Date("2026-10-30T15:00:00Z"))).toBe("Boa tarde"); // 12:00
    expect(greetingAt(new Date("2026-10-30T21:00:00Z"))).toBe("Boa noite"); // 18:00
    expect(greetingAt(new Date("2026-10-31T02:30:00Z"))).toBe("Boa noite"); // 23:30
  });
});

describe("firstNameOf", () => {
  it("takes the first word and fixes the capitals", () => {
    expect(firstNameOf("PATRICIA PORTO")).toBe("Patricia");
    expect(firstNameOf("maria fernanda")).toBe("Maria");
    expect(firstNameOf("Élida")).toBe("Élida");
  });
  it("gives up on numbers and junk", () => {
    expect(firstNameOf("5527995703792")).toBeNull();
    expect(firstNameOf("27 99570-3792")).toBeNull();
    expect(firstNameOf("")).toBeNull();
    expect(firstNameOf(null)).toBeNull();
  });
});

describe("fillQuickReply", () => {
  it("greets her by name", () => {
    expect(fillQuickReply("{saudacao}, {nome}! Tudo bem?", "MARIA SILVA", MORNING)).toBe("Bom dia, Maria! Tudo bem?");
  });
  it("drops the comma when there is no name", () => {
    expect(fillQuickReply("{saudacao}, {nome}! Tudo bem?", "5527995703792", MORNING)).toBe("Bom dia! Tudo bem?");
  });
  it("leaves no placeholder behind in any ready message", () => {
    for (const g of QUICK_REPLIES) for (const t of g.items) {
      expect(fillQuickReply(t, null, MORNING)).not.toMatch(/[{}]/);
      expect(fillQuickReply(t, "Ana", MORNING)).not.toMatch(/[{}]/);
    }
  });
});

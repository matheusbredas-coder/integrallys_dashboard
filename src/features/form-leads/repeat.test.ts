import { describe, expect, it } from "vitest";
import { REPEAT_KEY, repeatWindowStart, withRepeatLogged } from "./repeat";

const now = new Date("2026-10-23T15:30:00.000Z");

describe("withRepeatLogged", () => {
  it("mantém a primeira resposta e anota o reenvio ao lado", () => {
    const first = { Qualificação: "fria", "Investimento por mês": "Até R$ 100" };
    const raw = withRepeatLogged(
      first,
      { raw: { Qualificação: "quente", "Investimento por mês": "Mais de R$ 500" }, formName: "Site — quiz de avaliação" },
      now
    );
    expect(raw.Qualificação).toBe("fria");
    expect(raw["Investimento por mês"]).toBe("Até R$ 100");
    expect(raw[REPEAT_KEY]).toBe("23/10/2026, 12:30 · Site — quiz de avaliação · qualificação: quente · investimento: Mais de R$ 500");
  });

  it("empilha um reenvio por linha", () => {
    const once = withRepeatLogged({}, { raw: {}, formName: "A" }, now);
    const twice = withRepeatLogged(once, { raw: {}, formName: "B" }, now);
    expect(twice[REPEAT_KEY].split("\n")).toHaveLength(2);
  });
});

describe("repeatWindowStart", () => {
  it("volta 30 dias", () => {
    expect(repeatWindowStart(now)).toBe("2026-09-23T15:30:00.000Z");
  });
});

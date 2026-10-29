import { describe, expect, it } from "vitest";
import {
  boardColumnFor,
  compareForBoard,
  formDateFor,
  groupForBoard,
  qualifiedLeads,
  visibleOnBoard,
} from "./board-columns";
import type { BoardColumn, FormLeadRow, FormLeadStage } from "./types";

function lead(over: Partial<FormLeadRow> = {}): FormLeadRow {
  return {
    id: "l1",
    source: "meta_instant_form",
    external_id: null,
    sheet_row: null,
    campaign: null,
    form_name: null,
    name: "Lenita",
    phone: "5527981820451",
    email: null,
    raw: {},
    protocolo: "emagrecimento",
    stage: "novo",
    notes: null,
    submitted_at: null,
    created_at: "2026-09-01T12:00:00Z",
    updated_at: "2026-09-01T12:00:00Z",
    board_column: null,
    call_attempts: 0,
    last_call_at: null,
    next_call_at: null,
    call_log: [],
    ...over,
  };
}

describe("boardColumnFor", () => {
  it("puts an unmarked lead in the first column", () => {
    expect(boardColumnFor(lead())).toBe("a_ligar");
  });

  it("reads the caller's own column", () => {
    for (const c of ["nao_atendeu", "retorno", "qualificado", "agendado", "removido"] as BoardColumn[]) {
      expect(boardColumnFor(lead({ board_column: c }))).toBe(c);
    }
  });

  it("never lets the funnel stage decide the column", () => {
    // The whole point of the split: the bot moving `stage` must not move a card.
    for (const s of ["contatado", "respondeu", "agendado", "ganho", "perdido"] as FormLeadStage[]) {
      expect(boardColumnFor(lead({ stage: s }))).toBe("a_ligar");
    }
    expect(boardColumnFor(lead({ stage: "perdido", board_column: "retorno" }))).toBe("retorno");
  });

  it("falls back to the first column for a value it does not know", () => {
    const legacy = lead({ board_column: "coluna_antiga" as unknown as BoardColumn });
    expect(() => boardColumnFor(legacy)).not.toThrow();
    expect(boardColumnFor(legacy)).toBe("a_ligar");
  });
});

describe("compareForBoard", () => {
  it("pins a lead who answered the bot to the top", () => {
    const answered = lead({ id: "a", stage: "respondeu", next_call_at: "2026-12-01T12:00:00Z" });
    const dueSooner = lead({ id: "b", next_call_at: "2026-09-01T12:00:00Z" });
    expect([dueSooner, answered].sort(compareForBoard).map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("orders the rest by who is due soonest", () => {
    const later = lead({ id: "later", next_call_at: "2026-09-05T12:00:00Z" });
    const sooner = lead({ id: "sooner", next_call_at: "2026-09-02T12:00:00Z" });
    expect([later, sooner].sort(compareForBoard).map((r) => r.id)).toEqual(["sooner", "later"]);
  });

  it("holds a Não atendeu card still, whatever its next call date says", () => {
    // Registering a call rewrites next_call_at; the card must not jump down the stack
    // while the caller is looking at it. That column goes by arrival, newest first.
    const older = lead({
      id: "older", board_column: "nao_atendeu",
      created_at: "2026-09-01T09:00:00Z", next_call_at: "2026-09-02T12:00:00Z",
    });
    const newer = lead({
      id: "newer", board_column: "nao_atendeu",
      created_at: "2026-09-03T09:00:00Z", next_call_at: "2026-09-09T12:00:00Z",
    });

    expect([older, newer].sort(compareForBoard).map((r) => r.id)).toEqual(["newer", "older"]);
    // The same pair after a call is registered on the newer one: still in that order,
    // even with her next call pushed past the other's and then spent entirely.
    const called = { ...newer, call_attempts: 3, next_call_at: null };
    expect([older, called].sort(compareForBoard).map((r) => r.id)).toEqual(["newer", "older"]);
  });

  it("still orders Retorno marcado by the date the caller picked", () => {
    // There the date is on the card, and nothing the caller clicks moves it.
    const later = lead({ id: "later", board_column: "retorno", next_call_at: "2026-09-05T12:00:00Z" });
    const sooner = lead({ id: "sooner", board_column: "retorno", next_call_at: "2026-09-02T12:00:00Z" });
    expect([later, sooner].sort(compareForBoard).map((r) => r.id)).toEqual(["sooner", "later"]);
  });

  it("sinks leads with no due date to the bottom", () => {
    // Three attempts spent: still on the board, but not something to do today.
    const spent = lead({ id: "spent", call_attempts: 3, next_call_at: null });
    const due = lead({ id: "due", next_call_at: "2026-09-02T12:00:00Z" });
    expect([spent, due].sort(compareForBoard).map((r) => r.id)).toEqual(["due", "spent"]);
  });
});

describe("visibleOnBoard", () => {
  const today = "2026-09-15";

  it("keeps every lead the caller is still working", () => {
    expect(visibleOnBoard(lead({ board_column: null, updated_at: "2025-01-01T00:00:00Z" }), today)).toBe(true);
    expect(visibleOnBoard(lead({ board_column: "retorno", updated_at: "2025-01-01T00:00:00Z" }), today)).toBe(true);
  });

  it("keeps a recently finished lead and drops an old one", () => {
    const recent = lead({ board_column: "agendado", updated_at: "2026-09-10T00:00:00Z" });
    const old = lead({ board_column: "agendado", updated_at: "2026-08-01T00:00:00Z" });
    expect(visibleOnBoard(recent, today)).toBe(true);
    expect(visibleOnBoard(old, today)).toBe(false);
  });

  it("measures the cut from the last call when there was one", () => {
    const row = lead({
      board_column: "removido",
      last_call_at: "2026-09-14T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    });
    expect(visibleOnBoard(row, today)).toBe(true);
  });
});

describe("groupForBoard", () => {
  it("buckets and sorts in one pass, skipping what is out of range", () => {
    const rows = [
      lead({ id: "novo1" }),
      lead({ id: "quente", stage: "respondeu" }),
      lead({ id: "tentada", board_column: "nao_atendeu", call_log: ["2026-09-14T12:00:00Z"], next_call_at: "2026-09-16T12:00:00Z" }),
      lead({ id: "antiga", board_column: "agendado", updated_at: "2026-01-01T00:00:00Z" }),
    ];
    const grouped = groupForBoard(rows, "2026-09-15");

    expect(grouped.get("a_ligar")?.map((r) => r.id)).toEqual(["quente", "novo1"]);
    expect(grouped.get("nao_atendeu")?.map((r) => r.id)).toEqual(["tentada"]);
    expect(grouped.get("agendado")).toBeUndefined();
  });
});

describe("formDateFor", () => {
  it("is the São Paulo day of the form, not the UTC one", () => {
    // 22h in São Paulo on the 14th is already the 15th in UTC.
    expect(formDateFor(lead({ submitted_at: "2026-09-15T01:00:00Z" }))).toBe("2026-09-14");
    expect(formDateFor(lead({ submitted_at: "2026-09-15T03:00:00Z" }))).toBe("2026-09-15");
  });

  it("falls back to when the row was created", () => {
    expect(formDateFor(lead({ submitted_at: null, created_at: "2026-09-01T12:00:00Z" }))).toBe("2026-09-01");
  });

  it("tolerates a junk timestamp", () => {
    expect(formDateFor(lead({ submitted_at: "ontem", created_at: "também não" }))).toBeNull();
  });
});

describe("qualifiedLeads", () => {
  const rows = [
    lead({ id: "q-velha", board_column: "qualificado", submitted_at: "2026-01-10T15:00:00Z", updated_at: "2026-01-10T15:00:00Z" }),
    lead({ id: "q-noite", board_column: "qualificado", submitted_at: "2026-09-15T01:00:00Z" }),
    lead({ id: "q-hoje", board_column: "qualificado", submitted_at: "2026-09-15T14:00:00Z" }),
    lead({ id: "agendada", board_column: "agendado", submitted_at: "2026-09-15T14:00:00Z" }),
    lead({ id: "funil", stage: "qualificado", submitted_at: "2026-09-15T14:00:00Z" }),
  ];

  it("lists every lead in the Qualificado column, newest form first, with no 14-day cut", () => {
    expect(qualifiedLeads(rows, null).map((r) => r.id)).toEqual(["q-hoje", "q-noite", "q-velha"]);
  });

  it("ignores the funnel stage — only the board column counts", () => {
    expect(qualifiedLeads(rows, null).map((r) => r.id)).not.toContain("funil");
  });

  it("filters by the São Paulo day of the form", () => {
    expect(qualifiedLeads(rows, "2026-09-15").map((r) => r.id)).toEqual(["q-hoje"]);
    expect(qualifiedLeads(rows, "2026-09-14").map((r) => r.id)).toEqual(["q-noite"]);
    expect(qualifiedLeads(rows, "2026-09-16")).toEqual([]);
  });
});

describe("Não atendeu leaves the board after 7 days", () => {
  const today = "2026-10-29";

  it("keeps her for 7 days from the first call of the round, then hides her", () => {
    const fresh = lead({ board_column: "nao_atendeu", call_log: ["2026-10-22T13:00:00Z", "2026-10-27T13:00:00Z"] });
    const stale = lead({ board_column: "nao_atendeu", call_log: ["2026-10-21T13:00:00Z", "2026-10-28T13:00:00Z"] });
    expect(visibleOnBoard(fresh, today)).toBe(true);
    expect(visibleOnBoard(stale, today)).toBe(false);
  });

  it("falls back to the last call, then to the last update, when the log is empty", () => {
    expect(visibleOnBoard(lead({ board_column: "nao_atendeu", call_log: [], last_call_at: "2026-10-20T10:00:00Z" }), today)).toBe(false);
    expect(visibleOnBoard(lead({ board_column: "nao_atendeu", call_log: [], last_call_at: null, updated_at: "2026-10-25T10:00:00Z" }), today)).toBe(true);
  });
});

describe("groupForBoard sort", () => {
  const rows = [
    lead({ id: "a", source: "meta_instant_form", created_at: "2026-10-20T10:00:00Z" }),
    lead({ id: "b", source: "site_quiz", created_at: "2026-10-18T10:00:00Z" }),
    lead({ id: "c", source: "whatsapp_ad", created_at: "2026-10-25T10:00:00Z" }),
    lead({ id: "d", source: "site_quiz", created_at: "2026-10-28T10:00:00Z" }),
  ];
  const ids = (sort: Parameters<typeof groupForBoard>[2]) =>
    (groupForBoard(rows, "2026-10-29", sort).get("a_ligar") ?? []).map((r) => r.id);

  it("orders by arrival either way", () => {
    expect(ids("novas")).toEqual(["d", "c", "a", "b"]);
    expect(ids("antigas")).toEqual(["b", "a", "c", "d"]);
  });

  it("groups by origin, newest first inside each", () => {
    expect(ids("origem")).toEqual(["d", "b", "c", "a"]);
  });
});

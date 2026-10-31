import { describe, expect, it } from "vitest";
import { clock, dayLabel, listTime } from "./format-time";

const NOW = Date.parse("2026-10-30T15:00:00-03:00");

describe("chat times", () => {
  it("uses the clinic's clock", () => {
    expect(clock(Date.parse("2026-10-30T14:32:00-03:00"))).toBe("14:32");
  });

  it("labels days the way WhatsApp does", () => {
    expect(dayLabel(Date.parse("2026-10-30T08:00:00-03:00"), NOW)).toBe("Hoje");
    expect(dayLabel(Date.parse("2026-10-29T23:59:00-03:00"), NOW)).toBe("Ontem");
    expect(dayLabel(Date.parse("2026-10-27T10:00:00-03:00"), NOW)).toBe("terça-feira");
    expect(dayLabel(Date.parse("2026-09-01T10:00:00-03:00"), NOW)).toBe("01/09/2026");
  });

  it("keeps the list corner short", () => {
    expect(listTime(Date.parse("2026-10-30T09:05:00-03:00"), NOW)).toBe("09:05");
    expect(listTime(Date.parse("2026-10-29T09:05:00-03:00"), NOW)).toBe("Ontem");
    expect(listTime(Date.parse("2026-10-20T09:05:00-03:00"), NOW)).toBe("20/10");
  });
});

import { describe, expect, test } from "vitest";
import { botEnabledFrom, quizFirstMessageFrom } from "./value";

describe("botEnabledFrom", () => {
  test("no row yet = on", () => expect(botEnabledFrom(null)).toBe(true));
  test("1 = on", () => expect(botEnabledFrom({ value: 1 })).toBe(true));
  test("0 = off", () => expect(botEnabledFrom({ value: 0 })).toBe(false));
  test("numeric comes back from PostgREST as a string", () => expect(botEnabledFrom({ value: "0" })).toBe(false));
});

describe("quizFirstMessageFrom", () => {
  test("no row yet = off", () => expect(quizFirstMessageFrom(null)).toBe(false));
  test("0 = off", () => expect(quizFirstMessageFrom({ value: "0" })).toBe(false));
  test("the moment it was turned on = on", () => expect(quizFirstMessageFrom({ value: "1796670000000" })).toBe(true));
});

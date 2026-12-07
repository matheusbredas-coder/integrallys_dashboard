import { describe, expect, test } from "vitest";
import { minutesToWait, openedInLastHour } from "./pace";

const NOW = Date.UTC(2026, 11, 8, 18, 0);
const MIN = 60_000;
const msg = (who: string, minAgo: number, fromMe: boolean, alt?: string) => ({
  key: { remoteJid: who.includes("@") ? who : `${who}@s.whatsapp.net`, remoteJidAlt: alt, fromMe },
  messageTimestamp: (NOW - minAgo * MIN) / 1000,
});

describe("openedInLastHour", () => {
  test("writing to silent people counts, once each", () => {
    expect(openedInLastHour([msg("551", 9, true), msg("551", 8, true), msg("552", 5, true)], NOW)).toHaveLength(2);
  });
  test("answering doesn't count", () => {
    expect(openedInLastHour([msg("551", 9, false), msg("551", 8, true)], NOW)).toEqual([]);
  });
  test("a conversation from earlier today doesn't count; one from days ago does", () => {
    expect(openedInLastHour([msg("551", 300, true), msg("551", 5, true)], NOW)).toEqual([]);
    expect(openedInLastHour([msg("551", 3000, true), msg("551", 5, true)], NOW)).toHaveLength(1);
  });
  test("she wrote under her lid, we answered by phone: same person", () => {
    expect(openedInLastHour([msg("9@lid", 9, false, "551@s.whatsapp.net"), msg("551", 5, true)], NOW)).toEqual([]);
  });
  test("groups are ignored", () => {
    expect(openedInLastHour([msg("1@g.us", 5, true)], NOW)).toEqual([]);
  });
});

describe("minutesToWait", () => {
  const ago = (...m: number[]) => m.map((x) => NOW - x * MIN);
  test("a quiet day: go ahead", () => expect(minutesToWait(ago(40, 20, 8), NOW)).toBe(0));
  test("four in ten minutes: the fifth may go, still under the alarm's six", () => expect(minutesToWait(ago(9, 7, 4, 2), NOW)).toBe(0));
  test("five in ten minutes: wait for the oldest to age out", () => expect(minutesToWait(ago(9, 7, 4, 2, 1), NOW)).toBe(1));
  test("eleven in an hour: wait", () => expect(minutesToWait(ago(58, 55, 50, 45, 40, 35, 30, 25, 20, 15, 12), NOW)).toBe(2));
});

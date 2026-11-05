import { describe, expect, it } from "vitest";
import { resample, voiceBars } from "./waveform";

describe("resample", () => {
  it("averages many samples down to the bar count", () => {
    expect(resample([0, 100, 50, 50], 2)).toEqual([50, 50]);
  });
  it("stretches few samples up to the bar count", () => {
    expect(resample([10, 90], 4)).toEqual([10, 10, 90, 90]);
  });
  it("draws nothing from nothing", () => {
    expect(resample([], 5)).toEqual([]);
  });
});

describe("voiceBars", () => {
  it("scales WhatsApp's own shape so the loudest bar is full height", () => {
    expect(voiceBars([0, 25, 50], "x", 3)).toEqual([0, 50, 100]);
  });
  it("makes up the same shape for the same message every time", () => {
    const a = voiceBars(null, "3EB0ABC", 30);
    expect(a).toHaveLength(30);
    expect(voiceBars(null, "3EB0ABC", 30)).toEqual(a);
    expect(voiceBars([0, 0], "3EB0ABC", 30)).toEqual(a);
    expect(a.every((n) => n >= 25 && n < 95)).toBe(true);
  });
});

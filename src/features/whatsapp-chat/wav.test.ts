import { describe, expect, it } from "vitest";
import { MAX_GAIN, TARGET_PEAK, encodeWav, normalizeGain } from "./wav";

describe("normalizeGain", () => {
  it("raises a quiet note so its loudest point reaches the target", () => {
    const out = normalizeGain(new Float32Array([0.1, -0.2, 0.05]));
    expect(Math.max(...out.map(Math.abs))).toBeCloseTo(TARGET_PEAK);
    expect(out[0] / out[2]).toBeCloseTo(2); // same shape, just louder
  });
  it("caps the boost, so near-silence doesn't become hiss", () => {
    const out = normalizeGain(new Float32Array([0.001, -0.002]));
    expect(out[1]).toBeCloseTo(-0.002 * MAX_GAIN);
  });
  it("never turns a loud note down, and leaves silence alone", () => {
    const loud = new Float32Array([0.95, -0.5]);
    expect(normalizeGain(loud)).toBe(loud);
    const silent = new Float32Array(4);
    expect(normalizeGain(silent)).toBe(silent);
  });
});

describe("encodeWav", () => {
  it("writes a mono 16-bit header that states the real length", () => {
    const bytes = encodeWav(new Float32Array(24_000), 24_000);
    const view = new DataView(bytes.buffer);
    const text = (at: number) => String.fromCharCode(...bytes.slice(at, at + 4));
    expect(bytes.length).toBe(44 + 48_000);
    expect([text(0), text(8), text(12), text(36)]).toEqual(["RIFF", "WAVE", "fmt ", "data"]);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(24_000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(view.getUint32(40, true) / 2 / 24_000).toBe(1); // exactly one second
  });
  it("clips anything past full scale instead of wrapping around", () => {
    const view = new DataView(encodeWav(new Float32Array([1.5, -1.5, 0.5]), 8000).buffer);
    expect(view.getInt16(44, true)).toBe(32767);
    expect(view.getInt16(46, true)).toBe(-32768);
    expect(view.getInt16(48, true)).toBe(Math.trunc(0.5 * 0x7fff));
  });
});

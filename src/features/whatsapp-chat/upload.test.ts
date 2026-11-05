import { describe, expect, it } from "vitest";
import { kindForFile, safeFileName } from "./upload";

describe("kindForFile", () => {
  it("sends photos and videos WhatsApp shows inline as such", () => {
    expect(kindForFile("image/jpeg")).toBe("image");
    expect(kindForFile("video/mp4")).toBe("video");
  });

  it("sends audio files as a voice note", () => {
    expect(kindForFile("audio/mpeg")).toBe("voice");
    expect(kindForFile("audio/mp4")).toBe("voice");
    expect(kindForFile("audio/ogg")).toBe("voice");
  });

  it("sends everything else as a file", () => {
    expect(kindForFile("application/pdf")).toBe("document");
    expect(kindForFile("image/gif")).toBe("document");
    expect(kindForFile("")).toBe("document");
  });
});

describe("safeFileName", () => {
  it("strips accents and odd characters", () => {
    expect(safeFileName("Relatório final (1).pdf")).toBe("Relatorio_final_1_.pdf");
    expect(safeFileName("///")).toBe("arquivo");
  });
});

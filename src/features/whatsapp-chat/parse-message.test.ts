import { describe, expect, it } from "vitest";
import { formatSeconds, parseMessage, previewOf } from "./parse-message";

const rec = (message: unknown, extra: Record<string, unknown> = {}) => ({
  key: { id: "ABC", fromMe: false, remoteJid: "86930356183103@lid", remoteJidAlt: "5527999250338@s.whatsapp.net" },
  messageTimestamp: 1793370650,
  message,
  ...extra,
});

describe("parseMessage", () => {
  it("reads plain and extended text", () => {
    expect(parseMessage(rec({ conversation: "oi" }))).toMatchObject({ id: "ABC", kind: "text", text: "oi", fromMe: false, at: 1793370650000 });
    expect(parseMessage(rec({ extendedTextMessage: { text: "link aqui" } }))?.text).toBe("link aqui");
  });

  it("reads each media kind with caption, file name and length", () => {
    expect(parseMessage(rec({ imageMessage: { mimetype: "image/jpeg", caption: "antes" } }))).toMatchObject({ kind: "image", text: "antes", mimetype: "image/jpeg" });
    expect(parseMessage(rec({ audioMessage: { mimetype: "audio/ogg; codecs=opus", seconds: 23, ptt: true } }))).toMatchObject({ kind: "audio", seconds: 23 });
    expect(parseMessage(rec({ videoMessage: { mimetype: "video/mp4", seconds: 38 } }))).toMatchObject({ kind: "video", seconds: 38 });
    expect(parseMessage(rec({ documentMessage: { fileName: "RELATÓRIO.pdf", mimetype: "application/pdf" } }))).toMatchObject({ kind: "document", fileName: "RELATÓRIO.pdf" });
    expect(parseMessage(rec({ stickerMessage: { mimetype: "image/webp" } }))?.kind).toBe("sticker");
  });

  it("decodes a voice note's waveform", () => {
    const m = parseMessage(rec({ audioMessage: { seconds: 7, ptt: true, waveform: btoa(String.fromCharCode(0, 50, 100, 120)) } }));
    expect(m?.waveform).toEqual([0, 50, 100, 100]);
    expect(parseMessage(rec({ audioMessage: { seconds: 7, waveform: { 0: 10, 1: 90 } } }))?.waveform).toEqual([10, 90]);
    expect(parseMessage(rec({ audioMessage: { seconds: 7 } }))?.waveform).toBeNull();
  });

  it("unwraps a document sent with a caption and ephemeral messages", () => {
    const doc = { documentWithCaptionMessage: { message: { documentMessage: { fileName: "a.pdf", caption: "segue" } } } };
    expect(parseMessage(rec(doc))).toMatchObject({ kind: "document", fileName: "a.pdf", text: "segue" });
    expect(parseMessage(rec({ ephemeralMessage: { message: { conversation: "sumiu" } } }))?.text).toBe("sumiu");
  });

  it("drops reactions, revokes and key distribution", () => {
    expect(parseMessage(rec({ reactionMessage: { text: "❤️" } }))).toBeNull();
    expect(parseMessage(rec({ protocolMessage: { type: 0 } }))).toBeNull();
    expect(parseMessage(rec({ senderKeyDistributionMessage: {}, messageContextInfo: {} }))).toBeNull();
    expect(parseMessage(rec(null))).toBeNull();
  });

  it("reads the text of buttons, templates and their replies", () => {
    expect(parseMessage(rec({ templateButtonReplyMessage: { selectedDisplayText: "Quero agendar" } }))?.text).toBe("Quero agendar");
    expect(parseMessage(rec({ interactiveMessage: { body: { text: "Olá! Como podemos ajudar?" } } }))?.text).toBe("Olá! Como podemos ajudar?");
    expect(parseMessage(rec({ templateMessage: { hydratedTemplate: { hydratedContentText: "Oi" } } }))?.text).toBe("Oi");
  });

  it("skips album headers and placeholders", () => {
    expect(parseMessage(rec({ albumMessage: { expectedImageCount: 3 } }))).toBeNull();
    expect(parseMessage(rec({ placeholderMessage: {} }))).toBeNull();
  });

  it("labels what the CRM can't draw", () => {
    expect(parseMessage(rec({ locationMessage: { degreesLatitude: 1 } }))).toMatchObject({ kind: "other", label: "Localização" });
  });

  it("takes the best delivery status for our own messages only", () => {
    const mine = rec({ conversation: "ok" }, { key: { id: "X", fromMe: true }, status: "SERVER_ACK", MessageUpdate: [{ status: "DELIVERY_ACK" }, { status: "READ" }] });
    expect(parseMessage(mine)?.status).toBe("read");
    const theirs = rec({ conversation: "ok" }, { MessageUpdate: [{ status: "READ" }] });
    expect(parseMessage(theirs)?.status).toBeNull();
  });

  it("shows our message as sent while WhatsApp hasn't confirmed delivery yet", () => {
    const noAck = rec({ conversation: "ok" }, { key: { id: "X", fromMe: true }, MessageUpdate: [] });
    expect(parseMessage(noAck)?.status).toBe("sent");
  });
});

describe("previewOf", () => {
  it("describes media in words", () => {
    const m = parseMessage(rec({ audioMessage: { seconds: 83 } }))!;
    expect(previewOf(m)).toBe("Áudio (1:23)");
    expect(previewOf(parseMessage(rec({ imageMessage: {} }))!)).toBe("Foto");
    expect(previewOf(parseMessage(rec({ documentMessage: { fileName: "x.pdf" } }))!)).toBe("Arquivo: x.pdf");
  });

  it("formats seconds", () => {
    expect(formatSeconds(5)).toBe("0:05");
    expect(formatSeconds(600)).toBe("10:00");
  });
});

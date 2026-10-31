import { describe, expect, it } from "vitest";
import { buildChatIndex } from "./chat-index";

const chat = (remoteJid: string, lastKey: Record<string, unknown>, ts: number, extra: Record<string, unknown> = {}) => ({
  remoteJid,
  pushName: "Priscila Costa",
  updatedAt: new Date(ts * 1000).toISOString(),
  unreadCount: 0,
  lastMessage: { key: { id: `m${ts}`, remoteJid, ...lastKey }, messageTimestamp: ts, message: { conversation: `msg ${ts}` } },
  ...extra,
});

describe("buildChatIndex", () => {
  it("joins the lid chat and the phone chat of one person", () => {
    const index = buildChatIndex([
      chat("86930356183103@lid", { fromMe: false, remoteJidAlt: "5527999250338@s.whatsapp.net" }, 200, { unreadCount: 2 }),
      chat("5527999250338@s.whatsapp.net", { fromMe: true }, 100, { pushName: null, unreadCount: 1 }),
    ]);
    expect(index.size).toBe(1);
    const e = index.get("2799250338")!;
    expect(e.jids.sort()).toEqual(["5527999250338@s.whatsapp.net", "86930356183103@lid"]);
    expect(e.phone).toBe("5527999250338");
    expect(e.lastAt).toBe(200_000);
    expect(e.last?.text).toBe("msg 200");
    expect(e.unread).toBe(3);
    expect(e.pushName).toBe("Priscila Costa");
  });

  it("matches the 9th-digit-less spelling to the same person", () => {
    const index = buildChatIndex([
      chat("552799250338@s.whatsapp.net", { fromMe: true }, 100),
      chat("86930356183103@lid", { fromMe: false, remoteJidAlt: "5527999250338@s.whatsapp.net" }, 200),
    ]);
    expect(index.size).toBe(1);
  });

  it("skips groups, broadcast and lid chats that never reveal a number", () => {
    const index = buildChatIndex([
      chat("120363043261063044@g.us", { fromMe: false }, 1),
      chat("status@broadcast", { fromMe: false }, 1),
      chat("269973104644305@lid", { fromMe: false }, 1),
    ]);
    expect(index.size).toBe(0);
  });

  it("survives junk", () => {
    expect(buildChatIndex(null).size).toBe(0);
    expect(buildChatIndex([null, 3, {}]).size).toBe(0);
  });

  it("keeps whichever of her chats has a profile photo", () => {
    const index = buildChatIndex([
      chat("86930356183103@lid", { fromMe: false, remoteJidAlt: "5527999250338@s.whatsapp.net" }, 200),
      chat("5527999250338@s.whatsapp.net", { fromMe: true }, 100, { profilePicUrl: "https://pps.whatsapp.net/p.jpg" }),
    ]);
    expect(index.get("2799250338")?.avatar).toBe("https://pps.whatsapp.net/p.jpg");
  });
});

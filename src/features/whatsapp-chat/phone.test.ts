import { describe, expect, it } from "vitest";
import { isLidJid, jidPhone, phoneJidVariants, phoneKey, sendableNumber } from "./phone";

describe("phoneKey", () => {
  it("is the same for every way the clinic writes one number", () => {
    const k = "2799250338";
    expect(phoneKey("5527999250338")).toBe(k);
    expect(phoneKey("(27) 99925-0338")).toBe(k);
    expect(phoneKey("(55 27) 99925-0338")).toBe(k);
    expect(phoneKey("552799250338")).toBe(k); // WhatsApp without the 9th digit
    expect(phoneKey("27 9925-0338")).toBe(k);
  });

  it("refuses things that are not a Brazilian phone", () => {
    expect(phoneKey(null)).toBeNull();
    expect(phoneKey("")).toBeNull();
    expect(phoneKey("12345")).toBeNull();
    expect(phoneKey("595992358280")).toBeNull(); // Paraguay
  });
});

describe("jids", () => {
  it("reads the number out of a phone JID, device suffix included", () => {
    expect(jidPhone("5527999250338@s.whatsapp.net")).toBe("5527999250338");
    expect(jidPhone("5527999250338:12@s.whatsapp.net")).toBe("5527999250338");
    expect(jidPhone("86930356183103@lid")).toBeNull();
    expect(jidPhone("120363043261063044@g.us")).toBeNull();
  });

  it("tells lid JIDs apart", () => {
    expect(isLidJid("86930356183103@lid")).toBe(true);
    expect(isLidJid("5527999250338@s.whatsapp.net")).toBe(false);
  });

  it("spells a mobile both with and without the 9th digit", () => {
    expect(phoneJidVariants("(27) 99925-0338")).toEqual([
      "5527999250338@s.whatsapp.net",
      "552799250338@s.whatsapp.net",
    ]);
  });
});

describe("sendableNumber", () => {
  it("adds the country code and keeps digits only", () => {
    expect(sendableNumber("(27) 99925-0338")).toBe("5527999250338");
    expect(sendableNumber("5527999250338")).toBe("5527999250338");
    expect(sendableNumber("123")).toBeNull();
  });
});

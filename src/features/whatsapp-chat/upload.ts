/** Shared by the composer (browser) and the send action (server). */

export const UPLOAD_BUCKET = "whatsapp-uploads";

/** Supabase free-plan ceiling, also set on the bucket (migration 031). */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

/** "voice" arrives as a voice note (recorded in the CRM, or an audio file); the rest keep their file. */
export type OutgoingKind = "image" | "video" | "document" | "voice";

export function kindForFile(mimetype: string): OutgoingKind {
  if (/^image\/(jpeg|png|webp)$/.test(mimetype)) return "image";
  if (/^video\/(mp4|3gpp|quicktime)$/.test(mimetype)) return "video";
  // mp3, m4a, ogg, wav…: Evolution re-encodes it, so she gets a voice note she can play right there.
  if (mimetype.startsWith("audio/")) return "voice";
  return "document"; // gifs, heic, PDFs… WhatsApp delivers them as files
}

/** Storage keys: no slashes, no accents, nothing a URL would choke on. */
export function safeFileName(name: string): string {
  const cleaned = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w.-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(-80);
  return cleaned || "arquivo";
}

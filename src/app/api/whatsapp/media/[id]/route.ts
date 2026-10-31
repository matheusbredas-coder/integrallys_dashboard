import { getMedia } from "@/features/whatsapp-chat/data";
import { isSignedIn } from "@/features/whatsapp-chat/route-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * The photo, voice note, video or file of one message, fetched from WhatsApp via
 * Evolution on demand (nothing is copied to our storage). ?audio=1 asks Evolution
 * for an mp4 instead of WhatsApp's ogg/opus, which Safari can't play.
 * ?download=1 makes the browser save it under its original name.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isSignedIn())) return new Response("Não autorizado", { status: 401 });
  const { id } = await ctx.params;
  if (!/^[A-Za-z0-9]{8,64}$/.test(id)) return new Response("Mensagem inválida", { status: 400 });
  const url = new URL(req.url);
  try {
    const media = await getMedia(id, url.searchParams.get("audio") === "1");
    const headers: Record<string, string> = {
      "Content-Type": media.mimetype,
      "Content-Length": String(media.bytes.length),
      // A message's media never changes; private because it's a patient's.
      "Cache-Control": "private, max-age=86400, immutable",
    };
    if (url.searchParams.get("download") === "1") {
      const name = (url.searchParams.get("name") || media.fileName || id).replace(/["\r\n]/g, "");
      headers["Content-Disposition"] = `attachment; filename*=UTF-8''${encodeURIComponent(name)}`;
    }
    return new Response(new Uint8Array(media.bytes), { headers });
  } catch (e) {
    console.error("[whatsapp-chat] media", id, e);
    return new Response("Arquivo indisponível", { status: 502 });
  }
}

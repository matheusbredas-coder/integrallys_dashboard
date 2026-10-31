import { getThread, resolveChat } from "@/features/whatsapp-chat/data";
import { isSignedIn } from "@/features/whatsapp-chat/route-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** One conversation: ?phone=<digits>&page=<1 = newest>. The page polls /poll; this loads older pages. */
export async function GET(req: Request) {
  if (!(await isSignedIn())) return new Response("Não autorizado", { status: 401 });
  const url = new URL(req.url);
  const phone = url.searchParams.get("phone") ?? "";
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
  try {
    // Only people the list shows — the route is not a window onto every chat on the phone.
    if (!(await resolveChat(phone))) return Response.json({ error: "Conversa não encontrada." }, { status: 404 });
    return Response.json(await getThread(phone, page));
  } catch (e) {
    console.error("[whatsapp-chat] thread", e);
    return Response.json({ error: "Não foi possível carregar a conversa." }, { status: 502 });
  }
}

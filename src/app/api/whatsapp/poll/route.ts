import { createHash } from "node:crypto";
import { getChatList, getThread, resolveChat } from "@/features/whatsapp-chat/data";
import { isSignedIn } from "@/features/whatsapp-chat/route-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const version = (value: unknown) => createHash("sha1").update(JSON.stringify(value)).digest("base64url").slice(0, 16);

/**
 * The one request /conversas polls every few seconds: the chat list and, with
 * ?phone=, the newest page of the open conversation. ?list= and ?thread= carry the
 * versions the page already has; whatever hasn't changed comes back as its version
 * alone, so a quiet poll is a few bytes instead of the whole list.
 */
export async function GET(req: Request) {
  if (!(await isSignedIn())) return new Response("Não autorizado", { status: 401 });
  const url = new URL(req.url);
  const phone = url.searchParams.get("phone");
  const knownList = url.searchParams.get("list");
  const knownThread = url.searchParams.get("thread");

  try {
    const chats = await getChatList();
    const listVersion = version(chats);
    const list = listVersion === knownList ? { version: listVersion } : { version: listVersion, chats };

    let thread: { version: string; page?: unknown } | { error: string } | undefined;
    if (phone) {
      // Only people the list shows — the route is not a window onto every chat on the phone.
      if (!(await resolveChat(phone))) {
        thread = { error: "Conversa não encontrada." };
      } else {
        const page = await getThread(phone, 1);
        const threadVersion = version(page);
        thread = threadVersion === knownThread ? { version: threadVersion } : { version: threadVersion, page };
      }
    }
    return Response.json({ list, thread });
  } catch (e) {
    console.error("[whatsapp-chat] poll", e);
    return Response.json({ error: "Não foi possível carregar as conversas." }, { status: 502 });
  }
}

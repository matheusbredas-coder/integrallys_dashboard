"use server";

import { evolutionCall } from "@/lib/evolution";
import { createSupabaseServerClient, createSupabaseServiceClient } from "@/lib/supabase/server";
import { forgetChatIndex, paceWait, resolveChat } from "./data";
import { UPLOAD_BUCKET, safeFileName, type OutgoingKind } from "./upload";

type Result<T = object> = ({ ok: true } & T) | { error: string };

async function signedInUser() {
  const auth = await createSupabaseServerClient();
  const { data: { user } } = await auth.auth.getUser();
  return user;
}

const SESSION_EXPIRED = { error: "Sessão expirada. Entre novamente." };
const tooFast = (min: number) => ({
  error: `Muitas conversas novas em pouco tempo, e foi assim que o WhatsApp bloqueou a clínica. Espere ${min} min para escrever a quem não está conversando. Responder continua liberado.`,
});
const NOT_IN_LIST = { error: "Esse contato não está na lista de conversas." };

export async function sendText(phone: string, text: string): Promise<Result> {
  const user = await signedInUser();
  if (!user) return SESSION_EXPIRED;
  const body = text.trim();
  if (!body) return { error: "Mensagem vazia." };
  const chat = await resolveChat(phone);
  if (!chat) return NOT_IN_LIST;
  const wait = await paceWait(phone, chat.lastAt);
  if (wait > 0) return tooFast(wait);

  try {
    await evolutionCall("/message/sendText/{instance}", { body: { number: chat.waPhone, text: body } });
  } catch (e) {
    console.error("[whatsapp-chat] sendText", e);
    return { error: "O WhatsApp não aceitou a mensagem. Confira se a clínica está conectada em Configurações." };
  }
  forgetChatIndex();
  return { ok: true };
}

/** Step 1 of sending a file: a one-shot URL the browser uploads the bytes to. */
export async function createUploadUrl(phone: string, fileName: string): Promise<Result<{ path: string; token: string }>> {
  const user = await signedInUser();
  if (!user) return SESSION_EXPIRED;
  const chat = await resolveChat(phone);
  if (!chat) return NOT_IN_LIST;
  const wait = await paceWait(phone, chat.lastAt);
  if (wait > 0) return tooFast(wait);
  const path = `${chat.waPhone}/${Date.now()}-${safeFileName(fileName)}`;
  const { data, error } = await createSupabaseServiceClient().storage.from(UPLOAD_BUCKET).createSignedUploadUrl(path);
  if (error || !data) {
    console.error("[whatsapp-chat] upload url", error);
    return { error: "Não foi possível preparar o envio do arquivo." };
  }
  return { ok: true, path: data.path, token: data.token };
}

/** Step 2: hand Evolution a signed link to the uploaded file. */
export async function sendFile(
  phone: string,
  file: { path: string; kind: OutgoingKind; mimetype: string; fileName: string; caption?: string },
): Promise<Result> {
  const user = await signedInUser();
  if (!user) return SESSION_EXPIRED;
  const chat = await resolveChat(phone);
  if (!chat) return NOT_IN_LIST;
  const wait = await paceWait(phone, chat.lastAt);
  if (wait > 0) return tooFast(wait);
  if (!file.path.startsWith(`${chat.waPhone}/`) || file.path.includes("..")) return { error: "Arquivo inválido." };

  const { data, error } = await createSupabaseServiceClient().storage.from(UPLOAD_BUCKET).createSignedUrl(file.path, 3600);
  if (error || !data) {
    console.error("[whatsapp-chat] signed url", error);
    return { error: "O arquivo não chegou ao servidor. Tente de novo." };
  }

  try {
    if (file.kind === "voice") {
      // Evolution re-encodes it to ogg/opus, so it arrives as a recorded voice note.
      await evolutionCall("/message/sendWhatsAppAudio/{instance}", {
        body: { number: chat.waPhone, audio: data.signedUrl },
        timeoutMs: 60_000,
      });
    } else {
      await evolutionCall("/message/sendMedia/{instance}", {
        body: {
          number: chat.waPhone,
          mediatype: file.kind,
          mimetype: file.mimetype || "application/octet-stream",
          media: data.signedUrl,
          fileName: file.fileName,
          caption: file.caption?.trim() || undefined,
        },
        timeoutMs: 60_000,
      });
    }
  } catch (e) {
    console.error("[whatsapp-chat] sendFile", e);
    return { error: "O WhatsApp não aceitou o arquivo. Confira o tamanho e se a clínica está conectada." };
  }
  forgetChatIndex();
  return { ok: true };
}

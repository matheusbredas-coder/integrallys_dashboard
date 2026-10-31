import { ConversasApp } from "@/features/whatsapp-chat/conversas-app";

// Sending a file waits on Evolution fetching it from Storage.
export const maxDuration = 60;

export default async function ConversasPage({
  searchParams,
}: {
  searchParams: Promise<{ phone?: string }>;
}) {
  // ?phone= opens that chat straight away (the "Abrir no CRM" button on a lead's card).
  const { phone } = await searchParams;
  return (
    <div style={{ width: "100%", maxWidth: 1600, marginInline: "auto" }}>
      <ConversasApp initialPhone={phone ?? null} />
    </div>
  );
}

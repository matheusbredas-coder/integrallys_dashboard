import "server-only";
import { unstable_cache } from "next/cache";
import { fetchAllProcedimentos, type GestekProcedimento } from "@/features/sync/gestek-client";

// Durações erradas no cadastro do Gestek (a API pública não permite editar
// procedimentos). O CRM mostra o valor certo até corrigirem lá.
const DURATION_OVERRIDES: Record<string, number> = {
  "MONJAURO 3,0 MG": 15,
  "MONJAURO 4,0 MG": 15,
  "MONJAURO 60 MG AMPOLA": 15,
};

export type Procedimento = GestekProcedimento & { duracaoGestek: number };

const cached = unstable_cache(() => fetchAllProcedimentos(), ["gestek-procedimentos"], { revalidate: 600 });

export async function getProcedimentos(): Promise<Procedimento[]> {
  const list = await cached();
  return list
    .map((p) => ({ ...p, duracaoGestek: p.duracaoMinutos, duracaoMinutos: DURATION_OVERRIDES[p.nome.trim()] ?? p.duracaoMinutos }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

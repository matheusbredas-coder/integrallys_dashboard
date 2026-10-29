import { getProcedimentos } from "@/features/procedimentos/data";
import { ProcedimentosTable } from "@/features/procedimentos/procedimentos-table";

export const dynamic = "force-dynamic";

export default async function ProcedimentosPage() {
  const rows = await getProcedimentos();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18, width: "100%", maxWidth: 1200, marginInline: "auto" }}>
      <h1 style={{ fontSize: 30, fontWeight: 700, letterSpacing: "-.6px" }}>Procedimentos</h1>
      <ProcedimentosTable rows={rows} />
    </div>
  );
}

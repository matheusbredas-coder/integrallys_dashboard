"use client";

import { useMemo, useState } from "react";
import { formatBRL } from "@/lib/format";
import type { Procedimento } from "./data";

function formatDuration(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h${m ? `${m}min` : ""}` : `${m}min`;
}

// Busca sem acento e sem maiúsculas: "avaliacao" acha "Avaliação".
const norm = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const th = { textAlign: "left" as const, padding: "12px 14px", color: "var(--muted)", fontWeight: 600 };
const td = { padding: "11px 14px", borderTop: "1px solid var(--line)" };

export function ProcedimentosTable({ rows }: { rows: Procedimento[] }) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const n = norm(q.trim());
    return n ? rows.filter((p) => norm(p.nome).includes(n)) : rows;
  }, [q, rows]);

  return (
    <div className="card" style={{ padding: 0, overflow: "hidden" }}>
      <div style={{ padding: 16, borderBottom: "1px solid var(--line)", display: "flex", gap: 12, alignItems: "center" }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar procedimentos…"
          style={{ flex: 1, maxWidth: 320, padding: "10px 14px", borderRadius: 12, background: "var(--panel-hi)", border: "1px solid var(--line)", color: "var(--txt)", fontSize: 13 }} />
        <span className="muted" style={{ fontSize: 12 }}>{filtered.length} procedimentos</span>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr>
              <th style={th}>Nome</th>
              <th style={th}>Duração</th>
              <th style={{ ...th, textAlign: "right" }}>Valor</th>
              <th style={{ ...th, textAlign: "right" }}>Custo estimado</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id}>
                <td style={td}>{p.nome}</td>
                <td style={td}>{formatDuration(p.duracaoMinutos)}</td>
                <td style={{ ...td, textAlign: "right" }}>{formatBRL(p.valor)}</td>
                <td style={{ ...td, textAlign: "right" }}>{formatBRL(p.custo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

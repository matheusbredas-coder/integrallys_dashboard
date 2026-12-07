"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { releaseBot } from "./actions";

const RED = "#d9534f";

/** Shown only while the bot is locked because WhatsApp cut the number. */
export function LockCard({ since }: { since: number }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const when = new Date(since).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  function release() {
    if (!window.confirm("Liberar o bot? Só faça isso se o WhatsApp está normal no celular, sem nenhum aviso de restrição. Os lembretes de consulta voltam a sair.")) return;
    setError(null);
    startTransition(async () => {
      const res = await releaseBot();
      if ("error" in res) { setError(res.error); return; }
      router.refresh();
    });
  }

  return (
    <div
      className="card"
      style={{ padding: "14px 18px", display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", borderLeft: `4px solid ${RED}` }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0, flex: "1 1 260px" }}>
        <strong style={{ fontSize: 15.5 }}>🔒 Bot travado</strong>
        <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
          O WhatsApp cortou o número em {when}. Nada automático sai, nem lembrete de consulta, até alguém liberar.
        </span>
        {error && <span role="alert" style={{ fontSize: 12.5, color: RED }}>{error}</span>}
      </div>
      <button
        type="button"
        onClick={release}
        disabled={pending}
        style={{ border: "none", borderRadius: 10, padding: "10px 16px", background: RED, color: "#fff", fontWeight: 700, cursor: pending ? "wait" : "pointer", opacity: pending ? 0.7 : 1 }}
      >
        {pending ? "Liberando…" : "Liberar o bot"}
      </button>
    </div>
  );
}

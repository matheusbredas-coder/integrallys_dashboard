"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

const ON = "#6bbf73";
const OFF = "#e2875a";

type Side = { title: string; detail: string };

/** One on/off switch with its explanation. `confirmOn` / `confirmOff` ask before that flip. */
export function SwitchCard({
  enabled, save, on: onText, off: offText, confirmOn, confirmOff,
}: {
  enabled: boolean;
  save: (next: boolean) => Promise<{ ok: true } | { error: string }>;
  on: Side;
  off: Side;
  confirmOn?: string;
  confirmOff?: string;
}) {
  const router = useRouter();
  const [on, setOn] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function flip() {
    const next = !on;
    const ask = next ? confirmOn : confirmOff;
    if (ask && !window.confirm(ask)) return;
    setError(null);
    setOn(next);
    startTransition(async () => {
      const res = await save(next);
      if ("error" in res) { setOn(!next); setError(res.error); return; }
      router.refresh();
    });
  }

  const color = on ? ON : OFF;
  const text = on ? onText : offText;
  return (
    <div
      className="card"
      style={{ padding: "14px 18px", display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", borderLeft: `4px solid ${color}` }}
    >
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={`${text.title}. Clique para ${on ? "desligar" : "ligar"}.`}
        onClick={flip}
        disabled={pending}
        style={{
          width: 54, height: 30, borderRadius: 99, border: "none", padding: 3, flexShrink: 0,
          background: color, cursor: pending ? "wait" : "pointer", opacity: pending ? 0.7 : 1,
          display: "flex", justifyContent: on ? "flex-end" : "flex-start", transition: "background .15s",
        }}
      >
        <span style={{ width: 24, height: 24, borderRadius: 99, background: "#fff", display: "block" }} />
      </button>
      <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0, flex: 1 }}>
        <strong style={{ fontSize: 15.5 }}>{text.title}</strong>
        <span style={{ fontSize: 12.5, color: "var(--muted)" }}>{text.detail}</span>
        {error && <span role="alert" style={{ fontSize: 12.5, color: OFF }}>{error}</span>}
      </div>
    </div>
  );
}

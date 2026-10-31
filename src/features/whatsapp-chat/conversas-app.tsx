"use client";

import { useEffect, useRef, useState } from "react";
import { formatPhoneBr } from "@/lib/format";
import { stageLabel } from "@/features/form-leads/types";
import { Avatar } from "./avatar";
import { listTime } from "./format-time";
import { SearchIcon, Ticks } from "./icons";
import { phoneKey } from "./phone";
import { ThreadView } from "./thread-view";
import type { ChatSummary, ThreadPage } from "./types";
import { usePolling } from "./use-polling";

/** One request for the list and the open chat; a quiet poll is a few bytes (see /api/whatsapp/poll). */
const POLL_MS = 3_000;

type PollBody = {
  list: { version: string; chats?: ChatSummary[] };
  thread?: { version: string; page?: ThreadPage } | { error: string };
};

type Filter = "all" | "unread" | "waiting";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** /conversas: the list on the left, the open chat on the right (one at a time on a phone). */
export function ConversasApp({ initialPhone }: { initialPhone: string | null }) {
  const [chats, setChats] = useState<ChatSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openPhone, setOpenPhone] = useState<string | null>(initialPhone);
  const openKey = phoneKey(openPhone);
  /** Newest page of the open chat, tagged with whose it is. */
  const [latest, setLatest] = useState<{ phone: string; page: ThreadPage } | null>(null);
  const [threadError, setThreadError] = useState<string | null>(null);
  // What the page already holds, so the server can answer "unchanged".
  const versions = useRef<{ list?: string; thread?: string; threadPhone?: string }>({});
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const poll = async () => {
    const phone = openPhone;
    const v = versions.current;
    const q = new URLSearchParams();
    if (v.list) q.set("list", v.list);
    if (phone) {
      q.set("phone", phone);
      if (v.thread && v.threadPhone === phone) q.set("thread", v.thread);
    }
    const res = await fetch(`/api/whatsapp/poll?${q}`, { cache: "no-store" });
    const body = (await res.json().catch(() => null)) as (PollBody & { error?: string }) | null;
    if (!res.ok || !body) { setError(body?.error ?? "Não foi possível carregar as conversas."); return; }
    setError(null);
    v.list = body.list.version;
    if (body.list.chats) setChats(body.list.chats);
    if (phone && body.thread) {
      if ("error" in body.thread) { setThreadError(body.thread.error); return; }
      setThreadError(null);
      v.thread = body.thread.version;
      v.threadPhone = phone;
      if (body.thread.page) setLatest({ phone, page: body.thread.page });
    }
  };
  // Restarts (and polls at once) when another chat opens.
  usePolling(poll, POLL_MS, [openPhone]);

  // On a phone the chat is a fixed full-screen pane (globals.css). iOS doesn't
  // shrink the page for the keyboard, so follow the area actually visible —
  // otherwise the keyboard covers the text box.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement.style;
    const sync = () => {
      root.setProperty("--chat-vh", `${vv.height}px`);
      root.setProperty("--chat-vv-top", `${vv.offsetTop}px`);
    };
    sync();
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);
    return () => {
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
      root.removeProperty("--chat-vh");
      root.removeProperty("--chat-vv-top");
    };
  }, []);

  // The phone's back gesture closes the chat (back to the list) instead of leaving the page.
  useEffect(() => {
    const onPop = () => setOpenPhone(new URLSearchParams(window.location.search).get("phone"));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const open = chats?.find((c) => phoneKey(c.phone) === openKey) ?? null;
  const q = norm(query.trim());
  const qDigits = query.replace(/\D/g, "");
  const passes: Record<Filter, (c: ChatSummary) => boolean> = {
    all: () => true,
    unread: (c) => c.unread > 0,
    waiting: (c) => c.awaitingReply,
  };
  const shown = (chats ?? [])
    .filter(passes[filter])
    .filter((c) => !q || norm(c.name).includes(q) || (qDigits.length >= 3 && c.phone.includes(qDigits)));
  const unreadChats = (chats ?? []).filter(passes.unread).length;
  const filters: Array<[Filter, string]> = [
    ["all", "Tudo"],
    ["unread", unreadChats ? `Não lidas ${unreadChats}` : "Não lidas"],
    ["waiting", "Aguardando resposta"],
  ];

  const select = (phone: string) => {
    // Keep the address shareable / reload-safe without a navigation. Opening a chat
    // from the list adds a history step, so "back" returns to the list.
    if (openPhone) window.history.replaceState({ conversas: true }, "", `/conversas?phone=${phone}`);
    else window.history.pushState({ conversas: true }, "", `/conversas?phone=${phone}`);
    setOpenPhone(phone);
  };

  return (
    <div className={`chat-shell${open ? " has-open" : ""}`}>
      <aside className="chat-list" aria-label="Conversas">
        <div className="chat-list-head">Conversas</div>
        <div className="chat-search">
          <SearchIcon />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Pesquisar por nome ou número" aria-label="Buscar conversa" />
        </div>
        <div className="chat-filters" role="group" aria-label="Filtrar conversas">
          {filters.map(([f, label]) => (
            <button key={f} type="button" className={`chat-filter${filter === f ? " on" : ""}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {label}
            </button>
          ))}
        </div>
        <div className="chat-list-items">
          {error && <div className="composer-error" role="alert" style={{ margin: 12 }}>{error}</div>}
          {!chats && !error && <div className="chat-empty">Carregando…</div>}
          {chats && shown.length === 0 && (
            <div className="chat-empty">{query ? "Ninguém com esse nome ou número." : filter === "all" ? "Nenhuma conversa ainda." : "Nenhuma conversa aqui."}</div>
          )}
          {shown.map((c) => {
            const active = open?.phone === c.phone;
            const name = c.name === c.phone ? formatPhoneBr(c.phone) : c.name;
            return (
              <button key={c.phone} type="button" className={`chat-item${active ? " active" : ""}`} onClick={() => select(c.phone)}>
                <Avatar src={c.avatar} name={c.name === c.phone ? "" : c.name} />
                <div className="chat-item-main">
                  <div className="chat-item-line">
                    <span className="chat-item-name">{name}</span>
                    {c.lastAt && <span className={`chat-item-time${c.unread ? " unread" : ""}`}>{listTime(c.lastAt)}</span>}
                  </div>
                  <div className="chat-item-line">
                    <span className="chat-item-preview">
                      {c.lastStatus && <Ticks status={c.lastStatus} />}
                      <span>{c.preview ?? "Sem mensagens"}</span>
                    </span>
                    {c.unread > 0 ? (
                      <span className="unread-badge" aria-label={`${c.unread} não lidas`}>{c.unread}</span>
                    ) : c.awaitingReply ? (
                      <span className="awaiting-dot" title="A última mensagem é dela" aria-label="Aguardando resposta" />
                    ) : null}
                  </div>
                  {(c.formLead || c.firstContact) && (
                    <div className="chat-tags">
                      {c.formLead && <span className={`chat-tag stage${c.formLead.stage === "novo" ? " is-new" : ""}`}>{stageLabel(c.formLead.stage)}</span>}
                      {c.firstContact && <span className="chat-tag new">Primeiro contato</span>}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {open ? (
        <ThreadView
          key={open.phone}
          chat={open}
          latest={latest && phoneKey(latest.phone) === openKey ? latest.page : null}
          error={threadError}
          refreshNow={poll}
          onBack={() => {
            // Undo our own history step when there is one; a chat opened by link has none.
            if ((window.history.state as { conversas?: boolean } | null)?.conversas) { window.history.back(); return; }
            setOpenPhone(null);
            window.history.replaceState(null, "", "/conversas");
          }}
        />
      ) : (
        <section className="chat-thread chat-placeholder">
          <div className="chat-empty">
            {openKey && chats ? "Essa pessoa não está na lista de conversas." : "Escolha uma conversa à esquerda."}
          </div>
        </section>
      )}
    </div>
  );
}

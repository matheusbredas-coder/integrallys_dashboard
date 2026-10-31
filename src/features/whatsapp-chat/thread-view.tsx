"use client";

import Link from "next/link";
import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { formatPhoneBr } from "@/lib/format";
import { stageLabel } from "@/features/form-leads/types";
import { Avatar } from "./avatar";
import { Composer, type ComposerHandle } from "./composer";
import { dayLabel, sameDay } from "./format-time";
import { BackIcon, QuickIcon } from "./icons";
import { MessageBubble } from "./message-bubble";
import { QuickRepliesPanel } from "./quick-replies-panel";
import type { ChatMessage, ChatSummary, ThreadPage } from "./types";


/** Whether the "Mensagens prontas" column is open, remembered per browser. Open by default on a wide screen. */
const QUICK_KEY = "conversas.quickReplies";
const COLUMN_FITS = "(min-width: 1200px)";

function initialQuickOpen(): boolean {
  // On a phone the column covers the chat: never open it uninvited.
  if (!window.matchMedia(COLUMN_FITS).matches) return false;
  try {
    const saved = localStorage.getItem(QUICK_KEY);
    if (saved) return saved === "1";
  } catch { /* storage blocked: fall through */ }
  return window.matchMedia(COLUMN_FITS).matches;
}

async function fetchPage(phone: string, page: number): Promise<ThreadPage> {
  const res = await fetch(`/api/whatsapp/thread?phone=${encodeURIComponent(phone)}&page=${page}`, { cache: "no-store" });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Não foi possível carregar a conversa.");
  return res.json();
}

const merge = (into: Map<string, ChatMessage>, list: ChatMessage[]) => {
  const next = new Map(into);
  for (const m of list) next.set(m.id, m); // a later copy carries the newer ticks
  return next;
};

/**
 * Mounted with key={phone}: a different chat starts from scratch. The page's one
 * poll (conversas-app.tsx) hands in `latest`, the newest page; this keeps every
 * message it has seen, plus older pages it loads itself.
 */
export function ThreadView({ chat, latest, error: pollError, refreshNow, onBack }: {
  chat: ChatSummary;
  latest: ThreadPage | null;
  error: string | null;
  refreshNow: () => Promise<void>;
  onBack: () => void;
}) {
  const [byId, setById] = useState<Map<string, ChatMessage>>(new Map());
  const [seen, setSeen] = useState<ThreadPage | null>(null);
  const [pending, setPending] = useState<ChatMessage[]>([]);
  const [pages, setPages] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const keepOffset = useRef<number | null>(null);
  const composer = useRef<ComposerHandle>(null);
  const [quickOpen, setQuickOpenState] = useState(initialQuickOpen);
  const setQuickOpen = (open: boolean) => {
    setQuickOpenState(open);
    try { localStorage.setItem(QUICK_KEY, open ? "1" : "0"); } catch { /* not remembered, still works */ }
  };

  // A new page from the poll: fold it in during render (React's "adjust state when
  // a prop changes"), so a message that later scrolls off page 1 stays on screen.
  if (latest && latest !== seen) {
    setSeen(latest);
    setById((cur) => merge(cur, latest.messages));
    if (pages === 1) setHasMore(latest.hasMore);
  }
  const loaded = seen !== null;
  const error = pollError ?? olderError;

  async function loadOlder() {
    setLoadingOlder(true);
    try {
      const page = await fetchPage(chat.phone, pages + 1);
      keepOffset.current = scroller.current ? scroller.current.scrollHeight - scroller.current.scrollTop : null;
      setById((cur) => merge(cur, page.messages));
      setPages((p) => p + 1);
      setHasMore(page.hasMore);
      setOlderError(null);
    } catch (e) {
      setOlderError((e as Error).message);
    } finally {
      setLoadingOlder(false);
    }
  }

  const messages = [...byId.values()].sort((a, b) => a.at - b.at);
  const all = [...messages, ...pending];

  // Follow new messages only when already at the bottom; keep the place when older ones load.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (keepOffset.current != null) {
      el.scrollTop = el.scrollHeight - keepOffset.current;
      keepOffset.current = null;
    } else if (stickToBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [all.length, loaded]);

  return (
    <div className="chat-pane">
      <section className="chat-thread" aria-label={`Conversa com ${chat.name}`}>
        <header className="chat-thread-head">
          <button type="button" className="icon-btn chat-back" onClick={onBack} aria-label="Voltar para a lista"><BackIcon /></button>
          <Avatar src={chat.avatar} name={chat.name === chat.phone ? "" : chat.name} size={40} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="chat-thread-name">{chat.name === chat.phone ? formatPhoneBr(chat.phone) : chat.name}</div>
            <div className="chat-thread-sub">
              <span>{formatPhoneBr(chat.phone)}</span>
              {chat.formLead && (
                <Link href="/marketing" className="chip" title="Ver no quadro do Marketing">{stageLabel(chat.formLead.stage)}</Link>
              )}
              {chat.firstContact && <span className="chip">Primeiro contato</span>}
            </div>
          </div>
          <button
            type="button"
            className={`icon-btn${quickOpen ? " on" : ""}`}
            onClick={() => setQuickOpen(!quickOpen)}
            aria-pressed={quickOpen}
            aria-label="Mensagens prontas"
            title="Mensagens prontas"
          >
            <QuickIcon />
          </button>
        </header>

        <div
          ref={scroller}
          className="chat-messages"
          onScroll={(e) => {
            const el = e.currentTarget;
            stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
        >
          {hasMore && (
            <button type="button" className="load-older" onClick={() => void loadOlder()} disabled={loadingOlder}>
              {loadingOlder ? "Carregando…" : "Carregar mensagens anteriores"}
            </button>
          )}
          {!loaded && !error && <div className="chat-empty">Carregando conversa…</div>}
          {loaded && all.length === 0 && <div className="chat-empty">Nenhuma mensagem ainda. Escreva a primeira.</div>}
          {all.map((m, i) => (
            <Fragment key={m.id}>
              {(i === 0 || !sameDay(all[i - 1].at, m.at)) && <div className="day-sep"><span>{dayLabel(m.at)}</span></div>}
              <MessageBubble
                m={m}
                pending={m.id.startsWith("pending-")}
                // Like WhatsApp: the first bubble of each turn gets the little tail.
                tail={i === 0 || all[i - 1].fromMe !== m.fromMe || !sameDay(all[i - 1].at, m.at)}
              />
            </Fragment>
          ))}
        </div>

        {error && <div className="composer-error" role="alert" style={{ margin: "0 14px" }}>{error}</div>}

        <Composer
          handle={composer}
          phone={chat.phone}
          onOptimistic={(m) => { stickToBottom.current = true; setPending((p) => [...p, m]); }}
          onSent={() => {
            // Evolution stores the message before answering, so this poll already has it.
            void refreshNow().catch(() => {}).finally(() => setPending([]));
          }}
        />
      </section>
      {quickOpen && (
        <QuickRepliesPanel
          name={chat.name}
          onPick={(text) => {
            composer.current?.insert(text);
            // On a narrow screen the column covers the chat; get it out of the way.
            if (!window.matchMedia(COLUMN_FITS).matches) setQuickOpen(false);
          }}
          onClose={() => setQuickOpen(false)}
        />
      )}
    </div>
  );
}

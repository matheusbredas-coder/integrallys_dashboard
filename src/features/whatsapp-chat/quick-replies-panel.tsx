"use client";

import { useEffect, useState } from "react";
import { CloseIcon, PencilIcon, TrashIcon } from "./icons";
import { DEFAULT_CATEGORIES, fillQuickReply, type QuickReplyCategory } from "./quick-replies";
import {
  addCategory, addReply, deleteCategory, deleteReply, loadQuickReplies, renameCategory, updateReply,
} from "./quick-reply-actions";

type List = { editable: boolean; categories: QuickReplyCategory[] };

// Kept across chats so switching conversation doesn't flash the list empty.
const memory: { list: List | null } = { list: null };
const remember = (list: List) => (memory.list = list);

/**
 * The right-hand column. Normally: click a message to put it in the box, ready to
 * send. "Editar" turns the same column into the editor — rename or delete a
 * category, rewrite or delete a message, add either — saving as you leave a field.
 */
export function QuickRepliesPanel({ name, onPick, onClose }: { name: string; onPick: (text: string) => void; onClose: () => void }) {
  const [list, setList] = useState(memory.list);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    void loadQuickReplies().then((res) => {
      if (!live) return;
      if ("error" in res) { setError(res.error); return; }
      setList(remember({ editable: res.editable, categories: res.categories }));
    }).catch(() => { if (live) setError("Não foi possível carregar as mensagens prontas."); });
    return () => { live = false; };
  }, []);

  const categories = list?.categories ?? DEFAULT_CATEGORIES;
  const setCategories = (fn: (cs: QuickReplyCategory[]) => QuickReplyCategory[]) =>
    setList((cur) => remember({ editable: cur?.editable ?? true, categories: fn(cur?.categories ?? []) }));

  /** Run a save; on failure show why and reload what's really stored. */
  async function save<T extends object>(work: Promise<({ ok: true } & T) | { error: string }>): Promise<T | null> {
    setError(null);
    const res = await work;
    if ("error" in res) {
      setError(res.error);
      const fresh = await loadQuickReplies();
      if (!("error" in fresh)) setList(remember({ editable: fresh.editable, categories: fresh.categories }));
      return null;
    }
    return res;
  }

  const now = new Date();

  return (
    <aside className="quick-replies" aria-label="Mensagens prontas">
      <div className="quick-replies-head">
        <span>Mensagens prontas</span>
        <div style={{ display: "flex", alignItems: "center", gap: 2 }}>
          {list?.editable && (
            <button
              type="button"
              className={editing ? "quick-done" : "icon-btn"}
              onClick={() => setEditing(!editing)}
              aria-pressed={editing}
              title={editing ? "Terminar de editar" : "Editar mensagens"}
              aria-label={editing ? "Concluir edição" : "Editar mensagens prontas"}
            >
              {editing ? "Concluir" : <PencilIcon />}
            </button>
          )}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fechar mensagens prontas" title="Fechar"><CloseIcon /></button>
        </div>
      </div>

      <div className="quick-replies-body">
        {error && <div className="composer-error" role="alert">{error}</div>}
        {list && !list.editable && (
          <p className="quick-replies-hint">Para editar estas mensagens, falta criar a tabela no banco (migração 032).</p>
        )}

        {editing ? (
          <>
            <p className="quick-replies-hint">
              Tudo salva sozinho quando você sai do campo. Use <b>{"{saudacao}"}</b> para Bom dia / Boa tarde / Boa noite,
              {" "}<b>{"{nome}"}</b> para o primeiro nome dela e <b>___</b> para completar na hora.
            </p>
            {categories.map((c) => (
              <section key={c.id} className="quick-group editing">
                <div className="quick-edit-row">
                  <input
                    className="quick-title-input"
                    defaultValue={c.title}
                    aria-label="Nome da categoria"
                    onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
                    onBlur={async (e) => {
                      const title = e.currentTarget.value.trim();
                      if (title === c.title) return;
                      if (!title) { e.currentTarget.value = c.title; return; }
                      if (await save(renameCategory(c.id, title))) setCategories((cs) => cs.map((x) => (x.id === c.id ? { ...x, title } : x)));
                    }}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    title="Apagar categoria"
                    aria-label={`Apagar a categoria ${c.title}`}
                    onClick={async () => {
                      const n = c.replies.length;
                      const what = n ? ` e ${n === 1 ? "a mensagem" : `as ${n} mensagens`} dentro dela` : "";
                      if (!window.confirm(`Apagar a categoria "${c.title}"${what}?`)) return;
                      if (await save(deleteCategory(c.id))) setCategories((cs) => cs.filter((x) => x.id !== c.id));
                    }}
                  >
                    <TrashIcon />
                  </button>
                </div>
                {c.replies.map((r) => (
                  <div key={r.id} className="quick-edit-row">
                    <textarea
                      className="quick-body-input"
                      defaultValue={r.body}
                      aria-label="Texto da mensagem"
                      onBlur={async (e) => {
                        const body = e.currentTarget.value.trim();
                        if (body === r.body) return;
                        if (!body) { e.currentTarget.value = r.body; setError("A mensagem não pode ficar vazia. Para tirar, use a lixeira."); return; }
                        if (await save(updateReply(r.id, body))) {
                          setCategories((cs) => cs.map((x) => (x.id !== c.id ? x : { ...x, replies: x.replies.map((y) => (y.id === r.id ? { ...y, body } : y)) })));
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      title="Apagar mensagem"
                      aria-label="Apagar mensagem"
                      onClick={async () => {
                        if (!window.confirm("Apagar esta mensagem pronta?")) return;
                        if (await save(deleteReply(r.id))) {
                          setCategories((cs) => cs.map((x) => (x.id !== c.id ? x : { ...x, replies: x.replies.filter((y) => y.id !== r.id) })));
                        }
                      }}
                    >
                      <TrashIcon />
                    </button>
                  </div>
                ))}
                <NewItem
                  label="+ Mensagem"
                  placeholder="Escreva a nova mensagem"
                  multiline
                  onSave={async (body) => {
                    const res = await save(addReply(c.id, body));
                    if (res) setCategories((cs) => cs.map((x) => (x.id === c.id ? { ...x, replies: [...x.replies, res.reply] } : x)));
                  }}
                />
              </section>
            ))}
            <NewItem
              label="+ Nova categoria"
              placeholder="Nome da categoria"
              onSave={async (title) => {
                const res = await save(addCategory(title));
                if (res) setCategories((cs) => [...cs, res.category]);
              }}
            />
          </>
        ) : (
          <>
            <p className="quick-replies-hint">Clique para colocar na caixa de texto. Você ainda confere e envia.</p>
            {categories.map((c) => (
              <section key={c.id} className="quick-group">
                <h3>{c.title}</h3>
                {c.replies.length === 0 && <p className="quick-replies-hint">Nenhuma mensagem ainda.</p>}
                {c.replies.map((r) => {
                  const text = fillQuickReply(r.body, name, now);
                  return (
                    <button key={r.id} type="button" className="quick-reply" onClick={() => onPick(text)} title="Colocar na caixa de texto">
                      {text}
                    </button>
                  );
                })}
              </section>
            ))}
          </>
        )}
      </div>
    </aside>
  );
}

/** A "+ …" button that opens a field; leaving the field saves it, or drops it if empty. Esc cancels. */
function NewItem({ label, placeholder, multiline, onSave }: { label: string; placeholder: string; multiline?: boolean; onSave: (text: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!open) {
    return <button type="button" className="quick-add" onClick={() => setOpen(true)}>{label}</button>;
  }
  const finish = async (el: HTMLInputElement | HTMLTextAreaElement) => {
    const text = el.value.trim();
    if (!text || busy) { setOpen(false); return; }
    setBusy(true);
    await onSave(text);
    setBusy(false);
    setOpen(false);
  };
  const common = {
    autoFocus: true,
    placeholder,
    disabled: busy,
    onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => void finish(e.currentTarget),
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === "Escape") { e.currentTarget.value = ""; e.currentTarget.blur(); }
      if (e.key === "Enter" && !multiline) e.currentTarget.blur();
    },
  };
  return multiline
    ? <textarea className="quick-body-input" aria-label={placeholder} {...common} />
    : <input className="quick-title-input" aria-label={placeholder} {...common} />;
}

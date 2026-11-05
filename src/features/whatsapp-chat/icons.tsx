/* Inline stroke icons for /conversas — same 2px stroke as the sidebar, no emoji. */

const p = {
  viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2,
  strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true,
};

export const SendIcon = () => (
  <svg {...p} width={18} height={18}><line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" /></svg>
);
export const MicIcon = () => (
  <svg {...p} width={18} height={18}><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M19 10v1a7 7 0 0 1-14 0v-1" /><line x1="12" y1="18" x2="12" y2="22" /></svg>
);
export const PauseIcon = () => (
  <svg {...p} width={18} height={18}><line x1="9" y1="5" x2="9" y2="19" /><line x1="15" y1="5" x2="15" y2="19" /></svg>
);
/** Filled, like the play/pause of a WhatsApp voice note. */
export const PlayFilledIcon = () => (
  <svg viewBox="0 0 24 24" width={22} height={22} fill="currentColor" aria-hidden><path d="M8 5.1v13.8c0 .8.9 1.3 1.6.8l10.6-6.9a1 1 0 0 0 0-1.6L9.6 4.3c-.7-.5-1.6 0-1.6.8z" /></svg>
);
export const PauseFilledIcon = () => (
  <svg viewBox="0 0 24 24" width={22} height={22} fill="currentColor" aria-hidden><rect x="6" y="4.5" width="4" height="15" rx="1.2" /><rect x="14" y="4.5" width="4" height="15" rx="1.2" /></svg>
);
export const TrashIcon = () => (
  <svg {...p} width={16} height={16}><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /></svg>
);
export const FileIcon = () => (
  <svg {...p} width={22} height={22}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></svg>
);
export const DownloadIcon = () => (
  <svg {...p} width={16} height={16}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
);
export const QuickIcon = () => (
  <svg {...p} width={18} height={18}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /><line x1="8" y1="8" x2="16" y2="8" /><line x1="8" y1="12" x2="13" y2="12" /></svg>
);
export const PlusIcon = () => (
  <svg {...p} width={22} height={22}><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
);
export const PencilIcon = () => (
  <svg {...p} width={17} height={17}><path d="M12 20h9" /><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
);
export const BackIcon = () => (
  <svg {...p} width={18} height={18}><polyline points="15 18 9 12 15 6" /></svg>
);
export const SearchIcon = () => (
  <svg {...p} width={16} height={16}><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
);
export const CloseIcon = () => (
  <svg {...p} width={18} height={18}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
);

/** WhatsApp-style ticks: one = sent, two = delivered, two blue = read. */
export function Ticks({ status }: { status: string | null }) {
  if (status === "error") return <span title="Não enviada" style={{ color: "#e2875a", fontWeight: 800 }}>!</span>;
  if (status === "pending" || !status) return <svg {...p} width={13} height={13} style={{ opacity: .6 }}><circle cx="12" cy="12" r="9" /><polyline points="12 7 12 12 15 14" /></svg>;
  const read = status === "read";
  return (
    <svg {...p} width={17} height={13} viewBox="0 0 28 20" style={{ color: read ? "var(--wa-blue)" : "currentColor", flex: "none" }}>
      <polyline points="2 11 7 16 17 4" />
      {status !== "sent" && <polyline points="12 14 14 16 25 4" />}
    </svg>
  );
}

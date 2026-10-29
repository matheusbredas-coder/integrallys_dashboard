/**
 * Which board column a lead sits in, and in what order within it.
 *
 * Pure, like call-cadence.ts — the board component does no derivation of its own.
 *
 * The rule is deliberately trivial: one field decides, so there is no precedence
 * puzzle between the caller's board and the funnel. `stage` is READ here only to
 * highlight a lead who answered the bot; it never decides a column and is never
 * written. See BOARD_COLUMNS in types.ts for why the two are kept apart.
 */

import { parseCallLog } from "./call-log";
import { SITE_QUIZ_SOURCE } from "./mapping";
import { A_LIGAR, isBoardColumn, type BoardColumnKey, type FormLeadRow } from "./types";
import { WHATSAPP_AD_SOURCE } from "./whatsapp-ad";

/** Columns whose leads the caller is finished with, for the recency cut below. */
const TERMINAL_COLUMNS: ReadonlySet<BoardColumnKey> = new Set<BoardColumnKey>([
  "qualificado",
  "agendado",
  "removido",
]);

/** How long a finished lead stays on the board before only the table has her. */
export const TERMINAL_VISIBLE_DAYS = 14;

/**
 * How long a lead sits in "Não atendeu" before she drops off the board (Matheus,
 * 29/10/2026). Only the board forgets her: `board_column` is untouched, so the table
 * still lists her and the bot's follow-up, which reads that column, carries on.
 */
export const NAO_ATENDEU_VISIBLE_DAYS = 7;

export function boardColumnFor(row: FormLeadRow): BoardColumnKey {
  // Tolerates a legacy or hand-edited value in the column, the same way
  // stageLabel() tolerates an unknown stage: an unrecognized value must put the
  // lead back in the first column, never throw and blank the whole board.
  return isBoardColumn(row.board_column) ? row.board_column : A_LIGAR;
}

/**
 * Sort key within a column. Lower sorts first.
 *
 * A lead who has answered the bot on WhatsApp is the hottest thing on the board —
 * she raised her hand — so she pins to the top of whatever column she is in rather
 * than being findable only by spotting a badge in a stack of cards.
 *
 * After that it is "who is due soonest", and leads with no due date sink to the
 * bottom — EXCEPT in "Não atendeu", which is ordered by arrival alone.
 *
 * That exception is the point. Registering a call in that column moves `next_call_at`
 * (two hours out, then two business days, then null), so ordering by it made a card
 * jump down the stack the instant "+1 tentativa" was clicked — the caller lost the
 * lead she was looking at, mid-call. And since the card stopped showing its due date,
 * the sort had no visible cause: cards just moved. Arrival order holds still, which is
 * what a list you work top-down needs. Asked for on 06/09/2026.
 *
 * "Retorno marcado" keeps the due ordering, because there the date IS on the card and
 * nothing the caller clicks changes it.
 */
export function sortKeyFor(row: FormLeadRow): [number, number] {
  const answered = row.stage === "respondeu" ? 0 : 1;
  // Every card here scores the same, so the comparison falls through to created_at.
  if (boardColumnFor(row) === "nao_atendeu") return [answered, Number.POSITIVE_INFINITY];

  const due = row.next_call_at ? new Date(row.next_call_at).getTime() : Number.POSITIVE_INFINITY;
  return [answered, Number.isNaN(due) ? Number.POSITIVE_INFINITY : due];
}

export function compareForBoard(a: FormLeadRow, b: FormLeadRow): number {
  const [aAnswered, aDue] = sortKeyFor(a);
  const [bAnswered, bDue] = sortKeyFor(b);
  if (aAnswered !== bAnswered) return aAnswered - bAnswered;
  if (aDue !== bDue) return aDue - bDue;
  // Stable tiebreak so the board doesn't reshuffle between renders.
  return a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0;
}

/**
 * Whether a lead belongs on the board at all.
 *
 * Everything still being worked stays; a lead the caller has finished with drops off
 * after TERMINAL_VISIBLE_DAYS so the terminal columns don't grow without bound. The
 * table below the board still lists every lead, always.
 *
 * `todayIso` is a DATE ("YYYY-MM-DD"), not an instant, on purpose: the board renders
 * on the server and again on the client, and comparing instants would put the cut in
 * a different place in the two passes and hydrate mismatched.
 */
export function visibleOnBoard(row: FormLeadRow, todayIso: string): boolean {
  const column = boardColumnFor(row);

  if (column === "nao_atendeu") {
    // No column records when she entered "Não atendeu", but every drop into it registers
    // a call, so the first call of this round (a restart empties the log) is that moment.
    const since = parseCallLog(row.call_log)[0] ?? row.last_call_at ?? row.updated_at;
    return withinDays(since, todayIso, NAO_ATENDEU_VISIBLE_DAYS);
  }

  if (!TERMINAL_COLUMNS.has(column)) return true;
  return withinDays(row.last_call_at ?? row.updated_at ?? row.created_at, todayIso, TERMINAL_VISIBLE_DAYS);
}

/** Whether `sinceIso` falls on or after the day `days` before `todayIso`. A missing date keeps the lead. */
function withinDays(sinceIso: string | null | undefined, todayIso: string, days: number): boolean {
  if (!sinceIso) return true;
  const cutoff = new Date(`${todayIso}T00:00:00Z`);
  cutoff.setUTCDate(cutoff.getUTCDate() - days);
  return sinceIso.slice(0, 10) >= cutoff.toISOString().slice(0, 10);
}

/**
 * How the caller chose to order the cards, the same in every column (Matheus,
 * 29/10/2026). "padrao" is compareForBoard above; the others ignore its pinning and due
 * dates on purpose — picking "mais novas" means exactly that.
 */
export const BOARD_SORTS = ["padrao", "novas", "antigas", "origem"] as const;
export type BoardSort = (typeof BOARD_SORTS)[number];

export const BOARD_SORT_LABELS: Record<BoardSort, string> = {
  padrao: "Padrão",
  novas: "Mais novas",
  antigas: "Mais antigas",
  origem: "Origem",
};

/** Order of the groups under "Origem": the hottest channels first, anything unknown last. */
const SOURCE_ORDER = [SITE_QUIZ_SOURCE, WHATSAPP_AD_SOURCE, "meta_instant_form", "site_form"];

function sourceRank(source: string): number {
  const i = SOURCE_ORDER.indexOf(source);
  return i === -1 ? SOURCE_ORDER.length : i;
}

/** Newest first, by when she entered the list. */
function newestFirst(a: FormLeadRow, b: FormLeadRow): number {
  return a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0;
}

function comparatorFor(sort: BoardSort): (a: FormLeadRow, b: FormLeadRow) => number {
  switch (sort) {
    case "novas":
      return newestFirst;
    case "antigas":
      return (a, b) => newestFirst(b, a);
    case "origem":
      return (a, b) => sourceRank(a.source) - sourceRank(b.source) || newestFirst(a, b);
    default:
      return compareForBoard;
  }
}

/** Group the visible leads into their columns, each already sorted. */
export function groupForBoard(
  rows: FormLeadRow[],
  todayIso: string,
  sort: BoardSort = "padrao",
): Map<BoardColumnKey, FormLeadRow[]> {
  const grouped = new Map<BoardColumnKey, FormLeadRow[]>();
  for (const row of rows) {
    if (!visibleOnBoard(row, todayIso)) continue;
    const column = boardColumnFor(row);
    const bucket = grouped.get(column);
    if (bucket) bucket.push(row);
    else grouped.set(column, [row]);
  }
  const compare = comparatorFor(sort);
  for (const bucket of grouped.values()) bucket.sort(compare);
  return grouped;
}

/** São Paulo is UTC-3 all year since 2019 — the same assumption as call-cadence.ts. */
const BRT_OFFSET_MS = 3 * 60 * 60 * 1000;

/**
 * The day, in São Paulo, the lead filled the form ("YYYY-MM-DD"). `submitted_at` is
 * Meta's own timestamp; rows that came in without one fall back to when we stored them.
 * Null only for a timestamp that does not parse.
 */
export function formDateFor(row: FormLeadRow): string | null {
  for (const iso of [row.submitted_at, row.created_at]) {
    if (!iso) continue;
    const t = new Date(iso).getTime();
    if (!Number.isNaN(t)) return new Date(t - BRT_OFFSET_MS).toISOString().slice(0, 10);
  }
  return null;
}

/**
 * Every lead sitting in the board's "Qualificado" column, for the list under the board.
 *
 * Unlike groupForBoard there is no TERMINAL_VISIBLE_DAYS cut — the whole point of the
 * list is to keep the ones that have already dropped off the board. Only the board
 * column counts; `stage='qualificado'` in the table is a different thing (see
 * BOARD_COLUMNS in types.ts). `day` narrows it to leads whose form arrived that day.
 * Newest form first.
 */
export function qualifiedLeads(rows: FormLeadRow[], day: string | null): FormLeadRow[] {
  const keyed: { row: FormLeadRow; at: string }[] = [];
  for (const row of rows) {
    if (boardColumnFor(row) !== "qualificado") continue;
    if (day && formDateFor(row) !== day) continue;
    keyed.push({ row, at: row.submitted_at ?? row.created_at ?? "" });
  }
  keyed.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return keyed.map((k) => k.row);
}

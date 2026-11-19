import { bdDateTime } from "./bdTime.js";

/**
 * THE shared "Created at" column (date + time, Bangladesh time) for every list page.
 * Same look as the Cash Box / Deposit / Withdrawal / Money Transfer lists. Sortable (accessor
 * createdAt) and exported (copy / CSV / Excel / print) as the same BD date-time text.
 */
export const createdAtText = (row) => (row?.createdAt ? bdDateTime(row.createdAt) : "-");

export const createdAtColumn = (header = "Created at") => ({
  header,
  accessor: "createdAt",
  exportValue: (row) => (row?.createdAt ? bdDateTime(row.createdAt) : ""),
  render: (row) => <span className="text-gray-600 text-xs whitespace-nowrap">{createdAtText(row)}</span>,
});

/** The cell alone, for hand-written tables. */
export function CreatedAtCell({ value }) {
  return <span className="text-gray-600 text-xs whitespace-nowrap">{value ? bdDateTime(value) : "-"}</span>;
}

const HAS_CREATED = /created at|created date|তৈরির সময়|তারিখ ও সময়|date \/ time/i;
const IS_ACTION = (c) => /^action$/i.test(String(c?.header || "").trim()) || /কাজ|অ্যাকশন/.test(String(c?.header || "")) || c?.accessor === "actions";

/** Adds the shared Created-at column to a column list (before a trailing Action column) unless one exists. */
export function withCreatedAt(columns = []) {
  if (columns.some((c) => c?.accessor === "createdAt" || HAS_CREATED.test(String(c?.header || "")))) return columns;
  const col = createdAtColumn();
  const last = columns[columns.length - 1];
  if (last && IS_ACTION(last)) return [...columns.slice(0, -1), col, last];
  return [...columns, col];
}

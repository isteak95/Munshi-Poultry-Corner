/**
 * Shared party-ledger finalizer (Customer + Supplier statements).
 *
 * Sign convention for `rawAmount`: positive = the party owes us / we owe them (a "Due"),
 * negative = advance / credit. Running balance therefore reads: > 0 Due, < 0 Advance.
 *
 * Opening row: it is NOT derived backwards from the live balance. The caller passes the party's
 * stored ORIGINAL opening position (`initialOpeningBalance`), which payments never consume.
 *   openingAmount > 0  -> "Opening Due"     in the party's due column (customer: Debit)
 *   openingAmount < 0  -> "Opening Advance" in the opposite column     (customer: Credit)
 * Consequently:  closing running balance == openingAmount + sum(rawAmount of all other rows)
 *                                         == Total Debit - Total Credit (customer view).
 *
 * Order: strictly chronological, oldest first (row #1 = opening). Rows with the same timestamp are
 * ordered deterministically:  Opening -> Invoice -> Immediate invoice payment / buyback ->
 * Return / Receipt / Transfer / everything else, then by insertion order.
 */

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Calendar day on the Bangladesh clock (YYYY-MM-DD)
const bdDay = (d) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(d));

// Same-timestamp tiebreaker rank
const RANK_BY_CATEGORY = {
  Initial: 0,
  Sale: 1,
  Purchase: 1,
  Buyback: 2,
  Payment: 2, // payment recorded on the invoice itself
};
const rankOf = (e) => (e.sortRank !== undefined ? e.sortRank : RANK_BY_CATEGORY[e.category] ?? 3);

/**
 * @param {Object}   p
 * @param {Array}    p.entries        ledger rows (without opening); each needs date, rawAmount, debit, credit
 * @param {number}   p.openingAmount  stored original opening position (signed: + due, - advance)
 * @param {Object}   p.openingEntry   template for the opening row {type, category, code, description, note, date?}
 * @param {"debit"|"credit"} p.positiveSide  column that holds a positive (owed) amount for this party type
 * @returns {{ ledger: Array, closingBalance: number }} ledger is OLDEST-FIRST (row #1 = opening)
 */
export const finalizeLedger = ({ entries, openingAmount = 0, openingEntry, positiveSide = "debit" }) => {
  const rows = entries.map((e, seq) => ({ method: "-", ...e, _seq: seq + 1 }));
  const opening = r2(openingAmount);

  if (Math.abs(opening) >= 0.005) {
    const times = rows.map((e) => new Date(e.date).getTime()).filter((t) => !isNaN(t));
    const earliest = times.length ? Math.min(...times) : Date.now();
    const created = openingEntry.date ? new Date(openingEntry.date).getTime() : earliest;
    const posCol = positiveSide;
    const negCol = positiveSide === "debit" ? "credit" : "debit";
    const isDue = opening > 0;
    rows.push({
      ...openingEntry,
      type: isDue ? openingEntry.type : "Opening Advance",
      description: isDue ? openingEntry.description : "সাবেক জমা (Opening Advance)",
      note: isDue ? openingEntry.note : openingEntry.note.replace(/Due/i, "Advance"),
      date: new Date(Math.min(earliest, isNaN(created) ? earliest : created) - 1), // opening always sorts first
      debit: 0,
      credit: 0,
      [isDue ? posCol : negCol]: Math.abs(opening),
      rawAmount: opening,
      method: "-",
      sortRank: 0,
      _seq: 0,
    });
  }

  rows.sort((a, b) => {
    const dt = new Date(a.date) - new Date(b.date);
    if (dt !== 0 && !isNaN(dt)) return dt;
    const dr = rankOf(a) - rankOf(b);
    if (dr !== 0) return dr;
    return a._seq - b._seq;
  });

  let running = 0;
  const computed = rows.map((e, i) => {
    running = r2(running + (Number(e.rawAmount) || 0));
    const { _seq, sortRank, ...rest } = e;
    return { ...rest, serial: i + 1, runningBalance: running, dayKey: bdDay(e.date) };
  });

  // End-of-day balance (Bangladesh calendar day): carried by the chronologically LAST row of each day
  for (let i = 0; i < computed.length; i++) {
    const isLast = i === computed.length - 1 || computed[i + 1].dayKey !== computed[i].dayKey;
    computed[i].isDayEnd = isLast;
    if (isLast) computed[i].dayClosingBalance = computed[i].runningBalance;
  }

  return { ledger: computed, closingBalance: running };
};

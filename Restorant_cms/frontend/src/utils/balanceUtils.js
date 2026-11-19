/**
 * Universal Contact Balance Formatter
 * Eliminates confusing negative numbers (-৳) across all ledgers, lists, forms, and reports.
 *
 * Rules:
 * - Net Balance > 0: Customer owes shop / Shop owes supplier => RED '৳ X,XXX (বাকি / Due)'
 * - Net Balance < 0: Customer/Supplier has surplus advance credit => GREEN '৳ X,XXX (অগ্রিম জমা / Advance Credit)' (WITHOUT minus sign!)
 * - Net Balance === 0: Neutral/Green '৳ 0.00 (পরিশোধিত / Settled)'
 */

export const formatContactBalance = (due = 0, advance = 0, isBn = true) => {
  const d = Math.max(0, Number(due) || 0);
  const a = Math.max(0, Number(advance) || 0);
  const net = Math.round((d - a) * 100) / 100;

  if (net > 0) {
    return {
      dueText: `৳ ${net.toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
      rawAmount: net,
      label: isBn ? "বাকি" : "Due",
      badgeClass: "text-rose-600 font-bold",
      bgClass: "bg-rose-50 border-rose-200 text-rose-800",
      status: "due",
      isSurplus: false,
    };
  } else if (net < 0) {
    const surplus = Math.abs(net);
    return {
      dueText: `৳ ${surplus.toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
      rawAmount: surplus,
      label: isBn ? "অগ্রিম জমা" : "Advance Credit",
      badgeClass: "text-emerald-600 font-bold",
      bgClass: "bg-emerald-50 border-emerald-200 text-emerald-800",
      status: "advance",
      isSurplus: true,
    };
  } else {
    return {
      dueText: "৳ 0.00",
      rawAmount: 0,
      label: isBn ? "পরিশোধিত" : "Settled",
      badgeClass: "text-emerald-700 font-medium",
      bgClass: "bg-slate-50 border-slate-200 text-slate-700",
      status: "settled",
      isSurplus: false,
    };
  }
};


/**
 * Due / advance parts of a party row for list screens. When the API sent `ledgerBalance`
 * (?withLedger=true) the list shows EXACTLY the closing balance of "View Full Account";
 * otherwise it falls back to the stored balance fields.
 *
 *   kind "customer"          : ledgerBalance + = customer owes us
 *   kind "supplier"          : ledgerBalance + = we owe the supplier
 *   kind "big_chick_supplier": supplier-sign ledgerBalance, shown customer-like
 *                              (due = supplier owes us, advance = supplier's balance with us)
 */
export const partyBalanceParts = (row, kind = "customer") => {
  if (!row) return { due: 0, advance: 0, net: 0 };
  const hasLedger = row.ledgerBalance !== undefined && row.ledgerBalance !== null;
  let net;
  if (hasLedger) {
    net = Number(row.ledgerBalance) || 0;
  } else if (kind === "customer") {
    net = (Number(row.openingBalance) || 0) + (Number(row.salesDue) || 0) - (Number(row.advanceBalance) || 0);
  } else {
    net = (Number(row.openingBalance) || 0) + (Number(row.purchaseDue) || 0) - (Number(row.advanceBalance) || 0);
  }
  if (kind === "big_chick_supplier") net = -net;
  net = Math.round(net * 100) / 100;
  return { due: Math.max(0, net), advance: Math.max(0, -net), net };
};

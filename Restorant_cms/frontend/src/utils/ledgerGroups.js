// Groups the raw ledger `category` values (customer + supplier ledgers) into user-facing transaction types.
export const LEDGER_TYPE_GROUPS = [
  { value: "trade", label: "Sale / Purchase", categories: ["Sale", "Buyback", "Purchase"] },
  { value: "payment", label: "Payment / Receive", categories: ["Payment", "Party Due", "Supplier Payment", "Advance"] },
  { value: "bigchick", label: "Big Chick", categories: ["Big Chick"] },
  { value: "return", label: "Return", categories: ["Return", "Return Due", "Refund", "Refund Received"] },
  { value: "transfer", label: "Transfer", categories: ["Transfer"] },
  { value: "balance", label: "Add / Withdraw", categories: ["Balance Add", "Withdrawal"] },
  { value: "adjustment", label: "Adjustment", categories: ["Adjustment", "Initial"] },
  { value: "discount", label: "Discount", categories: ["Discount"] },
];

export const matchesLedgerGroup = (category, groupValue) => {
  if (!groupValue || groupValue === "all") return true;
  const g = LEDGER_TYPE_GROUPS.find((x) => x.value === groupValue);
  return !!g && g.categories.includes(category);
};

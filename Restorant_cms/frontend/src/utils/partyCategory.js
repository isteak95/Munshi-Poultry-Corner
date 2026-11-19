// Human labels for PartyPayment categories (customer / supplier money entries)
const CATEGORY_LABEL = {
  DuePayment: { bn: "বাকি আদায় / পরিশোধ", en: "Due Payment" },
  BalanceAdd: { bn: "ব্যালেন্স জমা (Deposit)", en: "Balance Add (Deposit)" },
  BalanceWithdraw: { bn: "ব্যালেন্স উত্তোলন (Withdraw)", en: "Balance Withdraw" },
  Discount: { bn: "সার্বিক ছাড়", en: "Overall Discount" },
  CustomerTransferIn: { bn: "ট্রান্সফার গ্রহণ", en: "Transfer In" },
  CustomerTransferOut: { bn: "ট্রান্সফার প্রদান", en: "Transfer Out" },
  SupplierTransferIn: { bn: "ট্রান্সফার গ্রহণ", en: "Transfer In" },
  SupplierTransferOut: { bn: "ট্রান্সফার প্রদান", en: "Transfer Out" },
  ReturnDuePayment: { bn: "ফেরতের টাকা", en: "Return Refund" },
};

export const partyCategoryLabel = (category, isBn = true) => {
  const l = CATEGORY_LABEL[category];
  return l ? (isBn ? l.bn : l.en) : category || "";
};

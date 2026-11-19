// Shared helpers for the Big Chick pages (Entry, All Big Chick Entries, Sell List, Buyer List)
import { printA4Memo, formatBDDate, formatBDDateTime } from "../../utils/exportUtils.js";
import { memoShopName } from "../../utils/printBrand.js";

export const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const money = (n) => `৳ ${r2(n).toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const fmtNum = (n) => r2(n).toLocaleString("en-BD", { maximumFractionDigits: 2 });
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const bdTime = (d) =>
  d ? new Date(d).toLocaleTimeString("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hour12: true }) : "";

export const balanceLabel = (net) =>
  net > 0.004
    ? { text: money(net), tag: "বাকি (Due)", cls: "text-rose-700" }
    : net < -0.004
    ? { text: money(-net), tag: "অগ্রিম (Advance)", cls: "text-emerald-700" }
    : { text: money(0), tag: "পরিশোধিত (Settled)", cls: "text-slate-600" };

// Shop name of the signed-in user's company (its memo header; default header when not set)
export const shopName = () => memoShopName();

/**
 * Header lines for every Big Chick Print / PDF: which shop, which warehouse, the filters (Buyer,
 * Customer, dates ...) and when it was printed (BD time).
 */
export const shopMetaLines = ({ warehouseName = "", extra = [] } = {}) => [
  { label: "Shop / দোকান", value: shopName() },
  { label: "Warehouse / গোডাউন", value: warehouseName || "All Warehouses" },
  ...extra,
  { label: "Printed / প্রিন্টের সময়", value: formatBDDateTime(new Date()) },
];

/** CSV download with BOM (Bangla opens correctly in Excel). rows: array of arrays. */
export const downloadCSV = (fileName, header, rows) => {
  const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [header, ...rows].map((r) => r.map(q).join(",")).join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(a.href);
};

// "আলাদা রেট": a line with its own buyer rate shows "customer rate / buyer rate"
export const hasSeparateRate = (r) => Boolean(r?.separateRate) && Number(r?.buyerRate) > 0;
export const lineRateText = (r) =>
  hasSeparateRate(r) ? `${fmtNum(r.customerRate ?? r.rate)} / ${fmtNum(r.buyerRate)}` : fmtNum(r?.rate);
const rowBuyerTotal = (r) => (hasSeparateRate(r) ? r2(r.buyerTotal) : r2(r.total));

/** A4 voucher of one Big Chick entry (customer credit + the buyer of each line). */
export const printBigChickVoucher = (rec) => {
  const anySeparate = (rec.rows || []).some(hasSeparateRate);
  const lines = (rec.rows || []).map((r) => ({
    buyer: r.supplierName ? `${r.supplierName}${r.supplierCode ? ` (${r.supplierCode})` : ""}` : "-",
    sellDate: r.sellDate ? formatBDDate(r.sellDate) : "-",
    name: r.description || "-",
    pieces: r.pieces ? fmtNum(r.pieces) : "-",
    kg: r.weightKg ? fmtNum(r.weightKg) : "-",
    rate: lineRateText(r),
    charge: r.charge ? fmtNum(r.charge) : "-",
    total: hasSeparateRate(r) ? `${fmtNum(r.total)} / ${fmtNum(r.buyerTotal)}` : fmtNum(r.total),
    note: r.note || "",
  }));
  const bal = balanceLabel(Number(rec.balanceAfter) || 0);
  printA4Memo({
    type: "big_chick",
    code: rec.bigChickCode,
    date: rec.bigChickDate,
    amount: rec.grandTotal,
    amountLabel: "নিট জমা (Net Credited to Customer)",
    partyName: `${rec.customerName}${rec.customerMobile ? ` (${rec.customerMobile})` : ""}`,
    warehouseName: rec.warehouseName,
    paymentType: "",
    note: [
      rec.note,
      anySeparate
        ? `আলাদা রেট: দর ও মোট = কাস্টমার / ক্রেতা। ক্রেতার মোট: ৳${fmtNum((rec.rows || []).reduce((s, r) => s + rowBuyerTotal(r), 0))}`
        : "",
      `লেনদেন শেষে ব্যালেন্স: ${bal.text} ${bal.tag}`,
    ]
      .filter(Boolean)
      .join(" | "),
    createdBy: rec.createdBy?.name || rec.createdByName,
    lines,
    lineColumns: [
      { label: "#", key: "#", align: "center" },
      { label: "ক্রেতা (Buyer)", key: "buyer" },
      { label: "বিক্রয় তারিখ", key: "sellDate" },
      { label: "বিবরণ / ব্যাচ / জাত", key: "name" },
      { label: "পিস", key: "pieces", align: "right" },
      { label: "কেজি", key: "kg", align: "right" },
      { label: anySeparate ? "দর (৳) কাস্টমার / ক্রেতা" : "দর (৳)", key: "rate", align: "right" },
      { label: "কর্তন (৳)", key: "charge", align: "right" },
      { label: anySeparate ? "মোট (৳) কাস্টমার / ক্রেতা" : "মোট (৳)", key: "total", align: "right" },
      { label: "নোট", key: "note" },
    ],
    lineTotals: [
      "",
      "",
      "",
      "সর্বমোট",
      fmtNum(rec.totalPieces),
      fmtNum(rec.totalKg),
      "",
      fmtNum((rec.rows || []).reduce((s, r) => s + (Number(r.charge) || 0), 0)),
      fmtNum(rec.grandTotal),
      "",
    ],
  });
};

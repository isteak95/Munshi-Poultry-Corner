// Single source of truth for the A4 document Header + Footer used by:
//   - printA4Memo()  (Deposit, Withdrawal, Transfer, Adjustment, Returns ...)
//   - Sales / Purchase / Return invoice views (via components/print/PrintDoc.jsx)
// Both render the SAME HTML strings, so every printout has an identical layout.

// Built-in default memo header: used for a company (Admin) whose header the Super Admin has not
// set yet, so existing memos keep printing exactly as before.
export const PRINT_BRAND = {
  nameBn: "মুন্সি পোল্ট্রি কর্ণার",
  nameEn: "Munshi Poultry Corner",
  proprietor: "প্রোঃ এ.এস.এম. সুলতানুস সালেহীন (মামুন)",
  tagline: "এখানে ব্রয়লার, সোনালী, লেয়ার, কর্ক এর ১ দিনের বাচ্চা, ফিড ও ঔষধ সূলভ মূল্যে পাওয়া যায়।",
  address: "সারংদহ ব্রীজের পাশে, পোড়াদহ, মিরপুর, কুষ্টিয়া।",
  phone: "মোবাইল: 01718-773010, 01883-396432, 01614-092115 (ম্যানেজার)",
  system: "Billing Book ERP",
};

export const DEFAULT_MEMO_BRAND = Object.freeze({
  nameBn: PRINT_BRAND.nameBn,
  nameEn: PRINT_BRAND.nameEn,
  lines: [PRINT_BRAND.proprietor, PRINT_BRAND.tagline, PRINT_BRAND.address],
  mobiles: "01718-773010, 01883-396432, 01614-092115 (ম্যানেজার)",
  logo: "",
  logoPosition: "left",
});

// ─── ONE global memo header for the whole system (Super Admin: Memo & Branding) ───
// Filled after login (and whenever Super Admin saves) by loadMemoBrand() in utils/branding.js.
// Synchronous lookup so every print path (in-page memo, iframe voucher, list / statement print,
// PDF) builds its header the same way. Same header for EVERY user and role: no company lookup.
let globalMemoBrand = null; // null = built-in default header
// Version counter: screens that render a memo header subscribe (useMemoBrandVersion) so they re-render
// the moment the header arrives / changes - no stale header, no refresh needed.
let memoBrandVersion = 0;
const memoBrandSubs = new Set();
export const subscribeMemoBrands = (fn) => { memoBrandSubs.add(fn); return () => memoBrandSubs.delete(fn); };
export const getMemoBrandVersion = () => memoBrandVersion;
export const setMemoBrand = (brand) => {
  globalMemoBrand = brand && typeof brand === "object" ? brand : null;
  memoBrandVersion += 1;
  memoBrandSubs.forEach((fn) => fn());
};

/** The one memo header. Saved global header, else the built-in default. */
export function resolveMemoBrand() {
  const saved = globalMemoBrand;
  if (!saved) return { ...DEFAULT_MEMO_BRAND, lines: [...DEFAULT_MEMO_BRAND.lines] };
  const lines = Array.isArray(saved.lines) ? saved.lines.filter((l) => String(l || "").trim()) : [];
  return {
    nameBn: saved.nameBn || "",
    nameEn: saved.nameEn || "",
    lines,
    mobiles: saved.mobiles || "",
    logo: saved.logo || "",
    logoPosition: saved.logoPosition === "right" ? "right" : "left",
  };
}

/** "Bangla (English)" shop name of the global memo header, for text-only places (statements, Big Chick shop row). */
export const memoShopName = () => {
  const b = resolveMemoBrand();
  return b.nameBn && b.nameEn ? `${b.nameBn} (${b.nameEn})` : b.nameBn || b.nameEn || "";
};
export const memoBrandAddress = () => {
  const b = resolveMemoBrand();
  return b.lines.length ? b.lines[b.lines.length - 1] : "";
};
export const memoBrandMobiles = () => resolveMemoBrand().mobiles || "";

const mobileLine = (m) => {
  const s = String(m || "").trim();
  if (!s) return "";
  return /^(মোবাইল|mobile|phone|ফোন)/i.test(s) ? s : `মোবাইল: ${s}`;
};

export const PRINT_DOC_TYPES = {
  deposit: { en: "DEPOSIT RECEIPT", bn: "জমা রশিদ", color: "#059669" },
  withdrawal: { en: "WITHDRAWAL VOUCHER", bn: "উত্তোলন ভাউচার", color: "#dc2626" },
  transfer: { en: "MONEY TRANSFER VOUCHER", bn: "ফান্ড ট্রান্সফার ভাউচার", color: "#0284c7" },
  customer_payment: { en: "CUSTOMER PAYMENT RECEIPT", bn: "কাস্টমার পেমেন্ট রশিদ", color: "#059669" },
  customer_refund: { en: "CUSTOMER REFUND VOUCHER", bn: "কাস্টমার রিফান্ড ভাউচার", color: "#dc2626" },
  customer_adjustment: { en: "CUSTOMER ADJUSTMENT MEMO", bn: "কাস্টমার অ্যাডজাস্টমেন্ট মেমো", color: "#7c3aed" },
  supplier_payment: { en: "SUPPLIER PAYMENT VOUCHER", bn: "সাপ্লায়ার পেমেন্ট ভাউচার", color: "#dc2626" },
  supplier_receive: { en: "SUPPLIER RECEIVE MEMO", bn: "সাপ্লায়ার থেকে গ্রহণ মেমো", color: "#059669" },
  supplier_adjustment: { en: "SUPPLIER ADJUSTMENT MEMO", bn: "সাপ্লায়ার অ্যাডজাস্টমেন্ট মেমো", color: "#7c3aed" },
  purchase_return: { en: "PURCHASE RETURN INVOICE", bn: "ক্রয় ফেরত ইনভয়েস", color: "#d97706" },
  purchase: { en: "PURCHASE INVOICE", bn: "ক্রয় ইনভয়েস", color: "#0284c7" },
  sales: { en: "CASH MEMO / SALES INVOICE", bn: "ক্যাশ মেমো", color: "#0f172a" },
  advance: { en: "CUSTOMER ADVANCE RECEIPT", bn: "গ্রাহক অগ্রিম জমা রসিদ", color: "#059669" },
  expense: { en: "EXPENSE VOUCHER", bn: "খরচ ভাউচার", color: "#dc2626" },
  ledger: { en: "PARTY LEDGER STATEMENT", bn: "পার্টি লেজার স্টেটমেন্ট", color: "#0f172a" },
  payments: { en: "PAYMENT HISTORY", bn: "পেমেন্ট ইতিহাস", color: "#059669" },
  quotation: { en: "QUOTATION / ESTIMATE", bn: "কোটেশন", color: "#0284c7" },
  sales_return: { en: "SALES RETURN INVOICE", bn: "বিক্রয় ফেরত ইনভয়েস", color: "#d97706" },
  big_chick: { en: "BIG CHICK VOUCHER", bn: "বড় মুরগি জমা ভাউচার", color: "#b45309" },
  big_chick_supplier_deposit: { en: "BIG CHICK BUYER RECEIPT", bn: "বড় মুরগি ক্রেতা জমা রশিদ", color: "#059669" },
  big_chick_supplier_withdraw: { en: "BIG CHICK BUYER WITHDRAW VOUCHER", bn: "বড় মুরগি ক্রেতা উত্তোলন ভাউচার", color: "#dc2626" },
  adjustment: { en: "STOCK ADJUSTMENT MEMO", bn: "স্টক অ্যাডজাস্টমেন্ট মেমো", color: "#7c3aed" },
};

export const escapeHtmlStr = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const getDocType = (type) => PRINT_DOC_TYPES[type] || PRINT_DOC_TYPES.deposit;

const bdStamp = (d, withTime = true) => {
  if (!d) return "-";
  try {
    return new Date(d).toLocaleString("en-GB", {
      timeZone: "Asia/Dhaka",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      ...(withTime ? { hour: "2-digit", minute: "2-digit", hour12: true } : {}),
    });
  } catch {
    return String(d);
  }
};

export const bdNowStamp = () => bdStamp(new Date());

// ONE shared print typography for every memo / voucher (screen preview = print = PDF), used by
// PrintDoc (in-page memos), printA4Memo (iframe vouchers) and the receipt modals.
//  - Sizes are px (never rem), so the app's root font size can never shrink a printout.
//  - --pd-k is the body text scale the one-page fit lowers (header / footer keep their size, --pd-hk,
//    unless nothing else helps); max(11px, ...) keeps every text >= 11px.
//  - Weights: 400 / 500 / 600 / 700 only (the bundled weights). .pd-sb = client "semi-bold" (600).
//  - Colors are NOT set here for memo content: each memo keeps its own (screen) colors.
// No @page here: the print engine adds "@page { size: A4; margin: 0 }" only while a memo prints.
export const PRINT_DOC_CSS = `
.pd-sheet {
  --pd-k: 1;
  --pd-hk: 1; /* header / footer scale: only lowered as the very last fit step */
  --pd-fs-sm: max(11px, calc(12px * var(--pd-k)));
  --pd-fs: max(11px, calc(13px * var(--pd-k)));
  --pd-fs-md: max(11px, calc(15px * var(--pd-k)));
  --pd-fs-lg: max(11px, calc(17px * var(--pd-k)));
  --pd-fs-xl: max(11px, calc(19px * var(--pd-k)));
  --pd-fs-2xl: max(11px, calc(22px * var(--pd-k)));
  box-sizing: border-box; display: flex; flex-direction: column; width: 100%; background: #fff; color: #1e293b;
  font-family: "Inter", "Hind Siliguri", "Segoe UI", system-ui, sans-serif;
  font-size: var(--pd-fs-sm); line-height: 1.45;
}
.pd-sheet *, .pd-sheet *::before, .pd-sheet *::after { box-sizing: border-box; }
.pd-sheet .font-mono, .pd-sheet .pd-mono { font-family: ui-monospace, "Cascadia Mono", Consolas, monospace; }
/* Tailwind text sizes inside a memo resolve to the SAME px on screen and on paper */
.pd-sheet .text-xs, .pd-sheet .text-\\[10px\\], .pd-sheet .text-\\[11px\\], .pd-sheet .text-\\[12px\\] { font-size: var(--pd-fs-sm); }
.pd-sheet .text-sm { font-size: var(--pd-fs); }
.pd-sheet .text-base { font-size: var(--pd-fs-md); }
.pd-sheet .text-lg { font-size: var(--pd-fs-lg); }
.pd-sheet .text-xl { font-size: var(--pd-fs-xl); }
.pd-sheet .text-2xl, .pd-sheet .text-3xl { font-size: var(--pd-fs-2xl); }
/* 800 / 900 are not bundled: render them as the real 700 (never a faked / fallback weight) */
.pd-sheet .font-black, .pd-sheet .font-extrabold { font-weight: 700; }

/* -- Header (identical on every memo; English shop name = Sale size + 2px) -- */
.pd-head { position: relative; text-align: center; padding-bottom: 8px; border-bottom: 3px solid var(--pd-accent, #0f172a); margin-bottom: 10px; }
/* Memo logo: 3-column header [logo slot | centered text | logo slot]. The logo sits in the chosen corner
   slot, the other slot stays empty, so the shop name is always exactly centered. No logo -> plain centered header. */
.pd-head.has-logo { display: grid; grid-template-columns: calc(96px * var(--pd-hk)) 1fr calc(96px * var(--pd-hk)); align-items: center; column-gap: 10px; }
.pd-head-text { grid-column: 2; min-width: 0; }
.pd-logo-slot { display: flex; align-items: center; min-width: 0; }
.pd-logo-slot.left { grid-column: 1; grid-row: 1; justify-content: flex-start; }
.pd-logo-slot.right { grid-column: 3; grid-row: 1; justify-content: flex-end; }
.pd-logo-box { width: calc(96px * var(--pd-hk)); height: calc(96px * var(--pd-hk)); border-radius: 14px; border: 1px solid #e5e7eb; background: #fff; overflow: hidden; box-shadow: 0 1px 3px rgba(15, 23, 42, .08); display: flex; align-items: center; justify-content: center; flex: none; }
.pd-logo-box img { display: block; width: 100%; height: 100%; object-fit: contain; border: 0; background: none; }
/* print / PDF: ~25mm box, no shadow */
.pd-sheet.pd-print-root .pd-head.has-logo { grid-template-columns: calc(25mm * var(--pd-hk)) 1fr calc(25mm * var(--pd-hk)); }
.pd-sheet.pd-print-root .pd-logo-box { width: calc(25mm * var(--pd-hk)); height: calc(25mm * var(--pd-hk)); box-shadow: none; }
@media print {
  .pd-sheet.pd-black-print .pd-doc-pill {
    color: #ffffff !important;
  }

  .pd-sheet.pd-black-print table thead th {
    color: #ffffff !important;
  }

  .pd-head.has-logo {
    grid-template-columns: calc(25mm * var(--pd-hk)) 1fr calc(25mm * var(--pd-hk));
  }

  .pd-logo-box {
    width: calc(25mm * var(--pd-hk));
    height: calc(25mm * var(--pd-hk));
    box-shadow: none;
  }
}
@media screen and (max-width: 640px) {
  .pd-sheet:not(.pd-print-root) .pd-head.has-logo { grid-template-columns: 56px 1fr 56px; column-gap: 6px; }
  .pd-sheet:not(.pd-print-root) .pd-logo-box { width: 56px; height: 56px; border-radius: 10px; }
}
.pd-brand-bn { font-size: max(11px, calc(32px * var(--pd-hk))); font-weight: 700; color: #0f172a; line-height: 1.2; }
.pd-brand-en {
  font-family: Arial, sans-serif !important;
  font-size: max(11px, calc(17px * var(--pd-hk)));
  font-weight: 700 !important;
  color: #000000 !important;
  opacity: 1 !important;
  letter-spacing: 0;
  margin-top: 1px;
  -webkit-font-smoothing: antialiased;
}
.pd-brand-line {
  font-family: "Hind Siliguri", "Noto Sans Bengali", sans-serif;
  font-size: max(13px, calc(16px * var(--pd-hk)));
  font-weight: 700 !important;
  color: #000000 !important;
  opacity: 1 !important;
  line-height: 1.6;
  margin-top: 4px;
  letter-spacing: 0;
}

.pd-brand-line.strong {
  font-family: "Hind Siliguri", "Noto Sans Bengali", sans-serif;
  font-weight: 700 !important;
  color: #000000 !important;
  opacity: 1 !important;
}

.pd-doc-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 12px; }
.pd-doc-pill { background: var(--pd-accent, #0f172a); color: #fff; font-weight: 700; font-size: max(11px, calc(14px * var(--pd-hk))); letter-spacing: .6px; text-transform: uppercase; padding: 6px 18px; border-radius: 999px; }
.pd-doc-meta { text-align: right; font-size: max(11px, calc(12.5px * var(--pd-hk))); font-weight: 600; color: #334155; line-height: 1.5; }
.pd-doc-meta .code { font-family: ui-monospace, "Cascadia Mono", Consolas, monospace; font-weight: 600; font-size: var(--pd-fs-md); color: #0f172a; }
.pd-body { flex: 1 1 auto; }

/* -- Body: one size + weight per kind of field, the same on every memo -- */
.pd-sb { font-weight: 600 !important; }
.pd-info { font-size: var(--pd-fs); font-weight: 600; }
.pd-label { font-weight: 600; }
.pd-party-name { font-size: var(--pd-fs-lg); font-weight: 600; }
.pd-code-val { font-family: ui-monospace, "Cascadia Mono", Consolas, monospace; font-size: var(--pd-fs-md); font-weight: 600; }
.pd-items th { font-size: var(--pd-fs-sm); font-weight: 600; }
.pd-items td { font-size: var(--pd-fs-sm); }
.pd-items .pd-item-name { font-weight: 600; }
.pd-items th { overflow-wrap: normal; word-break: normal; hyphens: none; }
.pd-items :is(td, th):is(.text-right, .text-center, .pd-num) { white-space: nowrap; } /* amounts / qty never split */
.pd-items .pd-sub { font-size: var(--pd-fs-sm); font-weight: 400; }
.pd-totals { font-size: var(--pd-fs); }
.pd-totals .pd-row { font-weight: 600; }
.pd-grand { font-size: var(--pd-fs-lg); font-weight: 600; }
.pd-grand-val { font-size: var(--pd-fs-xl); font-weight: 600; }
.pd-words { font-size: var(--pd-fs-md); font-weight: 700; margin-top: 4px; }
.pd-box-title { font-size: var(--pd-fs-md); font-weight: 700; margin-top: 10px; }
.pd-final { font-size: var(--pd-fs-md); font-weight: 700; }
.pd-note { font-size: var(--pd-fs); }
.pd-amount { font-size: var(--pd-fs-2xl); font-weight: 700; }
.pd-amount-label { font-size: var(--pd-fs); font-weight: 600; }
.pd-detail { width: 100%; border-collapse: collapse; font-size: var(--pd-fs); }
.pd-detail td { padding: 5px 8px; vertical-align: top; }
.pd-detail td.pd-dl {
  font-weight: 700 !important;
  color: #000000 !important;
  opacity: 1 !important;
  white-space: nowrap;
  width: 38%;
}.pd-detail td.pd-dv { font-weight: 600; }
/* Customer Payment Receipt - Full Black */
.pd-sheet .pd-doc-pill,
.pd-sheet .pd-doc-meta,
.pd-sheet .pd-doc-meta .code,
.pd-sheet .pd-amount,
.pd-sheet .pd-amount-label,
.pd-sheet .pd-grand,
.pd-sheet .pd-grand-val {
  color: #000000 !important;
  font-weight: 700 !important;
  opacity: 1 !important;
  border-color: #000000 !important;
}

/* Full black borders */
.pd-sheet .pd-head,
.pd-sheet .pd-strip,
.pd-sheet .pd-detail,
.pd-sheet .pd-detail td,
.pd-sheet .pd-items,
.pd-sheet .pd-items th,
.pd-sheet .pd-items td {
  border-color: #000000 !important;
}
  .pd-sheet .pd-doc-pill {
  color: #ffffff !important;
}

/* -- Footer -- */
.pd-foot { margin-top: auto; padding-top: 10px; break-inside: avoid; page-break-inside: avoid; }
.pd-sigs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; text-align: center; font-size: max(11px, calc(12.5px * var(--pd-hk))); color: #1e293b; padding-top: 46px; }
.pd-sigs.two { grid-template-columns: repeat(2, 1fr); }
.pd-sig-line { border-top: 1.5px solid #334155; padding-top: 4px; margin: 0 10px; font-weight: 700; color: #0f172a; line-height: 1.3; }
.pd-thanks { text-align: center; font-family: "Brush Script MT", "Segoe Script", "Lucida Handwriting", "Monotype Corsiva", cursive; font-size: max(11px, calc(30px * var(--pd-hk))); font-weight: 700; color: var(--pd-accent, #0f172a); font-style: italic; letter-spacing: .5px; margin-top: 16px; line-height: 1.2; }
.pd-thanks-sub { display: block; font-family: "Hind Siliguri", sans-serif; font-style: normal; font-size: max(11px, calc(13.5px * var(--pd-hk))); font-weight: 700; color: #0f172a; letter-spacing: 0; margin-top: 2px; }
.pd-strip { margin-top: 8px; padding-top: 6px; border-top: 2.5px solid var(--pd-accent, #0f172a); display: flex; justify-content: space-between; gap: 10px; font-size: 11px; font-weight: 700; color: #0f172a; }

/* -- Sales memo keeps its own (darker) header colors -- */
.pd-sales .pd-brand-en { color: #0f172a; }
.pd-sales .pd-brand-line { color: #1e293b; }
.pd-sales .pd-brand-line.strong { color: #0f172a; }
.pd-sales .pd-doc-meta { color: #0f172a; }
.pd-sales .pd-sig-line { border-top-color: #0f172a; }

/* -- One-page fit, step 1: tighter spacing (text size unchanged) -- */
.pd-sheet[data-fit] { line-height: 1.3; }
.pd-sheet[data-fit] .pd-items .pd-item-name > * { display: inline; }
.pd-sheet[data-fit] .pd-items .pd-sub { margin-left: 6px; }
.pd-sheet[data-fit] .pd-head { padding-bottom: 4px; margin-bottom: 6px; }
.pd-sheet[data-fit] .pd-doc-row { margin-bottom: 6px; }
.pd-sheet[data-fit] .pd-doc-pill { padding: 3px 14px; }
.pd-sheet[data-fit] .pd-body > * + *, .pd-sheet[data-fit] .pd-body .space-y-4 > * + *, .pd-sheet[data-fit] .pd-body .space-y-3 > * + * { margin-top: 6px !important; }
.pd-sheet[data-fit] .pd-body .space-y-2 > * + * { margin-top: 2px !important; }
.pd-sheet[data-fit] .pd-body :is(.mb-4, .mb-6, .mb-3) { margin-bottom: 6px !important; }
.pd-sheet[data-fit] .pd-body :is(.mt-4, .mt-6) { margin-top: 6px !important; }
.pd-sheet[data-fit] .pd-body :is(.p-4, .p-3\\.5, .p-3, .p-5) { padding: 6px 8px !important; }
.pd-sheet[data-fit] .pd-body :is(.gap-6, .gap-4, .gap-8) { gap: 10px !important; }
.pd-sheet[data-fit] .pd-body :is(th, td) { padding-top: 2px !important; padding-bottom: 2px !important; }
.pd-sheet[data-fit] .pd-sigs { padding-top: 28px; }
.pd-sheet[data-fit] .pd-thanks { margin-top: 6px; }
.pd-sheet[data-fit] .pd-strip { margin-top: 4px; padding-top: 4px; }
.pd-sheet[data-fit] .pd-foot { padding-top: 6px; }

/* -- While printing (class set by the print engine, also during the fit measurement) -- */
.pd-sheet.pd-print-root { width: 210mm !important; max-width: none !important; margin: 0 !important; padding: 10mm 12mm !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; }
.pd-sheet.pd-print-root .print\\:hidden { display: none !important; }
.pd-sheet.pd-standalone { width: 210mm; padding: 10mm 12mm; }
@media print {
  .pd-sheet {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

.pd-sheet.pd-black-print,
.pd-sheet.pd-black-print * {
  color: #000000 !important;
  font-weight: 700 !important;
}

  .pd-sheet table {
    width: 100% !important;
    max-width: 100% !important;
    table-layout: auto;
  }

  .pd-sheet td,
  .pd-sheet th {
    overflow-wrap: break-word;
  }

  .pd-sheet tr {
    break-inside: avoid;
  }
}
  .pd-footer {
  width: 100%;
  text-align: center !important;
  display: block;
  box-sizing: border-box;
  margin-left: 0 !important;
  margin-right: 0 !important;
}
`;

/** Header HTML of memo / voucher: the same for every memo type (the ONE global header). */
export function buildBrandHeaderHtml(brand = null) {
  // `brand` (optional): an unsaved header to preview (settings page)
  const b = brand ? { ...DEFAULT_MEMO_BRAND, ...brand, lines: (brand.lines || []).filter((l) => String(l || "").trim()) } : resolveMemoBrand();
  const pos = b.logoPosition === "right" ? "right" : "left";
  const logoSlot = b.logo
    ? `<div class="pd-logo-slot ${pos}"><div class="pd-logo-box"><img src="${escapeHtmlStr(b.logo)}" alt="" /></div></div>`
    : "";
  const lines = b.lines
    .map((l, i) => `<div class="pd-brand-line${i === 0 ? " strong" : ""}">${escapeHtmlStr(l)}</div>`)
    .join("");
  const mob = mobileLine(b.mobiles);
  const text = `
    ${b.nameBn ? `<div class="pd-brand-bn">${escapeHtmlStr(b.nameBn)}</div>` : ""}
    ${b.nameEn ? `<div class="pd-brand-en">${escapeHtmlStr(b.nameEn)}</div>` : ""}
    ${lines}
    ${mob ? `<div class="pd-brand-line strong">${escapeHtmlStr(mob)}</div>` : ""}`;
  return logoSlot
    ? `
  <div class="pd-head has-logo">
    ${logoSlot}
    <div class="pd-head-text">${text}</div>
  </div>`
    : `
  <div class="pd-head">${text}
  </div>`;
}

export function buildDocHeaderHtml({ type = "deposit", code = "", date = "", metaLines = [], isBn = true }) {
  const t = getDocType(type);
  const metas = (metaLines || [])
    .filter(Boolean)
    .map((l) => `<div>${escapeHtmlStr(l)}</div>`)
    .join("");
  return `${buildBrandHeaderHtml()}
  <div class="pd-doc-row">
    <span class="pd-doc-pill">${escapeHtmlStr(isBn ? `${t.bn} / ${t.en}` : t.en)}</span>
    <div class="pd-doc-meta">
      ${code ? `<div class="code">${escapeHtmlStr(code)}</div>` : ""}
      <div>${escapeHtmlStr(bdStamp(date || new Date()))}</div>
      ${metas}
    </div>
  </div>`;
}

const ROLE_LABELS = {
  super_admin: "Super Admin",
  superadmin: "Super Admin",
  admin: "Admin",
  manager: "Manager",
  staff: "Staff",
  cashier: "Cashier",
  salesman: "Salesman",
};
const prettyRole = (role) => {
  if (!role) return "";
  const r = typeof role === "object" ? role.name || role.roleName || role.title || "" : String(role);
  if (!r || /^[a-f0-9]{24}$/i.test(r)) return ""; // unpopulated Role ref
  return ROLE_LABELS[r.toLowerCase()] || r.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
};
const nameRole = (u) => {
  if (!u || typeof u !== "object") return "";
  const name = u.name || u.fullName || u.username || u.email || "";
  const role = prettyRole(u.roleName) || prettyRole(u.role);
  return name ? (role ? `${name} — ${role}` : name) : "";
};
const currentUser = () => {
  try {
    return JSON.parse(localStorage.getItem("user") || "null");
  } catch {
    return null;
  }
};
const isObjectId = (v) => /^[a-f0-9]{24}$/i.test(String(v || ""));

/**
 * "Prepared By" text for printed receipts / vouchers. Never prints a raw MongoDB ObjectId:
 * populated users become "Name — Role"; a bare id (unpopulated ref) uses `fallbackName`, or the
 * logged-in user ONLY when that id is their own (printing a receipt they just created). Someone
 * else's unresolved id prints blank - never the name of whoever is reprinting it.
 */
export function resolvePreparedBy(createdBy, fallbackName = "") {
  if (createdBy && typeof createdBy === "object") return nameRole(createdBy);
  const s = String(createdBy || "").trim();
  if (!s || isObjectId(s)) {
    if (fallbackName && !isObjectId(fallbackName)) return fallbackName;
    const me = currentUser();
    return s && me && String(me._id || me.id || "") === s ? nameRole(me) : "";
  }
  return s;
}

export function buildDocFooterHtml({ type = "deposit", code = "", signatures, createdBy = "", isBn = true }) {
  const t = getDocType(type);
  createdBy = resolvePreparedBy(createdBy);
  const sigs =
    signatures && signatures.length
      ? signatures
      : [
          createdBy ? `${isBn ? "প্রস্তুতকারী" : "Prepared By"} (${createdBy})` : isBn ? "প্রস্তুতকারী" : "Prepared By",
          isBn ? "ক্যাশিয়ার / গ্রহীতা" : "Cashier / Receiver",
          isBn ? "অনুমোদনকারী" : "Authorized Signatory",
        ];
  return `
  <div class="pd-foot">
    <div class="pd-sigs ${sigs.length === 2 ? "two" : ""}">
      ${sigs.map((s) => `<div><div class="pd-sig-line">${escapeHtmlStr(s)}</div></div>`).join("")}
    </div>
<div style="width: 100%; display: block; text-align: center !important; margin: 8px 0; position: relative; left: 0;">
  <span class="font-neco" style="display: block; width: 100%; text-align: center !important; font-size: 15px; font-weight: 700; color: #000;">
    Thank you for your business
  </span>
  ${isBn ? `<span style="display: block; width: 100%; text-align: center !important; font-size: 13px; font-weight: 700; color: #000;">ধন্যবাদ আবার আসবেন</span>` : ""}
</div>
   <div class="pd-strip">
      <span>${escapeHtmlStr(PRINT_BRAND.system)} • ${escapeHtmlStr(t.en)}${code ? ` • ${escapeHtmlStr(code)}` : ""}</span>
      <span>${isBn ? "প্রিন্ট (BD):" : "Printed (BD):"} ${escapeHtmlStr(bdNowStamp())}</span>
    </div>
  </div>`;
}

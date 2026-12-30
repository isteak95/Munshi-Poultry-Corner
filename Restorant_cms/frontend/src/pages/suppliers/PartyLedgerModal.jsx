import React, { useState, useEffect } from "react";
import useMemoBrandVersion from "../../utils/useMemoBrands.js";
import TableScroll from "../../components/common/TableScroll.jsx";
import ScrollTabs from "../../components/common/ScrollTabs.jsx";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchCustomerLedger,
  fetchSupplierLedger,
  fetchCustomerPayments,
  fetchSupplierPayments,
} from "../../store/slices/partySlice.js";
import toast from "react-hot-toast";
import { bdDateTime } from "../../utils/bdTime.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { PRINT_DOC_CSS, buildDocHeaderHtml, buildDocFooterHtml } from "../../utils/printBrand.js";
import { formatContactBalance, partyBalanceParts } from "../../utils/balanceUtils.js";
import { LEDGER_TYPE_GROUPS, matchesLedgerGroup } from "../../utils/ledgerGroups.js";
import PartyTxnRowActions from "../../components/common/PartyTxnRowActions.jsx";
import {
  X,
  Download,
  Printer,
  FileText,
  ArrowDownLeft,
  ArrowUpRight,
  Receipt,
  BookOpen,
  Calendar,
  Layers,
  ChevronRight,
  ChevronDown,
  Search,
  RotateCcw,
} from "lucide-react";

// Date / Time columns are always rendered in Bangladesh time (Asia/Dhaka)
const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka", day: "2-digit", month: "2-digit", year: "numeric" }) : "-";
const fmtTime = (d) =>
  d ? new Date(d).toLocaleTimeString("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hour12: true }) : "-";

// Payment-history labels per PartyPayment category
const PAYMENT_CATEGORY_LABELS = {
  DuePayment: { bn: "বাকি সমন্বয়", en: "Due Settlement" },
  ReturnDuePayment: { bn: "ফেরত সমন্বয়", en: "Return Due Settlement" },
  AdvancePayment: { bn: "অগ্রিম জমা", en: "Advance" },
  BalanceAdd: { bn: "ব্যালেন্স যোগ", en: "Balance Add" },
  BalanceWithdraw: { bn: "ব্যালেন্স উত্তোলন", en: "Balance Withdraw" },
  CustomerTransferIn: { bn: "ট্রান্সফার গ্রহণ", en: "Transfer In" },
  CustomerTransferOut: { bn: "ট্রান্সফার প্রদান", en: "Transfer Out" },
  Discount: { bn: "সার্বিক ছাড়", en: "Overall Discount" },
};
const paymentCategoryLabel = (category, isBn) => {
  const l = PAYMENT_CATEGORY_LABELS[category] || PAYMENT_CATEGORY_LABELS.ReturnDuePayment;
  return isBn ? l.bn : l.en;
};

export default function PartyLedgerModal({
  party,
  partyType = "Supplier",
  initialTab = "ledger",
  isOpen,
  onClose,
  onRefresh,
}) {
  useMemoBrandVersion();
  const dispatch = useDispatch();
  const { activeLedger, ledgerLoading, partyPayments } = useSelector((state) => state.party);
  const { t, isBn } = useLanguage();

  const [activeTab, setActiveTab] = useState(initialTab || "ledger");
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [isPrintStatementOpen, setIsPrintStatementOpen] = useState(false);
  const [fSearch, setFSearch] = useState("");
  const [fFrom, setFFrom] = useState("");
  const [fTo, setFTo] = useState("");
  const [fCategory, setFCategory] = useState("all");
  const [fMethod, setFMethod] = useState("all");
  const [fDirection, setFDirection] = useState("all");
  const [expandedRows, setExpandedRows] = useState({}); // ledger rows whose line details are open
  const toggleRow = (key) => setExpandedRows((prev) => ({ ...prev, [key]: !prev[key] }));

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab, isOpen]);

  useEffect(() => {
    if (isOpen && party?._id) {
      if (partyType === "Customer") {
        dispatch(fetchCustomerLedger(party._id));
        dispatch(fetchCustomerPayments(party._id));
      } else {
        dispatch(fetchSupplierLedger(party._id));
        dispatch(fetchSupplierPayments(party._id));
      }
    }
  }, [isOpen, party?._id, partyType, dispatch]);

  // While the printable statement is open, isolate it for printing (see "LEDGER STATEMENT" block in
  // index.css): the body class strips the app shell / ledger modal from the print flow and the
  // injected @page gives the statement a true A4 portrait box, so it prints as one compact page.
  // Done in an effect (not only on the button) so Ctrl+P from the preview behaves identically.
  useEffect(() => {
    if (!isPrintStatementOpen) return undefined;
    const style = document.createElement("style");
    style.id = "ledger-statement-page-style";
    style.textContent = "@media print { @page { size: A4 portrait; margin: 4mm !important; } }";
    document.head.appendChild(style);
    document.body.classList.add("print-ledger-statement");
    return () => {
      document.body.classList.remove("print-ledger-statement");
      style.remove();
    };
  }, [isPrintStatementOpen]);

  if (!isOpen || !party) return null;

  const isCustomer = partyType === "Customer";
  // Big Chick suppliers use the supplier endpoints but are statemented like customers
  // (API: ledgerSign "customer" -> + = supplier owes us, Debit = Big Chick / withdraw).
  const isBigChick = !isCustomer && (partyType === "BigChickSupplier" || party?.supplierType === "big_chick");
  const customerLike = isCustomer || isBigChick;
  const partyName = party.name || party.customerName || party.supplierName || "Party";
  const partyCode = party.customerCode || party.supplierCode || "N/A";
  // The row object handed in by the list can be stale (e.g. right after a payment made inside this
  // modal). Once the ledger has loaded, the freshly saved party from the API is used, so the header,
  // the list row and the statement's closing balance always show the same figure.
  const ledgerParty = activeLedger?.supplier || activeLedger?.customer || null;
  const liveParty = ledgerParty && String(ledgerParty._id) === String(party._id) ? ledgerParty : party;
  const ledgerLoadedForParty = !!ledgerParty && String(ledgerParty._id) === String(party._id);
  const allLedgerEntries = ledgerLoadedForParty ? activeLedger?.ledger || [] : [];
  // Header "Current Balance" = the ledger's closing balance. Until it has loaded, the list row's
  // partyBalanceParts() figure (the same ledger closing balance the Customer List column shows).
  const balanceKind = isCustomer ? "customer" : isBigChick ? "big_chick_supplier" : "supplier";
  const headerNet = ledgerLoadedForParty && activeLedger?.closingBalance !== undefined
    ? Number(activeLedger.closingBalance) || 0
    : partyBalanceParts(party, balanceKind).net;
  const rawDue = Math.max(0, headerNet);
  const partyAdvance = Math.max(0, -headerNet);
  const currentBal = formatContactBalance(Math.max(0, headerNet), Math.max(0, -headerNet), isBn);
  const openingShown = ledgerLoadedForParty && activeLedger?.initialOpeningBalance !== undefined
    ? Math.abs(Number(activeLedger.initialOpeningBalance) || 0)
    : liveParty.openingBalance || 0;
  const allPayments = partyPayments || [];

  const dhakaDay = (d) => {
    if (!d) return null;
    const dt = new Date(d);
    return isNaN(dt) ? null : dt.toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
  };
  const inDateRange = (d) => {
    if (!fFrom && !fTo) return true;
    const day = dhakaDay(d);
    if (!day) return false;
    if (fFrom && day < fFrom) return false;
    if (fTo && day > fTo) return false;
    return true;
  };
  const term = fSearch.trim().toLowerCase();

  const ledgerMethods = [...new Set(allLedgerEntries.map((r) => r.method).filter((m) => m && m !== "-"))].sort();
  const paymentMethods = [...new Set(allPayments.map((p) => p.paymentTypeName).filter(Boolean))].sort();

  const ledgerEntries = allLedgerEntries.filter((r) => {
    if (!matchesLedgerGroup(r.category, fCategory)) return false;
    if (fMethod !== "all" && r.method !== fMethod) return false;
    if (!inDateRange(r.date)) return false;
    if (term) {
      const hay = `${r.code || ""} ${r.referenceNo || ""} ${r.type || ""} ${r.category || ""} ${r.description || ""} ${r.paymentMethod || ""} ${r.note || ""}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });

  const filteredPayments = allPayments.filter((p) => {
    if (fDirection !== "all" && p.direction !== fDirection) return false;
    if (fMethod !== "all" && p.paymentTypeName !== fMethod) return false;
    if (!inDateRange(p.paymentDate)) return false;
    if (term) {
      const hay = `${p.paymentCode || ""} ${p.category || ""} ${p.paymentTypeName || ""} ${p.accountName || ""} ${p.referenceNo || ""} ${p.note || ""}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });

  const filtersActive = !!term || !!fFrom || !!fTo || fCategory !== "all" || fDirection !== "all" || fMethod !== "all";
  const resetFilters = () => {
    setFSearch("");
    setFFrom("");
    setFTo("");
    setFCategory("all");
    setFDirection("all");
    setFMethod("all");
  };

  // After an individual Edit / Delete: reload ledger + payments and the parent list
  const refreshAfterChange = () => {
    if (partyType === "Customer") {
      dispatch(fetchCustomerLedger(party._id));
      dispatch(fetchCustomerPayments(party._id));
    } else {
      dispatch(fetchSupplierLedger(party._id));
      dispatch(fetchSupplierPayments(party._id));
    }
    if (onRefresh) onRefresh();
  };


  const handlePrintReceipt = (payment) => {
    setSelectedReceipt(payment);
  };

  // Calculate totals for ledger statement
  const netDue = rawDue - partyAdvance;
  // Column mapping per party type. The API books a CUSTOMER sale on `debit` and a SUPPLIER purchase on
  // `credit` (supplier ledger: positiveSide = "credit"). The first amount column is always the "owed"
  // side (Sale / Purchase) and the second the "paid" side, so suppliers read credit first, then debit.
  const dueKey = customerLike ? "debit" : "credit";
  const paidKey = customerLike ? "credit" : "debit";
  const dueAmt = (row) => Number(row?.[dueKey]) || 0;
  const paidAmt = (row) => Number(row?.[paidKey]) || 0;
  const totalDebit = ledgerEntries.reduce((sum, item) => sum + dueAmt(item), 0); // Sale / Purchase side
  const totalCredit = ledgerEntries.reduce((sum, item) => sum + paidAmt(item), 0); // Paid / Return side
  // Closing balance always reflects the latest unfiltered ledger entry
  const latestRunBal =
    allLedgerEntries.length > 0
      ? Number(allLedgerEntries[allLedgerEntries.length - 1]?.runningBalance ?? 0)
      : netDue;
  const closingBalFormatted = formatContactBalance(
    Math.max(0, latestRunBal),
    Math.max(0, -latestRunBal),
    isBn
  );

  // DISPLAY ORDER ONLY: the API returns the ledger oldest-first because the running balance, the
  // opening row and the end-of-day balances are computed chronologically. The screen table and the
  // printed statement show it NEWEST FIRST by reversing a copy; every total / balance above still uses
  // the untouched chronological arrays (allLedgerEntries / ledgerEntries).
  const displayLedgerEntries = [...ledgerEntries].reverse();

  // CSV export of the ledger: same rows (current filters), same order and same columns as the table,
  // including the Payment Method / Payment Type column ("From Balance", "Cash / From Balance" ...).
  const dueHeader = isCustomer
    ? (isBn ? "বিক্রয় / দাবি (৳)" : "Sale / Debit (৳)")
    : isBigChick
      ? (isBn ? "বড় মুরগি / উত্তোলন (৳)" : "Big Chick / Debit (৳)")
      : (isBn ? "ক্রয় / দেনা (৳)" : "Purchase / Credit (৳)");
  const paidHeader = customerLike
    ? (isBn ? "জমা / আদায় (৳)" : "Paid / Credit (৳)")
    : (isBn ? "পরিশোধ (৳)" : "Paid / Debit (৳)");
  const balanceText = (bal) => {
    const n = Number(bal) || 0;
    const amt = Math.abs(n).toFixed(2);
    if (n < 0) return `${amt} (${isBn ? "অগ্রিম জমা" : "Advance Credit"})`;
    if (n > 0) return `${amt} (${isBn ? "বাকি" : "Due"})`;
    return `0.00 (${isBn ? "পরিশোধিত" : "Settled"})`;
  };
  const handleExportLedgerCSV = () => {
    if (displayLedgerEntries.length === 0) {
      toast.error(isBn ? "এক্সপোর্ট করার মতো কোনো এন্ট্রি নেই" : "No ledger entries to export");
      return;
    }
    const headers = [
      "#",
      isBn ? "তারিখ" : "Date",
      isBn ? "সময় (BD)" : "Time (BD)",
      isBn ? "রেফারেন্স / কোড" : "Ref / Code",
      isBn ? "ধরন" : "Type",
      isBn ? "বিবরণ" : "Particulars",
      isBn ? "পেমেন্ট মেথড" : "Payment Method",
      dueHeader,
      paidHeader,
      isBn ? "অবশিষ্ট জের / ব্যালেন্স" : "Balance",
      isBn ? "মন্তব্য" : "Note",
    ];
    const rows = displayLedgerEntries.map((row, idx) => [
      row.serial ?? idx + 1,
      fmtDate(row.date),
      fmtTime(row.date),
      row.code || "",
      row.type || "",
      row.description || "",
      row.method && row.method !== "-" ? row.method : "",
      dueAmt(row) > 0 ? dueAmt(row).toFixed(2) : "",
      paidAmt(row) > 0 ? paidAmt(row).toFixed(2) : "",
      balanceText(row.runningBalance),
      row.note || "",
    ]);
    rows.push([]);
    rows.push(["", "", "", "", "", isBn ? "মোট" : "Total", "", totalDebit.toFixed(2), totalCredit.toFixed(2), balanceText(latestRunBal), ""]);
    const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const title = [
      `${isCustomer ? (isBn ? "গ্রাহক খতিয়ান" : "Customer Ledger") : isBigChick ? (isBn ? "বড় মুরগি ক্রেতা খতিয়ান" : "Big Chick Buyer Ledger") : (isBn ? "মহাজন খতিয়ান" : "Supplier Ledger")}: ${partyName} (${partyCode})`,
    ];
    const csv = [title, headers, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
    // BOM so Excel opens Bangla text correctly
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ledger_${String(partyCode || partyName).replace(/[^\w-]+/g, "_")}_${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(isBn ? "CSV ডাউনলোড হয়েছে" : "Ledger CSV downloaded");
  };

  // Print density: ledger rows + "end-of-day" rows decide how compact the A4 statement is, so a typical
  // statement (up to ~38 printed rows) stays on ONE page. Longer ones flow to extra pages cleanly.
  const statementPrintRows = ledgerEntries.length + ledgerEntries.filter((r) => r.isDayEnd).length;
  const statementDensity = statementPrintRows <= 28 ? "normal" : statementPrintRows <= 38 ? "tight" : "ultra";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-4 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-lg shadow-2xl w-[98vw] sm:w-[96vw] max-w-[1600px] max-h-[94vh] flex flex-col overflow-hidden border border-[#d2d6de]">
        {/* Header */}
        <div className="bg-[#3c8dbc] text-white px-5 py-3.5 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2.5">
            <BookOpen className="w-5 h-5 text-white" />
            <div>
              <h3 className="text-base font-bold leading-tight">
                {isCustomer
                  ? isBn ? "গ্রাহক খতিয়ান ও হালখাতা" : "Customer Ledger & Account Statement"
                  : isBigChick
                    ? isBn ? "বড় মুরগি ক্রেতা খতিয়ান" : "Big Chick Buyer Ledger & Statement"
                    : isBn ? "মহাজন খতিয়ান হিসাব" : "Supplier Ledger & Statement"}
              </h3>
              <p className="text-xs text-blue-100 font-medium">
                {partyName} ({partyCode}) | {party.mobile || (isBn ? "মোবাইল নম্বর নেই" : "No Mobile")}
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setIsPrintStatementOpen(true)}
              className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded text-xs font-semibold flex items-center space-x-1.5 transition border border-white/20"
              title={isBn ? "খতিয়ান প্রিন্ট করুন" : "Print Full Statement"}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isBn ? "🖨️ খতিয়ান প্রিন্ট" : "🖨️ Print Statement"}</span>
            </button>
            <button
              type="button"
              onClick={handleExportLedgerCSV}
              className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded text-xs font-semibold flex items-center space-x-1.5 transition border border-white/20"
              title={isBn ? "খতিয়ান CSV এক্সপোর্ট করুন" : "Export Ledger as CSV"}
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
            <button
              onClick={onClose}
              type="button"
              className="p-1 text-white/80 hover:text-white rounded hover:bg-white/10 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Party Summary Sub-header */}
        <div className="bg-[#f9fafc] px-4 sm:px-6 py-2.5 border-b border-[#d2d6de] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs sm:text-sm">
          <div>
            <span className="text-slate-500 block text-xs">{isBn ? "আইডি / কোড" : "ID / Code"}</span>
            <span className="font-mono font-bold text-slate-800">{partyCode}</span>
          </div>
          <div>
            <span className="text-slate-500 block text-xs">{isBn ? "ঠিকানা" : "Address"}</span>
            <span className="font-medium text-slate-800 truncate block">
              {party.address || party.city || (isBn ? "ঠিকানা দেওয়া নেই" : "N/A")}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block text-xs">{isBn ? "অবশিষ্ট সাবেক বাকি" : "Remaining Opening Balance"}</span>
            <span className="font-semibold text-slate-900 tabular-nums">
              ৳ {openingShown.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block text-xs">{isBn ? "বর্তমান হিসাব অবস্থা" : "Current Balance"}</span>
            <span className={`font-black tabular-nums text-sm sm:text-base ${currentBal.badgeClass}`}>
              {currentBal.dueText} <span className="text-xs font-semibold">({currentBal.label})</span>
            </span>
          </div>
        </div>

        {/* Tab Switcher */}
        <ScrollTabs className="bg-white border-b border-[#d2d6de] px-2 sm:px-6 gap-1 sm:gap-4 shrink-0">
          <button
            type="button"
            data-active={activeTab === "ledger"}
            onClick={() => setActiveTab("ledger")}
            className={`py-2.5 px-3 flex items-center space-x-2 text-xs sm:text-sm font-semibold border-b-2 transition cursor-pointer ${activeTab === "ledger"
              ? "border-[#3c8dbc] text-[#3c8dbc]"
              : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>{isBn ? "📒 পূর্ণাঙ্গ খতিয়ান বিবরণী" : "📒 Account Ledger Statement"}</span>
            <span className="text-xs bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-full font-mono">
              {ledgerEntries.length}
            </span>
          </button>
          <button
            type="button"
            data-active={activeTab === "payments"}
            onClick={() => setActiveTab("payments")}
            className={`py-2.5 px-3 flex items-center space-x-2 text-xs sm:text-sm font-semibold border-b-2 transition cursor-pointer ${activeTab === "payments"
              ? "border-[#3c8dbc] text-[#3c8dbc]"
              : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
          >
            <Receipt className="w-4 h-4" />
            <span>{isBn ? "📜 পেমেন্ট রসিদ হিস্ট্রি" : "📜 Payment Receipts History"}</span>
            <span className="text-xs bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded-full font-mono">
              {filteredPayments.length}
            </span>
          </button>
        </ScrollTabs>

        {/* Filters (shared by Ledger & Payments tabs) */}
        <div className="px-3 sm:px-5 py-2.5 border-b border-[#d2d6de] bg-white print:hidden shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-center">
            <div className="relative lg:col-span-2">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <input
                type="text"
                value={fSearch}
                onChange={(e) => setFSearch(e.target.value)}
                placeholder={isBn ? "কোড, বিবরণ, নোট খুঁজুন..." : "Search code, particulars, note..."}
                className="w-full pl-8 pr-2 py-1.5 text-xs border border-[#d2d6de] rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
              />
            </div>
            {activeTab === "ledger" ? (
              <select
                value={fCategory}
                onChange={(e) => setFCategory(e.target.value)}
                className="w-full px-2 py-1.5 text-xs border border-[#d2d6de] rounded bg-white focus:ring-1 focus:ring-[#3c8dbc] outline-none"
              >
                <option value="all">{isBn ? "সব ধরন" : "All Types"}</option>
                {LEDGER_TYPE_GROUPS.map((g) => (
                  <option key={g.value} value={g.value}>{g.label}</option>
                ))}
              </select>
            ) : (
              <select
                value={fDirection}
                onChange={(e) => setFDirection(e.target.value)}
                className="w-full px-2 py-1.5 text-xs border border-[#d2d6de] rounded bg-white focus:ring-1 focus:ring-[#3c8dbc] outline-none"
              >
                <option value="all">{isBn ? "ইন ও আউট" : "In & Out"}</option>
                <option value="In">{isBn ? "প্রাপ্ত (In)" : "Received (In)"}</option>
                <option value="Out">{isBn ? "প্রদত্ত (Out)" : "Paid (Out)"}</option>
              </select>
            )}
            <select
              value={fMethod}
              onChange={(e) => setFMethod(e.target.value)}
              className="w-full px-2 py-1.5 text-xs border border-[#d2d6de] rounded bg-white focus:ring-1 focus:ring-[#3c8dbc] outline-none"
            >
              <option value="all">{isBn ? "সব পেমেন্ট মেথড" : "All Payment Methods"}</option>
              {(activeTab === "ledger" ? ledgerMethods : paymentMethods).map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <div className="flex items-center gap-1 sm:col-span-2 lg:col-span-2">
              <DateFilterInput
                value={fFrom}
                max={fTo || undefined}
                onChange={(e) => setFFrom(e.target.value)}
                aria-label="From date"
                className="w-full px-2 py-1.5 text-xs border border-[#d2d6de] rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
              />
              <span className="text-slate-400 text-xs">–</span>
              <DateFilterInput
                value={fTo}
                min={fFrom || undefined}
                onChange={(e) => setFTo(e.target.value)}
                aria-label="To date"
                className="w-full px-2 py-1.5 text-xs border border-[#d2d6de] rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
              />
              {filtersActive && (
                <button
                  type="button"
                  onClick={resetFilters}
                  title={isBn ? "ফিল্টার রিসেট" : "Reset filters"}
                  className="shrink-0 p-1.5 border border-[#d2d6de] rounded bg-white hover:bg-slate-100 text-slate-600"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* TAB 1: LEDGER STATEMENT */}
        {activeTab === "ledger" && (
          <div className="flex-1 overflow-y-auto p-3 sm:p-5 flex flex-col space-y-4">
            {ledgerLoading ? (
              <div className="flex items-center justify-center py-16 text-slate-400">
                <span className="inline-block animate-spin mr-2">⏳</span> {isBn ? "খতিয়ান লোড হচ্ছে..." : "Loading Ledger..."}
              </div>
            ) : (
              <>
                {/* Total Summary: TOP on screen. The printed / PDF statement keeps it at the END. */}
                <div className="border border-slate-300 rounded-sm bg-[#edf2f7] shrink-0">
                  <div className="px-3 py-1.5 border-b border-slate-300 text-xs font-bold uppercase tracking-wider text-slate-800">
                    {isBn ? "সর্বমোট হিসাব" : "Total Summary"}
                    {filtersActive && (
                      <span className="ml-2 normal-case font-medium text-slate-500">
                        ({isBn ? "ফিল্টার করা এন্ট্রি অনুযায়ী" : "for the filtered entries"})
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-300 text-xs sm:text-sm">
                    <div className="px-3 py-2 flex sm:block items-center justify-between">
                      <span className="block text-xs text-slate-600">
                        {isCustomer
                          ? (isBn ? "মোট বিক্রয় / দাবি" : "Total Sale / Debit")
                          : isBigChick
                            ? (isBn ? "মোট বড় মুরগি / উত্তোলন" : "Total Big Chick / Withdraw (Debit)")
                            : (isBn ? "মোট ক্রয় / দেনা" : "Total Purchase / Credit")}
                      </span>
                      <span className="font-bold text-rose-700 tabular-nums">
                        ৳ {totalDebit.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="px-3 py-2 flex sm:block items-center justify-between">
                      <span className="block text-xs text-slate-600">
                        {customerLike
                          ? (isBn ? "মোট জমা / আদায়" : "Total Paid / Credit")
                          : (isBn ? "মোট পরিশোধ" : "Total Paid / Debit")}
                      </span>
                      <span className="font-bold text-emerald-700 tabular-nums">
                        ৳ {totalCredit.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="px-3 py-2 flex sm:block items-center justify-between">
                      <span className="block text-xs text-slate-600">{isBn ? "অবশিষ্ট জের / ব্যালেন্স" : "Closing Balance"}</span>
                      <span className={`font-black tabular-nums ${closingBalFormatted.badgeClass}`}>
                        {closingBalFormatted.dueText} ({closingBalFormatted.label})
                      </span>
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto border border-[#d2d6de] rounded-sm">
                  <TableScroll><table className="w-full text-left text-xs sm:text-sm border-collapse min-w-250">
                    <thead className="bg-[#f4f6f9] text-slate-700 font-bold border-b border-[#d2d6de]">
                      <tr>
                        <th className="px-3 py-2.5 w-10 text-center">#</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">
                          {isBn ? "তারিখ ও সময় (BD)" : "Date & Time (BD)"}
                        </th>
                        <th className="px-3 py-2.5 whitespace-nowrap">{isBn ? "রেফারেন্স / কোড" : "Ref / Code"}</th>
                        <th className="px-3 py-2.5">{isBn ? "বিবরণ" : "Particulars"}</th>
                        <th className="px-3 py-2.5 whitespace-nowrap">
                          Product Details
                        </th>
                        <th className="px-3 py-2.5 whitespace-nowrap">{isBn ? "পেমেন্ট মেথড" : "Payment Method"}</th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap text-rose-700">
                          {isCustomer
                            ? (isBn ? "বিক্রয় / দাবি (৳)" : "Sale / Debit (৳)")
                            : isBigChick
                              ? (isBn ? "বড় মুরগি / উত্তোলন (৳)" : "Big Chick / Debit (৳)")
                              : (isBn ? "ক্রয় / দেনা (৳)" : "Purchase / Credit (৳)")}
                        </th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap text-emerald-700">
                          {customerLike
                            ? (isBn ? "জমা / আদায় (৳)" : "Paid / Credit (৳)")
                            : (isBn ? "পরিশোধ (৳)" : "Paid / Debit (৳)")}
                        </th>
                        <th className="px-3 py-2.5 text-right whitespace-nowrap text-slate-900">
                          {isBn ? "অবশিষ্ট জের / ব্যালেন্স" : "Balance"}
                        </th>
                        <th className="px-3 py-2.5">{isBn ? "মন্তব্য" : "Note"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200">
                      {ledgerEntries.length > 0 ? (
                        displayLedgerEntries.map((row, idx) => {
                          const isInitial = row.category === "Initial";
                          const isBuyback = row.category === "Buyback";
                          const isPayment = row.category === "Payment" || row.category === "Party Due";
                          const isAdvance = row.category === "Advance";
                          const isReturn = row.category === "Return";

                          let badgeClass = "bg-slate-100 text-slate-700 border-slate-200";
                          if (isInitial) badgeClass = "bg-amber-50 text-amber-800 border-amber-200";
                          else if (isBuyback) badgeClass = "bg-purple-50 text-purple-800 border-purple-200";
                          else if (isPayment) badgeClass = "bg-emerald-50 text-emerald-800 border-emerald-200";
                          else if (isAdvance) badgeClass = "bg-cyan-50 text-cyan-800 border-cyan-200";
                          else if (isReturn) badgeClass = "bg-rose-50 text-rose-800 border-rose-200";
                          else if (row.category === "Big Chick") badgeClass = "bg-amber-50 text-amber-800 border-amber-300";
                          else if (row.category === "Discount") badgeClass = "bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200";

                          const detailRows = row.details?.rows || [];
                          const rowKey = `${row.serial ?? idx}-${row.code || ""}`;
                          const isExpanded = !!expandedRows[rowKey];

                          const runBal = Number(row.runningBalance || 0);

                          const dayEnd = row.isDayEnd
                            ? formatContactBalance(Math.max(0, Number(row.dayClosingBalance) || 0), Math.max(0, -(Number(row.dayClosingBalance) || 0)), isBn)
                            : null;

                          return (
                            <React.Fragment key={idx}>
                              {/* Newest-first: a day's closing balance sits ABOVE that day's rows */}
                              {dayEnd && (
                                <tr className="bg-amber-50/70 border-y border-amber-200">
                                  <td colSpan={6} className="px-3 py-1.5 text-right text-xs font-bold text-amber-900 uppercase tracking-wide">
                                    {isBn ? "দিনের শেষ ব্যালেন্স" : "End-of-day balance"} — {fmtDate(row.date)}
                                  </td>
                                  <td colSpan={3} className={`px-3 py-1.5 text-right text-xs font-black tabular-nums ${dayEnd.badgeClass}`}>
                                    {dayEnd.dueText} ({dayEnd.label})
                                  </td>
                                  <td className="bg-amber-50/70"></td>
                                </tr>
                              )}
                              <tr className="hover:bg-cyan-50/20 transition">
                                <td className="px-3 py-2.5 text-center text-gray-400 font-medium">{row.serial ?? idx + 1}</td>
                                <td className="px-3 py-2.5 whitespace-nowrap text-gray-700 font-semibold">
                                  <div>{fmtDate(row.date)}</div>
                                  <div className="text-gray-500 font-mono text-xs mt-0.5">
                                    {fmtTime(row.date)}
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 font-mono text-cyan-800 font-bold whitespace-nowrap">
                                  {row.code || "-"}
                                </td>
                                <td className="px-3 py-2.5">
                                  <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold border mr-2 ${badgeClass}`}>
                                    {row.type}
                                  </span>
                                  <span className="text-gray-800 font-medium">{row.description}</span>
                                  {row.bigChick && (
                                    <div className="mt-1 grid grid-cols-2 xl:grid-cols-4 gap-x-3 gap-y-0.5 text-[11px] text-amber-900 bg-amber-50/60 border border-amber-200 rounded px-2 py-1">
                                      <span><b>{isBn ? "কাস্টমার" : "Customer"}:</b> {row.bigChick.customerName || "-"}</span>
                                      <span><b>{isBn ? "বিক্রয় তারিখ" : "Sell Date"}:</b> {fmtDate(row.bigChick.sellDate)}</span>
                                      <span><b>{isBn ? "পিস" : "Pieces"}:</b> {row.bigChick.pieces}</span>
                                      <span><b>{isBn ? "ওজন" : "Weight"}:</b> {row.bigChick.weightKg} kg</span>
                                      <span><b>{isBn ? "মান / বিবরণ" : "Quality"}:</b> {row.bigChick.description || "-"}</span>
                                      <span><b>{isBn ? "দর" : "Rate"}:</b> ৳{Number(row.bigChick.rate).toLocaleString()}</span>
                                      <span><b>{isBn ? "মেমো নং" : "Memo No"}:</b> {row.bigChick.memoCode}</span>
                                      <span><b>{isBn ? "মেমো তৈরি" : "Memo Created"}:</b> {fmtDate(row.bigChick.memoDate)}</span>
                                    </div>
                                  )}
                                  {detailRows.length > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => toggleRow(rowKey)}
                                      className="ml-2 inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded hover:bg-amber-100 cursor-pointer"
                                    >
                                      {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                      {isBn ? "বিস্তারিত" : "Details"} ({detailRows.length})
                                    </button>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 whitespace-pre-line text-xs font-semibold text-gray-900 min-w-37.5">
                                  {row.productDetails || "—"}
                                </td>
                                <td className="px-3 py-2.5 whitespace-nowrap text-xs font-semibold text-slate-600">
                                  {row.method && row.method !== "-" ? row.method : "—"}
                                </td>
                                <td className="px-3 py-2.5 text-right font-bold tabular-nums text-rose-700 whitespace-nowrap">
                                  {dueAmt(row) > 0 ? dueAmt(row).toLocaleString(undefined, { minimumFractionDigits: 2 }) : "-"}
                                </td>
                                <td className="px-3 py-2.5 text-right font-bold tabular-nums text-emerald-700 whitespace-nowrap">
                                  {paidAmt(row) > 0 ? paidAmt(row).toLocaleString(undefined, { minimumFractionDigits: 2 }) : "-"}
                                </td>
                                <td className="px-3 py-2.5 text-right font-black tabular-nums whitespace-nowrap bg-slate-50/60">
                                  {runBal < 0 ? (
                                    <span className="text-emerald-700">
                                      ৳ {Math.abs(runBal).toLocaleString(undefined, { minimumFractionDigits: 2 })} ({isBn ? "অগ্রিম জমা" : "Advance Credit"})
                                    </span>
                                  ) : runBal > 0 ? (
                                    <span className="text-rose-700">
                                      ৳ {runBal.toLocaleString(undefined, { minimumFractionDigits: 2 })} ({isBn ? "বাকি" : "Due"})
                                    </span>
                                  ) : (
                                    <span className="text-emerald-700">
                                      ৳ 0.00 ({isBn ? "পরিশোধিত" : "Settled"})
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-xs text-gray-500 min-w-40 max-w-70 whitespace-normal wrap-break-word">
                                  {row.note || "-"}
                                </td>
                              </tr>
                              {/* Big Chick: full line-by-line details, shown only on demand */}
                              {isExpanded && detailRows.length > 0 && (
                                <tr className="bg-amber-50/40">
                                  <td colSpan={3}></td>
                                  <td colSpan={7} className="px-3 py-2">
                                    <TableScroll><table className="w-full max-w-3xl text-xs border border-amber-200 bg-white">
                                      <thead className="bg-amber-100/70 text-amber-900">
                                        <tr>
                                          <th className="px-2 py-1 w-8 text-center">#</th>
                                          <th className="px-2 py-1 text-left">{isBn ? "বিবরণ / ব্যাচ / জাত" : "Description / Batch"}</th>
                                          <th className="px-2 py-1 text-right">{isBn ? "পিস" : "Pieces"}</th>
                                          <th className="px-2 py-1 text-right">{isBn ? "ওজন (কেজি)" : "Weight (kg)"}</th>
                                          <th className="px-2 py-1 text-right">{isBn ? "দর" : "Rate"}</th>
                                          <th className="px-2 py-1 text-right">{isBn ? "চার্জ" : "Charge"}</th>
                                          <th className="px-2 py-1 text-right">{isBn ? "মোট (৳)" : "Total (৳)"}</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-amber-100">
                                        {detailRows.map((d, di) => (
                                          <tr key={di}>
                                            <td className="px-2 py-1 text-center text-gray-400">{di + 1}</td>
                                            <td className="px-2 py-1 text-gray-800">
                                              {d.description || "-"}
                                              {d.note ? <span className="text-gray-400"> — {d.note}</span> : null}
                                            </td>
                                            <td className="px-2 py-1 text-right tabular-nums">{d.pieces}</td>
                                            <td className="px-2 py-1 text-right tabular-nums">{d.weightKg}</td>
                                            <td className="px-2 py-1 text-right tabular-nums">{Number(d.rate).toLocaleString()}</td>
                                            <td className="px-2 py-1 text-right tabular-nums">{d.charge ? Number(d.charge).toLocaleString() : "-"}</td>
                                            <td className="px-2 py-1 text-right tabular-nums font-semibold">
                                              {Number(d.total).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                      <tfoot className="bg-amber-50 font-bold text-amber-900 border-t border-amber-200">
                                        <tr>
                                          <td colSpan={2} className="px-2 py-1 text-right">{isBn ? "মোট" : "Total"}</td>
                                          <td className="px-2 py-1 text-right tabular-nums">{row.details.totalPieces}</td>
                                          <td className="px-2 py-1 text-right tabular-nums">{row.details.totalKg}</td>
                                          <td colSpan={2}></td>
                                          <td className="px-2 py-1 text-right tabular-nums">
                                            {Number(row.details.grandTotal).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                          </td>
                                        </tr>
                                      </tfoot>
                                    </table></TableScroll>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={10} className="px-4 py-12 text-center text-gray-400">
                            {isBn ? "কোনো খতিয়ান বা লেনদেন রেকর্ড পাওয়া যায়নি" : "No ledger transactions recorded"}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table></TableScroll>
                </div>
              </>
            )}
          </div>
        )}

        {/* TAB 2: PAYMENTS LIST */}
        {activeTab === "payments" && (
          <div className="flex-1 overflow-y-auto p-3 sm:p-5 flex flex-col space-y-4">
            <div className="overflow-x-auto border border-[#d2d6de] rounded-sm">
              <TableScroll><table className="w-full text-left text-xs sm:text-sm border-collapse min-w-180">
                <thead className="bg-[#f4f6f9] text-slate-700 font-semibold border-b border-[#d2d6de]">
                  <tr>
                    <th className="px-3.5 py-2.5 w-10 text-center">#</th>
                    <th className="px-3.5 py-2.5">{isBn ? "তারিখ" : "Date"}</th>
                    <th className="px-3.5 py-2.5">{isBn ? "রশিদ কোড" : "Payment Code"}</th>
                    <th className="px-3.5 py-2.5">{isBn ? "খাত / ধরন" : "Category / Type"}</th>
                    <th className="px-3.5 py-2.5">{isBn ? "মাধ্যম ও অ্যাকাউন্ট" : "Method & Account"}</th>
                    <th className="px-3.5 py-2.5 text-right">{isBn ? "পরিমাণ" : "Amount"}</th>
                    <th className="px-3.5 py-2.5">{isBn ? "রেফারেন্স ও মন্তব্য" : "Reference / Note"}</th>
                    <th className="px-3.5 py-2.5 text-center">{isBn ? "অ্যাকশন" : "Action"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {filteredPayments.length > 0 ? (
                    filteredPayments.map((p, idx) => {
                      const isIn = p.direction === "In";
                      return (
                        <tr key={p._id || idx} className="hover:bg-slate-50 transition">
                          <td className="px-3.5 py-2.5 text-center text-gray-500">{idx + 1}</td>
                          <td className="px-3.5 py-2.5 font-medium whitespace-nowrap">
                            {p.paymentDate ? new Date(p.paymentDate).toLocaleString("en-GB", { hour12: true }) : "-"}
                            {/* Created by + Created at (BD time) */}
                            <span className="block text-[10px] text-gray-400 font-normal">
                              {(typeof p.createdBy === "object" ? p.createdBy?.name : p.createdBy) || "-"}
                              {p.createdAt ? ` · ${bdDateTime(p.createdAt)}` : ""}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 font-mono text-cyan-800 font-semibold whitespace-nowrap">
                            {p.paymentCode}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${isIn
                                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                : "bg-rose-50 text-rose-800 border border-rose-200"
                                }`}
                            >
                              {isIn ? (
                                <ArrowDownLeft className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                              ) : (
                                <ArrowUpRight className="w-3.5 h-3.5 mr-1 text-rose-600" />
                              )}
                              {paymentCategoryLabel(p.paymentCategory, isBn)}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 text-gray-700 whitespace-nowrap">
                            <span className="font-medium">{p.paymentTypeName || "Cash"}</span>
                            {p.paymentCategory !== "Discount" && p.accountName && (
                              <span className="text-gray-400 block text-xs">({p.accountName})</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-bold text-gray-900 whitespace-nowrap">
                            <span className={isIn ? "text-emerald-700" : "text-rose-700"}>
                              {isIn ? "+" : "-"} ৳ {p.amount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                            </span>
                          </td>
                          <td className="px-3.5 py-2.5 text-gray-600 max-w-xs truncate">
                            {p.referenceInvoiceNo ? `Ref: ${p.referenceInvoiceNo} ` : ""}
                            {p.note || "-"}
                          </td>
                          <td className="px-3.5 py-2.5 text-center">
                            <div className="flex items-center justify-center space-x-2">
                              <button
                                type="button"
                                onClick={() => handlePrintReceipt(p)}
                                title={isBn ? "রশিদ প্রিন্ট করুন" : "Print Voucher Receipt"}
                                className="p-1 text-cyan-600 hover:text-cyan-800 hover:bg-cyan-50 rounded transition cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                              {/* Individual Edit / Delete (server flags: editable / memo / advance link) */}
                              <PartyTxnRowActions
                                item={p}
                                partyType={isCustomer ? "Customer" : "Supplier"}
                                onChanged={refreshAfterChange}
                                isBn={isBn}
                                compact
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-gray-400">
                        {isBn ? "কোনো পেমেন্ট রসিদ পাওয়া যায়নি" : "No Payment Records Found"}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table></TableScroll>
            </div>
          </div>
        )}

        {/* Modal Footer */}
        <div className="bg-[#f9fafc] px-4 sm:px-6 py-3 border-t border-[#d2d6de] flex items-center justify-between text-xs sm:text-sm">
          <div className="text-slate-600 font-medium flex items-center flex-wrap gap-1.5">
            <span>{isBn ? "মোট খতিয়ান এন্ট্রি: " : "Total Entries: "}</span>
            <span className="font-bold text-slate-800">{ledgerEntries.length}</span>
            <span className="mx-2">|</span>
            <span>{isBn ? "মোট হিসাব অবস্থা: " : "Total Net Balance: "}</span>
            <span className={`font-bold ${closingBalFormatted.badgeClass}`}>
              {closingBalFormatted.dueText} ({closingBalFormatted.label})
            </span>
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setIsPrintStatementOpen(true)}
              className="px-4 py-2 bg-[#00a65a] hover:bg-[#008d4c] text-white font-semibold rounded shadow-xs transition flex items-center space-x-1.5"
            >
              <Printer className="w-4 h-4" />
              <span>প্রিন্ট স্টেটমেন্ট</span>
            </button>
            <button
              type="button"
              onClick={handleExportLedgerCSV}
              className="px-4 py-2 bg-[#3c8dbc] hover:bg-[#367fa9] text-white font-semibold rounded shadow-xs transition flex items-center space-x-1.5"
            >
              <Download className="w-4 h-4" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded border border-[#d2d6de] transition shadow-xs"
            >
              বন্ধ করুন
            </button>
          </div>
        </div>
      </div>

      {/* FULL PRINTABLE LEDGER STATEMENT MODAL */}
      {isPrintStatementOpen && (
        <div className="fixed inset-0 z-60 flex items-start justify-center bg-black/75 p-2 sm:p-4 overflow-y-auto">          <div
          id="ledger-statement-print"
          data-density={statementDensity}
          className="bg-white rounded-lg shadow-2xl w-full max-w-4xl p-6 sm:p-8 space-y-4 text-xs text-gray-900 border border-gray-300 relative print:p-0 print:border-none print:shadow-none print:w-full print:max-w-none"
        >
          {/* Header / Actions for screen */}
          <div className="sticky top-0 z-30 bg-white flex items-center justify-between pb-3 border-b border-gray-200 print:hidden">              <div className="font-bold text-base text-gray-800 flex items-center space-x-2">
            <FileText className="w-5 h-5 text-[#3c8dbc]" />
            <span>খতিয়ান হিসাব বিবরণী প্রিন্ট প্রিভিউ (Print Preview)</span>
          </div>
            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded flex items-center space-x-1.5 shadow-sm"
              >
                <Printer className="w-4 h-4" />
                <span>এখনই প্রিন্ট করুন</span>
              </button>
              <button
                type="button"
                onClick={() => setIsPrintStatementOpen(false)}
                className="p-1.5 text-gray-400 hover:text-gray-600 rounded hover:bg-gray-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Printable Document Body */}
          <div className="ls-body space-y-4 print:space-y-3">
            {/* Shared brand header */}
            <style>{`
  ${PRINT_DOC_CSS}

 /* =========================================
   PARTY LEDGER - LOGO SIZE
========================================= */

.ls-banner .pd-logo-box {
  width: 20mm !important;
  height: 20mm !important;
}

.ls-banner .pd-head.has-logo {
  grid-template-columns: 25mm 1fr 15mm !important;
}


/* =========================================
   PARTY LEDGER - SHOP NAME
========================================= */

.ls-banner .pd-head .pd-brand-bn,
.ls-banner .pd-brand-bn {
  font-size: 25px !important;
  line-height: 1.2 !important;
  color: #000000 !important;
  font-weight: 900 !important;
}

.ls-banner .pd-head .pd-brand-en,
.ls-banner .pd-brand-en {
  font-size: 18px !important;
  line-height: 1.2 !important;
  color: #000000 !important;
  font-weight: 900 !important;
}


/* =========================================
   PARTY LEDGER - HEADER DETAILS
========================================= */

.ls-banner .pd-head,
.ls-banner .pd-head * {
  color: #000000 !important;
  font-weight: 900 !important;
}

.ls-banner .pd-doc-meta > div,
.ls-banner .pd-doc-meta > div:last-child {
  color: #000000 !important;
  font-weight: 900 !important;
}


/* =========================================
   PARTY LEDGER - GRAND TOTAL
========================================= */

.ls-body .ls-table tfoot,
.ls-body .ls-table tfoot * {
  color: #000000 !important;
  -webkit-text-fill-color: #000000 !important;
  font-weight: 900 !important;
}


/* =========================================
   PARTY LEDGER - ALL SUMMARY DETAILS
   Opening Due, Total Bill, Total Received
========================================= */

.ls-body .ls-summary-box > div,
.ls-body .ls-summary-box > div * {
  color: #000000 !important;
  -webkit-text-fill-color: #000000 !important;
  font-weight: 900 !important;
}


/* =========================================
   PARTY LEDGER - CURRENT BALANCE
========================================= */

.ls-body .ls-summary-box > div:last-child,
.ls-body .ls-summary-box > div:last-child * {
  color: #000000 !important;
  -webkit-text-fill-color: #000000 !important;
  font-weight: 900 !important;
}
/* =========================================
   PARTY LEDGER - CURRENT BALANCE TEXT FIX
========================================= */

.ls-body .ls-summary-box > div:last-child {
  line-height: 1.6 !important;
  padding-top: 3px !important;
  padding-bottom: 3px !important;
  overflow: visible !important;
}

.ls-body .ls-summary-box > div:last-child * {
  line-height: 1.6 !important;
  overflow: visible !important;
}
  /* PRODUCT DETAILS - ONE PRODUCT PER LINE */
.ls-table .ls-product-cell {
  white-space: pre-line !important;
  overflow-wrap: anywhere !important;
  word-break: normal !important;
  line-height: 1.4 !important;
  vertical-align: top !important;
}

/* PAYMENT METHOD - PREVENT LETTER-BY-LETTER WRAPPING */
.ls-table .ls-payment-cell {
  white-space: normal !important;
  overflow-wrap: normal !important;
  word-break: normal !important;
  min-width: 18mm !important;
  vertical-align: top !important;
  line-height: 1.4 !important;
}

`}</style>

            <div className="ls-banner font-bold text-black"
              dangerouslySetInnerHTML={{ __html: buildDocHeaderHtml({ type: "ledger", metaLines: [isCustomer ? "গ্রাহক খতিয়ান ও হালখাতা বিবরণী (CUSTOMER LEDGER STATEMENT)" : isBigChick ? "বড় মুরগি ক্রেতা খতিয়ান (BIG CHICK BUYER STATEMENT)" : "মহাজন খতিয়ান বিবরণী (SUPPLIER STATEMENT)"] }) }}
            />

            {/* Party Information Banner */}
            <div className="ls-party grid grid-cols-2 gap-4 bg-gray-50 p-3 rounded border border-gray-300 text-xs font-semibold text-gray-900">
              <div>
                <p>
                  <span className="font-bold text-gray-900">নাম / প্রতিষ্ঠান:</span>{" "}
                  <strong className="font-semibold text-gray-950 text-sm">{partyName}</strong>
                </p>

                <p>
                  <span className="font-bold text-gray-900">পার্টি কোড:</span>{" "}
                  <strong className="font-semibold text-gray-950 font-mono">{partyCode}</strong>
                </p>

                <p>
                  <span className="font-bold text-gray-900">মোবাইল:</span>{" "}
                  <strong className="font-semibold text-gray-950">{party.mobile || "N/A"}</strong>
                </p>
              </div>

              <div className="text-right">
                <p>
                  <span className="font-bold text-gray-900">প্রিন্ট তারিখ:</span>{" "}
                  <strong className="font-semibold text-gray-950">
                    {new Date().toLocaleDateString("en-GB")}
                  </strong>
                </p>

                <p>
                  <span className="font-bold text-gray-900">ঠিকানা:</span>{" "}
                  <strong className="font-semibold text-gray-950">
                    {party.address || party.city || "N/A"}
                  </strong>
                </p>

                <p>
                  <span className="font-bold text-gray-900">ব্যবসার ধরণ:</span>{" "}
                  <strong className="font-semibold text-gray-950">
                    {isBigChick ? "Big Chick Buyer" : party.businessType || "Poultry"}
                  </strong>
                </p>
              </div>
            </div>

            {/* Statement Table */}
            <TableScroll><table className="ls-table w-full text-left text-xs border-collapse border border-gray-300">
              <thead>
                <tr className="bg-gray-100 text-gray-800 border-b border-gray-300">
                  <th className="p-2 border border-gray-300 w-8 text-center">#</th>
                  <th className="p-2 border border-gray-300">তারিখ & সময় (BD)</th>
                  <th className="p-2 border border-gray-300">রেফারেন্স নং</th>
                  <th className="p-2 border border-gray-300">মেমোর বিবরণ</th>
                  <th className="p-2 border border-gray-300 text-center">পণ্যের বিবরণ</th>
                  <th className="p-2 border border-gray-300">পেমেন্ট মেথড</th>
                  <th className="p-2 border border-gray-300 text-right">{isCustomer ? "ডেবিট / বিক্রয়" : isBigChick ? "বড় মুরগি / উত্তোলন" : "ক্রয় / প্রাপ্য"}</th>
                  <th className="p-2 border border-gray-300 text-right">{customerLike ? "ক্রেডিট / জমা" : "পরিশোধ"}</th>
                  <th className="p-2 border border-gray-300 text-right">বাকি জের (৳)</th>
                </tr>
              </thead>
              <tbody>
                {/* PRINT / PDF ORDER: ascending (oldest first, opening row on top) - the on-screen table
                      above stays descending (newest first). */}
                {ledgerEntries.map((row, i) => {
                  const de = row.isDayEnd
                    ? formatContactBalance(Math.max(0, Number(row.dayClosingBalance) || 0), Math.max(0, -(Number(row.dayClosingBalance) || 0)), true)
                    : null;
                  return (
                    <React.Fragment key={i}>
                      <tr className="border-b border-gray-200">
                        <td className="p-1.5 border border-gray-300 text-center font-bold">{row.serial ?? i + 1}</td>
                        <td className="p-1.5 border border-gray-300 whitespace-nowrap font-bold">
                          <div className="text-black font-bold">{fmtDate(row.date)}</div>
                          <div className="text-black font-bold text-[11px] mt-0.5">
                            {fmtTime(row.date)}
                          </div>
                        </td>
                        <td className="p-1.5 border border-gray-300 text-black font-bold">{row.code || "-"}</td>
                        <td className="p-1.5 border text-black font-bold border-gray-300">
                          {row.description}
                          {row.bigChick && (
                            <div style={{ fontSize: "0.92em", color: "#78350f", fontWeight: "bold" }}>
                              কাস্টমার: {row.bigChick.customerName || "-"} · বিক্রয়: {fmtDate(row.bigChick.sellDate)} · {row.bigChick.pieces} পিস · {row.bigChick.weightKg} কেজি · {row.bigChick.description || "-"} · ৳{Number(row.bigChick.rate).toLocaleString()} · মেমো {row.bigChick.memoCode} ({fmtDate(row.bigChick.memoDate)})
                            </div>
                          )}
                        </td>
                        <td className="p-1.5 border border-gray-300 font-bold text-gray-900 ls-product-cell">
                          {row.productDetails || "—"}
                        </td>
                        <td className="p-1.5 border border-gray-300 font-bold ls-payment-cell">
                          {row.method && row.method !== "-" ? row.method : "—"}
                        </td>
                        <td className="p-1.5 border border-gray-300 text-right font-bold">
                          {dueAmt(row) > 0 ? dueAmt(row).toLocaleString() : "-"}
                        </td>
                        <td className="p-1.5 border border-gray-300 text-right font-bold">
                          {paidAmt(row) > 0 ? paidAmt(row).toLocaleString() : "-"}
                        </td>
                        <td className="p-1.5 border border-gray-300 text-right font-bold">
                          {Number(row.runningBalance) < 0
                            ? `৳ ${Math.abs(row.runningBalance).toLocaleString(undefined, { minimumFractionDigits: 2 })} (অগ্রিম জমা)`
                            : Number(row.runningBalance) > 0
                              ? `৳ ${Number(row.runningBalance).toLocaleString(undefined, { minimumFractionDigits: 2 })} (বাকি)`
                              : "৳ 0.00 (পরিশোধিত)"}
                        </td>
                      </tr>
                      {/* Oldest-first (print / PDF): a day's closing balance sits BELOW that day's rows */}
                      {de && (
                        <tr className="bg-gray-100">
                          <td colSpan={8} className="p-1 border border-gray-300 text-right font-bold">
                            দিনের শেষ ব্যালেন্স — {fmtDate(row.date)}
                          </td>
                          <td className="p-1 border border-gray-300 text-right font-black">
                            {de.dueText} ({de.label})
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-gray-100 font-bold border-t-2 border-gray-400">
                  <td colSpan={6} className="p-2 text-right font-bold">সর্বমোট:</td>
                  <td className="p-2 border border-gray-300 text-right font-bold">৳ {totalDebit.toLocaleString()}</td>
                  <td className="p-2 border border-gray-300 text-right font-bold">৳ {totalCredit.toLocaleString()}</td>
                  <td className={`p-2 border border-gray-300 text-right font-black ${closingBalFormatted.badgeClass}`}>
                    {closingBalFormatted.dueText} ({closingBalFormatted.label})
                  </td>
                </tr>
              </tfoot>
            </table></TableScroll>

            {/* Summary + signatures stay together (never split / orphaned onto their own page) */}
            <div className="ls-footer-block">
              {/* Summary Statement Box */}
              <div className="ls-summary flex justify-end pt-2">
                <div className="ls-summary-box w-72 border border-gray-300 p-2.5 rounded bg-gray-50 space-y-1.5 text-xs">
                  <div className="flex justify-between font-bold">
                    <span>প্রারম্ভিক বকেয়া (Opening Due):</span>
                    <span className="font-semibold">৳ {openingShown.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between font-bold">
                    <span>মোট বিল / চালানের পরিমাণ:</span>
                    <span className="font-semibold">৳ {totalDebit.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between font-bold">
                    <span>মোট জমা / রিসিভ:</span>
                    <span className="font-semibold text-emerald-700">৳ {totalCredit.toLocaleString()}</span>
                  </div>
                  <div className={`flex justify-between border-t border-gray-300 pt-1.5 font-black text-sm  ${closingBalFormatted.badgeClass}`}>
                    <span>{closingBalFormatted.isSurplus ? "বর্তমান অগ্রিম জমা:" : "বর্তমান বকেয়া জের:"}</span>
                    <span>{closingBalFormatted.dueText} ({closingBalFormatted.label})</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        </div>
      )}

      {/* Printable Money Receipt Modal */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/70 p-4">
          <div className="pd-sheet bg-white rounded-lg shadow-2xl w-full max-w-lg p-6 space-y-4 text-xs border border-gray-300 relative print:p-0 print:border-none">
            {/* Action Bar */}
            <div className="flex items-center justify-between pb-3 border-b border-gray-200 print:hidden">
              <span className="font-bold text-gray-700">অফিসিয়াল মানি রসিদ ভাউচার</span>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1 bg-cyan-600 text-white rounded hover:bg-cyan-700 inline-flex items-center space-x-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>রসিদ প্রিন্ট করুন</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedReceipt(null)}
                  className="p-1 text-gray-400 hover:text-gray-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Printable Body */}
            <div className="space-y-4">
              <style>{PRINT_DOC_CSS}</style>
              <div
                dangerouslySetInnerHTML={{ __html: buildDocHeaderHtml({ type: "payments", code: selectedReceipt.paymentCode, date: selectedReceipt.paymentDate, metaLines: [selectedReceipt.direction === "In" ? "MONEY RECEIPT (টাকা জমা রশিদ)" : "PAYMENT VOUCHER (পরিশোধ ভাউচার)"] }) }}
              />

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-gray-500">ভাউচার নং:</span>{" "}
                  <span className="font-mono font-bold text-gray-900">{selectedReceipt.paymentCode}</span>
                </div>
                <div className="text-right">
                  <span className="text-gray-500">তারিখ:</span>{" "}
                  <span className="font-semibold text-gray-900">
                    {new Date(selectedReceipt.paymentDate).toLocaleString("en-GB", { hour12: true })}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500">নাম:</span>{" "}
                  <span className="font-bold text-gray-900">{partyName}</span>
                </div>
                <div className="text-right">
                  <span className="text-gray-500">পার্টি কোড:</span>{" "}
                  <span className="font-mono">{partyCode}</span>
                </div>
              </div>

              <div className="border border-gray-200 rounded p-3 bg-gray-50/50 space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-600">পেমেন্ট ক্যাটাগরি:</span>
                  <span className="font-semibold text-gray-800">
                    {paymentCategoryLabel(selectedReceipt.paymentCategory, true)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">পেমেন্ট মেথড:</span>
                  <span className="font-semibold text-gray-800">{selectedReceipt.paymentTypeName || "Cash"}</span>
                </div>
                {selectedReceipt.accountName && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">অ্যাকাউন্ট:</span>
                    <span className="font-semibold text-gray-800">{selectedReceipt.accountName}</span>
                  </div>
                )}
                {selectedReceipt.note && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">নোট / বিবরণ:</span>
                    <span className="text-gray-700">{selectedReceipt.note}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-gray-300 pt-2 text-sm font-bold text-gray-900">
                  <span>{selectedReceipt.paymentCategory === "Discount" ? "ছাড়ের পরিমাণ:" : "পরিশোধিত টাকার পরিমাণ:"}</span>
                  <span className="text-emerald-700">৳ {selectedReceipt.amount?.toLocaleString()}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

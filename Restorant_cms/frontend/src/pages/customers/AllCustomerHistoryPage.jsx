import React, { useState, useEffect, useMemo, useRef } from "react";
import { CreatedAtCell, createdAtColumn } from "../../utils/createdAtColumn.jsx";
import TableScroll from "../../components/common/TableScroll.jsx";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import { useDispatch, useSelector } from "react-redux";
import { Link, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { fetchAllCustomerHistory, fetchCustomers } from "../../store/slices/partySlice.js";
import {
  Users,
  Search,
  Printer,
  Download,
  ArrowRightLeft,
  FileText,
  TrendingUp,
  RefreshCw,
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  TrendingDown,
} from "lucide-react";
import { todayBD, bdDateTime } from "../../utils/bdTime.js";
import { printCleanTable, printA4Memo } from "../../utils/exportUtils.js";
import { memoShopName, memoBrandAddress, memoBrandMobiles } from "../../utils/printBrand.js";
import PartyTxnRowActions from "../../components/common/PartyTxnRowActions.jsx";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";

const BD = "Asia/Dhaka";
const fmtDate = (d) =>
  d ? new Date(d).toLocaleDateString("en-GB", { timeZone: BD, day: "2-digit", month: "2-digit", year: "numeric" }) : "—";
const fmtTime = (d) =>
  d ? new Date(d).toLocaleTimeString("en-GB", { timeZone: BD, hour: "2-digit", minute: "2-digit", hour12: true }) : "";
const money = (n) => (Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const TYPE_LABELS = {
  Sale: "বিক্রয় চালান (Sales Memo)",
  "Sales Return": "পণ্য ফেরত (Sales Return)",
  "Due Payment": "নগদ বাকি আদায় (Due Payment)",
  "Balance Add": "ব্যালেন্স যোগ (Balance Top-up)",
  "Balance Withdraw": "টাকা ফেরত/উইথড্র (Withdrawal)",
  "Transfer In": "ট্রান্সফার গ্রহণ (Transfer In)",
  "Transfer Out": "ট্রান্সফার প্রদান (Transfer Out)",
  "Advance Booking": "অগ্রিম বুকিং (Advance)",
  "Big Chick": "বড় মুরগি জমা (Big Chick)",
  Discount: "সার্বিক ছাড় (Overall Discount)",
};

const TYPE_BADGE = {
  Sale: "bg-blue-50 text-blue-700 border-blue-200",
  "Due Payment": "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Balance Add": "bg-teal-50 text-teal-700 border-teal-200",
  "Balance Withdraw": "bg-rose-50 text-rose-700 border-rose-200",
  "Transfer In": "bg-indigo-50 text-indigo-700 border-indigo-200",
  "Transfer Out": "bg-purple-50 text-purple-700 border-purple-200",
  "Big Chick": "bg-amber-50 text-amber-800 border-amber-300",
  Discount: "bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200",
};

// Clean one-line details for a row (sales: the item lines; everything else: its description + note)
const detailsOf = (item) => {
  if (item.type === "Sale") return [item.details, item.note].filter(Boolean).join(" | ") || item.description || "";
  return [item.description, item.note].filter(Boolean).join(" — ");
};
const quantityOf = (item) => item.quantityText || "—";

// Which rows get their own Print / PDF button, and how
const canPrintRow = (item) => item.source === "PartyPayment" || item.source === "Sale" || item.source === "SalesReturn";

const printRow = (item) => {
  if (item.source === "Sale") {
    window.open(`/sales/view/${item.sourceId}?print=true`, "_blank", "noopener");
    return;
  }
  if (item.source === "SalesReturn") {
    window.open(`/sales/returns/view/${item.sourceId}`, "_blank", "noopener");
    return;
  }
  if (item.source !== "PartyPayment") return;

  const base = { code: item.code || "", date: item.date, amount: item.amount, note: item.note || "" };
  if (item.type === "Transfer In" || item.type === "Transfer Out") {
    const isOut = item.type === "Transfer Out";
    printA4Memo({
      ...base,
      type: "customer_adjustment",
      amountLabel: "ট্রান্সফারের পরিমাণ (Transferred Amount)",
      fromAccountName: `${isOut ? item.partyName : item.relatedPartyName || "-"} (Sender)`,
      toAccountName: `${isOut ? item.relatedPartyName || "-" : item.partyName} (Receiver)`,
      paymentType: "Internal Transfer",
      referenceNo: item.transferCode || "",
    });
  } else if (item.type === "Discount") {
    printA4Memo({
      ...base,
      type: "customer_adjustment",
      amountLabel: "ছাড়ের পরিমাণ (Discount Amount)",
      partyName: item.partyName,
      paymentType: "সার্বিক ছাড় (Overall Discount) — ক্যাশ বক্স প্রযোজ্য নয়",
      purpose: item.note || "",
      note: "",
    });
  } else {
    const isOut = item.direction === "Out";
    printA4Memo({
      ...base,
      type: isOut ? "customer_refund" : "customer_payment",
      partyName: item.partyName,
      accountName: item.accountName || "",
      paymentType: item.method || "Cash",
      referenceNo: item.referenceInvoiceNo || "",
    });
  }
};

export default function AllCustomerHistoryPage() {
  const dispatch = useDispatch();

  const { customers } = useSelector((state) => state.party);
  const { activeBusiness } = useSelector((state) => state.business);

  const [rawHistory, setHistoryData] = useState([]);
  const [selectedMethod, setSelectedMethod] = useState("all");
  const [expanded, setExpanded] = useState({});
  const [exporting, setExporting] = useState(false);
  const methodOptions = useMemo(
    () => [...new Set(rawHistory.map((h) => h.method).filter((m) => m && m !== "-"))].sort(),
    [rawHistory]
  );
  // Payment method is filtered client-side; type/date/party/search are filtered by the server
  const applyMethod = (rows) => (selectedMethod === "all" ? rows : rows.filter((h) => h.method === selectedMethod));
  const historyData = useMemo(() => applyMethod(rawHistory), [rawHistory, selectedMethod]);
  const [stats, setStats] = useState({
    totalSales: 0,
    totalReceived: 0,
    totalWithdrawn: 0,
    totalTransferred: 0,
    totalTransactions: 0,
  });
  const [loading, setLoading] = useState(false);

  // Filters
  const [search, setSearch] = useState("");
  // ?customerId= (Customer List action menu) opens the history pre-filtered to that customer
  const [searchParams] = useSearchParams();
  const [selectedCustomerId, setSelectedCustomerId] = useState(searchParams.get("customerId") || "");
  const [selectedType, setSelectedType] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [historyWarehouseId, setHistoryWarehouseId] = useState("");

  useEffect(() => {
    dispatch(fetchCustomers({ businessType: activeBusiness !== "all" ? activeBusiness : undefined, warehouseId: historyWarehouseId || undefined }));
  }, [dispatch, activeBusiness, historyWarehouseId]);

  const buildParams = (limit) => ({
    customerId: selectedCustomerId || undefined,
    type: selectedType !== "all" ? selectedType : undefined,
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    search: search.trim() || undefined,
    businessType: activeBusiness !== "all" ? activeBusiness : undefined,
    warehouseId: historyWarehouseId || undefined,
    limit,
  });

  // Only the latest request may fill the table (a late, stale response is ignored)
  const historyReqRef = useRef(0);
  const loadHistory = async () => {
    const reqNo = ++historyReqRef.current;
    setLoading(true);
    try {
      const res = await dispatch(fetchAllCustomerHistory(buildParams(300))).unwrap();
      if (reqNo !== historyReqRef.current) return; // stale
      setHistoryData(res.history || []);
      setExpanded({});
      setStats(
        res.stats || {
          totalSales: 0,
          totalReceived: 0,
          totalWithdrawn: 0,
          totalTransferred: 0,
          totalTransactions: 0,
        }
      );
    } catch (err) {
      if (reqNo === historyReqRef.current) console.error("Failed to load customer history:", err);
    } finally {
      if (reqNo === historyReqRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [selectedCustomerId, selectedType, startDate, endDate, activeBusiness, historyWarehouseId]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadHistory();
  };

  const handleResetFilters = () => {
    setSearch("");
    setSelectedCustomerId("");
    setSelectedType("all");
    setStartDate("");
    setEndDate("");
    setSelectedMethod("all");
  };

  const customerList = Array.isArray(customers) ? customers : customers?.customers || [];

  // Print / PDF / CSV always export the COMPLETE filtered list (the screen shows the latest 300 only)
  const fetchFullFilteredList = async () => {
    const res = await dispatch(fetchAllCustomerHistory(buildParams("all"))).unwrap();
    return applyMethod(res.history || []);
  };

  const handlePrint = async () => {
    setExporting(true);
    try {
      const rows = await fetchFullFilteredList();
      if (rows.length === 0) {
        toast.error("প্রিন্ট করার মতো কোনো রেকর্ড নেই");
        return;
      }
      const totalDebit = rows.reduce((t, r) => t + (Number(r.debit) || 0), 0);
      const totalCredit = rows.reduce((t, r) => t + (Number(r.credit) || 0), 0);
      const customerName = selectedCustomerId
        ? customerList.find((c) => c._id === selectedCustomerId)?.name || "Selected customer"
        : "সকল কাস্টমার (All)";

      printCleanTable({
        title: "সকল কাস্টমারের লেনদেন (All Customer History)",
        subtitle: `মোট রেকর্ড: ${rows.length}`,
        businessName: memoShopName(),
        orientation: "landscape",
        metaLines: [
          { label: "ঠিকানা", value: memoBrandAddress() },
          { label: "যোগাযোগ", value: memoBrandMobiles() },
          { label: "কাস্টমার", value: customerName },
          { label: "ধরন", value: selectedType === "all" ? "সকল (All)" : TYPE_LABELS[selectedType] || selectedType },
          { label: "তারিখ", value: startDate || endDate ? `${startDate || "শুরু"} → ${endDate || "আজ"}` : "সকল তারিখ" },
          { label: "পেমেন্ট মেথড", value: selectedMethod === "all" ? "সকল (All)" : selectedMethod },
          ...(search.trim() ? [{ label: "সার্চ", value: search.trim() }] : []),
        ],
        columns: [
          { header: "তারিখ ও সময়", accessor: "date", render: (r) => `${fmtDate(r.date)} ${fmtTime(r.date)}` },
          { header: "ভাউচার / মেমো", accessor: "code", render: (r) => r.code || "-" },
          { header: "কাস্টমার", accessor: "partyName", align: "left", render: (r) => r.partyName || "-" },
          { header: "ধরন", accessor: "type", align: "left", render: (r) => r.type || "-" },
          { header: "বিবরণ", accessor: "details", align: "left", render: (r) => detailsOf(r) || "-" },
          { header: "পরিমাণ (Qty)", accessor: "quantityText", align: "right", render: (r) => quantityOf(r) },
          { header: "মেথড", accessor: "method", align: "left", render: (r) => r.method || "-" },
          { header: "ডেবিট (৳)", accessor: "debit", align: "right", render: (r) => (r.debit > 0 ? money(r.debit) : "-") },
          { header: "ক্রেডিট (৳)", accessor: "credit", align: "right", render: (r) => (r.credit > 0 ? money(r.credit) : "-") },
          createdAtColumn(),
        ],
        data: rows,
        // one cell per column above (the "#" cell is added by the print engine)
        totals: ["", "", "", "", "", "", "", money(totalDebit), money(totalCredit)],
      });
    } catch (err) {
      toast.error(typeof err === "string" ? err : "প্রিন্ট তৈরি করা যায়নি");
    } finally {
      setExporting(false);
    }
  };

  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const rows = await fetchFullFilteredList();
      if (rows.length === 0) return;
      const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const headers = ["Date", "Time (BD)", "Voucher/Code", "Customer", "Type", "Details", "Quantity", "Method", "Debit", "Credit", "Created at"];
      const lines = rows.map((item) =>
        [
          fmtDate(item.date),
          fmtTime(item.date),
          q(item.code),
          q(item.partyName),
          q(item.type),
          q(detailsOf(item)),
          q(item.quantityText || ""),
          q(item.method),
          item.debit || 0,
          item.credit || 0,
          q(item.createdAt ? bdDateTime(item.createdAt) : ""),
        ].join(",")
      );
      const blob = new Blob(["﻿" + [headers.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `customer_history_${todayBD()}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(typeof err === "string" ? err : "CSV তৈরি করা যায়নি");
    } finally {
      setExporting(false);
    }
  };

  const COLS = 12;

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Users className="w-5 h-5 text-cyan-700" />
            সকল কাস্টমারের সার্বিক লেনদেন (All Customer History)
          </h1>
          <p className="text-xs text-gray-500">
            বিক্রয় মেমো, নগদ আদায়, অগ্রিম জমা, ব্যালেন্স অ্যাড, ট্রান্সফার ও ছাড়ের সর্বজনীন খতিয়ান ও রসিদ
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/customers/adjust-transfer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-cyan-700 hover:bg-cyan-800 rounded transition shadow-2xs"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" /> ব্যালেন্স ও ট্রান্সফার করুন
          </Link>
          <Link
            to="/customers"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition shadow-2xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> কাস্টমার তালিকা
          </Link>
        </div>
      </div>

      {/* 4 Summary Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-gray-500 block">মোট বিক্রয় চালান (Sales)</span>
            <span className="text-base font-bold text-blue-700 font-mono">৳{money(stats.totalSales)}</span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-gray-500 block">মোট আদায় ও জমা (Received)</span>
            <span className="text-base font-bold text-emerald-700 font-mono">৳{money(stats.totalReceived)}</span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-gray-500 block">মোট টাকা ফেরত (Withdrawn)</span>
            <span className="text-base font-bold text-rose-700 font-mono">৳{money(stats.totalWithdrawn)}</span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
            <TrendingDown className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-gray-500 block">মোট কাস্টমার ট্রান্সফার</span>
            <span className="text-base font-bold text-purple-700 font-mono">৳{money(stats.totalTransferred)}</span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center">
            <ArrowRightLeft className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filter Toolbar Card */}
      <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-2xs space-y-3">
        <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-gray-400" />
            <input
              type="text"
              placeholder="মেমো / ভাউচার / কাস্টমার খুঁজুন..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-cyan-600 focus:border-cyan-600 bg-white"
            />
          </div>

          {/* Warehouse filter (Admin / Super Admin; a Manager is locked to their own) */}
          <div>
            <WarehouseSelect
              value={historyWarehouseId}
              onChange={(v) => setHistoryWarehouseId(v)}
              required={false}
              allowEmpty
              emptyLabel="-- সকল গুদাম (All Warehouses) --"
              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-cyan-600 bg-white"
            />
          </div>

          <div>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-cyan-600 focus:border-cyan-600 bg-white"
            >
              <option value="">-- সকল কাস্টমার --</option>
              {customerList.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name || c.customerName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-cyan-600 focus:border-cyan-600 bg-white font-medium"
            >
              <option value="all">-- সকল ট্রানজাকশন টাইপ --</option>
              {Object.entries(TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>

          <div>
            <DateFilterInput
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-cyan-600 focus:border-cyan-600"
            />
          </div>

          <div>
            <DateFilterInput
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-cyan-600 focus:border-cyan-600"
            />
          </div>

          <div>
            <select
              value={selectedMethod}
              onChange={(e) => setSelectedMethod(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-cyan-600 focus:border-cyan-600 bg-white"
            >
              <option value="all">-- সকল পেমেন্ট মেথড --</option>
              {methodOptions.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadHistory}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-gray-100 text-gray-700 hover:bg-gray-200 font-medium cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} /> ফিল্টার রিফ্রেশ
            </button>
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-gray-500 hover:text-gray-800 underline cursor-pointer"
            >
              রিসেট
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-gray-500 font-medium">
              মোট রেকর্ড: <span className="font-bold text-gray-800">{historyData.length}</span>
              {selectedMethod === "all" && stats.totalTransactions > rawHistory.length && (
                <span className="text-gray-400"> / {stats.totalTransactions} (প্রিন্টে সব আসবে)</span>
              )}
            </span>
            <button
              type="button"
              onClick={handlePrint}
              disabled={exporting}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-300 rounded text-gray-700 hover:bg-gray-50 font-medium shadow-2xs cursor-pointer disabled:opacity-60"
            >
              <Printer className="w-3 h-3" /> প্রিন্ট / PDF
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              disabled={exporting}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-300 rounded text-gray-700 hover:bg-gray-50 font-medium shadow-2xs cursor-pointer disabled:opacity-60"
            >
              <Download className="w-3 h-3" /> CSV এক্সপোর্ট
            </button>
          </div>
        </div>
      </div>

      {/* Main History Table */}
      <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <TableScroll><table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-gray-100/80 text-gray-700 font-semibold border-b border-gray-200 uppercase tracking-wider text-[11px]">
                <th className="py-2.5 px-3 w-10 text-center">#</th>
                <th className="py-2.5 px-3">তারিখ ও সময়</th>
                <th className="py-2.5 px-3">ভাউচার / মেমো #</th>
                <th className="py-2.5 px-3">কাস্টমার নাম</th>
                <th className="py-2.5 px-3">ট্রানজাকশন ধরন</th>
                <th className="py-2.5 px-3">বিবরণ</th>
                <th className="py-2.5 px-3 text-right">পরিমাণ (Qty)</th>
                <th className="py-2.5 px-3">মেথড / অ্যাকাউন্ট</th>
                <th className="py-2.5 px-3 text-right">ডেবিট (দেনা+)</th>
                <th className="py-2.5 px-3 text-right">ক্রেডিট (জমা-)</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Created at</th>
                <th className="py-2.5 px-3 text-center">প্রিন্ট / এডিট / ডিলিট</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 text-gray-700">
              {loading ? (
                <tr>
                  <td colSpan={COLS} className="py-8 text-center text-gray-400">
                    লোড হচ্ছে...
                  </td>
                </tr>
              ) : historyData.length === 0 ? (
                <tr>
                  <td colSpan={COLS} className="py-8 text-center text-gray-400">
                    কোনো লেনদেনের রেকর্ড পাওয়া যায়নি।
                  </td>
                </tr>
              ) : (
                historyData.map((item, idx) => {
                  const key = `${item.source || item.type}-${item._id || idx}`;
                  const bcRows = item.bigChick?.rows || [];
                  const isOpen = !!expanded[key];
                  const details = detailsOf(item);

                  return (
                    <React.Fragment key={key}>
                      <tr className="hover:bg-cyan-50/30 transition-colors align-top">
                        <td className="py-2 px-3 text-center font-mono text-gray-400">{idx + 1}</td>
                        <td className="py-2 px-3 font-mono text-gray-600 whitespace-nowrap">
                          <span className="block">{fmtDate(item.date)}</span>
                          <span className="block text-[11px] text-gray-400">{fmtTime(item.date)}</span>
                          {/* Created by + Created at (BD time) */}
                          {(item.createdBy || item.createdAt) && (
                            <span className="block text-[10px] text-gray-400 font-sans whitespace-nowrap">
                              {item.createdBy || "-"}{item.createdAt ? ` · ${bdDateTime(item.createdAt)}` : ""}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono font-semibold text-cyan-800 whitespace-nowrap">
                          {item.source === "Sale" ? (
                            <Link to={`/sales/view/${item.sourceId}`} className="hover:underline">
                              {item.code || "—"}
                            </Link>
                          ) : (
                            item.code || "—"
                          )}
                        </td>
                        <td className="py-2 px-3 font-semibold text-gray-900 whitespace-nowrap">{item.partyName || "—"}</td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 text-[11px] font-bold rounded-full border ${
                              TYPE_BADGE[item.type] || "bg-gray-100 text-gray-700 border-gray-200"
                            }`}
                          >
                            {item.type}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-gray-600 max-w-sm">
                          <span className="line-clamp-2" title={details}>{details || "—"}</span>
                          {bcRows.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setExpanded((p) => ({ ...p, [key]: !p[key] }))}
                              className="mt-1 inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded hover:bg-amber-100 cursor-pointer"
                            >
                              {isOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                              বিস্তারিত ({bcRows.length})
                            </button>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-gray-700 whitespace-nowrap">{quantityOf(item)}</td>
                        <td className="py-2 px-3 text-gray-600 whitespace-nowrap">{item.method || "Cash"}</td>
                        <td className="py-2 px-3 text-right font-mono font-semibold text-rose-700 whitespace-nowrap">
                          {item.debit > 0 ? `৳${money(item.debit)}` : "—"}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-700 whitespace-nowrap">
                          {item.credit > 0 ? `৳${money(item.credit)}` : "—"}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap"><CreatedAtCell value={item.createdAt} /></td>
                        <td className="py-2 px-3 text-center">
                          <div className="inline-flex flex-wrap items-center justify-center gap-1">
                            {canPrintRow(item) ? (
                              <button
                                type="button"
                                onClick={() => printRow(item)}
                                title={item.source === "Sale" ? "ইনভয়েস প্রিন্ট / PDF" : "ভাউচার প্রিন্ট / PDF"}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-cyan-700 bg-white border border-cyan-200 rounded hover:bg-cyan-50 cursor-pointer"
                              >
                                <Printer className="w-3 h-3" /> প্রিন্ট
                              </button>
                            ) : (
                              <span className="text-gray-300">—</span>
                            )}
                            {/* Individual Edit / Delete (deposit, withdraw, transfer, discount, receipt);
                                advance rows -> Advance module, memo payments -> open the memo */}
                            {item.source === "PartyPayment" && (
                              <PartyTxnRowActions item={item} partyType="Customer" onChanged={loadHistory} compact />
                            )}
                            {item.source === "Sale" && (
                              <PartyTxnRowActions
                                item={{ ...item, link: { kind: "Sale", id: item.sourceId, code: item.code } }}
                                partyType="Customer"
                                compact
                              />
                            )}
                          </div>
                        </td>
                      </tr>

                      {/* Big Chick: line-by-line details, opened on demand */}
                      {isOpen && bcRows.length > 0 && (
                        <tr className="bg-amber-50/40">
                          <td colSpan={2}></td>
                          <td colSpan={COLS - 2} className="px-3 py-2">
                            <TableScroll><table className="w-full max-w-3xl text-xs border border-amber-200 bg-white">
                              <thead className="bg-amber-100/70 text-amber-900">
                                <tr>
                                  <th className="px-2 py-1 w-8 text-center">#</th>
                                  <th className="px-2 py-1 text-left">বিবরণ / ব্যাচ / জাত</th>
                                  <th className="px-2 py-1 text-right">পিস</th>
                                  <th className="px-2 py-1 text-right">ওজন (কেজি)</th>
                                  <th className="px-2 py-1 text-right">দর</th>
                                  <th className="px-2 py-1 text-right">চার্জ</th>
                                  <th className="px-2 py-1 text-right">মোট (৳)</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-amber-100">
                                {bcRows.map((d, di) => (
                                  <tr key={di}>
                                    <td className="px-2 py-1 text-center text-gray-400">{di + 1}</td>
                                    <td className="px-2 py-1 text-gray-800">
                                      {d.description || "-"}
                                      {d.note ? <span className="text-gray-400"> — {d.note}</span> : null}
                                    </td>
                                    <td className="px-2 py-1 text-right font-mono">{d.pieces}</td>
                                    <td className="px-2 py-1 text-right font-mono">{d.weightKg}</td>
                                    <td className="px-2 py-1 text-right font-mono">{Number(d.rate).toLocaleString()}</td>
                                    <td className="px-2 py-1 text-right font-mono">{d.charge ? Number(d.charge).toLocaleString() : "-"}</td>
                                    <td className="px-2 py-1 text-right font-mono font-semibold">{money(d.total)}</td>
                                  </tr>
                                ))}
                              </tbody>
                              <tfoot className="bg-amber-50 font-bold text-amber-900 border-t border-amber-200">
                                <tr>
                                  <td colSpan={2} className="px-2 py-1 text-right">মোট</td>
                                  <td className="px-2 py-1 text-right font-mono">{item.bigChick.totalPieces}</td>
                                  <td className="px-2 py-1 text-right font-mono">{item.bigChick.totalKg}</td>
                                  <td colSpan={2}></td>
                                  <td className="px-2 py-1 text-right font-mono">{money(item.bigChick.grandTotal)}</td>
                                </tr>
                              </tfoot>
                            </table></TableScroll>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table></TableScroll>
        </div>
      </div>
    </div>
  );
}

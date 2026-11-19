import React, { useState, useEffect, useMemo, useRef } from "react";
import { CreatedAtCell, createdAtColumn } from "../../utils/createdAtColumn.jsx";
import TableScroll from "../../components/common/TableScroll.jsx";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import { useDispatch, useSelector } from "react-redux";
import { Link, useSearchParams } from "react-router-dom";
import { fetchAllSupplierHistory, fetchSuppliers } from "../../store/slices/partySlice.js";
import {
  Truck,
  Search,
  Calendar,
  Filter,
  Printer,
  Download,
  PlusCircle,
  ArrowDownLeft,
  Receipt,
  FileText,
  DollarSign,
  TrendingUp,
  RefreshCw,
  ArrowLeft,
  TrendingDown,
} from "lucide-react";
import { todayBD, bdDateTime } from "../../utils/bdTime.js";
import { printA4Memo } from "../../utils/exportUtils.js";
import PartyTxnRowActions from "../../components/common/PartyTxnRowActions.jsx";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";

// Which A4 voucher each history row prints as (purchases / returns open their own invoice pages)
const voucherTypeOf = (item) => {
  switch (item.type) {
    case "Supplier Deposit":
      return "big_chick_supplier_deposit";
    case "Supplier Withdraw":
      return "big_chick_supplier_withdraw";
    case "Balance Withdraw":
      return "supplier_receive"; // money received back from the supplier
    case "Big Chick":
      return "big_chick";
    case "Purchase Return":
      return "purchase_return";
    case "Due Payment":
    case "Advance Add":
    default:
      return "supplier_payment";
  }
};

// Each Add / Withdraw / Payment is its own memo with its own Print & PDF (browser "Save as PDF")
const printHistoryVoucher = (item) => {
  printA4Memo({
    type: voucherTypeOf(item),
    code: item.code || "",
    date: item.date,
    amount: Number(item.amount) || 0,
    partyName: item.partyName || "",
    accountName: item.accountName || item.method || "",
    paymentType: item.paymentTypeName || item.method || "Cash",
    note: [item.description, item.note].filter(Boolean).join(" — "),
    referenceNo: item.customerName ? `Customer: ${item.customerName}` : "",
  });
};

export default function AllSupplierHistoryPage() {
  const dispatch = useDispatch();

  const [searchParams] = useSearchParams();
  // Big Chick Buyers are kept separate (Buyer List / Sell List / their own ledger): regular suppliers only
  const supplierTypeParam = "regular";
  const { suppliers } = useSelector((state) => state.party);
  const { activeBusiness } = useSelector((state) => state.business);

  const [rawHistory, setHistoryData] = useState([]);
  const [selectedMethod, setSelectedMethod] = useState("all");
  const methodOptions = useMemo(
    () => [...new Set(rawHistory.map((h) => h.method).filter((m) => m && m !== "-"))].sort(),
    [rawHistory]
  );
  // Payment method is filtered client-side; type/date/party/search are filtered by the server
  const historyData = useMemo(
    () => (selectedMethod === "all" ? rawHistory : rawHistory.filter((h) => h.method === selectedMethod)),
    [rawHistory, selectedMethod]
  );
  const [stats, setStats] = useState({
    totalPurchases: 0,
    totalPaid: 0,
    totalWithdrawn: 0,
    totalTransactions: 0,
  });
  const [loading, setLoading] = useState(false);

  // Filters
  const [search, setSearch] = useState("");
  // ?supplierId= (Supplier List action menu) opens the history pre-filtered to that supplier
  const [selectedSupplierId, setSelectedSupplierId] = useState(searchParams.get("supplierId") || "");
  const [selectedType, setSelectedType] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [historyWarehouseId, setHistoryWarehouseId] = useState("");

  useEffect(() => {
    dispatch(
      fetchSuppliers({
        businessType: activeBusiness !== "all" ? activeBusiness : undefined,
        supplierType: supplierTypeParam || "all",
        warehouseId: historyWarehouseId || undefined,
      })
    );
  }, [dispatch, activeBusiness, supplierTypeParam, historyWarehouseId]);

  // Only the latest request may fill the table (a late, stale response is ignored)
  const historyReqRef = useRef(0);
  const loadHistory = async () => {
    const reqNo = ++historyReqRef.current;
    setLoading(true);
    try {
      const res = await dispatch(
        fetchAllSupplierHistory({
          supplierId: selectedSupplierId || undefined,
          type: selectedType !== "all" ? selectedType : undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          search: search.trim() || undefined,
          businessType: activeBusiness !== "all" ? activeBusiness : undefined,
          supplierType: supplierTypeParam || undefined,
          warehouseId: historyWarehouseId || undefined,
          limit: 300,
        })
      ).unwrap();
      if (reqNo !== historyReqRef.current) return; // stale

      setHistoryData(res.history || []);
      setStats(
        res.stats || {
          totalPurchases: 0,
          totalPaid: 0,
          totalWithdrawn: 0,
          totalTransactions: 0,
        }
      );
    } catch (err) {
      if (reqNo === historyReqRef.current) console.error("Failed to load supplier history:", err);
    } finally {
      if (reqNo === historyReqRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [selectedSupplierId, selectedType, startDate, endDate, activeBusiness, supplierTypeParam, historyWarehouseId]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadHistory();
  };

  const handleResetFilters = () => {
    setSearch("");
    setSelectedSupplierId("");
    setSelectedType("all");
    setStartDate("");
    setEndDate("");
    setSelectedMethod("all");
  };

  const supplierList = Array.isArray(suppliers) ? suppliers : suppliers?.suppliers || [];

  const handlePrint = () => {
    window.print();
  };

  const handleExportCSV = () => {
    if (historyData.length === 0) return;
    const headers = ["Date", "Voucher/Code", "Supplier", "Type", "Method", "Debit", "Credit", "Amount", "Note", "Created at"];
    const rows = historyData.map((item) => [
      item.date ? new Date(item.date).toLocaleString("en-GB") : "",
      item.code || "",
      `"${item.partyName || ""}"`,
      item.type || "",
      item.method || "",
      item.debit || 0,
      item.credit || 0,
      item.amount || 0,
      `"${item.note || ""}"`,
      item.createdAt ? bdDateTime(item.createdAt) : "",
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `supplier_history_${todayBD()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Truck className="w-5 h-5 text-indigo-700" />
            সকল মহাজন ও সাপ্লায়ারের সার্বিক লেনদেন (All Supplier History)
          </h1>
          <p className="text-xs text-gray-500">
            ক্রয় চালান, কোম্পানিকে পরিশোধ, অগ্রিম জমা এবং টাকা ফেরতের সর্বজনীন ইতিহাস ও লেজার
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/suppliers/adjust-withdraw"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-700 hover:bg-indigo-800 rounded transition shadow-2xs"
          >
            <PlusCircle className="w-3.5 h-3.5" /> অগ্রিম ও উইথড্র করুন
          </Link>
          <Link
            to="/suppliers"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition shadow-2xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> সাপ্লায়ার তালিকা
          </Link>
        </div>
      </div>

      {/* 4 Summary Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Total Purchases */}
        <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-gray-500 block">মোট ক্রয় চালান (Purchases)</span>
            <span className="text-base font-bold text-rose-700 font-mono">
              ৳{(stats.totalPurchases || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
            <FileText className="w-5 h-5" />
          </div>
        </div>

        {/* Total Paid */}
        <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-gray-500 block">মোট মহাজন পরিশোধ (Paid)</span>
            <span className="text-base font-bold text-emerald-700 font-mono">
              ৳{(stats.totalPaid || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>

        {/* Total Withdrawn / Refund */}
        <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-gray-500 block">মোট কোম্পানি থেকে ফেরত (Refund)</span>
            <span className="text-base font-bold text-blue-700 font-mono">
              ৳{(stats.totalWithdrawn || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
            <TrendingDown className="w-5 h-5" />
          </div>
        </div>

        {/* Total Records */}
        <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-2xs flex items-center justify-between">
          <div>
            <span className="text-[11px] font-semibold text-gray-500 block">মোট লেনদেনের সংখ্যা</span>
            <span className="text-base font-bold text-gray-800 font-mono">
              {stats.totalTransactions || historyData.length} টি
            </span>
          </div>
          <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Truck className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Filter Toolbar Card */}
      <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-2xs space-y-3">
        <form onSubmit={handleSearchSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-gray-400" />
            <input
              type="text"
              placeholder="চালান / ভাউচার / সাপ্লায়ার খুঁজুন..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-indigo-600 focus:border-indigo-600 bg-white"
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
              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-indigo-600 bg-white"
            />
          </div>

          {/* Supplier Dropdown */}
          <div>
            <select
              value={selectedSupplierId}
              onChange={(e) => setSelectedSupplierId(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-indigo-600 focus:border-indigo-600 bg-white"
            >
              <option value="">-- সকল সাপ্লায়ার / কোম্পানি --</option>
              {supplierList.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name || s.supplierName}
                </option>
              ))}
            </select>
          </div>

          {/* Type Filter */}
          <div>
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-indigo-600 focus:border-indigo-600 bg-white font-medium"
            >
              <option value="all">-- সকল ট্রানজাকশন টাইপ --</option>
              <option value="Purchase">ক্রয় চালান (Purchase Bill)</option>
              <option value="Purchase Return">ক্রয় ফেরত (Purchase Return)</option>
              <option value="Due Payment">বকেয়া বিল পরিশোধ (Due Payment)</option>
              <option value="Advance Add">অগ্রিম জমা প্রদান (Advance)</option>
              <option value="Balance Withdraw">টাকা ফেরত আনা (Refund / Withdraw)</option>
            </select>
          </div>

          {/* Start Date */}
          <div>
            <DateFilterInput
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-indigo-600 focus:border-indigo-600"
            />
          </div>

          {/* End Date */}
          <div>
            <DateFilterInput
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-indigo-600 focus:border-indigo-600"
            />
          </div>

          {/* Payment Method Filter */}
          <div>
            <select
              value={selectedMethod}
              onChange={(e) => setSelectedMethod(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-indigo-600 focus:border-indigo-600 bg-white"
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
            </span>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-300 rounded text-gray-700 hover:bg-gray-50 font-medium shadow-2xs cursor-pointer"
            >
              <Printer className="w-3 h-3" /> প্রিন্ট
            </button>
            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-gray-300 rounded text-gray-700 hover:bg-gray-50 font-medium shadow-2xs cursor-pointer"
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
                <th className="py-2.5 px-3">তারিখ</th>
                <th className="py-2.5 px-3">ভাউচার / চালান #</th>
                <th className="py-2.5 px-3">কোম্পানি / সাপ্লায়ার</th>
                <th className="py-2.5 px-3">ট্রানজাকশন ধরন</th>
                <th className="py-2.5 px-3">পদ্ধতি / একাউন্ট</th>
                <th className="py-2.5 px-3 text-right">পরিশোধ (Debit)</th>
                <th className="py-2.5 px-3 text-right">ক্রয় দেনা (Credit)</th>
                <th className="py-2.5 px-3 text-right">অ্যামাউন্ট (৳)</th>
                <th className="py-2.5 px-3">নোট / বিবরণ</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Created at</th>
                <th className="py-2.5 px-3 text-center print:hidden">Print / PDF / Edit / Delete</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 text-gray-700">
              {loading ? (
                <tr>
                  <td colSpan={12} className="py-8 text-center text-gray-400">
                    লোড হচ্ছে...
                  </td>
                </tr>
              ) : historyData.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-8 text-center text-gray-400">
                    কোনো লেনদেনের রেকর্ড পাওয়া যায়নি।
                  </td>
                </tr>
              ) : (
                historyData.map((item, idx) => {
                  const isPurchase = item.type === "Purchase";
                  const isPaid = item.type === "Due Payment";
                  const isAdvance = item.type === "Advance Add";
                  const isWithdraw = item.type === "Balance Withdraw";

                  return (
                    <tr key={item._id || idx} className="hover:bg-indigo-50/30 transition-colors">
                      <td className="py-2 px-3 text-center font-mono text-gray-400">{idx + 1}</td>
                      <td className="py-2 px-3 font-mono text-gray-600 whitespace-nowrap">
                        {item.date ? new Date(item.date).toLocaleString("en-GB", { hour12: true }) : "—"}
                        {/* Created by + Created at (BD time) */}
                        {(item.createdBy || item.createdAt) && (
                          <span className="block text-[10px] text-gray-400 font-sans whitespace-nowrap">
                            {item.createdBy || "-"}{item.createdAt ? ` · ${bdDateTime(item.createdAt)}` : ""}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 font-mono font-semibold text-indigo-800 whitespace-nowrap">
                        {item.code || "—"}
                      </td>
                      <td className="py-2 px-3 font-semibold text-gray-900 whitespace-nowrap">
                        {item.partyName || "—"}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 text-[11px] font-bold rounded-full border ${
                            isPurchase
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : isPaid
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : isAdvance
                              ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                              : isWithdraw
                              ? "bg-blue-50 text-blue-700 border-blue-200"
                              : "bg-gray-100 text-gray-700 border-gray-200"
                          }`}
                        >
                          {item.type}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-gray-600 whitespace-nowrap">{item.method || "Cash"}</td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-emerald-700 whitespace-nowrap">
                        {item.debit > 0 ? `৳${item.debit.toLocaleString()}` : "—"}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-semibold text-rose-700 whitespace-nowrap">
                        {item.credit > 0 ? `৳${item.credit.toLocaleString()}` : "—"}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-gray-900 whitespace-nowrap">
                        ৳{(item.amount || 0).toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-gray-500 max-w-xs truncate" title={item.note || item.description}>
                        {item.note || item.description || "—"}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap"><CreatedAtCell value={item.createdAt} /></td>
                      <td className="py-2 px-3 text-center whitespace-nowrap print:hidden">
                        {item.type === "Purchase" && item._id ? (
                          <Link
                            to={`/purchases/view/${item._id}`}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-sky-300 text-sky-700 bg-sky-50 hover:bg-sky-100"
                          >
                            <FileText className="w-3 h-3" /> Invoice
                          </Link>
                        ) : (
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              onClick={() => printHistoryVoucher(item)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-gray-300 text-gray-700 bg-white hover:bg-gray-50"
                              title="Print voucher"
                            >
                              <Printer className="w-3 h-3" /> Print
                            </button>
                            <button
                              type="button"
                              onClick={() => printHistoryVoucher(item)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-indigo-300 text-indigo-700 bg-indigo-50 hover:bg-indigo-100"
                              title="Save as PDF (choose 'Save as PDF' in the print dialog)"
                            >
                              <Download className="w-3 h-3" /> PDF
                            </button>
                            {/* Individual Edit / Delete (deposit, withdraw, transfer, payment);
                                memo payments -> open the memo */}
                            {item.source === "PartyPayment" && (
                              <PartyTxnRowActions item={item} partyType="Supplier" onChanged={loadHistory} isBn={false} compact />
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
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


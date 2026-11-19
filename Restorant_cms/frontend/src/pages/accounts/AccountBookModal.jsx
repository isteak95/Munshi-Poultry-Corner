import React, { useEffect, useMemo, useState } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import { useDispatch, useSelector } from "react-redux";
import { fetchAccountBook, clearCurrentAccount } from "../../store/slices/accountSlice.js";
import { X, Printer, Download, BookOpen, ArrowUpRight, ArrowDownLeft, Landmark, Search, RotateCcw } from "lucide-react";
import { printCleanTable, formatBDDateTime } from "../../utils/exportUtils.js";
import { bdDate, bdDateTime } from "../../utils/bdTime.js";

export default function AccountBookModal({ account, isOpen, onClose }) {
  const dispatch = useDispatch();
  const { accountBook, bookLoading } = useSelector((state) => state.account);

  useEffect(() => {
    if (isOpen && account?._id) {
      dispatch(fetchAccountBook(account._id));
    }
    return () => {
      if (isOpen) dispatch(clearCurrentAccount());
    };
  }, [isOpen, account?._id, dispatch]);

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [flowFilter, setFlowFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  const fullLedger = accountBook?.ledger || [];

  const typeOptions = useMemo(
    () => [...new Set(fullLedger.map((r) => r.type).filter(Boolean))].sort(),
    [fullLedger]
  );

  const ledger = useMemo(() => {
    const term = search.trim().toLowerCase();
    return fullLedger.filter((r) => {
      if (typeFilter !== "all" && (r.type || "TRANSACTION") !== typeFilter) return false;
      if (flowFilter === "in" && !(Number(r.credit) > 0)) return false;
      if (flowFilter === "out" && !(Number(r.debit) > 0)) return false;
      if (fromDate || toDate) {
        if (!r.date) return false;
        const d = new Date(r.date);
        if (isNaN(d)) return false;
        // Compare in Asia/Dhaka calendar day to match displayed dates
        const day = d.toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
        if (fromDate && day < fromDate) return false;
        if (toDate && day > toDate) return false;
      }
      if (term) {
        const hay = `${r.code || ""} ${r.referenceNo || ""} ${r.reference || ""} ${r.description || ""} ${r.note || ""} ${r.type || ""} ${r.method || ""} ${r.partyName || ""} ${r.createdByName || ""}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [fullLedger, search, typeFilter, flowFilter, fromDate, toDate]);

  // Screen + print: newest on top. The server computes the running balance oldest -> newest, so each
  // row keeps its own balance; only the display order is flipped (opening balance goes to the bottom).
  const newestFirst = useMemo(() => [...ledger].reverse(), [ledger]);

  const filtersActive =
    !!search.trim() || typeFilter !== "all" || flowFilter !== "all" || !!fromDate || !!toDate;
  const resetFilters = () => {
    setSearch("");
    setTypeFilter("all");
    setFlowFilter("all");
    setFromDate("");
    setToDate("");
  };

  if (!isOpen || !account) return null;

  const openingBalance = accountBook?.openingBalance ?? account.openingBalance ?? 0;
  const closingBalance = accountBook?.closingBalance ?? account.currentBalance ?? 0;

  const totalDebit = ledger.reduce((sum, item) => sum + (Number(item.debit) || 0), 0);
  const totalCredit = ledger.reduce((sum, item) => sum + (Number(item.credit) || 0), 0);

  const handlePrint = () => {
    const columns = [
      {
        header: "Date (তারিখ)",
        accessor: "date",
        render: (row) => (row.date ? formatBDDateTime(row.date) : "-"),
      },
      { header: "Type (ধরন)", accessor: "type" },
      { header: "Code (ভাউচার)", accessor: "code" },
      { header: "Method (মাধ্যম)", accessor: "method", render: (row) => row.method || "-" },
      {
        header: "From / To (কার কাছ থেকে / কাকে)",
        accessor: "partyName",
        render: (row) => (row.partyName ? `${row.flow || ""} ${row.partyName}`.trim() : "-"),
      },
      {
        header: "Details (বিবরণ)",
        accessor: "description",
        render: (row) => [row.description, row.reference ? `Ref: ${row.reference}` : "", row.note && row.note !== "-" ? row.note : ""].filter(Boolean).join(" | "),
      },
      { header: "By (কে করেছেন)", accessor: "createdByName", render: (row) => `${row.createdByName || "-"}${row.createdAt ? ` (${bdDateTime(row.createdAt)})` : ""}` },
      {
        header: "Debit / খরচ (-)",
        accessor: "debit",
        align: "right",
        render: (row) =>
          row.debit ? `৳ ${Number(row.debit).toLocaleString()}` : "-",
      },
      {
        header: "Credit / জমা (+)",
        accessor: "credit",
        align: "right",
        render: (row) =>
          row.credit ? `৳ ${Number(row.credit).toLocaleString()}` : "-",
      },
      {
        header: "Balance (ব্যালেন্স)",
        accessor: "balance",
        align: "right",
        render: (row) =>
          `৳ ${Number(row.balance || 0).toLocaleString()}`,
      },
    ];

    printCleanTable({
      title: `Account Statement: ${account.accountName}`,
      subtitle: `Account No: ${account.accountNumber} | Type: ${account.accountType || "Cash"} | Current Balance: ৳ ${Number(closingBalance || 0).toLocaleString()} | Total In: ৳ ${totalCredit.toLocaleString()} | Total Out: ৳ ${totalDebit.toLocaleString()}`,
      columns,
      data: newestFirst,
      orientation: "landscape",
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-xs print:p-0 print:bg-white">
      <div className="bg-white rounded-md shadow-2xl w-[95vw] sm:w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden border border-[#d2d6de] print:max-w-none print:max-h-none print:shadow-none print:border-none">
        {/* Header */}
        <div className="bg-[#3c8dbc] text-white px-4 sm:px-6 py-3.5 flex items-center justify-between shrink-0 print:bg-none print:text-gray-900 print:border-b print:pb-2">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-white/10 rounded">
              <Landmark className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight">
                Account Book: {account.accountName}
              </h2>
              <p className="text-xs text-blue-100 font-mono">
                Account No: {account.accountNumber} {account.parentAccountName ? `| Parent: ${account.parentAccountName}` : ""}
              </p>
              {/* Created by / Created at (BD time): shown to every role */}
              <p className="text-[11px] text-blue-100">
                Created by:{" "}
                {typeof account.createdBy === "object"
                  ? account.createdBy?.name || "-"
                  : /^[0-9a-fA-F]{24}$/.test(String(account.createdBy || ""))
                  ? "-"
                  : account.createdBy || "-"}
                {account.createdByRole ? ` (${account.createdByRole})` : ""} | Created at:{" "}
                {account.createdAt ? bdDateTime(account.createdAt) : "-"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 print:hidden">
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded text-xs sm:text-sm font-semibold transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>Print Ledger</span>
            </button>
            <button
              onClick={onClose}
              className="text-white/80 hover:text-white p-1 rounded hover:bg-white/10 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Balance Summary Header Cards */}
        <div className="p-4 sm:p-6 bg-[#f9fafc] border-b border-[#d2d6de] grid grid-cols-2 sm:grid-cols-4 gap-3 print:p-2 print:bg-transparent">
          <div className="bg-white p-3 rounded border border-[#d2d6de] shadow-2xs">
            <div className="text-xs text-slate-500 font-medium">Opening Balance</div>
            <div className="text-sm sm:text-base font-bold text-slate-800 font-mono mt-0.5 tabular-nums">
              ৳ {Number(openingBalance).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
          <div className="bg-white p-3 rounded border border-[#d2d6de] shadow-2xs">
            <div className="text-xs text-emerald-600 font-medium flex items-center gap-1">
              <ArrowDownLeft className="w-3.5 h-3.5" /> Total Inflow (Credit)
            </div>
            <div className="text-sm sm:text-base font-bold text-emerald-700 font-mono mt-0.5 tabular-nums">
              ৳ {totalCredit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
          <div className="bg-white p-3 rounded border border-[#d2d6de] shadow-2xs">
            <div className="text-xs text-rose-600 font-medium flex items-center gap-1">
              <ArrowUpRight className="w-3.5 h-3.5" /> Total Outflow (Debit)
            </div>
            <div className="text-sm sm:text-base font-bold text-rose-700 font-mono mt-0.5 tabular-nums">
              ৳ {totalDebit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
          <div className="bg-blue-50/70 p-3 rounded border border-blue-200 shadow-2xs">
            <div className="text-xs text-[#3c8dbc] font-semibold">Current Balance</div>
            <div className="text-sm sm:text-base font-bold text-[#3c8dbc] font-mono mt-0.5 tabular-nums">
              ৳ {Number(closingBalance).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="px-4 sm:px-6 py-3 border-b border-[#d2d6de] bg-white print:hidden shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end">
            <div className="relative lg:col-span-2">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code, description..."
                className="w-full pl-8 pr-2 py-1.5 text-xs border border-[#d2d6de] rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="w-full px-2 py-1.5 text-xs border border-[#d2d6de] rounded bg-white focus:ring-1 focus:ring-[#3c8dbc] outline-none"
            >
              <option value="all">All Types</option>
              {typeOptions.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <select
              value={flowFilter}
              onChange={(e) => setFlowFilter(e.target.value)}
              className="w-full px-2 py-1.5 text-xs border border-[#d2d6de] rounded bg-white focus:ring-1 focus:ring-[#3c8dbc] outline-none"
            >
              <option value="all">In &amp; Out</option>
              <option value="in">Inflow (Credit)</option>
              <option value="out">Outflow (Debit)</option>
            </select>
            <div className="flex items-center gap-1 lg:col-span-2">
              <DateFilterInput
                value={fromDate}
                max={toDate || undefined}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="From date"
                className="w-full px-2 py-1.5 text-xs border border-[#d2d6de] rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
              />
              <span className="text-slate-400 text-xs">–</span>
              <DateFilterInput
                value={toDate}
                min={fromDate || undefined}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="To date"
                className="w-full px-2 py-1.5 text-xs border border-[#d2d6de] rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
              />
              {filtersActive && (
                <button
                  type="button"
                  onClick={resetFilters}
                  title="Reset filters"
                  className="shrink-0 p-1.5 border border-[#d2d6de] rounded bg-white hover:bg-slate-100 text-slate-600"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Ledger Table */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          {bookLoading ? (
            <div className="flex items-center justify-center py-12 text-slate-500">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#3c8dbc] mr-2"></div>
              Loading transaction history...
            </div>
          ) : ledger.length === 0 && filtersActive ? (
            <div className="text-center py-12 text-slate-400">
              <BookOpen className="w-12 h-12 mx-auto mb-2 opacity-50" />
              <p className="text-sm font-medium">No transactions match the selected filters.</p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-2 text-xs text-[#3c8dbc] font-semibold hover:underline"
              >
                Reset filters
              </button>
            </div>
          ) : ledger.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <BookOpen className="w-12 h-12 mx-auto mb-2 opacity-50" />
              <p className="text-sm font-medium">No transactions recorded for this account yet.</p>
              <p className="text-xs text-slate-400 mt-1">
                Sales payments, customer receipts, purchases, deposits, and transfers linked to this account will appear here.
              </p>
            </div>
          ) : (
            <div className="border border-[#d2d6de] rounded overflow-x-auto">
              <TableScroll><table className="w-full text-xs sm:text-sm text-left min-w-[1100px]">
                <thead className="bg-[#f4f6f9] text-slate-700 font-semibold border-b border-[#d2d6de]">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Reference / Code</th>
                    <th className="py-2.5 px-3">Payment Method</th>
                    <th className="py-2.5 px-3">From / To</th>
                    <th className="py-2.5 px-3">Particulars / Description</th>
                    <th className="py-2.5 px-3">Recorded By</th>
                    <th className="py-2.5 px-3 text-right">Debit (Out - ৳)</th>
                    <th className="py-2.5 px-3 text-right">Credit (In + ৳)</th>
                    <th className="py-2.5 px-3 text-right">Balance (৳)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-sans">
                  {newestFirst.map((row, idx) => {
                    const isCredit = Number(row.credit) > 0;
                    const isDebit = Number(row.debit) > 0;
                    return (
                      <tr key={idx} className="hover:bg-blue-50/30 transition-colors">
                        <td className="py-2 px-3 text-slate-600 whitespace-nowrap">
                          {row.date ? formatBDDateTime(row.date) : "-"}
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={`px-1.5 py-0.5 rounded text-xs font-semibold ${
                              isCredit
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-rose-100 text-rose-800"
                            }`}
                          >
                            {row.type || "TRANSACTION"}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-mono text-[#3c8dbc] font-semibold">
                          {row.code || row.referenceNo || "-"}
                        </td>
                        <td className="py-2 px-3 text-slate-700 font-medium whitespace-nowrap">
                          {row.method || "-"}
                        </td>
                        <td className="py-2 px-3 text-slate-800">
                          {row.partyName ? (
                            <>
                              <span className="block text-[11px] text-slate-400 leading-tight">
                                {row.flow || (isCredit ? "Received from" : "Paid to")}
                                {row.partyRole ? ` (${row.partyRole})` : ""}
                              </span>
                              <span className="font-semibold">{row.partyName}</span>
                            </>
                          ) : (
                            "-"
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-800">
                          <div>{row.description || "-"}</div>
                          {row.reference && (
                            <div className="text-xs text-slate-500 font-mono mt-0.5">Ref: {row.reference}</div>
                          )}
                          {row.note && row.note !== "-" && (
                            <div className="text-xs text-slate-500 italic mt-0.5">{row.note}</div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-slate-600 whitespace-nowrap">
                          {row.createdByName || "-"}
                          {/* Created at (BD time) */}
                          {row.createdAt && <span className="block text-[10px] text-slate-400">{bdDateTime(row.createdAt)}</span>}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-rose-600 font-semibold tabular-nums">
                          {isDebit ? Number(row.debit).toLocaleString(undefined, { minimumFractionDigits: 2 }) : "-"}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-emerald-600 font-semibold tabular-nums">
                          {isCredit ? Number(row.credit).toLocaleString(undefined, { minimumFractionDigits: 2 }) : "-"}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                          {Number(row.runningBalance ?? row.balance ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    );
                  })}

                  {/* Opening balance row (oldest, so at the bottom) */}
                  {/* Only when the API sent no opening row of its own AND the opening is not 0 (never a redundant "Opening 0" / double opening row) */}
                  {!filtersActive && Number(openingBalance) !== 0 && !fullLedger.some((r) => r.category === "Initial") && (
                  <tr className="bg-slate-50 font-semibold text-slate-600">
                    <td className="py-2 px-3">{bdDate(account.createdAt || Date.now())}</td>
                    <td className="py-2 px-3">
                      <span className="px-1.5 py-0.5 bg-slate-200 text-slate-700 rounded text-xs font-semibold">
                        OPENING
                      </span>
                    </td>
                    <td className="py-2 px-3 font-mono">-</td>
                    <td className="py-2 px-3">-</td>
                    <td className="py-2 px-3">-</td>
                    <td className="py-2 px-3">Opening Balance</td>
                    <td className="py-2 px-3">-</td>
                    <td className="py-2 px-3 text-right text-slate-400 font-mono">-</td>
                    <td className="py-2 px-3 text-right text-emerald-600 font-mono tabular-nums">
                      {openingBalance > 0 ? openingBalance.toLocaleString(undefined, { minimumFractionDigits: 2 }) : "-"}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-slate-800 font-mono tabular-nums">
                      {openingBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                  )}
                </tbody>
              </table></TableScroll>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-[#f9fafc] px-4 sm:px-6 py-3 border-t border-[#d2d6de] flex items-center justify-between print:hidden shrink-0">
          <div className="text-xs text-slate-500">
            {filtersActive
              ? `Showing ${ledger.length} of ${fullLedger.length} transactions (filtered).`
              : "Showing all transactions recorded for this account."}
          </div>
          <button
            onClick={onClose}
            className="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded border border-[#d2d6de] transition shadow-xs"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

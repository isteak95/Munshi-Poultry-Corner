import React, { useState, useEffect, useMemo } from "react";
import { CreatedAtCell, createdAtColumn } from "../../utils/createdAtColumn.jsx";
import TableScroll from "../../components/common/TableScroll.jsx";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import { useDispatch, useSelector } from "react-redux";
import { Link } from "react-router-dom";
import {
  fetchCashTransactions,
  linkAccountToTransaction,
  fetchAccounts,
} from "../../store/slices/accountSlice.js";
import toast from "react-hot-toast";
import {
  Home,
  Link as LinkIcon,
  X,
  Copy,
  Printer,
  Download,
  Search,
  ChevronDown,
  Layers,
} from "lucide-react";
import { printCleanTable, printA4Memo, formatBDDateTime } from "../../utils/exportUtils.js";
import { bdDate, bdDateTime } from "../../utils/bdTime.js";

// Resolve counterparty names for a cash-transaction row
const getSourceName = (row) =>
  row.sourceName || (row.sourceType === "MoneyDeposit" ? String(row.partyName || "").replace(/^Deposit from\s*/i, "") : "");

// Readable transaction type, payment method and "from whom / to whom" for every row
const getTxType = (row) => row.txType || row.sourceType || "Transaction";
const getMethod = (row) => row.method || row.paymentType || "Cash";
const getFlow = (row) => row.flow || (row.direction === "In" ? "Received from" : "Paid to");
const getCounterparty = (row) =>
  row.counterparty ||
  getSourceName(row) ||
  row.recipientName ||
  String(row.partyName || "").replace(/^Transfer (to|from)\s*/i, "") ||
  "-";
const csvCell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const getRecipientName = (row) =>
  row.recipientName || (row.sourceType === "MoneyWithdrawal" ? row.partyName || "" : "");

// Every cashbox transaction (plus / minus) can print its own A4 memo
const MEMO_TYPES = {
  MoneyDeposit: "deposit",
  MoneyWithdrawal: "withdrawal",
  MoneyTransfer: "transfer",
  Sale: "customer_payment",
  Purchase: "supplier_payment",
  PartyPayment: "party",
  Expense: "withdrawal",
};

const resolveMemoType = (row) => {
  const t = MEMO_TYPES[row.sourceType];
  if (t !== "party") return t;
  const isIn = row.direction === "In";
  return isIn ? (/supplier/i.test(row.partyType || "") ? "supplier_receive" : "customer_payment") : /customer/i.test(row.partyType || "") ? "customer_refund" : "supplier_payment";
};

const printMemoForRow = (row) => {
  const type = resolveMemoType(row);
  if (!type) return false;
  const counterparty = String(row.partyName || "").replace(/^Transfer (to|from)\s*/i, "");
  printA4Memo({
    type,
    code: row.paymentCode || "",
    date: row.date,
    amount: row.amount,
    accountName: row.accountName || "",
    sourceName: getSourceName(row),
    recipientName: getRecipientName(row) || (row.sourceType === "Expense" ? row.partyName || "" : ""),
    partyName: ["MoneyDeposit", "MoneyWithdrawal", "MoneyTransfer"].includes(row.sourceType) ? "" : row.partyName || "",
    paymentType: getMethod(row),
    fromAccountName: row.direction === "Out" ? row.accountName : counterparty,
    toAccountName: row.direction === "In" ? row.accountName : counterparty,
    fromWarehouseName: row.fromWarehouseName || "",
    toWarehouseName: row.toWarehouseName || "",
    warehouseName: row.warehouseName || "",
    purpose: row.sourceType === "MoneyWithdrawal" ? row.purpose || row.partyName || "" : "",
    referenceNo: row.reference || "",
    note: row.paymentNote || "",
    createdBy: typeof row.createdBy === "object" ? row.createdBy?.name : row.createdBy,
  });
  return true;
};

export default function CashTransactionsPage() {
  const dispatch = useDispatch();

  const { cashTransactions, accounts, cashLoading } = useSelector(
    (state) => state.account
  );

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [filterAccount, setFilterAccount] = useState("all");
  const [filterDirection, setFilterDirection] = useState("all");
  const [filterUser, setFilterUser] = useState("all");
  const [filterWarehouse, setFilterWarehouse] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

  // Link Account Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedTx, setSelectedTx] = useState(null);
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [updating, setUpdating] = useState(false);

  // Details Modal State
  const [selectedTxForDetails, setSelectedTxForDetails] = useState(null);

  // Cash records are NOT filtered by business (Poultry / Medicine): warehouse + role only (server side).
  // The toggle does not reload / hide them; stale responses are dropped in accountSlice.
  const loadData = () => {
    dispatch(fetchCashTransactions());
    dispatch(fetchAccounts());
  };

  useEffect(() => {
    loadData();
  }, [dispatch]);

  const rawAccounts = Array.isArray(accounts) ? accounts : [];
  const rawCashTx = Array.isArray(cashTransactions) ? cashTransactions : [];

  const handleOpenLinkModal = (tx) => {
    setSelectedTx(tx);
    setSelectedAccountId(tx.accountId || "");
    setIsModalOpen(true);
  };

  const handleLinkSubmit = async (e) => {
    e.preventDefault();
    if (!selectedTx) return;
    if (!selectedAccountId) {
      toast.error("অনুগ্রহ করে একটি অ্যাকাউন্ট সিলেক্ট করুন (Please select an account)");
      return;
    }

    const acc = rawAccounts.find((a) => a._id === selectedAccountId);
    if (!acc) {
      toast.error("নির্বাচিত অ্যাকাউন্টটি সঠিক নয় (Invalid account selected)");
      return;
    }

    // Defensive resolution of sourceType, sourceId, and paymentId
    let sType = selectedTx.sourceType || selectedTx.type || selectedTx.targetType;
    let sId = selectedTx.sourceId || selectedTx.id || selectedTx._id;
    let pId = selectedTx.paymentId || selectedTx.id || selectedTx._id;

    // Normalize or parse from compound ID (e.g. sale_<id>_<paymentId>, party_<id>, etc.)
    const rawId = String(selectedTx._id || selectedTx.id || sId || "");
    if (rawId.includes("_")) {
      const parts = rawId.split("_");
      const prefix = (parts[0] || "").toLowerCase();
      if (!sType) {
        if (prefix === "sale") sType = "Sale";
        else if (prefix === "purchase") sType = "Purchase";
        else if (prefix === "party") sType = "PartyPayment";
        else if (prefix === "expense") sType = "Expense";
        else if (prefix === "deposit") sType = "MoneyDeposit";
        else if (prefix === "transfer") sType = "MoneyTransfer";
        else if (prefix === "advance") sType = "CustomerAdvance";
      }
      if (prefix === "transfer") {
        sId = parts[2] || parts[1];
        pId = parts[2] || parts[1];
      } else {
        sId = parts[1] || sId;
        if (parts[2]) pId = parts[2];
      }
    }

    // Clean any prefix from sId if still present
    if (typeof sId === "string") {
      sId = sId.replace(/^(sale|purchase|party|expense|deposit|transfer|advance)_/i, "");
    }
    if (typeof pId === "string") {
      pId = pId.replace(/^(sale|purchase|party|expense|deposit|transfer|advance)_/i, "");
    }

    setUpdating(true);
    try {
      await dispatch(
        linkAccountToTransaction({
          _id: selectedTx._id,
          sourceType: sType,
          sourceId: sId,
          paymentId: pId,
          direction: selectedTx.direction || "In",
          accountId: acc._id,
          accountName: acc.accountName,
        })
      ).unwrap();
      toast.success(`লেনদেনটি "${acc.accountName}" এর সাথে সফলভাবে যুক্ত হয়েছে!`);
      setIsModalOpen(false);
      setSelectedTx(null);
      // Reload transactions to refresh table
      loadData();
    } catch (err) {
      toast.error(typeof err === "string" ? err : err?.message || "Failed to link account");
    } finally {
      setUpdating(false);
    }
  };

  // Filtered Data
  const filteredData = useMemo(() => {
    return rawCashTx.filter((tx) => {
      if (fromDate && tx.date) {
        const txDate = bdDate(tx.date);
        if (txDate < fromDate) return false;
      }
      if (toDate && tx.date) {
        const txDate = bdDate(tx.date);
        if (txDate > toDate) return false;
      }
      if (filterAccount !== "all") {
        if (tx.accountId !== filterAccount && tx.accountName !== filterAccount) {
          return false;
        }
      }
      if (filterDirection !== "all") {
        const st = tx.sourceType;
        const isTransfer = st === "MoneyTransfer";
        const ok =
          filterDirection === "In" ? tx.direction === "In"
          : filterDirection === "Out" ? tx.direction === "Out"
          : filterDirection === "deposit" ? st === "MoneyDeposit"
          : filterDirection === "withdraw" ? st === "MoneyWithdrawal"
          : filterDirection === "move" ? isTransfer
          : filterDirection === "moveIn" ? isTransfer && tx.direction === "In"
          : filterDirection === "moveOut" ? isTransfer && tx.direction === "Out"
          : filterDirection === "party" ? ["Sale", "Purchase", "PartyPayment", "CustomerAdvance"].includes(st)
          : true;
        if (!ok) return false;
      }
      if (filterWarehouse !== "all") {
        if ((tx.warehouseName || "") !== filterWarehouse) return false;
      }
      if (filterUser !== "all") {
        if (tx.createdBy !== filterUser) return false;
      }
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const matchesCode = tx.paymentCode?.toLowerCase().includes(term);
        const matchesType = tx.paymentType?.toLowerCase().includes(term);
        const matchesNote = tx.paymentNote?.toLowerCase().includes(term);
        const matchesAcc = tx.accountName?.toLowerCase().includes(term);
        const matchesAmount = String(tx.amount || "").includes(term);
        const matchesParty =
          getTxType(tx).toLowerCase().includes(term) ||
          getMethod(tx).toLowerCase().includes(term) ||
          getCounterparty(tx).toLowerCase().includes(term) ||
          tx.partyName?.toLowerCase().includes(term) ||
          getSourceName(tx)?.toLowerCase().includes(term) ||
          getRecipientName(tx)?.toLowerCase().includes(term) ||
          String(tx.reference || "").toLowerCase().includes(term);
        if (
          !matchesCode &&
          !matchesType &&
          !matchesNote &&
          !matchesAcc &&
          !matchesAmount &&
          !matchesParty
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    cashTransactions,
    fromDate,
    toDate,
    filterAccount,
    filterDirection,
    filterUser,
    filterWarehouse,
    searchTerm,
  ]);

  const userOptions = useMemo(
    () => [...new Set(rawCashTx.map((t) => t.createdBy).filter(Boolean))].sort(),
    [rawCashTx]
  );
  const warehouseOptions = useMemo(
    () => [...new Set(rawCashTx.map((t) => t.warehouseName).filter(Boolean))].sort(),
    [rawCashTx]
  );
  const filtersActive =
    fromDate || toDate || filterAccount !== "all" || filterDirection !== "all" || filterUser !== "all" || filterWarehouse !== "all" || searchTerm;
  const resetFilters = () => {
    setFromDate("");
    setToDate("");
    setFilterAccount("all");
    setFilterDirection("all");
    setFilterUser("all");
    setFilterWarehouse("all");
    setSearchTerm("");
    setCurrentPage(1);
  };

  // Pagination
  const totalPages = Math.ceil(filteredData.length / pageSize) || 1;
  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredData.slice(start, start + pageSize);
  }, [filteredData, currentPage, pageSize]);

  const handleCopy = () => {
    const text = filteredData
      .map(
        (r) =>
          `${formatBDDateTime(r.date)}\t${r.paymentCode}\t${getTxType(r)}\t${getMethod(r)}\t${r.direction === "In" ? "+" : "-"}${r.amount}\t${getFlow(r)} ${getCounterparty(r)}\t${r.paymentNote || ""}\t${r.createdBy}\t${r.accountName || ""}\t${r.createdAt ? bdDateTime(r.createdAt) : ""}`
      )
      .join("\n");
    navigator.clipboard.writeText(text);
    toast.success("Transactions copied to clipboard!");
  };

  const handleExportCSV = () => {
    const headers = [
      "Date & Time",
      "Code",
      "Transaction Type",
      "Payment Method",
      "In / Out",
      "Amount",
      "From / To",
      "Cash Box / Account",
      "Warehouse",
      "Reference",
      "Note",
      "Recorded by",
      "Created at",
    ];
    const rows = filteredData.map((r) => [
      formatBDDateTime(r.date),
      r.paymentCode,
      getTxType(r),
      getMethod(r),
      r.direction === "In" ? "In" : "Out",
      r.amount,
      `${getFlow(r)} ${getCounterparty(r)}`,
      r.accountName || "",
      r.warehouseName || "",
      r.reference || "",
      r.paymentNote || "",
      r.createdBy || "",
      r.createdAt ? bdDateTime(r.createdAt) : "",
    ]);
    // BOM so Excel opens Bangla text correctly; every cell quoted so commas never break columns
    const csvContent = "\uFEFF" + [headers, ...rows].map((e) => e.map(csvCell).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csvContent], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "all_cash_history.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrintClean = () => {
    const columns = [
      {
        header: "Date",
        accessor: "date",
        render: (row) => formatBDDateTime(row.date),
      },
      { header: "Code", accessor: "paymentCode" },
      { header: "Transaction Type", accessor: "txType", render: (row) => getTxType(row) },
      { header: "Method", accessor: "method", render: (row) => getMethod(row) },
      {
        header: "In (+)",
        accessor: "amountIn",
        align: "right",
        render: (row) => (row.direction === "In" ? `৳ ${Number(row.amount || 0).toLocaleString()}` : "-"),
      },
      {
        header: "Out (-)",
        accessor: "amountOut",
        align: "right",
        render: (row) => (row.direction === "In" ? "-" : `৳ ${Number(row.amount || 0).toLocaleString()}`),
      },
      {
        header: "From / To",
        accessor: "counterparty",
        render: (row) => `${getFlow(row)}: ${getCounterparty(row)}`,
      },
      {
        header: "Cash Box",
        accessor: "accountName",
        render: (row) => row.accountName || "Unlinked",
      },
      { header: "Note", accessor: "paymentNote", render: (row) => row.paymentNote || "-" },
      { header: "Recorded by", accessor: "createdBy" },
      createdAtColumn(),
    ];

    const totalIn = filteredData.filter((r) => r.direction === "In").reduce((s, r) => s + (Number(r.amount) || 0), 0);
    const totalOut = filteredData.filter((r) => r.direction !== "In").reduce((s, r) => s + (Number(r.amount) || 0), 0);

    printCleanTable({
      title: "All Cash History",
      subtitle: `Total: ${filteredData.length} records | Period: ${fromDate || "All Time"} to ${toDate || "Present"} | Total In: ৳ ${totalIn.toLocaleString()} | Total Out: ৳ ${totalOut.toLocaleString()} | Net: ৳ ${(totalIn - totalOut).toLocaleString()}`,
      columns,
      data: filteredData,
      orientation: "landscape",
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Header & Breadcrumb matching Screenshot_6.png */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800 tracking-tight">
            All Cash History
          </h1>
          <p className="text-xs text-gray-500">
            Add Money, Withdraw, Move Money and every sale / purchase / party / expense cash movement
          </p>
        </div>

        <div className="flex items-center space-x-1.5 text-xs text-gray-500">
          <Link to="/" className="flex items-center hover:text-cyan-600">
            <Home className="w-3.5 h-3.5 mr-1" />
            Home
          </Link>
          <span>&gt;</span>
          <span className="text-gray-700 font-medium">Accounts List</span>
        </div>
      </div>

      {/* Main Container Card */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        {/* Top Filters matching Screenshot_6.png */}
        <div className="p-4 border-b border-gray-200 bg-gray-50/50">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-6 gap-3">
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">
                From Date
              </label>
              <DateFilterInput
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full h-8 px-2.5 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-cyan-500 bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">
                To Date
              </label>
              <DateFilterInput
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full h-8 px-2.5 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-cyan-500 bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">
                Account
              </label>
              <select
                value={filterAccount}
                onChange={(e) => {
                  setFilterAccount(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full h-8 px-2 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-cyan-500 bg-white"
              >
                <option value="all">-All Accounts-</option>
                {accounts.map((a) => (
                  <option key={a._id} value={a.accountName}>
                    {a.accountName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">
                Transaction Type
              </label>
              <select
                value={filterDirection}
                onChange={(e) => {
                  setFilterDirection(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full h-8 px-2 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-cyan-500 bg-white font-medium"
              >
                <option value="all">All (সকল লেনদেন)</option>
                <option value="In">💵 Inflow / জমা (Credit)</option>
                <option value="Out">💸 Outflow / খরচ (Debit)</option>
                <option value="deposit">Add Money / Deposit (+)</option>
                <option value="withdraw">Withdraw (−)</option>
                <option value="move">Move Money (In + Out)</option>
                <option value="moveIn">Move Money In</option>
                <option value="moveOut">Move Money Out</option>
                <option value="party">Sales / Purchase / Party Cash</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">
                Warehouse
              </label>
              <select
                value={filterWarehouse}
                onChange={(e) => {
                  setFilterWarehouse(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full h-8 px-2 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-cyan-500 bg-white"
              >
                <option value="all">-All Warehouses-</option>
                {warehouseOptions.map((w) => (
                  <option key={w} value={w}>{w}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">
                Users
              </label>
              <select
                value={filterUser}
                onChange={(e) => {
                  setFilterUser(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full h-8 px-2 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-cyan-500 bg-white"
              >
                <option value="all">All Users</option>
                {userOptions.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </div>
          </div>
          {filtersActive && (
            <div className="mt-3">
              <button
                type="button"
                onClick={resetFilters}
                className="h-8 px-3 text-xs text-rose-600 hover:text-rose-800 font-semibold border border-rose-200 rounded bg-white"
              >
                Clear Filters
              </button>
            </div>
          )}
        </div>

        {/* Table Controls (Show entries, Export tools, Search) */}
        <div className="p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-gray-100">
          <div className="flex items-center space-x-2 text-xs text-gray-600">
            <span>Show</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="h-7 px-2 border border-gray-300 rounded text-xs focus:outline-none focus:ring-1 focus:ring-cyan-500 bg-white"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
            <span>entries</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-md shadow-sm">
              <button
                type="button"
                onClick={handleCopy}
                className="px-2.5 py-1 text-xs font-medium text-white bg-teal-500 hover:bg-teal-600 border border-teal-600 rounded-l"
              >
                Copy
              </button>
              <button
                type="button"
                onClick={handleExportCSV}
                className="px-2.5 py-1 text-xs font-medium text-white bg-teal-500 hover:bg-teal-600 border-t border-b border-r border-teal-600"
              >
                Excel
              </button>
              <button
                type="button"
                onClick={handlePrintClean}
                className="px-2.5 py-1 text-xs font-medium text-white bg-teal-500 hover:bg-teal-600 border-t border-b border-teal-600 cursor-pointer"
                title="Export / Save as PDF"
              >
                PDF
              </button>
              <button
                type="button"
                onClick={handlePrintClean}
                className="px-2.5 py-1 text-xs font-medium text-white bg-teal-500 hover:bg-teal-600 border-t border-b border-r border-teal-600 cursor-pointer"
                title="Print Clean Table"
              >
                Print
              </button>
              <button
                type="button"
                onClick={handleExportCSV}
                className="px-2.5 py-1 text-xs font-medium text-white bg-teal-500 hover:bg-teal-600 border-t border-b border-teal-600"
              >
                CSV
              </button>
              <button
                type="button"
                className="px-2.5 py-1 text-xs font-medium text-white bg-teal-500 hover:bg-teal-600 border border-teal-600 rounded-r"
              >
                Columns
              </button>
            </div>

            <div className="flex items-center space-x-1.5 text-xs text-gray-600">
              <label>Search:</label>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                className="h-7 px-2 border border-gray-300 rounded text-xs focus:outline-none focus:ring-1 focus:ring-cyan-500"
              />
            </div>
          </div>
        </div>

        {/* Table Content matching Screenshot_6.png */}
        <div className="overflow-x-auto">
          <TableScroll><table className="w-full text-xs text-left text-gray-700">
            <thead className="bg-[#e4ebf3] text-gray-700 font-semibold border-b border-gray-200">
              <tr>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Code</th>
                <th className="py-2.5 px-4">Transaction Type</th>
                <th className="py-2.5 px-4">Payment Method</th>
                <th className="py-2.5 px-4 text-right">Amount</th>
                <th className="py-2.5 px-4">From / To</th>
                <th className="py-2.5 px-4">Payment Note</th>
                <th className="py-2.5 px-4">Created by</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Created at</th>
                <th className="py-2.5 px-4">Account</th>
                <th className="py-2.5 px-4 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {cashLoading ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-gray-400">
                    <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-cyan-600 mx-auto mb-2"></div>
                    Loading cash transactions...
                  </td>
                </tr>
              ) : paginatedData.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-gray-400">
                    No cash transactions found.
                  </td>
                </tr>
              ) : (
                paginatedData.map((row) => (
                  <tr key={row._id || row.id} className="hover:bg-gray-50/80 transition-colors">
                    <td className="py-2.5 px-4 text-gray-600">
                      {formatBDDateTime(row.date)}
                    </td>
                    <td className="py-2.5 px-4 font-mono font-medium text-cyan-800">
                      {row.paymentCode || "-"}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-xs font-semibold border ${
                          row.direction === "In"
                            ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                            : "bg-rose-50 text-rose-800 border-rose-200"
                        }`}
                      >
                        {getTxType(row)}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="text-gray-700 font-medium text-xs">{getMethod(row)}</span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-bold whitespace-nowrap">
                      <span
                        className={
                          row.direction === "In"
                            ? "text-emerald-700"
                            : "text-rose-600"
                        }
                      >
                        {row.direction === "In" ? "+" : "-"} ৳{" "}
                        {Number(row.amount || 0).toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-gray-700 whitespace-nowrap">
                      {getCounterparty(row) !== "-" ? (
                        <span>
                          <span className="text-gray-400 text-[11px] block leading-tight">{getFlow(row)}</span>
                          <span className="font-medium">{getCounterparty(row)}</span>
                        </span>
                      ) : getSourceName(row) ? (
                        <span title="Source (কার কাছ থেকে)">⬇ {getSourceName(row)}</span>
                      ) : getRecipientName(row) ? (
                        <span title="Recipient (কাকে দেওয়া হয়েছে)">⬆ {getRecipientName(row)}</span>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-gray-600">
                      {row.paymentNote || "-"}
                    </td>
                    <td className="py-2.5 px-4 text-gray-600 whitespace-nowrap">
                      {row.createdBy || "-"}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap"><CreatedAtCell value={row.createdAt} /></td>
                    <td className="py-2.5 px-4">
                      {row.accountName ? (
                        <span className="inline-block px-2 py-0.5 bg-blue-50 text-blue-800 border border-blue-200 rounded text-xs font-semibold whitespace-nowrap">
                          {row.accountName}
                        </span>
                      ) : (
                        <span className="text-gray-400 italic text-xs whitespace-nowrap">
                          Unlinked
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedTxForDetails(row)}
                          className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded transition border border-slate-200"
                        >
                          Details
                        </button>
                        {resolveMemoType(row) && (
                          <button
                            type="button"
                            onClick={() => printMemoForRow(row)}
                            title="A4 Memo Print"
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded shadow-xs transition inline-flex items-center gap-1"
                          >
                            <Printer className="w-3 h-3" />
                            Memo
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenLinkModal(row)}
                          className="px-2.5 py-1 bg-[#1e40af] hover:bg-[#1d4ed8] text-white text-xs font-semibold rounded shadow-xs transition"
                        >
                          Link Account
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table></TableScroll>
        </div>

        {/* Pagination Footer */}
        <div className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-t border-gray-100 text-xs text-gray-600">
          <div>
            Showing{" "}
            {filteredData.length > 0 ? (currentPage - 1) * pageSize + 1 : 0} to{" "}
            {Math.min(currentPage * pageSize, filteredData.length)} of{" "}
            {filteredData.length} entries
          </div>

          <div className="flex items-center space-x-1">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1 border border-gray-300 rounded hover:bg-gray-100 disabled:opacity-50"
            >
              Previous
            </button>
            <span className="px-3 py-1 bg-cyan-600 text-white rounded font-medium">
              {currentPage}
            </span>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1 border border-gray-300 rounded hover:bg-gray-100 disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Link Account Modal matching Screenshot_6.png */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded shadow-xl w-full max-w-md overflow-hidden border border-gray-300">
            {/* Modal Header */}
            <div className="bg-[#00bcd4] text-white px-4 py-2.5 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Link Account</h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-white hover:text-gray-100 text-lg leading-none"
              >
                &times;
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleLinkSubmit} noValidate className="p-6 space-y-5">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1.5">
                  Account
                </label>
                <select
                  required
                  value={selectedAccountId}
                  onChange={(e) => setSelectedAccountId(e.target.value)}
                  className="w-full h-9 px-3 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-cyan-500 bg-white"
                >
                  <option value="">-Select-</option>
                  {rawAccounts.map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.accountName} ({a.accountNumber}) - Bal: ৳{Number(a.currentBalance || 0).toLocaleString()}
                    </option>
                  ))}
                </select>
              </div>

              {/* Modal Buttons matching Screenshot_6.png */}
              <div className="flex justify-center items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-5 py-1.5 bg-[#f39c12] hover:bg-[#e67e22] text-white text-xs font-medium rounded transition-colors"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="px-5 py-1.5 bg-[#337ab7] hover:bg-[#286090] text-white text-xs font-medium rounded transition-colors disabled:opacity-50"
                >
                  {updating ? "Updating..." : "Update"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transaction Details Modal */}
      {selectedTxForDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-slate-800 text-white px-5 py-3.5 flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <span>Transaction Information</span>
              </h3>
              <button
                onClick={() => setSelectedTxForDetails(null)}
                className="text-slate-400 hover:text-white text-lg leading-none"
              >
                &times;
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500">Date:</span>
                <span className="font-semibold text-slate-800">
                  {formatBDDateTime(selectedTxForDetails.date)}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500">Code / Reference:</span>
                <span className="font-mono font-bold text-cyan-800">
                  {selectedTxForDetails.paymentCode || "-"}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500">Module / Type:</span>
                <span className="font-semibold text-slate-800">{getTxType(selectedTxForDetails)}</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500">Payment Method:</span>
                <span className="font-semibold text-slate-800">{getMethod(selectedTxForDetails)}</span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500">{getFlow(selectedTxForDetails)}:</span>
                <span className="font-semibold text-slate-800 text-right">{getCounterparty(selectedTxForDetails)}</span>
              </div>
              {selectedTxForDetails.reference && (
                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <span className="text-slate-500">Reference / Invoice:</span>
                  <span className="font-mono text-slate-800">{selectedTxForDetails.reference}</span>
                </div>
              )}
              {(selectedTxForDetails.fromWarehouseName || selectedTxForDetails.toWarehouseName || selectedTxForDetails.warehouseName) && (
                <div className="flex justify-between items-center py-1 border-b border-slate-100">
                  <span className="text-slate-500">Warehouse:</span>
                  <span className="font-medium text-slate-800 text-right">
                    {selectedTxForDetails.fromWarehouseName || selectedTxForDetails.toWarehouseName
                      ? `${selectedTxForDetails.fromWarehouseName || "-"} → ${selectedTxForDetails.toWarehouseName || "-"}`
                      : selectedTxForDetails.warehouseName}
                  </span>
                </div>
              )}
              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500">Flow / Direction:</span>
                <span className={`font-bold px-2 py-0.5 rounded ${selectedTxForDetails.direction === "In" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                  {selectedTxForDetails.direction === "In" ? "Inflow (টাকা জমা)" : "Outflow (টাকা খরচ)"}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500">Amount:</span>
                <span className="text-base font-black font-mono text-slate-900">
                  ৳ {Number(selectedTxForDetails.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500">Assigned Account:</span>
                <span className="font-semibold text-blue-700">
                  {selectedTxForDetails.accountName || "Unlinked"}
                </span>
              </div>
              <div className="flex justify-between items-center py-1 border-b border-slate-100">
                <span className="text-slate-500">Recorded By:</span>
                <span className="font-medium text-slate-700">
                  {selectedTxForDetails.createdBy || "Administrator"}
                </span>
              </div>
              {selectedTxForDetails.paymentNote && (
                <div className="pt-1">
                  <span className="text-slate-500 block mb-1">Remarks:</span>
                  <p className="bg-slate-50 p-2.5 rounded border border-slate-100 text-slate-700">
                    {selectedTxForDetails.paymentNote}
                  </p>
                </div>
              )}
            </div>

            <div className="bg-slate-50 px-5 py-3 border-t border-slate-100 flex justify-end gap-2">
              {resolveMemoType(selectedTxForDetails) && (
                <button
                  type="button"
                  onClick={() => printMemoForRow(selectedTxForDetails)}
                  className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded transition inline-flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" /> Print / PDF
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedTxForDetails(null)}
                className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold text-xs rounded transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

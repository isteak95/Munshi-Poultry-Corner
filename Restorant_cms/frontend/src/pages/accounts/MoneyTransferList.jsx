import React, { useState, useEffect, useMemo } from "react";
import { createdAtColumn } from "../../utils/createdAtColumn.jsx";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import {
  fetchTransfers,
  deleteTransfer,
  fetchAccounts,
} from "../../store/slices/accountSlice.js";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import { buildSelectFilter } from "../../components/common/tableFilters.js";
import MoneyTransferVoucherModal from "./MoneyTransferVoucherModal.jsx";
import usePermissions from "../../hooks/usePermissions.js";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import { printA4Memo, formatBDDateTime } from "../../utils/exportUtils.js";
import { Home, Plus, Edit2, Trash2, ArrowRight, Printer, FileText } from "lucide-react";
import { bdDate, bdDateTime } from "../../utils/bdTime.js";

export default function MoneyTransferList() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { can } = usePermissions();

  const { transfers, accounts, loading } = useSelector((state) => state.account);

  const [filterDate, setFilterDate] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [filterDebitAccount, setFilterDebitAccount] = useState("");
  const [filterCreditAccount, setFilterCreditAccount] = useState("");
  const [filterUser, setFilterUser] = useState("all");

  const [selectedTransferForVoucher, setSelectedTransferForVoucher] = useState(null);
  const [isVoucherModalOpen, setIsVoucherModalOpen] = useState(false);

  // Cash records are NOT filtered by business (Poultry / Medicine): warehouse + role only (server side).
  // The toggle does not reload / hide them; stale responses are dropped in accountSlice.
  const loadData = () => {
    dispatch(fetchTransfers());
    dispatch(fetchAccounts());
  };

  useEffect(() => {
    loadData();
  }, [dispatch]);

  const handleDelete = async (id, transferCode) => {
    const result = await Swal.fire({
      title: "Delete Money Transfer?",
      html: `
        <div class="text-left text-sm text-gray-700">
          <p class="mb-2">Are you sure you want to delete transfer <span class="font-bold text-rose-600">${transferCode || id}</span>?</p>
          <div class="bg-amber-50 border border-amber-200 rounded p-2.5 text-xs text-amber-900 space-y-1">
            <p class="font-semibold text-amber-950">Safe Rollback Guarantee:</p>
            <p>• Source account balance will be refunded</p>
            <p>• Destination account balance will be deducted</p>
          </div>
        </div>
      `,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Yes, delete & rollback",
      cancelButtonText: "Cancel",
    });

    if (!result.isConfirmed) return;

    try {
      await dispatch(deleteTransfer(id)).unwrap();
      Swal.fire({
        icon: "success",
        title: "Deleted!",
        text: "Transfer deleted and balances rolled back successfully.",
        timer: 1800,
        showConfirmButton: false,
      });
      toast.success("Transfer deleted and balances reversed");
      loadData();
    } catch (err) {
      const errMsg = typeof err === "string" ? err : err?.message || "Failed to delete transfer";
      Swal.fire({
        icon: "error",
        title: "Error",
        text: errMsg,
      });
      toast.error(errMsg);
    }
  };

  // Filter transfers locally based on top filter bar
  const filteredTransfers = useMemo(() => {
    return transfers.filter((t) => {
      if ((filterDate || filterDateTo) && t.transferDate) {
        const tDate = bdDate(t.transferDate);
        if (filterDate && tDate < filterDate) return false;
        if (filterDateTo && tDate > filterDateTo) return false;
      }
      if (filterDebitAccount && t.debitAccountId !== filterDebitAccount) {
        return false;
      }
      if (filterCreditAccount && t.creditAccountId !== filterCreditAccount) {
        return false;
      }
      if (filterUser !== "all" && t.createdBy !== filterUser) {
        return false;
      }
      return true;
    });
  }, [transfers, filterDate, filterDateTo, filterDebitAccount, filterCreditAccount, filterUser]);

  const handlePrintMemo = (row) => {
    printA4Memo({
      type: "transfer",
      code: row.transferCode || "",
      date: row.transferDate || row.createdAt,
      amount: row.amount,
      sourceName: row.sourceName || "",
      recipientName: row.recipientName || "",
      fromAccountName: row.debitAccountName || "",
      toAccountName: row.creditAccountName || "",
      fromWarehouseName: row.fromWarehouseName || "",
      toWarehouseName: row.toWarehouseName || "",
      referenceNo: row.referenceNo || "",
      note: row.note || "",
      createdBy:
        typeof row.createdBy === "object"
          ? row.createdBy?.name || row.createdBy?.fullName || "Administrator"
          : row.createdBy || "Administrator",
    });
  };

  const columns = [
    {
      header: "Transfer Code",
      accessor: "transferCode",
      render: (row) => (
        <span className="font-mono text-cyan-800 font-semibold text-xs">
          {row.transferCode || "-"}
        </span>
      ),
    },
    {
      header: "Transfer Date",
      accessor: "transferDate",
      render: (row) => (
        <span className="whitespace-nowrap">{formatBDDateTime(row.transferDate || row.createdAt)}</span>
      ),
    },
    {
      header: "Reference No.",
      accessor: "referenceNo",
      render: (row) => (
        <span className="font-mono text-gray-700 text-xs">
          {row.referenceNo || "-"}
        </span>
      ),
    },
    {
      header: "Debit Account",
      accessor: "debitAccountName",
      render: (row) => (
        <span className="text-rose-700 font-medium text-xs">
          {row.debitAccountName || "-"}
        </span>
      ),
    },
    {
      header: "Credit Account",
      accessor: "creditAccountName",
      render: (row) => (
        <span className="text-emerald-700 font-medium text-xs">
          {row.creditAccountName || "-"}
        </span>
      ),
    },
    {
      header: "Source / Recipient",
      accessor: "sourceName",
      render: (row) => {
        const from = row.fromWarehouseName || row.sourceName || row.debitAccountName || "-";
        const to = row.toWarehouseName || row.recipientName || row.creditAccountName || "-";
        return (
          <span className="text-xs text-gray-700 whitespace-nowrap">
            {from} <ArrowRight className="inline w-3 h-3 mx-0.5 text-gray-400" /> {to}
          </span>
        );
      },
    },
    {
      header: "Amount",
      accessor: "amount",
      align: "right",
      render: (row) => (
        <span className="font-mono font-bold text-xs text-gray-900">
          ৳{" "}
          {Number(row.amount || 0).toLocaleString(undefined, {
            minimumFractionDigits: 3,
            maximumFractionDigits: 3,
          })}
        </span>
      ),
    },
    {
      header: "Created by",
      accessor: "createdBy",
      render: (row) => (
        <span className="text-gray-600 text-xs">
          {typeof row.createdBy === "object"
            ? row.createdBy?.name || row.createdBy?.fullName || "-"
            : row.createdBy || "-"}
        </span>
      ),
    },
    createdAtColumn(),
  ];

  return (
    <div className="space-y-4">
      {/* Top Header & Breadcrumb matching Screenshot_2.png */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800 tracking-tight flex items-center gap-2">
            <span>Money Transfer List</span>
            <span className="text-xs font-normal text-gray-500">
              View/Search Accounts
            </span>
          </h1>
        </div>

        <div className="flex items-center space-x-1.5 text-xs text-gray-500">
          <Link to="/" className="flex items-center hover:text-cyan-600">
            <Home className="w-3.5 h-3.5 mr-1" />
            Home
          </Link>
          <span>&gt;</span>
          <span className="text-gray-700 font-medium">Money Transfer List</span>
        </div>
      </div>

      {/* Top Filter Bar matching Screenshot_2.png */}
      <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200 flex flex-wrap items-end gap-3 justify-between">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 flex-1 min-w-[300px]">
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">
              Date Range
            </label>
            <div className="flex items-center gap-1">
              <DateFilterInput
                value={filterDate}
                max={filterDateTo || undefined}
                onChange={(e) => setFilterDate(e.target.value)}
                aria-label="From date"
                className="w-full h-8 px-2 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-cyan-500"
              />
              <span className="text-gray-400 text-xs">–</span>
              <DateFilterInput
                value={filterDateTo}
                min={filterDate || undefined}
                onChange={(e) => setFilterDateTo(e.target.value)}
                aria-label="To date"
                className="w-full h-8 px-2 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-cyan-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">
              Debit Account
            </label>
            <select
              value={filterDebitAccount}
              onChange={(e) => setFilterDebitAccount(e.target.value)}
              className="w-full h-8 px-2 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-cyan-500 bg-white"
            >
              <option value="">Select</option>
              {accounts.map((a) => (
                <option key={a._id} value={a._id}>
                  {a.accountName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">
              Credit Account
            </label>
            <select
              value={filterCreditAccount}
              onChange={(e) => setFilterCreditAccount(e.target.value)}
              className="w-full h-8 px-2 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-cyan-500 bg-white"
            >
              <option value="">Select</option>
              {accounts.map((a) => (
                <option key={a._id} value={a._id}>
                  {a.accountName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">
              Users
            </label>
            <select
              value={filterUser}
              onChange={(e) => setFilterUser(e.target.value)}
              className="w-full h-8 px-2 text-xs border border-gray-300 rounded focus:outline-none focus:ring-1 focus:ring-cyan-500 bg-white"
            >
              <option value="all">All</option>
              <option value="Administrator">Administrator</option>
            </select>
          </div>

          {(filterDate || filterCreditAccount || filterDebitAccount || filterUser !== "all") && (
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => {
                  setFilterDate("");
                  setFilterDateTo("");
                  setFilterDebitAccount("");
                  setFilterCreditAccount("");
                  setFilterUser("all");
                }}
                className="h-8 px-3 text-xs text-rose-600 hover:text-rose-800 font-semibold"
              >
                Clear Filters
              </button>
            </div>
          )}
        </div>

        {can("money_transfers", "add") && (
          <div>
            <Link
              to="/accounts/money-transfer/add"
              className="inline-flex items-center gap-1.5 h-8 px-4 bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-semibold rounded shadow-sm transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Transfer
            </Link>
          </div>
        )}
      </div>

      {/* Main ERPDataTable */}
      <ERPDataTable
        title="Money Transfer List"
        permissionModule="money_transfers"
        columns={columns}
        data={filteredTransfers}
        filters={[
          buildSelectFilter("fromWarehouse", "From Warehouse", filteredTransfers, (r) => r.fromWarehouseName),
          buildSelectFilter("toWarehouse", "To Warehouse", filteredTransfers, (r) => r.toWarehouseName),
        ]}
        loading={loading}
        actionDropdownWidth="w-52"
        renderCustomActions={(row, close) => (
          <div className="py-1 text-xs">
            {/* 1. View Voucher */}
            <button
              type="button"
              onClick={() => {
                close?.();
                setSelectedTransferForVoucher(row);
                setIsVoucherModalOpen(true);
              }}
              className="flex items-center w-full px-4 py-2 text-gray-700 hover:bg-gray-100 hover:text-cyan-700 text-left font-medium cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 mr-2 text-cyan-600" />
              <span>ভাউচার ও প্রিন্ট (View Voucher)</span>
            </button>

            {/* 1b. A4 Memo Print */}
            <button
              type="button"
              onClick={() => {
                close?.();
                handlePrintMemo(row);
              }}
              className="flex items-center w-full px-4 py-2 text-gray-700 hover:bg-gray-100 hover:text-emerald-700 text-left font-medium cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 mr-2 text-emerald-600" />
              <span>A4 মেমো প্রিন্ট (Memo Print)</span>
            </button>

            {/* 2. Edit */}
            {can("money_transfers", "edit") && (
              <button
                type="button"
                onClick={() => {
                  close?.();
                  navigate(`/accounts/money-transfer/edit/${row._id}`);
                }}
                className="flex items-center w-full px-4 py-2 text-gray-700 hover:bg-gray-100 hover:text-cyan-700 text-left font-medium cursor-pointer"
              >
                <Edit2 className="w-3.5 h-3.5 mr-2 text-amber-600" />
                <span>এডিট (Edit Transfer)</span>
              </button>
            )}

            {/* 3. Delete */}
            {can("money_transfers", "delete") && (
              <button
                type="button"
                onClick={() => {
                  close?.();
                  handleDelete(row._id, row.transferCode);
                }}
                className="flex items-center w-full px-4 py-2 text-rose-600 hover:bg-rose-50 text-left font-medium cursor-pointer border-t border-gray-100"
              >
                <Trash2 className="w-3.5 h-3.5 mr-2 text-rose-500" />
                <span>ডিলিট (Delete)</span>
              </button>
            )}
          </div>
        )}
      />

      {/* Transfer Voucher Modal */}
      {isVoucherModalOpen && selectedTransferForVoucher && (
        <MoneyTransferVoucherModal
          transfer={selectedTransferForVoucher}
          isOpen={isVoucherModalOpen}
          onClose={() => {
            setIsVoucherModalOpen(false);
            setSelectedTransferForVoucher(null);
          }}
        />
      )}
    </div>
  );
}

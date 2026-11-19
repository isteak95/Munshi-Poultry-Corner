import React, { useState, useEffect, useMemo } from "react";
import { createdAtColumn } from "../../utils/createdAtColumn.jsx";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import {
  fetchWithdrawals,
  deleteWithdrawal,
  fetchAccounts,
} from "../../store/slices/accountSlice.js";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import { buildSelectFilter } from "../../components/common/tableFilters.js";
import WithdrawalVoucherModal from "./WithdrawalVoucherModal.jsx";
import usePermissions from "../../hooks/usePermissions.js";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import { Home, Plus, Edit2, Trash2, Printer, ArrowUpFromLine } from "lucide-react";
import { bdDate, bdDateTime } from "../../utils/bdTime.js";

export default function WithdrawalList() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { can } = usePermissions();

  const { withdrawals, accounts, loading } = useSelector((state) => state.account);

  const [filterDate, setFilterDate] = useState("");
  const [filterDateTo, setFilterDateTo] = useState("");
  const [filterAccount, setFilterAccount] = useState("");
  const [filterUser, setFilterUser] = useState("all");

  const [selectedWithdrawalForVoucher, setSelectedWithdrawalForVoucher] = useState(null);
  const [isVoucherModalOpen, setIsVoucherModalOpen] = useState(false);

  // Cash records are NOT filtered by business (Poultry / Medicine): warehouse + role only (server side).
  // The toggle does not reload / hide them; stale responses are dropped in accountSlice.
  const loadData = () => {
    dispatch(fetchWithdrawals());
    dispatch(fetchAccounts());
  };

  useEffect(() => {
    loadData();
  }, [dispatch]);

  const handleDelete = async (id, withdrawalCode) => {
    const result = await Swal.fire({
      title: "Delete Cash Withdrawal?",
      html: `
        <div class="text-left text-sm text-gray-700">
          <p class="mb-2">Are you sure you want to delete withdrawal <span class="font-bold text-rose-600">${withdrawalCode || id}</span>?</p>
          <div class="bg-amber-50 border border-amber-200 rounded p-2.5 text-xs text-amber-900 space-y-1">
            <p class="font-semibold text-amber-950">Safe Rollback Guarantee:</p>
            <p>• The withdrawn money will be refunded back to the account balance</p>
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
      await dispatch(deleteWithdrawal(id)).unwrap();
      Swal.fire({
        icon: "success",
        title: "Deleted!",
        text: "Withdrawal deleted and account balance restored successfully.",
        timer: 1800,
        showConfirmButton: false,
      });
      toast.success("Withdrawal deleted and balance reversed");
      loadData();
    } catch (err) {
      const errMsg = typeof err === "string" ? err : err?.message || "Failed to delete withdrawal";
      Swal.fire({
        icon: "error",
        title: "Error",
        text: errMsg,
      });
      toast.error(errMsg);
    }
  };

  const rawWithdrawals = Array.isArray(withdrawals) ? withdrawals : [];
  const rawAccounts = Array.isArray(accounts) ? accounts : [];

  const filteredWithdrawals = useMemo(() => {
    return rawWithdrawals.filter((w) => {
      if ((filterDate || filterDateTo) && w.withdrawalDate) {
        const wDate = bdDate(w.withdrawalDate);
        if (filterDate && wDate < filterDate) return false;
        if (filterDateTo && wDate > filterDateTo) return false;
      }
      if (filterAccount && w.accountId !== filterAccount) {
        return false;
      }
      if (filterUser !== "all" && w.createdBy !== filterUser) {
        return false;
      }
      return true;
    });
  }, [rawWithdrawals, filterDate, filterDateTo, filterAccount, filterUser]);

  const uniqueUsers = useMemo(() => {
    const set = new Set();
    rawWithdrawals.forEach((w) => {
      if (w.createdBy) set.add(w.createdBy);
    });
    return Array.from(set);
  }, [rawWithdrawals]);

  const totalAmount = useMemo(() => {
    return filteredWithdrawals.reduce((sum, w) => sum + (Number(w.amount) || 0), 0);
  }, [filteredWithdrawals]);

  const columns = [
    {
      header: "Withdraw Date (তারিখ)",
      accessor: "withdrawalDate",
      render: (row) => (
        <span className="font-medium text-slate-800">
          {row.withdrawalDate ? new Date(row.withdrawalDate).toLocaleDateString("en-GB") : "-"}
        </span>
      ),
    },
    {
      header: "Voucher Code",
      accessor: "withdrawalCode",
      render: (row) => (
        <span className="font-mono font-bold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
          {row.withdrawalCode || "-"}
        </span>
      ),
    },
    {
      header: "Reference No",
      accessor: "referenceNo",
      render: (row) => (
        <span className="font-mono text-slate-600">{row.referenceNo || "-"}</span>
      ),
    },
    {
      header: "From Account (উৎস)",
      accessor: "accountName",
      render: (row) => (
        <span className="font-semibold text-slate-800">{row.accountName || "-"}</span>
      ),
    },
    {
      header: "Purpose / খাত",
      accessor: "purpose",
      render: (row) => (
        <span className="inline-block px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
          {row.purpose || "Owner Drawings"}
        </span>
      ),
    },
    {
      header: "Amount (৳)",
      accessor: "amount",
      className: "text-right",
      render: (row) => (
        <span className="font-mono font-bold text-rose-700 tabular-nums">
          ৳ {Number(row.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      header: "Note",
      accessor: "note",
      render: (row) => (
        <span className="text-xs text-slate-500 max-w-xs truncate block" title={row.note}>
          {row.note || "-"}
        </span>
      ),
    },
    {
      header: "Created By",
      accessor: "createdBy",
      render: (row) => (
        <span className="text-xs text-slate-600 font-medium">{row.createdBy || "-"}</span>
      ),
    },
    // Client: the withdraw TIME must be visible -> Created at (BD date + time)
    createdAtColumn(),
    {
      header: "Action",
      className: "text-center",
      render: (row) => (
        <div className="flex items-center justify-center space-x-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedWithdrawalForVoucher(row);
              setIsVoucherModalOpen(true);
            }}
            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded transition"
            title="Print Voucher"
          >
            <Printer className="w-4 h-4" />
          </button>
          {can("accounts", "edit") && (
            <button
              type="button"
              onClick={() => navigate(`/accounts/withdrawals/edit/${row._id}`)}
              className="p-1.5 text-amber-600 hover:bg-amber-50 rounded transition"
              title="Edit Withdrawal"
            >
              <Edit2 className="w-4 h-4" />
            </button>
          )}
          {can("accounts", "delete") && (
            <button
              type="button"
              onClick={() => handleDelete(row._id, row.withdrawalCode)}
              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded transition"
              title="Delete Withdrawal"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* Header & Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-[#d2d6de]">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <span>Withdraw Cash / টাকা উত্তোলন</span>
            <span className="text-sm font-normal text-slate-500">
              মালিকের ব্যক্তিগত উত্তোলন (Owner Drawings) তালিকা
            </span>
          </h1>
        </div>

        <div className="flex items-center space-x-1.5 text-xs sm:text-sm text-slate-500">
          <Link to="/" className="flex items-center hover:text-[#3c8dbc]">
            <Home className="w-4 h-4 mr-1" />
            Home
          </Link>
          <span>&gt;</span>
          <span className="text-slate-700 font-semibold">Withdrawal List</span>
        </div>
      </div>

      {/* Main Card */}
      <div className="bg-white border border-[#d2d6de] border-t-[3px] border-t-[#dd4b39] rounded-md shadow-xs overflow-hidden">
        {/* Top Controls & Filter Bar */}
        <div className="p-4 border-b border-[#f4f6f9] bg-[#fdfdfd] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Date Range</label>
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
              <label className="block text-xs font-semibold text-slate-600 mb-1">From Account</label>
              <select
                value={filterAccount}
                onChange={(e) => setFilterAccount(e.target.value)}
                className="h-8 px-2 text-xs border border-[#d2d6de] rounded focus:border-[#dd4b39] outline-none bg-white font-medium"
              >
                <option value="">All Accounts</option>
                {rawAccounts.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.accountName}
                  </option>
                ))}
              </select>
            </div>
            {uniqueUsers.length > 1 && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">User</label>
                <select
                  value={filterUser}
                  onChange={(e) => setFilterUser(e.target.value)}
                  className="h-8 px-2 text-xs border border-[#d2d6de] rounded focus:border-[#dd4b39] outline-none bg-white font-medium"
                >
                  <option value="all">All Users</option>
                  {uniqueUsers.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {(filterDate || filterDateTo || filterAccount || filterUser !== "all") && (
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => {
                    setFilterDate("");
                    setFilterDateTo("");
                    setFilterAccount("");
                    setFilterUser("all");
                  }}
                  className="h-8 px-3 text-xs text-rose-600 hover:text-rose-800 font-semibold"
                >
                  Clear Filters
                </button>
              </div>
            )}
          </div>

          <div>
            <Link
              to="/accounts/withdrawals/create"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#dd4b39] hover:bg-[#d73925] text-white text-xs font-bold rounded shadow-xs transition"
            >
              <Plus className="w-4 h-4" />
              <span>+ New Withdrawal (টাকা উত্তোলন)</span>
            </Link>
          </div>
        </div>

        {/* Data Table */}
        <div className="p-4">
          <ERPDataTable
            columns={columns}
            data={filteredWithdrawals}
            filters={[buildSelectFilter("warehouse", "Warehouse", filteredWithdrawals, (r) => r.warehouseName)]}
            loading={loading}
            searchable={true}
            searchPlaceholder="Search by voucher code, account, purpose, user..."
            pagination={true}
            defaultPageSize={15}
          />
        </div>

        {/* Footer Summary */}
        <div className="px-6 py-3 bg-[#fdfdfd] border-t border-[#f4f6f9] flex items-center justify-between text-xs sm:text-sm font-semibold text-slate-700">
          <span>মোট উত্তোলন এন্ট্রি: {filteredWithdrawals.length} টি</span>
          <div className="flex items-center gap-2">
            <span>সর্বমোট উত্তোলিত অর্থ:</span>
            <span className="font-mono font-bold text-rose-700 text-base">
              ৳ {totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </span>
          </div>
        </div>
      </div>

      {/* Voucher Modal */}
      {selectedWithdrawalForVoucher && (
        <WithdrawalVoucherModal
          withdrawal={selectedWithdrawalForVoucher}
          isOpen={isVoucherModalOpen}
          onClose={() => {
            setIsVoucherModalOpen(false);
            setSelectedWithdrawalForVoucher(null);
          }}
        />
      )}
    </div>
  );
}


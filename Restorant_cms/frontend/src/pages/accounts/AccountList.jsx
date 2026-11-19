import React, { useState, useEffect, useMemo } from "react";
import { createdAtColumn } from "../../utils/createdAtColumn.jsx";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import {
  fetchAccounts,
  deleteAccount,
} from "../../store/slices/accountSlice.js";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import { buildSelectFilter } from "../../components/common/tableFilters.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import AccountBookModal from "./AccountBookModal.jsx";
import usePermissions from "../../hooks/usePermissions.js";
import { bdDateTime } from "../../utils/bdTime.js";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import {
  Home,
  Plus,
  Edit2,
  Trash2,
  BookOpen,
  Landmark,
  Wallet,
  ArrowRightLeft,
  PiggyBank,
  Smartphone,
  ArrowUpFromLine,
} from "lucide-react";

export default function AccountList() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { can, isSuperAdmin } = usePermissions();

  const { accounts, loading } = useSelector((state) => state.account);
  const catalogWarehouses = useSelector((state) => state.catalog?.warehouses) || [];

  useEffect(() => {
    dispatch(fetchWarehouses());
  }, [dispatch]);

  const idOf = (v) => String(v?._id || v || "");
  // Warehouse filter: matched by warehouseId (names can repeat / change). A warehouse also uses the
  // company-wide cashboxes (no warehouse) of its own company, so those are listed with it.
  const warehouseFilter = useMemo(() => {
    const owner = new Map();
    const options = new Map();
    catalogWarehouses.forEach((w) => {
      owner.set(idOf(w._id), idOf(w.adminId));
      const company = isSuperAdmin && w.adminId?.name ? ` — ${w.adminId.name}` : "";
      options.set(idOf(w._id), `${w.name || w.warehouseName || "Warehouse"}${company}`);
    });
    (accounts || []).forEach((a) => {
      const wid = idOf(a.warehouseId);
      if (wid && !options.has(wid)) options.set(wid, a.warehouseName || "Warehouse");
      if (wid && !owner.has(wid)) owner.set(wid, idOf(a.adminId));
    });
    return {
      key: "warehouse",
      label: "Warehouse",
      type: "select",
      options: [...options.entries()]
        .map(([value, label]) => ({ value, label }))
        .sort((x, y) => x.label.localeCompare(y.label)),
      getValue: (r) => idOf(r.warehouseId),
      match: (row, selected) => {
        const wid = idOf(row.warehouseId);
        if (wid) return wid === String(selected);
        // Company-wide cashbox: usable by every warehouse of its company. Admin / Manager only ever
        // load their own company; Super Admin must not see another company's company-wide boxes.
        if (!isSuperAdmin) return true;
        const whOwner = owner.get(String(selected));
        return !whOwner || idOf(row.adminId) === whOwner;
      },
    };
  }, [catalogWarehouses, accounts, isSuperAdmin]);

  const [selectedAccountForBook, setSelectedAccountForBook] = useState(null);
  const [isBookModalOpen, setIsBookModalOpen] = useState(false);

  // Cashboxes are NOT separated by business: the topbar Poultry / Medicine toggle never filters them
  // (the server ignores it too). Stale responses are dropped in accountSlice (latest request wins).
  const loadData = () => {
    dispatch(fetchAccounts());
  };

  useEffect(() => {
    loadData();
  }, [dispatch]);

  // Edit / Delete of a cashbox: the server says per row (canManage) - a Manager only their own
  // warehouse cashbox, a company-wide one only Admin / Super Admin
  const canManageRow = (row) => row?.canManage !== false;

  const handleDelete = async (id) => {
    const target = accounts.find((a) => a._id === id);
    const accNum = target?.accountNumber || "";
    const accName = (target?.accountName || "").toLowerCase();

    if (
      accNum === "AC0001" ||
      accNum === "Safayet-01" ||
      accName.includes("safayet") ||
      accName.includes("main cash")
    ) {
      await Swal.fire({
        icon: "error",
        title: "Protected Account",
        text: "The Primary System Cash Account cannot be deleted.",
      });
      return;
    }

    const curBal = Number(target?.currentBalance || 0);
    if (curBal !== 0) {
      await Swal.fire({
        icon: "warning",
        title: "Active Balance Detected",
        html: `This account has an active balance of <b class="text-rose-600">৳ ${curBal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</b>. Please transfer or zero out the balance before deleting.`,
      });
      return;
    }

    const result = await Swal.fire({
      title: "Delete Account?",
      html: `Are you sure you want to delete account <b>"${target?.accountName || id}"</b>?<br/><span class="text-xs text-gray-500">This action cannot be undone if there are linked transactions.</span>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Yes, delete it",
      cancelButtonText: "Cancel",
    });

    if (!result.isConfirmed) return;

    try {
      await dispatch(deleteAccount(id)).unwrap();
      Swal.fire({
        icon: "success",
        title: "Deleted!",
        text: "Account has been deleted successfully.",
        timer: 1800,
        showConfirmButton: false,
      });
      toast.success("Account deleted successfully");
      loadData();
    } catch (err) {
      const errMsg = typeof err === "string" ? err : err?.message || "Failed to delete account";
      Swal.fire({
        icon: "error",
        title: "Cannot Delete Account",
        text: errMsg,
      });
      toast.error(errMsg);
    }
  };

  const handleOpenAccountBook = (account) => {
    setSelectedAccountForBook(account);
    setIsBookModalOpen(true);
  };

  const columns = [
    {
      header: "Account Number",
      accessor: "accountNumber",
      render: (row) => (
        <span className="font-mono text-cyan-800 font-semibold text-xs">
          {row.accountNumber || "-"}
        </span>
      ),
    },
    {
      header: "Account Name",
      accessor: "accountName",
      render: (row) => (
        <div className="flex items-center gap-2">
          {row.accountType === "Mobile Banking" ? (
            <Smartphone className="w-4 h-4 text-purple-600" />
          ) : row.accountType === "Bank" ? (
            <Landmark className="w-4 h-4 text-blue-600" />
          ) : (
            <Wallet className="w-4 h-4 text-emerald-600" />
          )}
          <span className="font-semibold text-gray-800">{row.accountName}</span>
        </div>
      ),
    },
    {
      header: "Account Type",
      accessor: "accountType",
      render: (row) => {
        const type = row.accountType || "Cash";
        const badgeColor =
          type === "Mobile Banking"
            ? "bg-purple-50 text-purple-700 border-purple-200"
            : type === "Bank"
            ? "bg-blue-50 text-blue-700 border-blue-200"
            : "bg-emerald-50 text-emerald-700 border-emerald-200";
        return (
          <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold border ${badgeColor}`}>
            {type}
          </span>
        );
      },
    },
    {
      header: "Parent Account",
      accessor: "parentAccountName",
      render: (row) => (
        <span className="text-gray-600 text-xs">
          {row.parentAccountName || "-"}
        </span>
      ),
    },
    {
      header: "Balance",
      accessor: "currentBalance",
      align: "right",
      render: (row) => {
        const bal = Number(row.currentBalance || 0);
        return (
          <span
            className={`font-mono font-bold text-xs ${
              bal < 0 ? "text-rose-600" : "text-gray-900"
            }`}
          >
            ৳ {bal.toLocaleString(undefined, {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </span>
        );
      },
    },
    {
      header: "Warehouse",
      accessor: "warehouseName",
      render: (row) =>
        row.warehouseId ? (
          <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
            {row.warehouseName || "Warehouse"}
          </span>
        ) : (
          <span className="text-xs font-medium text-slate-500 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded">
            All Warehouses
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
          {row.createdByRole ? <span className="block text-[10px] text-gray-400">{row.createdByRole}</span> : null}
        </span>
      ),
    },
    createdAtColumn(),
  ];

  return (
    <div className="space-y-4">
      {/* Top Header & Breadcrumb matching Screenshot_1.png */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800 tracking-tight flex items-center gap-2">
            <span>Accounts List</span>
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
          <span className="text-gray-700 font-medium">Accounts List</span>
        </div>
      </div>

      {/* Main ERPDataTable */}
      <ERPDataTable
        title="Accounts List"
        permissionModule="accounts"
        addButtonLabel="Create Account"
        addButtonLink="/accounts/add"
        columns={columns}
        data={accounts}
        filters={[
          warehouseFilter,
  buildSelectFilter("accountType", "Account Type", accounts, (r) => r.accountType || "Cash"),
          {
            key: "balance",
            label: "Balance",
            type: "select",
            options: [
              { value: "positive", label: "Positive (> 0)" },
              { value: "zero", label: "Zero" },
              { value: "negative", label: "Negative (< 0)" },
            ],
            getValue: (r) => {
              const b = Number(r.currentBalance || 0);
              return b > 0 ? "positive" : b < 0 ? "negative" : "zero";
            },
          },
        ]}
        loading={loading}
        actionDropdownWidth="w-56"
        renderCustomActions={(row, close) => (
          <div className="py-1 text-xs">
            {/* 1. Account Book */}
            <button
              type="button"
              onClick={() => {
                close?.();
                handleOpenAccountBook(row);
              }}
              className="flex items-center w-full px-4 py-2 text-gray-700 hover:bg-gray-100 hover:text-blue-700 text-left font-medium cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 mr-2 text-blue-600" />
              <span>ক্যাশবুক ও বিবরণী (Account Book)</span>
            </button>

            {/* 2. Add Deposit */}
            {can("deposits", "add") && (
              <button
                type="button"
                onClick={() => {
                  close?.();
                  navigate(`/accounts/deposits/create?creditAccountId=${row._id}`);
                }}
                className="flex items-center w-full px-4 py-2 text-emerald-700 hover:bg-emerald-50 text-left font-medium cursor-pointer"
              >
                <PiggyBank className="w-3.5 h-3.5 mr-2 text-emerald-600" />
                <span>টাকা জমা করুন (Add Deposit)</span>
              </button>
            )}

            {/* 2.1 Withdraw Cash */}
            {can("accounts", "edit") && (
              <button
                type="button"
                onClick={() => {
                  close?.();
                  navigate(`/accounts/withdrawals/create?accountId=${row._id}`);
                }}
                className="flex items-center w-full px-4 py-2 text-rose-700 hover:bg-rose-50 text-left font-medium cursor-pointer"
              >
                <ArrowUpFromLine className="w-3.5 h-3.5 mr-2 text-rose-600" />
                <span>টাকা উত্তোলন করুন (Withdraw Cash)</span>
              </button>
            )}

            {/* 3. Money Transfer */}
            {can("money_transfers", "add") && (
              <button
                type="button"
                onClick={() => {
                  close?.();
                  navigate(`/accounts/money-transfer/create?debitAccountId=${row._id}`);
                }}
                className="flex items-center w-full px-4 py-2 text-indigo-700 hover:bg-indigo-50 text-left font-medium cursor-pointer"
              >
                <ArrowRightLeft className="w-3.5 h-3.5 mr-2 text-indigo-600" />
                <span>ফান্ড ট্রান্সফার (Transfer)</span>
              </button>
            )}

            {/* 4. Edit */}
            {can("accounts", "edit") && canManageRow(row) && (
              <button
                type="button"
                onClick={() => {
                  close?.();
                  navigate(`/accounts/edit/${row._id}`);
                }}
                className="flex items-center w-full px-4 py-2 text-gray-700 hover:bg-gray-100 hover:text-cyan-700 text-left font-medium cursor-pointer border-t border-gray-100"
              >
                <Edit2 className="w-3.5 h-3.5 mr-2 text-cyan-600" />
                <span>এডিট (Edit Account)</span>
              </button>
            )}

            {/* 5. Delete */}
            {can("accounts", "delete") && canManageRow(row) && (
              <button
                type="button"
                onClick={() => {
                  close?.();
                  handleDelete(row._id);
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

      {/* Account Book Statement Modal */}
      {isBookModalOpen && selectedAccountForBook && (
        <AccountBookModal
          account={selectedAccountForBook}
          isOpen={isBookModalOpen}
          onClose={() => {
            setIsBookModalOpen(false);
            setSelectedAccountForBook(null);
          }}
        />
      )}
    </div>
  );
}

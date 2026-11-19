import React, { useState, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate, useParams, Link } from "react-router-dom";
import {
  createAccount,
  updateAccount,
  fetchAccounts,
  fetchNextAccountNumber,
} from "../../store/slices/accountSlice.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import usePermissions from "../../hooks/usePermissions.js";
import toast from "react-hot-toast";
import { bdDateTime } from "../../utils/bdTime.js";
import { Home } from "lucide-react";

export default function AccountForm() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { id } = useParams();
  const isEdit = Boolean(id);

  const { accounts, nextAccountNumber, loading } = useSelector((state) => state.account);
  // The cashbox being edited (Created by / Created at info)
  const [editingAccount, setEditingAccount] = useState(null);

  // Managers: warehouse is locked to their own from the very first render (never "" / null).
  const { isLocked, lockedId, soleWarehouseId, warehouseName } = useWarehouseScope();
  // Super Admin is not a company: a new cashbox must belong to a company's warehouse, otherwise
  // that company's Admin / Managers could never see it.
  const { isSuperAdmin } = usePermissions();
  const superNeedsWarehouse = isSuperAdmin && !isEdit;

  const [formData, setFormData] = useState({
    warehouseId: lockedId || "",
    parentAccountId: "",
    parentAccountName: "",
    accountNumber: "",
    accountName: "",
    accountType: "Cash",
    openingBalance: "0.000",
    note: "",
    status: "Active",
  });
  const [submitting, setSubmitting] = useState(false);

  const rawAccounts = Array.isArray(accounts) ? accounts : [];

  useEffect(() => {
    dispatch(fetchWarehouses());
  }, [dispatch]);

  // Manager: always pinned to the assigned warehouse. Admin with exactly one warehouse: auto-select it.
  useEffect(() => {
    if (isLocked) {
      setFormData((prev) => (prev.warehouseId === lockedId ? prev : { ...prev, warehouseId: lockedId }));
    } else if (!isEdit && soleWarehouseId) {
      // only the ONE warehouse is pre-selected - with several the user must choose
      setFormData((prev) => (prev.warehouseId ? prev : { ...prev, warehouseId: soleWarehouseId }));
    }
  }, [isLocked, lockedId, isEdit, soleWarehouseId]);

  // Cashboxes are not separated by business: always the full list (no topbar business filter)
  useEffect(() => {
    dispatch(fetchAccounts());
    if (!isEdit) {
      dispatch(fetchNextAccountNumber());
    }
  }, [dispatch, isEdit]);

  useEffect(() => {
    if (!isEdit && nextAccountNumber) {
      setFormData((prev) => ({
        ...prev,
        accountNumber: prev.accountNumber || nextAccountNumber,
      }));
    }
  }, [nextAccountNumber, isEdit]);

  useEffect(() => {
    if (isEdit && rawAccounts.length > 0) {
      const existing = rawAccounts.find((a) => a._id === id);
      if (existing) {
        // Manager: only their own warehouse cashbox; company-wide ones only Admin (server rule too)
        if (existing.canManage === false) {
          toast.error("এই ক্যাশবক্স এডিট করার অনুমতি আপনার নেই (company-wide / অন্য ওয়্যারহাউস)");
          navigate("/accounts");
          return;
        }
        setEditingAccount(existing);
        setFormData({
          warehouseId: lockedId || String(existing.warehouseId?._id || existing.warehouseId || ""),
          parentAccountId: existing.parentAccountId || "",
          parentAccountName: existing.parentAccountName || "",
          accountNumber: existing.accountNumber || "",
          accountName: existing.accountName || "",
          accountType: existing.accountType || "Cash",
          openingBalance: existing.openingBalance?.toString() || "0.000",
          note: existing.note || "",
          status: existing.status || "Active",
        });
      }
    }
  }, [isEdit, id, rawAccounts, lockedId, navigate]);

  const handleParentChange = (e) => {
    const parentId = e.target.value;
    if (!parentId) {
      setFormData((prev) => ({
        ...prev,
        parentAccountId: "",
        parentAccountName: "",
      }));
    } else {
      const selected = rawAccounts.find((a) => a._id === parentId);
      setFormData((prev) => ({
        ...prev,
        parentAccountId: parentId,
        parentAccountName: selected ? selected.accountName : "",
      }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.accountNumber.trim()) {
      toast.error("Account Number is required");
      return;
    }
    if (!formData.accountName.trim()) {
      toast.error("Account Name is required");
      return;
    }
    if (superNeedsWarehouse && !formData.warehouseId) {
      toast.error("Select the warehouse (company) this cashbox belongs to");
      return;
    }

    setSubmitting(true);
    try {
      const effectiveWarehouseId = isLocked ? lockedId : formData.warehouseId || "";
      const payload = {
        // Manager: always their own warehouse. Admin: chosen warehouse, or null => company-wide cashbox
        warehouseId: effectiveWarehouseId || null,
        warehouseName: effectiveWarehouseId ? warehouseName(effectiveWarehouseId) : "",
        parentAccountId: formData.parentAccountId || null,
        parentAccountName: formData.parentAccountName || "",
        accountNumber: formData.accountNumber.trim(),
        accountName: formData.accountName.trim(),
        accountType: formData.accountType || "Cash",
        openingBalance: Number(formData.openingBalance) || 0,
        note: formData.note.trim(),
        // Cashboxes are shared by both businesses
        businessType: "both",
        status: formData.status || "Active",
      };

      if (isEdit) {
        await dispatch(updateAccount({ id, data: payload })).unwrap();
        toast.success("Account updated successfully");
      } else {
        await dispatch(createAccount(payload)).unwrap();
        toast.success("Account created successfully");
      }
      navigate("/accounts");
    } catch (err) {
      toast.error(err || "Failed to save account");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-[#d2d6de]">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <span>Accounts</span>
            <span className="text-sm font-normal text-slate-500">
              {isEdit ? "Update Account" : "Add/Update Accounts"}
            </span>
          </h1>
        </div>

        <div className="flex items-center space-x-1.5 text-xs sm:text-sm text-slate-500">
          <Link to="/" className="flex items-center hover:text-[#3c8dbc]">
            <Home className="w-4 h-4 mr-1" />
            Home
          </Link>
          <span>&gt;</span>
          <Link to="/accounts" className="hover:text-[#3c8dbc]">
            Accounts List
          </Link>
          <span>&gt;</span>
          <span className="text-slate-700 font-semibold">Accounts</span>
        </div>
      </div>

      {/* Main AdminLTE Card */}
      <div className="bg-white border border-[#d2d6de] border-t-[3px] border-t-[#00c0ef] rounded-md shadow-xs overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 border-b border-[#f4f6f9] bg-[#fdfdfd]">
          <h2 className="text-sm font-semibold text-slate-700">
            Please Enter Valid Data
          </h2>
          {isEdit && editingAccount && (
            <p className="text-xs text-slate-500 mt-1">
              Created by: <span className="font-semibold text-slate-700">{editingAccount.createdBy || "-"}</span>
              {editingAccount.createdByRole ? ` (${editingAccount.createdByRole})` : ""}
              {" · "}Created at:{" "}
              <span className="font-semibold text-slate-700">
                {editingAccount.createdAt ? bdDateTime(editingAccount.createdAt) : "-"}
              </span>
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-4 sm:p-6 md:p-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
            {/* Left Column */}
            <div className="space-y-4">
              {/* Parent Account */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700">
                  Parent Account
                </label>
                <div className="sm:col-span-2">
                  <select
                    value={formData.parentAccountId}
                    onChange={handleParentChange}
                    className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white"
                  >
                    <option value="">-CREATE ACCOUNT HEAD (মেইন হেড)-</option>
                    {rawAccounts
                      .filter((a) => !isEdit || a._id !== id)
                      .map((a) => (
                        <option key={a._id} value={a._id}>
                          {a.accountName} ({a.accountNumber})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {/* Account Number */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700">
                  Account Number <span className="text-rose-500 font-bold">*</span>
                </label>
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    required
                    value={formData.accountNumber}
                    onChange={(e) =>
                      setFormData({ ...formData, accountNumber: e.target.value })
                    }
                    placeholder="e.g. AC0002"
                    className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none font-mono font-medium"
                  />
                </div>
              </div>

              {/* Account Name */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700">
                  Account Name <span className="text-rose-500 font-bold">*</span>
                </label>
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    required
                    value={formData.accountName}
                    onChange={(e) =>
                      setFormData({ ...formData, accountName: e.target.value })
                    }
                    placeholder="e.g. মেইন ক্যাশ কাউন্টার, বিকাশ মার্চেন্ট, ব্যাংক"
                    className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none"
                  />
                </div>
              </div>

              {/* Account Type */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700">
                  Account Type <span className="text-rose-500 font-bold">*</span>
                </label>
                <div className="sm:col-span-2">
                  <select
                    value={formData.accountType}
                    onChange={(e) =>
                      setFormData({ ...formData, accountType: e.target.value })
                    }
                    className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium text-slate-800"
                  >
                    <option value="Cash">Cash (নগদ ক্যাশ)</option>
                    <option value="Mobile Banking">Mobile Banking (বিকাশ / নগদ / রকেট)</option>
                    <option value="Bank">Bank (ব্যাংক একাউন্ট)</option>
                  </select>
                </div>
              </div>

              {/* Opening Balance */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700">
                  Opening Balance <span className="text-rose-500 font-bold">*</span>
                </label>
                <div className="sm:col-span-2">
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={formData.openingBalance}
                    onChange={(e) =>
                      setFormData({ ...formData, openingBalance: e.target.value })
                    }
                    className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none tabular-nums font-semibold"
                  />
                  {isEdit && (
                    <span className="text-xs text-amber-700 mt-1 block">
                      প্রারম্ভিক ব্যালেন্স পরিবর্তন করলে কারেন্ট ব্যালেন্স স্বয়ংক্রিয়ভাবে অ্যাডজাস্ট হবে।
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Right Column */}
            <div className="space-y-4">
              {/* Warehouse */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700">
                  Warehouse (ওয়্যারহাউস)
                </label>
                <div className="sm:col-span-2">
                  {/* Admin: a warehouse, or none = company-wide cashbox; Super Admin: must choose (grouped by company) */}
                  <WarehouseSelect
                    value={isLocked ? lockedId : formData.warehouseId}
                    autoSelect={false}
                    required={superNeedsWarehouse}
                    allowEmpty={!superNeedsWarehouse}
                    emptyLabel="All Warehouses — Company-wide (সব ওয়্যারহাউস)"
                    placeholder="-- Select warehouse (company) --"
                    onChange={(v) => setFormData((prev) => ({ ...prev, warehouseId: v }))}
                    className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white"
                  />
                  <span className="text-xs text-slate-500 mt-1 block">
                    {isLocked
                      ? "এই ক্যাশবক্স আপনার ওয়্যারহাউসের সাথে স্বয়ংক্রিয়ভাবে যুক্ত হবে।"
                      : superNeedsWarehouse
                      ? "ক্যাশবক্সটি নির্বাচিত গোডাউনের কোম্পানির (এডমিনের) অধীনে তৈরি হবে।"
                      : "ফাঁকা রাখলে ক্যাশবক্সটি কোম্পানির সব ওয়্যারহাউসে ব্যবহার করা যাবে।"}
                  </span>
                </div>
              </div>

              {/* Status */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700">
                  Status
                </label>
                <div className="sm:col-span-2">
                  <select
                    value={formData.status}
                    onChange={(e) =>
                      setFormData({ ...formData, status: e.target.value })
                    }
                    className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white"
                  >
                    <option value="Active">Active (সক্রিয়)</option>
                    <option value="Inactive">Inactive (নিষ্ক্রিয়)</option>
                  </select>
                </div>
              </div>

              {/* Note */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-start gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700 pt-2">
                  Note
                </label>
                <div className="sm:col-span-2">
                  <textarea
                    rows={4}
                    value={formData.note}
                    onChange={(e) =>
                      setFormData({ ...formData, note: e.target.value })
                    }
                    placeholder="Enter account remarks, branch or transaction details..."
                    className="w-full p-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none resize-y"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="mt-8 flex flex-col sm:flex-row justify-center items-center gap-3 border-t border-[#f4f6f9] pt-6">
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto min-w-[140px] px-8 py-2.5 bg-[#00a65a] hover:bg-[#008d4c] text-white font-semibold text-sm rounded transition shadow-xs disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Save"}
            </button>
            <button
              type="button"
              onClick={() => navigate("/accounts")}
              className="w-full sm:w-auto min-w-[140px] px-8 py-2.5 bg-[#f39c12] hover:bg-[#e08e0b] text-white font-semibold text-sm rounded transition shadow-xs"
            >
              Close
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

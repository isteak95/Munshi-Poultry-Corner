import React, { useState, useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate, useParams, Link, useSearchParams } from "react-router-dom";
import {
  createTransfer,
  updateTransfer,
  fetchAccounts,
  fetchNextTransferCode,
} from "../../store/slices/accountSlice.js";
import toast from "react-hot-toast";
import api from "../../services/api.js";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import { Home, ArrowRightLeft, Wallet } from "lucide-react";
import { todayBD, bdDate } from "../../utils/bdTime.js";

export default function MoneyTransferForm() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { id } = useParams();
  const isEdit = Boolean(id);
  const [searchParams] = useSearchParams();
  const preselectedDebit = searchParams.get("debitAccountId");

  const { accounts, transfers, nextTransferCode } = useSelector((state) => state.account);
  const { activeBusiness } = useSelector((state) => state.business);

  const [formData, setFormData] = useState({
    transferDate: todayBD(),
    transferCode: "",
    debitAccountId: preselectedDebit || "",
    debitAccountName: "",
    creditAccountId: "",
    creditAccountName: "",
    amount: "",
    referenceNo: "",
    note: "",
  });
  const [submitting, setSubmitting] = useState(false);

  const rawAccounts = Array.isArray(accounts) ? accounts : [];
  const rawTransfers = Array.isArray(transfers) ? transfers : [];

  // Company-wide cashboxes have no warehouse: the move then names its source / destination warehouse
  // (the destination may be any warehouse of the company, so the company list is loaded here)
  const [fromWarehouseId, setFromWarehouseId] = useState("");
  const [toWarehouseId, setToWarehouseId] = useState("");
  const [companyWarehouses, setCompanyWarehouses] = useState([]);
  useEffect(() => {
    api
      .get("/warehouses", { params: { scope: "company" } })
      .then((res) => setCompanyWarehouses(Array.isArray(res.data?.data) ? res.data.data : []))
      .catch(() => setCompanyWarehouses([]));
  }, []);

  useEffect(() => {
    dispatch(fetchAccounts({ businessType: activeBusiness }));
    if (!isEdit) {
      dispatch(fetchNextTransferCode());
    }
  }, [dispatch, activeBusiness, isEdit]);

  useEffect(() => {
    if (preselectedDebit && rawAccounts.length > 0 && !formData.debitAccountId) {
      const acc = rawAccounts.find((a) => a._id === preselectedDebit);
      if (acc) {
        setFormData((prev) => ({
          ...prev,
          debitAccountId: acc._id,
          debitAccountName: acc.accountName,
        }));
      }
    }
  }, [preselectedDebit, rawAccounts]);

  useEffect(() => {
    if (!isEdit && nextTransferCode) {
      setFormData((prev) => ({
        ...prev,
        transferCode: prev.transferCode || nextTransferCode,
      }));
    }
  }, [nextTransferCode, isEdit]);

  useEffect(() => {
    if (isEdit && rawTransfers.length > 0) {
      const existing = rawTransfers.find((t) => t._id === id);
      if (existing) {
        setFormData({
          transferDate: existing.transferDate
            ? bdDate(existing.transferDate)
            : todayBD(),
          transferCode: existing.transferCode || "",
          debitAccountId: existing.debitAccountId || "",
          debitAccountName: existing.debitAccountName || "",
          creditAccountId: existing.creditAccountId || "",
          creditAccountName: existing.creditAccountName || "",
          amount: existing.amount?.toString() || "0.000",
          referenceNo: existing.referenceNo || "",
          note: existing.note || "",
        });
      }
    }
  }, [isEdit, id, rawTransfers]);

  const handleDebitChange = (e) => {
    const accId = e.target.value;
    const acc = rawAccounts.find((a) => a._id === accId);
    setFormData((prev) => ({
      ...prev,
      debitAccountId: accId,
      debitAccountName: acc ? acc.accountName : "",
    }));
  };

  const handleCreditChange = (e) => {
    const accId = e.target.value;
    const acc = rawAccounts.find((a) => a._id === accId);
    setFormData((prev) => ({
      ...prev,
      creditAccountId: accId,
      creditAccountName: acc ? acc.accountName : "",
    }));
  };

  // Synchronous lock: blocks a second submit fired before React re-renders the disabled button
  const submitLockRef = useRef(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current) return; // a save is already in progress (double-click guard)
    if (!formData.transferDate) {
      toast.error("Transfer Date is required");
      return;
    }
    if (!formData.debitAccountId) {
      toast.error("Please select a Debit Account (source)");
      return;
    }
    if (!formData.creditAccountId) {
      toast.error("Please select a Credit Account (destination)");
      return;
    }
    if (formData.debitAccountId === formData.creditAccountId) {
      toast.error("Debit Account and Credit Account cannot be the same!");
      return;
    }
    const numAmount = Number(formData.amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      toast.error("Please enter a valid transfer amount greater than 0");
      return;
    }
    const debitAcc = rawAccounts.find((a) => a._id === formData.debitAccountId);
    const creditAcc = rawAccounts.find((a) => a._id === formData.creditAccountId);
    if ((debitAcc && !String(debitAcc.warehouseId?._id || debitAcc.warehouseId || "") && !fromWarehouseId) || (creditAcc && !String(creditAcc.warehouseId?._id || creditAcc.warehouseId || "") && !toWarehouseId)) {
      toast.error("কোম্পানি-ব্যাপী ক্যাশবক্সের জন্য গুদাম নির্বাচন করুন (Select the warehouse of the company-wide cashbox)");
      return;
    }

    setSubmitting(true);
    submitLockRef.current = true;
    try {
      const payload = {
        transferDate: formData.transferDate,
        transferCode: formData.transferCode,
        debitAccountId: formData.debitAccountId,
        debitAccountName: formData.debitAccountName,
        creditAccountId: formData.creditAccountId,
        creditAccountName: formData.creditAccountName,
        amount: numAmount,
        referenceNo: formData.referenceNo.trim(),
        note: formData.note.trim(),
        // Cash documents are business-neutral (the server stores "both" anyway)
        businessType: "both",
        fromWarehouseId: fromWarehouseId || undefined,
        toWarehouseId: toWarehouseId || undefined,
      };

      if (isEdit) {
        await dispatch(updateTransfer({ id, data: payload })).unwrap();
        toast.success("Transfer updated successfully");
      } else {
        await dispatch(createTransfer(payload)).unwrap();
        toast.success("Money transferred successfully");
      }
      navigate("/accounts/money-transfer");
    } catch (err) {
      toast.error(err || "Failed to process transfer");
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-[#d2d6de]">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <span>Money Transfer</span>
            <span className="text-sm font-normal text-slate-500">
              {isEdit ? "Update Transfer" : "New Money Transfer"}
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
            Accounts
          </Link>
          <span>&gt;</span>
          <span className="text-slate-700 font-semibold">Money Transfer</span>
        </div>
      </div>

      {/* Main AdminLTE Card */}
      <div className="bg-white border border-[#d2d6de] border-t-[3px] border-t-[#00c0ef] rounded-md shadow-xs overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 border-b border-[#f4f6f9] bg-[#fdfdfd]">
          <h2 className="text-sm font-semibold text-slate-700">
            Please Enter Valid Data
          </h2>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-4 sm:p-6 md:p-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
            {/* Row 1 Left: Transfer Date */}
            <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700">
                Transfer Date <span className="text-rose-500 font-bold">*</span>
              </label>
              <div className="sm:col-span-2">
                <input
                  type="date"
                  required
                  value={formData.transferDate}
                  onChange={(e) =>
                    setFormData({ ...formData, transferDate: e.target.value })
                  }
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white"
                />
              </div>
            </div>

            {/* Row 1 Right: Transfer Code */}
            <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700">
                Transfer Code <span className="text-rose-500 font-bold">*</span>
              </label>
              <div className="sm:col-span-2">
                <input
                  type="text"
                  required
                  readOnly={!isEdit}
                  value={formData.transferCode}
                  onChange={(e) =>
                    setFormData({ ...formData, transferCode: e.target.value })
                  }
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-slate-50 font-mono font-bold text-[#3c8dbc]"
                />
              </div>
            </div>

            {/* Row 2 Left: Debit Account */}
            <div className="grid grid-cols-1 sm:grid-cols-3 items-start gap-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700 pt-2">
                From (উৎস একাউন্ট) <span className="text-rose-500 font-bold">*</span>
              </label>
              <div className="sm:col-span-2">
                <select
                  required
                  value={formData.debitAccountId}
                  onChange={handleDebitChange}
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium"
                >
                  <option value="">-Select Source Account (যেখান থেকে টাকা যাবে)-</option>
                  {rawAccounts.map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.accountName} ({a.accountNumber}) - Bal: ৳{Number(a.currentBalance || 0).toLocaleString()}
                    </option>
                  ))}
                </select>
                {(() => {
                  const acc = rawAccounts.find((a) => a._id === formData.debitAccountId);
                  return acc && !String(acc.warehouseId?._id || acc.warehouseId || "") ? (
                    <div className="mt-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">From Warehouse (গুদাম) *</label>
                      <WarehouseSelect
                        value={fromWarehouseId}
                        onChange={(v) => setFromWarehouseId(v)}
                        className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white"
                      />
                    </div>
                  ) : null;
                })()}
                {formData.debitAccountId && (
                  <div className="mt-1 text-xs text-rose-600 font-medium">
                    Current Balance: ৳ {Number(rawAccounts.find(a => a._id === formData.debitAccountId)?.currentBalance || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                )}
              </div>
            </div>

            {/* Row 2 Right: Credit Account */}
            <div className="grid grid-cols-1 sm:grid-cols-3 items-start gap-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700 pt-2">
                To (গন্তব্য একাউন্ট) <span className="text-rose-500 font-bold">*</span>
              </label>
              <div className="sm:col-span-2">
                <select
                  required
                  value={formData.creditAccountId}
                  onChange={handleCreditChange}
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium"
                >
                  <option value="">-Select Destination Account (যেখানে টাকা ঢুকবে)-</option>
                  {rawAccounts.map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.accountName} ({a.accountNumber}) - Bal: ৳{Number(a.currentBalance || 0).toLocaleString()}
                    </option>
                  ))}
                </select>
                {(() => {
                  const acc = rawAccounts.find((a) => a._id === formData.creditAccountId);
                  return acc && !String(acc.warehouseId?._id || acc.warehouseId || "") ? (
                    <div className="mt-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">To Warehouse (গুদাম) *</label>
                      <select
                        value={toWarehouseId}
                        onChange={(e) => setToWarehouseId(e.target.value)}
                        className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white"
                      >
                        <option value="">-Select Warehouse-</option>
                        {companyWarehouses
                          .filter((w) => String(w.adminId?._id || w.adminId || "") === String(acc.adminId?._id || acc.adminId || ""))
                          .map((w) => (
                            <option key={w._id} value={w._id}>
                              {w.name || w.warehouseName}
                            </option>
                          ))}
                      </select>
                    </div>
                  ) : null;
                })()}
                {formData.creditAccountId && (
                  <div className="mt-1 text-xs text-emerald-600 font-medium">
                    Current Balance: ৳ {Number(rawAccounts.find(a => a._id === formData.creditAccountId)?.currentBalance || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                )}
              </div>
            </div>

            {/* Row 3 Left: Amount */}
            <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700">
                Amount (৳) <span className="text-rose-500 font-bold">*</span>
              </label>
              <div className="sm:col-span-2">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0.00"
                  value={formData.amount}
                  onChange={(e) =>
                    setFormData({ ...formData, amount: e.target.value })
                  }
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none font-mono font-bold text-slate-900 tabular-nums"
                />
              </div>
            </div>

            {/* Row 3 Right: Reference No. */}
            <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700">
                Reference No.
              </label>
              <div className="sm:col-span-2">
                <input
                  type="text"
                  value={formData.referenceNo}
                  onChange={(e) =>
                    setFormData({ ...formData, referenceNo: e.target.value })
                  }
                  placeholder="e.g. Bank slip, check no., or Txn ID"
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none"
                />
              </div>
            </div>

            {/* Row 4: Note */}
            <div className="md:col-span-2">
              <div className="grid grid-cols-1 sm:grid-cols-6 items-start gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700 pt-2 sm:col-span-1">
                  Note
                </label>
                <div className="sm:col-span-5">
                  <textarea
                    rows={3}
                    value={formData.note}
                    onChange={(e) =>
                      setFormData({ ...formData, note: e.target.value })
                    }
                    placeholder="Enter transfer notes or reasons..."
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
              {submitting ? "Processing..." : "Save"}
            </button>
            <button
              type="button"
              onClick={() => navigate("/accounts/money-transfer")}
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

import React, { useState, useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate, useParams, Link, useSearchParams } from "react-router-dom";
import {
  createDeposit,
  updateDeposit,
  fetchAccounts,
  fetchNextDepositCode,
} from "../../store/slices/accountSlice.js";
import toast from "react-hot-toast";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import { Home, PiggyBank, PlusCircle, Printer } from "lucide-react";
import { printA4Memo, getTodayBD } from "../../utils/exportUtils.js";
import DepositVoucherModal from "./DepositVoucherModal.jsx";
import { todayBD, bdDate } from "../../utils/bdTime.js";

export default function DepositForm() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { id } = useParams();
  const isEdit = Boolean(id);
  const [searchParams] = useSearchParams();
  const preselectedCredit = searchParams.get("creditAccountId");

  const { accounts, deposits, nextDepositCode } = useSelector((state) => state.account);
  const { activeBusiness } = useSelector((state) => state.business);

  const [formData, setFormData] = useState({
    depositDate: todayBD(),
    depositCode: "",
    referenceNo: "",
    creditAccountId: preselectedCredit || "",
    creditAccountName: "",
    amount: "",
    note: "",
    sourceName: "",
    paymentType: "Cash",
  });
  const [submitting, setSubmitting] = useState(false);
  const [printDeposit, setPrintDeposit] = useState(null);

  const rawAccounts = Array.isArray(accounts) ? accounts : [];
  // Warehouse of the deposit when the receiving cashbox is company-wide (no warehouse of its own)
  const [cashWarehouseId, setCashWarehouseId] = useState("");
  const rawDeposits = Array.isArray(deposits) ? deposits : [];

  useEffect(() => {
    dispatch(fetchAccounts({ businessType: activeBusiness }));
    if (!isEdit) {
      dispatch(fetchNextDepositCode());
    }
  }, [dispatch, activeBusiness, isEdit]);

  useEffect(() => {
    if (preselectedCredit && rawAccounts.length > 0 && !formData.creditAccountId) {
      const acc = rawAccounts.find((a) => a._id === preselectedCredit);
      if (acc) {
        setFormData((prev) => ({
          ...prev,
          creditAccountId: acc._id,
          creditAccountName: acc.accountName,
        }));
      }
    }
  }, [preselectedCredit, rawAccounts]);

  // Only one active cashbox available -> select it by default (avoids a pointless validation error)
  useEffect(() => {
    if (isEdit || formData.creditAccountId) return;
    const active = rawAccounts.filter((a) => String(a.status || "Active").toLowerCase() === "active");
    if (active.length === 1) {
      setFormData((prev) =>
        prev.creditAccountId ? prev : { ...prev, creditAccountId: active[0]._id, creditAccountName: active[0].accountName }
      );
    }
  }, [rawAccounts, isEdit, formData.creditAccountId]);

  useEffect(() => {
    if (!isEdit && nextDepositCode) {
      setFormData((prev) => ({
        ...prev,
        depositCode: prev.depositCode || nextDepositCode,
      }));
    }
  }, [nextDepositCode, isEdit]);

  useEffect(() => {
    if (isEdit && rawDeposits.length > 0) {
      const existing = rawDeposits.find((d) => d._id === id);
      if (existing) {
        setFormData({
          depositDate: existing.depositDate
            ? bdDate(existing.depositDate)
            : todayBD(),
          depositCode: existing.depositCode || "",
          referenceNo: existing.referenceNo || "",
          creditAccountId: existing.creditAccountId || "",
          creditAccountName: existing.creditAccountName || "",
          amount: existing.amount?.toString() || "0.00",
          note: existing.note || "",
          sourceName: existing.sourceName || "",
          paymentType: existing.paymentType || "Cash",
        });
        setCashWarehouseId(String(existing.warehouseId?._id || existing.warehouseId || ""));
      }
    }
  }, [isEdit, id, rawDeposits]);

  const handleAccountChange = (e) => {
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
    if (!formData.depositDate) {
      toast.error("Deposit Date is required");
      return;
    }
    if (!formData.creditAccountId) {
      toast.error("Please select an Account (যে অ্যাকাউন্টে টাকা জমা হবে)");
      return;
    }
    const numAmount = Number(formData.amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      toast.error("Please enter a valid deposit amount greater than 0");
      return;
    }
    const creditAcc = rawAccounts.find((a) => a._id === formData.creditAccountId);
    if (creditAcc && !String(creditAcc.warehouseId?._id || creditAcc.warehouseId || "") && !cashWarehouseId) {
      toast.error("এই ক্যাশবক্সটি কোম্পানি-ব্যাপী; গুদাম নির্বাচন করুন (Select the warehouse for this company-wide cashbox)");
      return;
    }

    setSubmitting(true);
    submitLockRef.current = true;
    try {
      const payload = {
        depositDate: formData.depositDate,
        depositCode: formData.depositCode,
        referenceNo: formData.referenceNo.trim(),
        debitAccountId: null,
        debitAccountName: "",
        creditAccountId: formData.creditAccountId,
        creditAccountName: formData.creditAccountName,
        amount: numAmount,
        note: formData.note.trim(),
        // Cash documents are business-neutral (the server stores "both" anyway)
        businessType: "both",
        sourceName: (formData.sourceName || "").trim(),
        paymentType: formData.paymentType || "Cash",
        warehouseId: cashWarehouseId || undefined,
      };

      let savedDeposit = null;
      if (isEdit) {
        savedDeposit = await dispatch(updateDeposit({ id, data: payload })).unwrap();
        toast.success("Deposit updated successfully");
      } else {
        savedDeposit = await dispatch(createDeposit(payload)).unwrap();
        toast.success("Deposit recorded successfully");
        // Auto-open print memo after successful creation
        if (savedDeposit) setPrintDeposit(savedDeposit);
      }
      if (!savedDeposit) navigate("/accounts/deposits");
    } catch (err) {
      toast.error(err || "Failed to save deposit");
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
            <span>Add Cash / Deposit</span>
            <span className="text-sm font-normal text-slate-500">
              {isEdit ? "Update Cash Deposit" : "বাহির থেকে নতুন টাকা/মূলধন জমা"}
            </span>
          </h1>
        </div>

        <div className="flex items-center space-x-1.5 text-xs sm:text-sm text-slate-500">
          <Link to="/" className="flex items-center hover:text-[#3c8dbc]">
            <Home className="w-4 h-4 mr-1" />
            Home
          </Link>
          <span>&gt;</span>
          <Link to="/accounts/deposits" className="hover:text-[#3c8dbc]">
            Deposit List
          </Link>
          <span>&gt;</span>
          <span className="text-slate-700 font-semibold">New Deposit</span>
        </div>
      </div>

      {/* Main AdminLTE Card */}
      <div className="bg-white border border-[#d2d6de] border-t-[3px] border-t-[#00c0ef] rounded-md shadow-xs overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 border-b border-[#f4f6f9] bg-[#fdfdfd] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-700">
            Please Enter Deposit Details (সরাসরি ক্যাশ বা ব্যাংকে টাকা জমা)
          </h2>
          <span className="text-xs text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded font-medium border border-emerald-200">
            External / Owner Direct Capital
          </span>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-4 sm:p-6 md:p-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">
            {/* Row 1 Left: Deposit Date */}
            <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700">
                Deposit Date <span className="text-rose-500 font-bold">*</span>
              </label>
              <div className="sm:col-span-2">
                <input
                  type="date"
                  required
                  value={formData.depositDate}
                  onChange={(e) =>
                    setFormData({ ...formData, depositDate: e.target.value })
                  }
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium"
                />
              </div>
            </div>

            {/* Row 1 Right: Reference No. */}
            <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700">
                Reference / Slip No.
              </label>
              <div className="sm:col-span-2">
                <input
                  type="text"
                  value={formData.referenceNo}
                  onChange={(e) =>
                    setFormData({ ...formData, referenceNo: e.target.value })
                  }
                  placeholder="e.g. Bank slip or deposit receipt no."
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none"
                />
              </div>
            </div>

            {/* Row 2 Left: Deposit To Account (Single Account - Receiver) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 items-start gap-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700 pt-2">
                Deposit To Account <span className="text-rose-500 font-bold">*</span>
              </label>
              <div className="sm:col-span-2">
                <select
                  required
                  value={formData.creditAccountId}
                  onChange={handleAccountChange}
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-semibold text-gray-800"
                >
                  <option value="">-Select Account (যে অ্যাকাউন্টে টাকা জমা হবে)-</option>
                  {rawAccounts.map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.accountName} ({a.accountNumber}) - Bal: ৳{Number(a.currentBalance || 0).toLocaleString()}
                    </option>
                  ))}
                </select>
                {/* A company-wide cashbox: the money belongs to ONE warehouse, chosen here */}
                {rawAccounts.find((a) => a._id === formData.creditAccountId) && !String(rawAccounts.find((a) => a._id === formData.creditAccountId).warehouseId?._id || rawAccounts.find((a) => a._id === formData.creditAccountId).warehouseId || "") && (
                  <div className="mt-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Warehouse (গুদাম) <span className="text-rose-500">*</span>
                    </label>
                    <WarehouseSelect
                      value={cashWarehouseId}
                      onChange={(v) => setCashWarehouseId(v)}
                      className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white"
                    />
                  </div>
                )}
                {formData.creditAccountId && (
                  <div className="mt-1 text-xs text-emerald-600 font-medium">
                    Current Balance: ৳ {Number(rawAccounts.find(a => a._id === formData.creditAccountId)?.currentBalance || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                )}
              </div>
            </div>

            {/* Row 2 Right: Amount */}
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

            {/* Row 3: Source Name & Payment Type */}
            <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700">
                কার কাছ থেকে এসেছে <span className="text-xs font-normal text-slate-500">(Source Name)</span>
              </label>
              <div className="sm:col-span-2">
                <input
                  type="text"
                  value={formData.sourceName}
                  onChange={(e) =>
                    setFormData({ ...formData, sourceName: e.target.value })
                  }
                  placeholder="যেমন: মালিক, ব্যাংক, পার্টনার ইত্যাদি"
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700">
                পেমেন্ট পদ্ধতি <span className="text-xs font-normal text-slate-500">(Payment Type)</span>
              </label>
              <div className="sm:col-span-2">
                <select
                  value={formData.paymentType}
                  onChange={(e) =>
                    setFormData({ ...formData, paymentType: e.target.value })
                  }
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium"
                >
                  <option value="Cash">Cash (নগদ)</option>
                  <option value="bKash">bKash</option>
                  <option value="Nagad">Nagad</option>
                  <option value="Rocket">Rocket</option>
                  <option value="Bank Transfer">Bank Transfer (ব্যাংক ট্রান্সফার)</option>
                  <option value="Cheque">Cheque (চেক)</option>
                  <option value="Other">Other (অন্যান্য)</option>
                </select>
              </div>
            </div>

            {/* Row 4: Note / Source of Deposit */}
            <div className="grid grid-cols-1 sm:grid-cols-6 items-start gap-2 md:col-span-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700 pt-2 sm:col-span-1">
                Source / Note
              </label>
              <div className="sm:col-span-5">
                <input
                  type="text"
                  value={formData.note}
                  onChange={(e) =>
                    setFormData({ ...formData, note: e.target.value })
                  }
                  placeholder="যেমন: মালিকের ব্যক্তিগত মূলধন, ব্যাংক লোন, বিবিধ ইত্যাদি"
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none"
                />
                <span className="text-xs text-gray-500 mt-1 block">
                  টাকাটি কোথা থেকে বা কী উদ্দেশ্যে জমা হচ্ছে তা লিখে রাখুন (ঐচ্ছিক)।
                </span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="mt-8 flex flex-col sm:flex-row justify-center items-center gap-3 border-t border-[#f4f6f9] pt-6">
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto min-w-[140px] px-8 py-2.5 bg-[#00a65a] hover:bg-[#008d4c] text-white font-semibold text-sm rounded transition shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Saving..." : "Save Deposit"}
            </button>
            <button
              type="button"
              onClick={() => navigate("/accounts/deposits")}
              className="w-full sm:w-auto min-w-[140px] px-8 py-2.5 bg-[#f39c12] hover:bg-[#e08e0b] text-white font-semibold text-sm rounded transition shadow-xs cursor-pointer"
            >
              Close
            </button>
          </div>
        </form>
      </div>

      {/* Print Memo Modal (shown after successful save) */}
      {printDeposit && (
        <DepositVoucherModal
          deposit={printDeposit}
          isOpen={true}
          onClose={() => {
            setPrintDeposit(null);
            navigate("/accounts/deposits");
          }}
        />
      )}
    </div>
  );
}

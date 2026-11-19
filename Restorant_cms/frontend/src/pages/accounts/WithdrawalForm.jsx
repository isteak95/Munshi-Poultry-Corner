import React, { useState, useEffect, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate, useParams, Link, useSearchParams } from "react-router-dom";
import {
  createWithdrawal,
  updateWithdrawal,
  fetchAccounts,
  fetchNextWithdrawalCode,
  fetchWithdrawals,
} from "../../store/slices/accountSlice.js";
import toast from "react-hot-toast";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import { Home, ArrowUpFromLine, AlertTriangle } from "lucide-react";
import { todayBD, bdDate } from "../../utils/bdTime.js";

export default function WithdrawalForm() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { id } = useParams();
  const isEdit = Boolean(id);
  const [searchParams] = useSearchParams();
  const preselectedAccount = searchParams.get("accountId");

  const { accounts, withdrawals, nextWithdrawalCode } = useSelector((state) => state.account);
  const { activeBusiness } = useSelector((state) => state.business);

  // Warehouse of the withdrawal when the cashbox is company-wide (no warehouse of its own)

  const [cashWarehouseId, setCashWarehouseId] = useState("");

  const [formData, setFormData] = useState({
    withdrawalDate: todayBD(),
    withdrawalCode: "",
    referenceNo: "",
    accountId: preselectedAccount || "",
    accountName: "",
    amount: "",
    purpose: "মালিকের ব্যক্তিগত উত্তোলন (Owner Drawings)",
    note: "",
  });
  const [submitting, setSubmitting] = useState(false);

  const rawAccounts = Array.isArray(accounts) ? accounts : [];
  const rawWithdrawals = Array.isArray(withdrawals) ? withdrawals : [];

  useEffect(() => {
    dispatch(fetchAccounts({ businessType: activeBusiness }));
    if (!isEdit) {
      dispatch(fetchNextWithdrawalCode());
    } else {
      dispatch(fetchWithdrawals({ businessType: activeBusiness }));
    }
  }, [dispatch, activeBusiness, isEdit]);

  useEffect(() => {
    if (preselectedAccount && rawAccounts.length > 0 && !formData.accountId) {
      const acc = rawAccounts.find((a) => a._id === preselectedAccount);
      if (acc) {
        setFormData((prev) => ({
          ...prev,
          accountId: acc._id,
          accountName: acc.accountName,
        }));
      }
    }
  }, [preselectedAccount, rawAccounts]);

  // Only one active cashbox available -> select it by default (avoids a pointless validation error)
  useEffect(() => {
    if (isEdit || formData.accountId) return;
    const active = rawAccounts.filter((a) => String(a.status || "Active").toLowerCase() === "active");
    if (active.length === 1) {
      setFormData((prev) =>
        prev.accountId ? prev : { ...prev, accountId: active[0]._id, accountName: active[0].accountName }
      );
    }
  }, [rawAccounts, isEdit, formData.accountId]);

  useEffect(() => {
    if (!isEdit && nextWithdrawalCode) {
      setFormData((prev) => ({
        ...prev,
        withdrawalCode: prev.withdrawalCode || nextWithdrawalCode,
      }));
    }
  }, [nextWithdrawalCode, isEdit]);

  useEffect(() => {
    if (isEdit && rawWithdrawals.length > 0) {
      const existing = rawWithdrawals.find((w) => w._id === id);
      if (existing) {
        setFormData({
          withdrawalDate: existing.withdrawalDate
            ? bdDate(existing.withdrawalDate)
            : todayBD(),
          withdrawalCode: existing.withdrawalCode || "",
          referenceNo: existing.referenceNo || "",
          accountId: existing.accountId || "",
          accountName: existing.accountName || "",
          amount: existing.amount?.toString() || "0.00",
          purpose: existing.purpose || "মালিকের ব্যক্তিগত উত্তোলন (Owner Drawings)",
          note: existing.note || "",
        });
        setCashWarehouseId(String(existing.warehouseId?._id || existing.warehouseId || ""));
      }
    }
  }, [isEdit, id, rawWithdrawals]);

  const handleAccountChange = (e) => {
    const accId = e.target.value;
    const acc = rawAccounts.find((a) => a._id === accId);
    setFormData((prev) => ({
      ...prev,
      accountId: accId,
      accountName: acc ? acc.accountName : "",
    }));
  };

  const selectedAcc = rawAccounts.find((a) => a._id === formData.accountId);
  const currentAccBalance = Number(selectedAcc?.currentBalance || 0);
  const enteredAmount = Number(formData.amount || 0);
  const isOverBalance = enteredAmount > currentAccBalance && currentAccBalance > 0;

  // Synchronous lock: blocks a second submit fired before React re-renders the disabled button
  const submitLockRef = useRef(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current) return; // a save is already in progress (double-click guard)
    if (!formData.withdrawalDate) {
      toast.error("Withdrawal Date is required");
      return;
    }
    if (!formData.accountId) {
      toast.error("Please select an Account (যে অ্যাকাউন্ট থেকে টাকা উত্তোলন করবেন)");
      return;
    }
    if (selectedAcc && !String(selectedAcc.warehouseId?._id || selectedAcc.warehouseId || "") && !cashWarehouseId) {
      toast.error("এই ক্যাশবক্সটি কোম্পানি-ব্যাপী; গুদাম নির্বাচন করুন (Select the warehouse for this company-wide cashbox)");
      return;
    }
    const numAmount = Number(formData.amount);
    if (isNaN(numAmount) || numAmount <= 0) {
      toast.error("Please enter a valid withdrawal amount greater than 0");
      return;
    }

    setSubmitting(true);
    submitLockRef.current = true;
    try {
      const payload = {
        withdrawalDate: formData.withdrawalDate,
        withdrawalCode: formData.withdrawalCode,
        referenceNo: formData.referenceNo.trim(),
        accountId: formData.accountId,
        accountName: formData.accountName,
        amount: numAmount,
        purpose: formData.purpose.trim() || "Owner Drawings",
        note: formData.note.trim(),
        // Cash documents are business-neutral (the server stores "both" anyway)
        businessType: "both",
        warehouseId: cashWarehouseId || undefined,
      };

      if (isEdit) {
        await dispatch(updateWithdrawal({ id, data: payload })).unwrap();
        toast.success("Cash withdrawal updated successfully");
      } else {
        await dispatch(createWithdrawal(payload)).unwrap();
        toast.success("Cash withdrawal recorded successfully");
      }
      navigate("/accounts/withdrawals");
    } catch (err) {
      toast.error(err || "Failed to save withdrawal");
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
            <span>Withdraw Cash / টাকা উত্তোলন</span>
            <span className="text-sm font-normal text-slate-500">
              {isEdit ? "Update Cash Withdrawal" : "মালিকের ব্যক্তিগত উত্তোলন (Owner Drawings)"}
            </span>
          </h1>
        </div>

        <div className="flex items-center space-x-1.5 text-xs sm:text-sm text-slate-500">
          <Link to="/" className="flex items-center hover:text-[#3c8dbc]">
            <Home className="w-4 h-4 mr-1" />
            Home
          </Link>
          <span>&gt;</span>
          <Link to="/accounts/withdrawals" className="hover:text-[#3c8dbc]">
            Withdrawal List
          </Link>
          <span>&gt;</span>
          <span className="text-slate-700 font-semibold">New Withdrawal</span>
        </div>
      </div>

      {/* Main AdminLTE Card */}
      <div className="bg-white border border-[#d2d6de] border-t-[3px] border-t-[#dd4b39] rounded-md shadow-xs overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 border-b border-[#f4f6f9] bg-[#fdfdfd] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
            <ArrowUpFromLine className="w-4 h-4 text-rose-600" />
            <span>Enter Withdrawal Details (ক্যাশ বা ব্যাংক থেকে টাকা উত্তোলন)</span>
          </h2>
          <span className="text-xs text-rose-700 bg-rose-50 px-2.5 py-1 rounded font-medium border border-rose-200">
            Owner Drawings / Outflow
          </span>
        </div>

        {/* Advisory Warning Note */}
        <div className="mx-4 sm:mx-6 md:mx-8 mt-5 p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">ব্যবস্থাপনা সতর্কতা: </span>
            ক্যাশ বা ব্যাংক থেকে টাকা উত্তোলনের পূর্বে আপনার আসন্ন পাওনাদার বিল, কর্মচারীর বেতন বা জরুরি খরচসমূহ বিবেচনা করুন। এটি অ্যাকাউন্টিং নিয়মে মালিকের ব্যক্তিগত উত্তোলন হিসেবে রেকর্ড হবে।
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-4 sm:p-6 md:p-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">
            {/* Row 1 Left: Withdrawal Date */}
            <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700">
                Withdrawal Date <span className="text-rose-500 font-bold">*</span>
              </label>
              <div className="sm:col-span-2">
                <input
                  type="date"
                  required
                  value={formData.withdrawalDate}
                  onChange={(e) =>
                    setFormData({ ...formData, withdrawalDate: e.target.value })
                  }
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#dd4b39] outline-none bg-white font-medium"
                />
              </div>
            </div>

            {/* Row 1 Right: Reference No. */}
            <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700">
                Voucher / Slip No.
              </label>
              <div className="sm:col-span-2">
                <input
                  type="text"
                  value={formData.referenceNo}
                  onChange={(e) =>
                    setFormData({ ...formData, referenceNo: e.target.value })
                  }
                  placeholder="e.g. Self voucher or slip no."
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#dd4b39] outline-none"
                />
              </div>
            </div>

            {/* Row 2 Left: Withdraw From Account */}
            <div className="grid grid-cols-1 sm:grid-cols-3 items-start gap-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700 pt-2">
                Withdraw From <span className="text-rose-500 font-bold">*</span>
              </label>
              <div className="sm:col-span-2">
                <select
                  required
                  value={formData.accountId}
                  onChange={handleAccountChange}
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#dd4b39] outline-none bg-white font-semibold text-gray-800"
                >
                  <option value="">-Select Account (যে অ্যাকাউন্ট থেকে টাকা নিবেন)-</option>
                  {rawAccounts.map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.accountName} ({a.accountNumber}) - Bal: ৳{Number(a.currentBalance || 0).toLocaleString()}
                    </option>
                  ))}
                </select>
                {/* A company-wide cashbox: the money belongs to ONE warehouse, chosen here */}
                {selectedAcc && !String(selectedAcc.warehouseId?._id || selectedAcc.warehouseId || "") && (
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
                {formData.accountId && (
                  <div className="mt-1 text-xs text-slate-600 font-medium">
                    Available Balance:{" "}
                    <span className="font-bold text-emerald-700">
                      ৳ {Number(currentAccBalance).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </span>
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
                  className={`w-full h-10 px-3 text-sm border rounded outline-none font-mono font-bold text-slate-900 tabular-nums ${
                    isOverBalance ? "border-amber-400 bg-amber-50/40" : "border-[#d2d6de] focus:border-[#dd4b39]"
                  }`}
                />
                {isOverBalance && (
                  <span className="text-[11px] text-amber-700 font-semibold mt-1 block">
                    ⚠️ উত্তোলনের পরিমাণ বর্তমান ক্যাশ ব্যালেন্সের চেয়ে বেশি (ক্যাশ ঘাটতি হতে পারে)।
                  </span>
                )}
              </div>
            </div>

            {/* Row 3 Left: Purpose / Sector */}
            <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700">
                Purpose (উত্তোলনের খাত)
              </label>
              <div className="sm:col-span-2">
                <select
                  value={formData.purpose}
                  onChange={(e) =>
                    setFormData({ ...formData, purpose: e.target.value })
                  }
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#dd4b39] outline-none bg-white font-medium text-gray-800"
                >
                  <option value="মালিকের ব্যক্তিগত উত্তোলন (Owner Drawings)">
                    মালিকের ব্যক্তিগত উত্তোলন (Owner Drawings)
                  </option>
                  <option value="লভ্যাংশ বা মূলধন প্রত্যাহার (Capital Withdrawal)">
                    লভ্যাংশ বা মূলধন প্রত্যাহার (Capital Withdrawal)
                  </option>
                  <option value="ব্যক্তিগত জরুরি প্রয়োজন (Personal Emergency)">
                    ব্যক্তিগত জরুরি প্রয়োজন (Personal Emergency)
                  </option>
                  <option value="অন্যান্য উত্তোলন (Other Withdrawal)">
                    অন্যান্য উত্তোলন (Other Withdrawal)
                  </option>
                </select>
              </div>
            </div>

            {/* Row 3 Right: Note */}
            <div className="grid grid-cols-1 sm:grid-cols-3 items-start gap-2">
              <label className="sm:text-right text-sm font-semibold text-slate-700 pt-2">
                Note / বিবরণ
              </label>
              <div className="sm:col-span-2">
                <input
                  type="text"
                  value={formData.note}
                  onChange={(e) =>
                    setFormData({ ...formData, note: e.target.value })
                  }
                  placeholder="যেমন: সংসারের খরচ, ব্যক্তিগত প্রয়োজন ইত্যাদি"
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#dd4b39] outline-none"
                />
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="mt-8 flex flex-col sm:flex-row justify-center items-center gap-3 border-t border-[#f4f6f9] pt-6">
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto min-w-[150px] px-8 py-2.5 bg-[#dd4b39] hover:bg-[#d73925] text-white font-semibold text-sm rounded transition shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Saving..." : "Save Withdrawal"}
            </button>
            <button
              type="button"
              onClick={() => navigate("/accounts/withdrawals")}
              className="w-full sm:w-auto min-w-[140px] px-8 py-2.5 bg-[#f39c12] hover:bg-[#e08e0b] text-white font-semibold text-sm rounded transition shadow-xs cursor-pointer"
            >
              Close
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}


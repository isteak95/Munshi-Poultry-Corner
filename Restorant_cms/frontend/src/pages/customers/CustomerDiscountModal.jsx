import React, { useState, useEffect } from "react";
import { useDispatch } from "react-redux";
import toast from "react-hot-toast";
import { X, BadgePercent } from "lucide-react";
import { applyCustomerDiscount } from "../../store/slices/partySlice.js";
import { formatContactBalance } from "../../utils/balanceUtils.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { todayBD } from "../../utils/bdTime.js";

const money = (n) => `৳ ${(Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}`;

/**
 * Overall Discount (সার্বিক ছাড়) for one customer.
 * The discount lowers the customer's Due first; whatever is left over is added to their
 * Balance / Advance. No cashbox / account is involved at all.
 */
export default function CustomerDiscountModal({ customer, isOpen, onClose, onSuccess }) {
  const dispatch = useDispatch();
  const { isBn } = useLanguage();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [date, setDate] = useState(todayBD());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setAmount("");
      setReason("");
      setDate(todayBD());
    }
  }, [isOpen, customer?._id]);

  if (!isOpen || !customer) return null;

  const due = (Number(customer.openingBalance) || 0) + (Number(customer.salesDue) || 0);
  const advance = Number(customer.advanceBalance) || 0;
  const current = formatContactBalance(due, advance, isBn);
  const net = Math.round((due - advance) * 100) / 100; // > 0 due, < 0 advance

  const amt = Math.round((Number(amount) || 0) * 100) / 100;
  const toDue = Math.min(Math.max(0, net), amt);
  const toAdvance = Math.round((amt - toDue) * 100) / 100;
  const netAfter = Math.round((net - amt) * 100) / 100;
  const after = formatContactBalance(Math.max(0, netAfter), Math.max(0, -netAfter), isBn);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!amt || amt <= 0) {
      toast.error(isBn ? "ছাড়ের পরিমাণ ০ এর বেশি দিন" : "Enter a discount amount greater than 0");
      return;
    }
    if (!reason.trim()) {
      toast.error(isBn ? "কারণ / বিবরণ লিখুন" : "Enter a description / reason");
      return;
    }
    try {
      setSaving(true);
      await dispatch(
        applyCustomerDiscount({ id: customer._id, data: { amount: amt, reason: reason.trim(), paymentDate: date } })
      ).unwrap();
      toast.success(isBn ? `৳ ${amt.toLocaleString()} সার্বিক ছাড় দেওয়া হয়েছে` : `Overall discount of ৳ ${amt.toLocaleString()} applied`);
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      toast.error(typeof err === "string" ? err : "Failed to apply discount");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3">
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-lg shadow-2xl w-full max-w-md border border-[#d2d6de] overflow-hidden"
      >
        <div className="bg-[#3c8dbc] text-white px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BadgePercent className="w-5 h-5" />
            <div>
              <h3 className="text-sm font-bold leading-tight">সার্বিক ছাড় (Overall Discount)</h3>
              <p className="text-xs text-blue-100">
                {customer.name || customer.customerName} ({customer.customerCode || "-"})
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-white/10 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-sm">
          <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded px-3 py-2 text-xs">
            <span className="text-slate-600 font-medium">{isBn ? "বর্তমান হিসাব অবস্থা" : "Current Balance"}</span>
            <span className={`tabular-nums ${current.badgeClass}`}>
              {current.dueText} ({current.label})
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isBn ? "ছাড়ের পরিমাণ (৳)" : "Discount Amount (৳)"} <span className="text-rose-600">*</span>
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                autoFocus
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 border border-gray-300 rounded text-sm tabular-nums focus:ring-1 focus:ring-cyan-600 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">{isBn ? "তারিখ" : "Date"}</label>
              <input
                type="date"
                value={date}
                max={todayBD()}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-cyan-600 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              কারণ / বিবরণ (Description / Reason) <span className="text-rose-600">*</span>
            </label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={isBn ? "কেন ছাড় দেওয়া হচ্ছে লিখুন..." : "Why is this discount given?"}
              className="w-full px-3 py-2 border border-gray-300 rounded text-sm focus:ring-1 focus:ring-cyan-600 outline-none"
            />
          </div>

          {amt > 0 && (
            <div className="border border-emerald-200 bg-emerald-50/60 rounded px-3 py-2 text-xs space-y-1">
              {toDue > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-600">{isBn ? "বাকি থেকে কমবে" : "Reduces Due by"}</span>
                  <span className="font-bold tabular-nums text-rose-700">{money(toDue)}</span>
                </div>
              )}
              {toAdvance > 0 && (
                <div className="flex justify-between">
                  <span className="text-slate-600">{isBn ? "ব্যালেন্স / অগ্রিমে যোগ হবে" : "Added to Balance / Advance"}</span>
                  <span className="font-bold tabular-nums text-emerald-700">{money(toAdvance)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-emerald-200 pt-1">
                <span className="text-slate-700 font-semibold">{isBn ? "ছাড়ের পর হিসাব অবস্থা" : "Balance after discount"}</span>
                <span className={`tabular-nums ${after.badgeClass}`}>
                  {after.dueText} ({after.label})
                </span>
              </div>
            </div>
          )}

          <p className="text-[11px] text-slate-500">
            {isBn
              ? "এই ছাড় ক্যাশ বক্স থেকে কোনো টাকা কাটে না — শুধু কাস্টমারের খতিয়ানে ছাড় হিসেবে দেখাবে।"
              : "This discount does not touch the Cash Box — it only appears as a Discount row in the customer ledger."}
          </p>
        </div>

        <div className="bg-[#f9fafc] px-4 py-3 border-t border-[#d2d6de] flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded border border-[#d2d6de] cursor-pointer"
          >
            {isBn ? "বাতিল" : "Cancel"}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 bg-[#00a65a] hover:bg-[#008d4c] disabled:opacity-60 text-white text-xs font-bold rounded cursor-pointer"
          >
            {saving ? (isBn ? "সংরক্ষণ হচ্ছে..." : "Saving...") : isBn ? "ছাড় নিশ্চিত করুন" : "Apply Discount"}
          </button>
        </div>
      </form>
    </div>
  );
}

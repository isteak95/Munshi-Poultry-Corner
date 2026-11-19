import React, { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { paySupplierReturnDue } from "../../store/slices/partySlice.js";
import toast from "react-hot-toast";
import { X, Check } from "lucide-react";
import { todayBD } from "../../utils/bdTime.js";
import { printA4Memo } from "../../utils/exportUtils.js";

export default function PayReturnDueModal({ supplier, isOpen, onClose, onSuccess }) {
  const dispatch = useDispatch();
  const { paymentTypes } = useSelector((state) => state.catalog);
  const { accounts } = useSelector((state) => state.account || { accounts: [] });
  const rawAccounts = Array.isArray(accounts) ? accounts : [];
  const ptList = Array.isArray(paymentTypes) ? paymentTypes : [];

  const returnDue = supplier?.purchaseReturnDue || 0;

  const [paymentData, setPaymentData] = useState({
    paymentDate: todayBD(),
    amount: returnDue > 0 ? returnDue : 0,
    paymentTypeId: "",
    paymentTypeName: "Cash",
    accountId: "",
    note: "",
  });

  const [loading, setLoading] = useState(false);

  React.useEffect(() => {
    if (supplier && isOpen) {
      const retDue = supplier.purchaseReturnDue || 0;
      setPaymentData({
        paymentDate: todayBD(),
        amount: retDue > 0 ? retDue : "",
        paymentTypeId: "",
        paymentTypeName: "Cash",
        accountId: "",
        note: "",
      });
    }
  }, [supplier, isOpen]);

  if (!isOpen || !supplier) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === "paymentTypeId") {
      const selected = ptList.find((pt) => pt._id === value);
      setPaymentData((prev) => ({
        ...prev,
        paymentTypeId: value,
        paymentTypeName: selected ? selected.name : "Cash",
      }));
    } else {
      setPaymentData((prev) => ({ ...prev, [name]: value }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const retAmt = Number(paymentData.amount);
    if (!retAmt || retAmt <= 0) {
      toast.error("Please enter a valid amount");
      return;
    }

    try {
      setLoading(true);
      const res = await dispatch(
        paySupplierReturnDue({
          id: supplier._id,
          paymentData: {
            ...paymentData,
            amount: retAmt,
          },
        })
      ).unwrap();

      toast.success(`Purchase return refund of ৳ ${retAmt.toLocaleString()} recorded!`);
      printA4Memo({
        type: "supplier_receive",
        code: res?.payment?.paymentCode,
        date: res?.payment?.paymentDate,
        amount: retAmt,
        partyName: supplier.name || supplier.supplierName,
        accountName: res?.payment?.accountName,
        paymentType: res?.payment?.paymentTypeName || "Cash",
        note: res?.payment?.note,
      });
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      toast.error(err || "Failed to process return settlement");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-xs">
      <div className="bg-white rounded-md shadow-2xl w-[95vw] sm:w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden border border-[#d2d6de] animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="bg-[#3c8dbc] text-white px-5 py-3.5 flex items-center justify-between shrink-0">
          <h3 className="text-base font-semibold">Pay Purchase Return Due</h3>
          <button
            onClick={onClose}
            type="button"
            className="text-white/80 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 text-sm">
          {/* Supplier Details Header */}
          <div>
            <div className="text-slate-500 italic text-xs">Supplier Details</div>
            <div className="font-bold text-slate-800 text-sm sm:text-base">
              {supplier.name || supplier.supplierName}
            </div>
            <div className="text-slate-600 text-xs">Mobile: {supplier.mobile || "N/A"}</div>
            <div className="text-slate-600 text-xs">Email: {supplier.email || "N/A"}</div>
          </div>

          {/* Light-blue tinted summary grid */}
          <div className="bg-[#f0f8ff] border border-[#bce8f1] rounded p-3.5 space-y-2 text-slate-700 text-xs sm:text-sm">
            <div className="flex justify-between">
              <span className="font-medium">Total Purchase Amount</span>
              <span className="font-semibold text-slate-900">
                ৳ {((supplier.purchaseDue || 0) + (supplier.totalPaid || 0)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="font-medium">Paid Payment</span>
              <span className="font-semibold text-emerald-700">
                ৳ {(supplier.totalPaid || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between border-t border-[#bce8f1] pt-2">
              <span className="font-medium">Purchase Due</span>
              <span className="font-semibold text-slate-900">
                ৳ {(supplier.purchaseDue || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between border-t border-[#bce8f1] pt-2 font-bold text-[#31708f]">
              <span>Refund Pending (Purchase Return Due)</span>
              <span className="text-sm sm:text-base text-[#31708f]">
                ৳ {returnDue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          {/* Form Inputs Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1">
                Date
              </label>
              <input
                type="date"
                name="paymentDate"
                required
                value={paymentData.paymentDate}
                onChange={handleChange}
                className="w-full h-10 px-3 border border-[#d2d6de] rounded bg-white focus:border-[#3c8dbc] outline-none"
              />
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1">
                Amount<span className="text-rose-500 font-bold">*</span>
              </label>
              <input
                type="number"
                step="any"
                name="amount"
                required
                value={paymentData.amount}
                onChange={handleChange}
                placeholder="0.00"
                className="w-full h-10 px-3 border border-[#d2d6de] rounded bg-white font-bold text-slate-900 focus:border-[#3c8dbc] outline-none tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1">
                Payment Type
              </label>
              <select
                name="paymentTypeId"
                value={paymentData.paymentTypeId}
                onChange={handleChange}
                className="w-full h-10 px-3 border border-[#d2d6de] rounded bg-white focus:border-[#3c8dbc] outline-none"
              >
                <option value="">Cash</option>
                {ptList.map((pt) => (
                  <option key={pt._id} value={pt._id}>
                    {pt.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1">
                Account
              </label>
              <select
                name="accountId"
                value={paymentData.accountId}
                onChange={handleChange}
                className="w-full h-10 px-3 border border-[#d2d6de] rounded bg-white focus:border-[#3c8dbc] outline-none"
              >
                <option value="">- Default Cash -</option>
                {rawAccounts.map((acc) => (
                  <option key={acc._id} value={acc._id}>
                    {acc.accountName || acc.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs sm:text-sm font-semibold text-slate-700 mb-1">
              Payment Note
            </label>
            <textarea
              rows={2}
              name="note"
              value={paymentData.note}
              onChange={handleChange}
              placeholder="Return refund note..."
              className="w-full px-3 py-2 border border-[#d2d6de] rounded bg-white focus:border-[#3c8dbc] outline-none resize-none"
            />
          </div>

          {/* Modal Footer Buttons */}
          <div className="flex items-center justify-end space-x-2 pt-3 border-t border-[#d2d6de]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded transition"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-[#00a65a] hover:bg-[#008d4c] text-white font-semibold rounded transition inline-flex items-center space-x-1.5 disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>{loading ? "Saving..." : "Save✔"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import React, { useState, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { addSalePayment } from "../../store/slices/salesSlice.js";
import toast from "react-hot-toast";
import { X, DollarSign, Check } from "lucide-react";
import { todayBD } from "../../utils/bdTime.js";

export default function PaySalesModal({ sale, isOpen, onClose, onSuccess }) {
  const dispatch = useDispatch();
  const { paymentTypes } = useSelector((state) => state.catalog);

  const [paymentData, setPaymentData] = useState({
    paymentDate: todayBD(),
    amount: sale?.dueAmount || "",
    paymentTypeId: "",
    paymentTypeName: "Cash",
    account: "-None-",
    note: "",
  });

  const [adjustAdvance, setAdjustAdvance] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (sale && isOpen) {
      setPaymentData({
        paymentDate: todayBD(),
        amount: sale.dueAmount > 0 ? sale.dueAmount : "",
        paymentTypeId: "",
        paymentTypeName: "Cash",
        account: "-None-",
        note: "",
      });
      setAdjustAdvance(false);
    }
  }, [sale, isOpen]);

  if (!isOpen || !sale) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === "paymentTypeId") {
      const selected = paymentTypes?.find((pt) => pt._id === value);
      setPaymentData((prev) => ({
        ...prev,
        paymentTypeId: value,
        paymentTypeName: selected ? selected.name : "Cash",
      }));
    } else {
      setPaymentData((prev) => ({ ...prev, [name]: value }));
    }
  };

  const handleFillFullDue = () => {
    setPaymentData((prev) => ({
      ...prev,
      amount: sale.dueAmount || 0,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const payAmt = Number(paymentData.amount);
    if (!payAmt || payAmt <= 0) {
      toast.error("Please enter a valid payment amount");
      return;
    }

    if (payAmt > (sale.dueAmount || 0)) {
      toast.error(`Payment amount cannot exceed due amount of ৳${sale.dueAmount?.toLocaleString()}`);
      return;
    }

    try {
      setLoading(true);
      await dispatch(
        addSalePayment({
          id: sale._id,
          paymentData: {
            amount: payAmt,
            paymentDate: paymentData.paymentDate,
            paymentTypeId: paymentData.paymentTypeId || null,
            paymentTypeName: paymentData.paymentTypeName || "Cash",
            note: paymentData.note,
          },
        })
      ).unwrap();

      toast.success("Sales payment received and customer Baki settled!");
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      toast.error(err || "Failed to record payment");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-md shadow-2xl w-[95vw] sm:w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-[#d2d6de]">
        {/* Modal Header matching sales-8.png */}
        <div className="bg-[#00a2d3] text-white px-5 py-3 flex items-center justify-between">
          <h3 className="text-base font-semibold">Payments</h3>
          <button
            onClick={onClose}
            type="button"
            className="text-white/80 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Info Banner matching sales-8.png */}
        <div className="bg-gray-50 border-b border-gray-200 px-6 py-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <div className="text-gray-500 font-medium">Customer Details</div>
            <div className="text-sm font-bold text-gray-900 mt-0.5">
              {sale.customerName || sale.customerId?.name || "Walk-in customer"}
            </div>
            {sale.customerId?.mobile && (
              <div className="text-gray-500 mt-0.5">{sale.customerId.mobile}</div>
            )}
          </div>

          <div>
            <div className="text-gray-500 font-medium">Sales Details</div>
            <div className="font-semibold text-gray-900 mt-0.5">
              Invoice #{sale.salesCode}
            </div>
            <div className="text-gray-500">
              Date: {new Date(sale.salesDate).toLocaleDateString()}
            </div>
            <div className="text-gray-700 font-medium">
              Grand Total: ৳{sale.grandTotal?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
          </div>

          <div>
            <div className="text-gray-700">
              Paid Payment: <span className="font-semibold text-emerald-600">৳{sale.paidAmount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
            </div>
            <div className="text-gray-700 mt-1">
              Due Amount: <span className="font-bold text-rose-600">৳{sale.dueAmount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
            </div>
          </div>
        </div>

        {/* Form Body matching sales-8.png */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="bg-blue-50/50 p-4 rounded-lg border border-blue-100 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-600">
                Advance : ৳0.000
              </span>
              <label className="flex items-center space-x-2 text-xs text-gray-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={adjustAdvance}
                  onChange={(e) => setAdjustAdvance(e.target.checked)}
                  className="rounded border-gray-300 text-[#00a2d3] focus:ring-[#00a2d3]"
                />
                <span>Adjust Advance Payment</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                  Date
                </label>
                <input
                  type="date"
                  name="paymentDate"
                  value={paymentData.paymentDate}
                  onChange={handleChange}
                  required
                  className="w-full text-sm px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] focus:border-[#00a2d3] outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-gray-700 uppercase tracking-wider">
                    Amount <span className="text-red-500">*</span>
                  </label>
                  {sale.dueAmount > 0 && (
                    <button
                      type="button"
                      onClick={handleFillFullDue}
                      className="text-xs font-medium text-[#00a2d3] hover:underline"
                    >
                      Pay Full Due (বাকি পরিশোধ)
                    </button>
                  )}
                </div>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-gray-400 font-bold">৳</span>
                  <input
                    type="number"
                    step="0.01"
                    name="amount"
                    value={paymentData.amount}
                    onChange={handleChange}
                    placeholder="0.00"
                    max={sale.dueAmount || undefined}
                    required
                    className="w-full text-sm pl-8 pr-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] focus:border-[#00a2d3] outline-none font-semibold text-gray-800"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                  Payment Type
                </label>
                <select
                  name="paymentTypeId"
                  value={paymentData.paymentTypeId}
                  onChange={handleChange}
                  className="w-full text-sm px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] focus:border-[#00a2d3] outline-none bg-white"
                >
                  <option value="">Cash</option>
                  {paymentTypes?.map((pt) => (
                    <option key={pt._id} value={pt._id}>
                      {pt.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                  Account
                </label>
                <select
                  name="account"
                  value={paymentData.account}
                  onChange={handleChange}
                  className="w-full text-sm px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] focus:border-[#00a2d3] outline-none bg-white"
                >
                  <option value="-None-">-None-</option>
                  <option value="Cash in Hand">Cash in Hand</option>
                  <option value="Main Petty Cash">Main Petty Cash</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                Payment Note
              </label>
              <textarea
                name="note"
                rows={2}
                value={paymentData.note}
                onChange={handleChange}
                placeholder="e.g. Received via bKash / Cash payment by Kashem"
                className="w-full text-sm px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] focus:border-[#00a2d3] outline-none"
              />
            </div>
          </div>

          {/* Action Buttons matching sales-8.png */}
          <div className="flex items-center justify-end space-x-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded transition"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2 text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded transition flex items-center space-x-1.5 shadow-sm disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>{loading ? "Saving..." : "Save ✔"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import React, { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { payCustomerReturnDue } from "../../store/slices/partySlice.js";
import toast from "react-hot-toast";
import { X, Check } from "lucide-react";
import { todayBD } from "../../utils/bdTime.js";
import { printA4Memo } from "../../utils/exportUtils.js";

export default function PayCustomerReturnDueModal({
  customer,
  isOpen,
  onClose,
  onSuccess,
}) {
  const dispatch = useDispatch();
  const { paymentTypes } = useSelector((state) => state.catalog);

  const returnDue = customer?.salesReturnDue || 0;

  const [paymentData, setPaymentData] = useState({
    paymentDate: todayBD(),
    amount: returnDue > 0 ? returnDue : 0,
    paymentTypeId: "",
    paymentTypeName: "Cash",
    note: "",
  });

  const [loading, setLoading] = useState(false);

  React.useEffect(() => {
    if (customer && isOpen) {
      const retDue = customer.salesReturnDue || 0;
      setPaymentData({
        paymentDate: todayBD(),
        amount: retDue > 0 ? retDue : "",
        paymentTypeId: "",
        paymentTypeName: "Cash",
        note: "",
      });
    }
  }, [customer, isOpen]);

  if (!isOpen || !customer) return null;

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

  const handleSubmit = async (e) => {
    e.preventDefault();
    const retAmt = Number(paymentData.amount);
    if (!retAmt || retAmt <= 0) {
      toast.error("Please enter a valid refund amount");
      return;
    }

    try {
      setLoading(true);
      const res = await dispatch(
        payCustomerReturnDue({
          id: customer._id,
          paymentData: {
            ...paymentData,
            amount: retAmt,
          },
        })
      ).unwrap();

      toast.success(`Sales return refund of ৳ ${retAmt.toLocaleString()} settled!`);
      printA4Memo({
        type: "customer_refund",
        code: res?.payment?.paymentCode,
        date: res?.payment?.paymentDate,
        amount: retAmt,
        partyName: customer.name || customer.customerName,
        accountName: res?.payment?.accountName,
        paymentType: res?.payment?.paymentTypeName || "Cash",
        note: res?.payment?.note,
      });
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      toast.error(err || "Failed to settle customer return refund");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-md shadow-2xl w-[95vw] sm:w-full max-w-xl max-h-[90vh] overflow-y-auto border border-[#d2d6de]">
        {/* Modal Header matching customers-4.png */}
        <div className="bg-[#00a2d3] text-white px-5 py-3.5 flex items-center justify-between">
          <h3 className="text-base font-semibold">Pay Sales Return Due Payments</h3>
          <button
            onClick={onClose}
            type="button"
            className="text-white/80 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs">
          {/* Customer Details Header */}
          <div>
            <div className="text-gray-500 italic text-xs">Customer Details</div>
            <div className="font-bold text-gray-900 text-sm">
              {customer.name || customer.customerName}
            </div>
            <div className="text-gray-600">Mobile: {customer.mobile || "N/A"}</div>
            <div className="text-gray-600">Email: {customer.email || "N/A"}</div>
          </div>

          {/* Light-blue tinted summary grid matching screenshot */}
          <div className="bg-[#e4f1f7] border border-[#bcdbec] rounded p-3 space-y-2 text-gray-700">
            <div className="flex justify-between">
              <span className="font-medium">Total Sales Amount</span>
              <span className="font-semibold text-gray-900">
                ৳ {((customer.salesDue || 0) + (customer.totalReceived || 0)).toLocaleString(undefined, { minimumFractionDigits: 3 })}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="font-medium">Paid Payment</span>
              <span className="font-semibold text-emerald-700">
                ৳ {(customer.totalReceived || 0).toLocaleString(undefined, { minimumFractionDigits: 3 })}
              </span>
            </div>
            <div className="flex justify-between border-t border-[#bcdbec] pt-2">
              <span className="font-medium">Sales Due</span>
              <span className="font-semibold text-gray-900">
                ৳ {(customer.salesDue || 0).toLocaleString(undefined, { minimumFractionDigits: 3 })}
              </span>
            </div>
            <div className="flex justify-between border-t border-[#bcdbec] pt-2 font-bold text-cyan-800">
              <span>Sales Return Due [Customer Refund Pending]</span>
              <span className="text-sm text-cyan-700">
                ৳ {returnDue.toLocaleString(undefined, { minimumFractionDigits: 3 })}
              </span>
            </div>
          </div>

          {/* Form Inputs Grid matching screenshot */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-gray-700 mb-1">
                Date
              </label>
              <input
                type="date"
                name="paymentDate"
                required
                value={paymentData.paymentDate}
                onChange={handleChange}
                className="w-full px-3 py-1.5 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-cyan-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-medium text-gray-700 mb-1">
                Amount<span className="text-red-500 font-bold">*</span>
              </label>
              <input
                type="number"
                step="any"
                name="amount"
                required
                value={paymentData.amount}
                onChange={handleChange}
                placeholder="0.00"
                className="w-full px-3 py-1.5 border border-gray-300 rounded bg-white font-bold text-gray-900 focus:ring-1 focus:ring-cyan-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-medium text-gray-700 mb-1">
                Payment Type
              </label>
              <select
                name="paymentTypeId"
                value={paymentData.paymentTypeId}
                onChange={handleChange}
                className="w-full px-3 py-1.5 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-cyan-500 outline-none"
              >
                <option value="">Cash</option>
                {paymentTypes && paymentTypes.map((pt) => (
                  <option key={pt._id} value={pt._id}>
                    {pt.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-medium text-gray-700 mb-1">
                Account
              </label>
              <input
                type="text"
                disabled
                value="-None-"
                className="w-full px-3 py-1.5 border border-gray-300 rounded bg-gray-100 text-gray-500 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-gray-700 mb-1">
              Payment Note
            </label>
            <textarea
              rows={3}
              name="note"
              value={paymentData.note}
              onChange={handleChange}
              placeholder="Enter sales return refund details..."
              className="w-full px-3 py-1.5 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-cyan-500 outline-none resize-none"
            />
          </div>

          {/* Modal Footer Buttons matching screenshot */}
          <div className="flex items-center justify-end space-x-2 pt-4 border-t border-gray-200">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium rounded transition"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-[#00a65a] hover:bg-[#008d4c] text-white font-medium rounded transition inline-flex items-center space-x-1.5 disabled:opacity-50"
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

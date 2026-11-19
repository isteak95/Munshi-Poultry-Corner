import React, { useState, useEffect } from "react";
import { accountsForWarehouse, warehouseIdOf } from "../../utils/warehouseAccounts.js";
import { useDispatch, useSelector } from "react-redux";
import { addPurchaseReturnPayment } from "../../store/slices/purchaseSlice.js";
import { fetchAccounts } from "../../store/slices/accountSlice.js";
import toast from "react-hot-toast";
import { X, RotateCcw, Check, Landmark, DollarSign } from "lucide-react";
import { todayBD } from "../../utils/bdTime.js";

export default function PayPurchaseReturnModal({ returnDoc, isOpen, onClose, onSuccess }) {
  const dispatch = useDispatch();
  const { paymentTypes } = useSelector((state) => state.catalog);
  const { accounts } = useSelector((state) => state.account);
  const { activeBusiness } = useSelector((state) => state.business);

  // Only the return's own warehouse cashboxes (or a company-wide one of its company)
  const rawAccounts = React.useMemo(
    () => accountsForWarehouse(Array.isArray(accounts) ? accounts : [], warehouseIdOf(returnDoc), returnDoc?.adminId),
    [accounts, returnDoc]
  );

  const [paymentData, setPaymentData] = useState({
    paymentDate: todayBD(),
    amount: returnDoc?.dueAmount || "",
    paymentTypeId: "",
    paymentTypeName: "Cash",
    accountId: "",
    accountName: "",
    note: "",
  });

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    dispatch(fetchAccounts({ businessType: activeBusiness }));
  }, [dispatch, activeBusiness]);

  useEffect(() => {
    if (returnDoc && isOpen) {
      const defaultAcc = rawAccounts.length === 1 ? rawAccounts[0] : null;
      setPaymentData({
        paymentDate: todayBD(),
        amount: returnDoc.dueAmount > 0 ? returnDoc.dueAmount : "",
        paymentTypeId: "",
        paymentTypeName: "Cash",
        accountId: defaultAcc ? defaultAcc._id : "",
        accountName: defaultAcc ? defaultAcc.accountName : "",
        note: "",
      });
    }
  }, [returnDoc, isOpen, rawAccounts.length]);

  if (!isOpen || !returnDoc) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === "paymentTypeId") {
      const selected = paymentTypes?.find((pt) => pt._id === value);
      setPaymentData((prev) => ({
        ...prev,
        paymentTypeId: value,
        paymentTypeName: selected ? selected.name : "Cash",
      }));
    } else if (name === "accountId") {
      const acc = rawAccounts.find((a) => a._id === value);
      setPaymentData((prev) => ({
        ...prev,
        accountId: value,
        accountName: acc ? acc.accountName : "",
      }));
    } else {
      setPaymentData((prev) => ({ ...prev, [name]: value }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const refundAmt = Number(paymentData.amount);
    if (!refundAmt || refundAmt <= 0) {
      toast.error("Please enter a valid refund amount");
      return;
    }
    if (!paymentData.accountId) {
      toast.error("Please select an Account (যে অ্যাকাউন্টে টাকা জমা হবে)");
      return;
    }

    try {
      setLoading(true);
      await dispatch(
        addPurchaseReturnPayment({
          id: returnDoc._id,
          paymentData: {
            ...paymentData,
            paymentTypeId: paymentData.paymentTypeId || null,
            amount: refundAmt,
          },
        })
      ).unwrap();

      toast.success(`Refund settlement of ৳ ${refundAmt.toLocaleString()} recorded successfully!`);
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      toast.error(err || "Failed to process refund settlement");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-md shadow-2xl w-[95vw] sm:w-full max-w-lg max-h-[90vh] overflow-y-auto border border-[#d2d6de]">
        {/* Modal Header matching purchases-return-6.png */}
        <div className="bg-[#00a2d3] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <RotateCcw className="w-5 h-5" />
            <h3 className="text-base font-semibold">Pay Purchase Return Payments (ফেরত বাকি গ্রহণ)</h3>
          </div>
          <button
            onClick={onClose}
            type="button"
            className="text-white/80 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Invoice Summary Header */}
        <div className="bg-gray-50 px-6 py-3 border-b border-gray-200 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <span className="text-gray-500 block">Return Code:</span>
            <span className="font-mono font-bold text-gray-800">{returnDoc.returnCode}</span>
          </div>
          <div>
            <span className="text-gray-500 block">Supplier:</span>
            <span className="font-semibold text-gray-800">{returnDoc.supplierName}</span>
          </div>
          <div>
            <span className="text-gray-500 block">Refund Due:</span>
            <span className="font-bold text-blue-600">৳ {(returnDoc.dueAmount || 0).toLocaleString()}</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div>
            <label className="block text-gray-700 font-semibold mb-1">
              Refund Date <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              name="paymentDate"
              value={paymentData.paymentDate}
              onChange={handleChange}
              required
              className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 text-xs"
            />
          </div>

          <div>
            <label className="block text-gray-700 font-semibold mb-1">
              Refund Amount <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3 top-2 text-gray-500 font-bold">৳</span>
              <input
                type="number"
                name="amount"
                step="any"
                min="0.01"
                max={returnDoc.dueAmount}
                value={paymentData.amount}
                onChange={handleChange}
                placeholder="0.00"
                required
                className="w-full pl-8 pr-20 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 text-xs font-semibold"
              />
              <button
                type="button"
                onClick={() => setPaymentData((prev) => ({ ...prev, amount: returnDoc.dueAmount }))}
                className="absolute right-2 top-1.5 px-2 py-0.5 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded text-xs font-medium"
              >
                Full Due
              </button>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Maximum unrefunded return balance: ৳ {(returnDoc.dueAmount || 0).toLocaleString()}
            </p>
          </div>

          {/* Account Selection */}
          <div>
            <label className="block text-gray-700 font-semibold mb-1">
              Deposit To Account (টাকা যে ক্যাশ/ব্যাংক অ্যাকাউন্টে জমা হবে) <span className="text-rose-500">*</span>
            </label>
            <select
              name="accountId"
              value={paymentData.accountId}
              onChange={handleChange}
              required
              className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 text-xs font-semibold text-gray-800 bg-white"
            >
              <option value="">-Select Account (ক্যাশ বা ব্যাংক হিসাব)-</option>
              {rawAccounts.map((a) => (
                <option key={a._id} value={a._id}>
                  {a.accountName} ({a.accountNumber}) - Bal: ৳{Number(a.currentBalance || 0).toLocaleString()}
                </option>
              ))}
            </select>
            {paymentData.accountId && (
              <span className="text-[11px] text-emerald-600 font-medium mt-1 block">
                Current Balance: ৳ {Number(rawAccounts.find((a) => a._id === paymentData.accountId)?.currentBalance || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            )}
          </div>

          <div>
            <label className="block text-gray-700 font-semibold mb-1">
              Payment Method Received <span className="text-rose-500">*</span>
            </label>
            <select
              name="paymentTypeId"
              value={paymentData.paymentTypeId}
              onChange={handleChange}
              className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 text-xs"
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
            <label className="block text-gray-700 font-semibold mb-1">Settlement Note</label>
            <textarea
              name="note"
              rows={2}
              value={paymentData.note}
              onChange={handleChange}
              placeholder="e.g. Supplier cash refund / credit adjustment note"
              className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 text-xs"
            />
          </div>

          <div className="pt-3 border-t border-gray-200 flex items-center justify-end space-x-2">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 font-medium rounded transition"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-[#00a2d3] hover:bg-[#008cb6] text-white font-semibold rounded shadow flex items-center space-x-1.5 transition"
            >
              {loading ? (
                <span>Processing...</span>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>Save Refund</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

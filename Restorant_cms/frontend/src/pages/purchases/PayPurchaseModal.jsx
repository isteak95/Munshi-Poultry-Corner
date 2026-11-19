import React, { useState, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { addPurchasePayment } from "../../store/slices/purchaseSlice.js";
import { fetchAccounts } from "../../store/slices/accountSlice.js";
import { fetchPaymentTypes } from "../../store/slices/catalogSlice.js";
import toast from "react-hot-toast";
import { X, DollarSign, Check } from "lucide-react";
import { todayBD } from "../../utils/bdTime.js";

export default function PayPurchaseModal({ purchase, isOpen, onClose, onSuccess }) {
  const dispatch = useDispatch();
  const { paymentTypes } = useSelector((state) => state.catalog);
  const accountState = useSelector((state) => state.account);
  const { activeBusiness } = useSelector((state) => state.business);
  const accounts = Array.isArray(accountState?.accounts) ? accountState.accounts : [];

  // Cash boxes this memo can be paid from: the warehouse's own cash box, else company-wide ones
  const purchaseWh = String(purchase?.warehouseId?._id || purchase?.warehouseId || "");
  const acctWh = (a) => String(a?.warehouseId?._id || a?.warehouseId || "");
  // Super Admin sees every company's cashboxes: a memo is paid only from its own company's ones
  const authUser = useSelector((state) => state.auth?.user);
  const authRole = String(authUser?.roleName || authUser?.role?.roleName || "").toLowerCase().trim();
  const isSuperRole = authRole === "super admin" || authRole === "superadmin";
  const purchaseCompany = String(purchase?.adminId?._id || purchase?.adminId || "");
  const activeAccounts = accounts
    .filter((a) => String(a?.status || "Active").toLowerCase() === "active")
    .filter((a) => !isSuperRole || !purchaseCompany || String(a?.adminId?._id || a?.adminId || "") === purchaseCompany);
  const exactAccounts = activeAccounts.filter((a) => purchaseWh && acctWh(a) === purchaseWh);
  const wideAccounts = activeAccounts.filter((a) => !acctWh(a));
  // Never another warehouse's cashbox (the server refuses it as well)
  const usableAccounts = exactAccounts.length ? exactAccounts : wideAccounts;

  useEffect(() => {
    if (isOpen) {
      // Same params as the list / sale / purchase pages, so the shared Redux list is not replaced
      // by a differently-filtered one
      dispatch(fetchAccounts({ businessType: activeBusiness }));
      dispatch(fetchPaymentTypes());
    }
  }, [isOpen, dispatch, activeBusiness]);

  const [paymentData, setPaymentData] = useState({
    paymentDate: todayBD(),
    amount: purchase?.dueAmount || "",
    paymentTypeId: "",
    paymentTypeName: "Cash",
    accountId: "",
    note: "",
  });

  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (purchase && isOpen) {
      setPaymentData({
        paymentDate: todayBD(),
        amount: purchase.dueAmount > 0 ? purchase.dueAmount : "",
        paymentTypeId: "",
        paymentTypeName: "Cash",
        accountId: "",
        note: "",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [purchase?._id, isOpen]);

  if (!isOpen || !purchase) return null;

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
    const payAmt = Number(paymentData.amount);
    if (!payAmt || payAmt <= 0) {
      toast.error("Please enter a valid payment amount");
      return;
    }

    try {
      setLoading(true);
      await dispatch(
        addPurchasePayment({
          id: purchase._id,
          paymentData: {
            ...paymentData,
            paymentTypeId: paymentData.paymentTypeId || null,
            accountId: paymentData.accountId || undefined,
            amount: payAmt,
          },
        })
      ).unwrap();

      toast.success(`Payment of ৳ ${payAmt.toLocaleString()} recorded successfully!`);
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      toast.error(err || "Failed to process payment");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-md shadow-2xl w-[95vw] sm:w-full max-w-lg max-h-[90vh] overflow-y-auto border border-[#d2d6de]">
        {/* Modal Header matching purchases-6.png */}
        <div className="bg-[#00a2d3] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <DollarSign className="w-5 h-5" />
            <h3 className="text-base font-semibold">Pay Purchase Payments</h3>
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
            <span className="text-gray-500 block">Purchase Code:</span>
            <span className="font-mono font-bold text-gray-800">{purchase.purchaseCode}</span>
          </div>
          <div>
            <span className="text-gray-500 block">Supplier:</span>
            <span className="font-semibold text-gray-800">{purchase.supplierName}</span>
          </div>
          <div>
            <span className="text-gray-500 block">Total Due:</span>
            <span className="font-bold text-rose-600">৳ {(purchase.dueAmount || 0).toLocaleString()}</span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          <div>
            <label className="block text-gray-700 font-semibold mb-1">
              Payment Date <span className="text-rose-500">*</span>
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
              Payment Amount <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3 top-2 text-gray-500 font-bold">৳</span>
              <input
                type="number"
                name="amount"
                step="any"
                min="0.01"
                max={purchase.dueAmount}
                value={paymentData.amount}
                onChange={handleChange}
                placeholder="0.00"
                required
                className="w-full pl-8 pr-20 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 text-xs font-semibold"
              />
              <button
                type="button"
                onClick={() => setPaymentData((prev) => ({ ...prev, amount: purchase.dueAmount }))}
                className="absolute right-2 top-1.5 px-2 py-0.5 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded text-xs font-medium"
              >
                Full Due
              </button>
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Maximum payable due for this invoice: ৳ {(purchase.dueAmount || 0).toLocaleString()}
            </p>
          </div>

          <div>
            <label className="block text-gray-700 font-semibold mb-1">
              Payment Type <span className="text-rose-500">*</span>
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
            <label className="block text-gray-700 font-semibold mb-1">
              Paid From (Cash Box / Account)
            </label>
            <select
              name="accountId"
              value={paymentData.accountId}
              onChange={handleChange}
              className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 text-xs"
            >
              <option value="">Auto — this warehouse&apos;s cash box</option>
              {usableAccounts.map((a) => (
                <option key={a._id} value={a._id}>
                  {a.accountName} (Balance: ৳ {Number(a.currentBalance || 0).toLocaleString()})
                </option>
              ))}
            </select>
            <p className="text-xs text-gray-500 mt-1">
              The amount is deducted from this cash box and from the supplier&apos;s due.
            </p>
          </div>

          <div>
            <label className="block text-gray-700 font-semibold mb-1">Payment Note</label>
            <textarea
              name="note"
              rows={2}
              value={paymentData.note}
              onChange={handleChange}
              placeholder="e.g. Cheque clearance / bKash TrxID / Cash counter slip"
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
                  <span>Save Payment</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

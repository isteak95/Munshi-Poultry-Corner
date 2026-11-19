import React, { useState } from "react";
import { accountsForWarehouse, warehouseIdOf } from "../../utils/warehouseAccounts.js";
import { useDispatch, useSelector } from "react-redux";
import { paySupplierDue } from "../../store/slices/partySlice.js";
import { fetchAccounts } from "../../store/slices/accountSlice.js";
import toast from "react-hot-toast";
import { X, Check, Printer } from "lucide-react";
import { todayBD } from "../../utils/bdTime.js";
import { printA4Memo } from "../../utils/exportUtils.js";

export default function PayDueModal({ supplier, isOpen, onClose, onSuccess }) {
  const dispatch = useDispatch();
  const catalogState = useSelector((state) => state.catalog);
  const accountState = useSelector((state) => state.account);
  const paymentTypes = Array.isArray(catalogState?.paymentTypes) ? catalogState.paymentTypes : [];
  // D5: the payment belongs to the supplier's own warehouse - only that warehouse's cashboxes (or a
  // company-wide one) are offered; ONE choice is pre-selected
  const accounts = React.useMemo(
    () =>
      accountsForWarehouse(
        Array.isArray(accountState?.accounts) ? accountState.accounts : [],
        warehouseIdOf(supplier),
        supplier?.adminId
      ),
    [accountState?.accounts, supplier]
  );

  const totalDue = (supplier?.openingBalance || 0) + (supplier?.purchaseDue || 0);

  const [paymentData, setPaymentData] = useState({
    paymentDate: todayBD(),
    amount: totalDue > 0 ? totalDue : 0,
    paymentTypeId: "",
    paymentTypeName: "Cash",
    accountId: "",
    accountName: "",
    referenceInvoiceNo: "",
    note: "",
  });

  const [loading, setLoading] = useState(false);
  const [receiptToShow, setReceiptToShow] = useState(null);

  React.useEffect(() => {
    if (isOpen) {
      dispatch(fetchAccounts());
    }
  }, [isOpen, dispatch]);

  React.useEffect(() => {
    if (supplier && isOpen) {
      const due = (supplier.openingBalance || 0) + (supplier.purchaseDue || 0);
      const accList = Array.isArray(accounts) ? accounts : [];
      const defAcc = accList.length === 1 ? accList[0] : null;
      setPaymentData({
        paymentDate: todayBD(),
        amount: due > 0 ? due : "",
        paymentTypeId: "",
        paymentTypeName: "Cash",
        accountId: defAcc ? defAcc._id : "",
        accountName: defAcc ? defAcc.accountName : "",
        referenceInvoiceNo: "",
        note: "",
      });
    }
  }, [supplier, isOpen, accounts]);

  if (!isOpen || !supplier) return null;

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
      const res = await dispatch(
        paySupplierDue({
          id: supplier._id,
          paymentData: {
            ...paymentData,
            paymentTypeId: paymentData.paymentTypeId || null,
            amount: payAmt,
          },
        })
      ).unwrap();

      toast.success(`Payment of ৳ ${payAmt.toLocaleString()} recorded successfully!`);
      if (onSuccess) onSuccess();
      if (res?.payment) {
        setReceiptToShow(res.payment);
      } else {
        onClose();
      }
    } catch (err) {
      toast.error(err || "Failed to process payment");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-md shadow-2xl w-[95vw] sm:w-full max-w-xl max-h-[90vh] overflow-y-auto border border-[#d2d6de]">
        {/* Modal Header matching suppliers-3.png (teal header with close x) */}
        <div className="bg-[#00a2d3] text-white px-5 py-3.5 flex items-center justify-between">
          <h3 className="text-base font-semibold">Pay Due Payments</h3>
          <button
            onClick={onClose}
            type="button"
            className="text-white/80 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs">
          {/* Supplier Details Header */}
          <div>
            <div className="text-gray-500 italic text-xs">Supplier Details</div>
            <div className="font-bold text-gray-900 text-sm">
              {supplier.name || supplier.supplierName}
            </div>
            <div className="text-gray-600">Mobile: {supplier.mobile || "N/A"}</div>
            <div className="text-gray-600">Email: {supplier.email || "N/A"}</div>
          </div>

          {/* Light-blue tinted summary grid matching screenshot */}
          <div className="bg-[#e4f1f7] border border-[#bcdbec] rounded p-3 grid grid-cols-2 gap-y-2 text-gray-700">
            <div className="flex justify-between pr-4 border-r border-[#bcdbec]">
              <span className="font-medium">Opening Balance</span>
              <span className="font-semibold text-gray-900">
                ৳ {(supplier.openingBalance || 0).toLocaleString(undefined, { minimumFractionDigits: 3 })}
              </span>
            </div>
            <div className="flex justify-between pl-4">
              <span className="font-medium">Total Purchase Amount</span>
              <span className="font-semibold text-gray-900">
                ৳ {((supplier.purchaseDue || 0) + (supplier.totalPaid || 0)).toLocaleString(undefined, { minimumFractionDigits: 3 })}
              </span>
            </div>

            <div className="flex justify-between pr-4 border-r border-[#bcdbec] pt-2 border-t border-[#bcdbec]/60">
              <span className="font-medium">Opening Balance Due</span>
              <span className="font-bold text-rose-600">
                ৳ {(supplier.openingBalance || 0).toLocaleString(undefined, { minimumFractionDigits: 3 })}
              </span>
            </div>
            <div className="flex justify-between pl-4 pt-2 border-t border-[#bcdbec]/60">
              <span className="font-medium">Paid Payment</span>
              <span className="font-semibold text-emerald-700">
                ৳ {(supplier.totalPaid || 0).toLocaleString(undefined, { minimumFractionDigits: 3 })}
              </span>
            </div>

            <div className="col-span-2 flex justify-between pt-2 border-t border-[#bcdbec]/80 font-bold text-gray-900">
              <span>Total Outstanding Purchase Due</span>
              <span className="text-sm text-rose-600">
                ৳ {totalDue.toLocaleString(undefined, { minimumFractionDigits: 3 })}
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
                Account (পরিশোধ একাউন্ট)
              </label>
              <select
                name="accountId"
                value={paymentData.accountId}
                onChange={(e) => {
                  const sel = accounts.find((a) => a._id === e.target.value);
                  setPaymentData((prev) => ({
                    ...prev,
                    accountId: e.target.value,
                    accountName: sel ? sel.accountName : "",
                  }));
                }}
                className="w-full px-3 py-1.5 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-cyan-500 outline-none"
              >
                <option value="">-Select Account-</option>
                {accounts.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.accountName} ({a.accountNumber})
                  </option>
                ))}
              </select>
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
              placeholder="Enter note or cheque details..."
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

      {/* Instant Printable Receipt Modal */}
      {receiptToShow && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/75 p-4 animate-in fade-in">
          <div className="bg-white rounded-lg shadow-2xl w-full max-w-md p-6 space-y-4 text-xs border border-gray-300 relative print:p-0 print:border-none">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200 print:hidden">
              <span className="font-bold text-gray-800">অফিসিয়াল পরিশোধ ভাউচার (Payment Voucher)</span>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() =>
                    printA4Memo({
                      type: "supplier_payment",
                      code: receiptToShow.paymentCode,
                      date: receiptToShow.paymentDate,
                      amount: receiptToShow.amount,
                      partyName: supplier.name || supplier.supplierName,
                      accountName: receiptToShow.accountName,
                      paymentType: receiptToShow.paymentTypeName || "Cash",
                      note: receiptToShow.note,
                    })
                  }
                  className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-700 text-white rounded font-bold inline-flex items-center space-x-1 shadow-sm"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>ভাউচার প্রিন্ট করুন</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReceiptToShow(null);
                    onClose();
                  }}
                  className="p-1 text-gray-400 hover:text-gray-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-4">
              <div className="text-center border-b pb-3">
                <h2 className="text-lg font-black text-gray-900 tracking-wider">BILLING BOOK ERP</h2>
                <p className="text-xs text-gray-500 font-medium">
                  মহাজন বকেয়া পরিশোধ ভাউচার
                </p>
                <div className="mt-2 inline-block px-3 py-0.5 bg-rose-50 border border-rose-300 text-rose-800 rounded font-bold text-xs">
                  PAYMENT VOUCHER (টাকা পরিশোধ)
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-gray-500">ভাউচার কোড:</span>{" "}
                  <span className="font-mono font-bold text-cyan-800">{receiptToShow.paymentCode}</span>
                </div>
                <div className="text-right">
                  <span className="text-gray-500">তারিখ:</span>{" "}
                  <span className="font-semibold text-gray-900">
                    {new Date(receiptToShow.paymentDate).toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka" })}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500">মহাজনের নাম:</span>{" "}
                  <span className="font-bold text-gray-900">{supplier.name || supplier.supplierName}</span>
                </div>
                <div className="text-right">
                  <span className="text-gray-500">কোড:</span>{" "}
                  <span className="font-mono">{supplier.supplierCode}</span>
                </div>
              </div>

              <div className="border border-gray-200 rounded p-3 bg-gray-50/50 space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-600">পেমেন্ট মেথড:</span>
                  <span className="font-semibold text-gray-800">{receiptToShow.paymentTypeName || "Cash"}</span>
                </div>
                {receiptToShow.accountName && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">পরিশোধ অ্যাকাউন্ট:</span>
                    <span className="font-semibold text-gray-800">{receiptToShow.accountName}</span>
                  </div>
                )}
                {receiptToShow.note && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">বিবরণ / নোট:</span>
                    <span className="text-gray-700">{receiptToShow.note}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-gray-300 pt-2 text-sm font-bold text-gray-900">
                  <span>পরিশোধিত টাকা:</span>
                  <span className="text-rose-700 font-black">৳ {Number(receiptToShow.amount || 0).toLocaleString()}</span>
                </div>
              </div>

              <div className="pt-8 grid grid-cols-2 text-center text-xs text-gray-600">
                <div className="border-t border-gray-400 mx-4 pt-1">প্রাপকের স্বাক্ষর</div>
                <div className="border-t border-gray-400 mx-4 pt-1">কর্তৃপক্ষের স্বাক্ষর</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

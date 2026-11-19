import React, { useState } from "react";
import { CreatedAtCell } from "../../utils/createdAtColumn.jsx";
import TableScroll from "../../components/common/TableScroll.jsx";
import { useDispatch } from "react-redux";
import { deletePurchaseReturnPayment } from "../../store/slices/purchaseSlice.js";
import toast from "react-hot-toast";
import { X, Printer, Trash2, Receipt } from "lucide-react";

export default function ViewPurchaseReturnPaymentsModal({ returnDoc, isOpen, onClose, onSuccess }) {
  const dispatch = useDispatch();
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  if (!isOpen || !returnDoc) return null;

  const payments = returnDoc.payments || [];

  const handleDelete = async (paymentId) => {
    if (
      !window.confirm(
        "Are you sure you want to delete this refund record? The amount will be restored back to the return due and supplier balance!"
      )
    ) {
      return;
    }

    try {
      setDeletingId(paymentId);
      await dispatch(
        deletePurchaseReturnPayment({ id: returnDoc._id, paymentId })
      ).unwrap();

      toast.success("Refund payment deleted and return due balance restored successfully");
      if (onSuccess) onSuccess();
    } catch (err) {
      toast.error(err || "Failed to delete refund payment");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-lg shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden border border-gray-200">
        {/* Modal Header matching purchases-return-5.png */}
        <div className="bg-[#00a2d3] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Receipt className="w-5 h-5" />
            <h3 className="text-base font-semibold">
              View Purchase Return Payments - {returnDoc.returnCode}
            </h3>
          </div>
          <button
            onClick={onClose}
            type="button"
            className="text-white/80 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Info Banner */}
        <div className="bg-gray-50 px-6 py-3 border-b border-gray-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-gray-500 block">Supplier</span>
            <span className="font-bold text-gray-800">{returnDoc.supplierName}</span>
          </div>
          <div>
            <span className="text-gray-500 block">Return Total</span>
            <span className="font-semibold text-gray-900">
              ৳ {(returnDoc.grandTotal || 0).toLocaleString()}
            </span>
          </div>
          <div>
            <span className="text-gray-500 block">Refund Received</span>
            <span className="font-semibold text-emerald-600">
              ৳ {(returnDoc.paidAmount || 0).toLocaleString()}
            </span>
          </div>
          <div>
            <span className="text-gray-500 block">Pending Refund</span>
            <span className="font-bold text-blue-600">
              ৳ {(returnDoc.dueAmount || 0).toLocaleString()}
            </span>
          </div>
        </div>

        {/* Payments Table */}
        <div className="flex-1 overflow-y-auto p-5">
          <TableScroll><table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#e8ecf1] text-gray-700 font-semibold border-b border-gray-300">
              <tr>
                <th className="px-3.5 py-2.5 w-10 text-center">#</th>
                <th className="px-3.5 py-2.5">Date</th>
                <th className="px-3.5 py-2.5">Payment Code</th>
                <th className="px-3.5 py-2.5">Payment Type</th>
                <th className="px-3.5 py-2.5 text-right">Payment</th>
                <th className="px-3.5 py-2.5">Payment Note</th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">Created at</th>
                <th className="px-3.5 py-2.5 text-center w-24">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-gray-400">
                    No refund settlements recorded for this return yet.
                  </td>
                </tr>
              ) : (
                payments.map((p, idx) => (
                  <tr key={p._id || idx} className="hover:bg-gray-50">
                    <td className="px-3.5 py-2.5 text-center text-gray-500">{idx + 1}</td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      {new Date(p.paymentDate).toLocaleDateString()}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono font-medium text-cyan-800">
                      {p.paymentCode || "-"}
                    </td>
                    <td className="px-3.5 py-2.5 font-medium text-gray-700">
                      {p.paymentTypeName || "Cash"}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-bold text-emerald-600">
                      ৳ {(p.amount || 0).toLocaleString()}
                    </td>
                    <td className="px-3.5 py-2.5 text-gray-500 italic">
                      {p.note || "-"}
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap"><CreatedAtCell value={p.createdAt} /></td>
                    <td className="px-3.5 py-2.5 text-center">
                      <div className="flex items-center justify-center space-x-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedReceipt(p)}
                          className="p-1.5 bg-cyan-50 text-cyan-700 hover:bg-cyan-100 rounded"
                          title="Print Refund Receipt"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(p._id)}
                          disabled={deletingId === p._id}
                          className="p-1.5 bg-rose-50 text-rose-600 hover:bg-rose-100 rounded"
                          title="Delete Payment"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table></TableScroll>
        </div>

        {/* Modal Footer */}
        <div className="bg-gray-50 px-6 py-3 border-t border-gray-200 flex items-center justify-between text-xs">
          <span className="text-gray-500 font-medium">
            Total Refund Transactions: {payments.length}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 font-medium rounded transition"
          >
            Close
          </button>
        </div>
      </div>

      {/* Printable Voucher */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/70 p-4">
          <div className="pd-sheet bg-white rounded-lg shadow-2xl w-full max-w-md p-6 space-y-4 text-xs border border-gray-300">
            <div className="flex items-center justify-between pb-2 border-b border-gray-200">
              <span className="font-bold text-gray-700">Official Refund Receipt</span>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1 bg-cyan-600 text-white rounded hover:bg-cyan-700 inline-flex items-center space-x-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedReceipt(null)}
                  className="p-1 text-gray-400 hover:text-gray-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-center pb-2 border-b">
                <h3 className="font-black text-sm text-gray-900 tracking-wider">BILLING BOOK ERP</h3>
                <p className="text-xs text-gray-500 uppercase font-semibold">
                  {returnDoc.businessType === "medicine"
                    ? "Veterinary Medicine & Healthcare Division"
                    : "Poultry Feeds, Chicks & Supply Chain"}
                </p>
                <div className="mt-1 inline-block px-2 py-0.5 bg-gray-100 border border-gray-200 rounded font-bold text-xs uppercase text-emerald-800">
                  PURCHASE RETURN REFUND RECEIPT (টাকা ফেরত রশিদ)
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-gray-500">Voucher No:</span>{" "}
                  <span className="font-mono font-bold">{selectedReceipt.paymentCode}</span>
                </div>
                <div className="text-right">
                  <span className="text-gray-500">Date:</span>{" "}
                  <span className="font-medium">
                    {new Date(selectedReceipt.paymentDate).toLocaleDateString()}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500">Supplier:</span>{" "}
                  <span className="font-semibold">{returnDoc.supplierName}</span>
                </div>
                <div className="text-right">
                  <span className="text-gray-500">Return Code:</span>{" "}
                  <span className="font-mono">{returnDoc.returnCode}</span>
                </div>
              </div>

              <div className="border border-gray-200 rounded p-3 bg-gray-50 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-gray-600">Payment Type:</span>
                  <span className="font-semibold">{selectedReceipt.paymentTypeName || "Cash"}</span>
                </div>
                {selectedReceipt.note && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">Note:</span>
                    <span className="text-gray-700 italic">{selectedReceipt.note}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-gray-300 pt-2 text-sm font-bold text-gray-900">
                  <span>Refund Received:</span>
                  <span className="text-emerald-700">৳ {selectedReceipt.amount?.toLocaleString()}</span>
                </div>
              </div>

              <div className="pt-8 grid grid-cols-2 text-center text-xs text-gray-500">
                <div className="border-t border-gray-400 mx-3 pt-1">Received By</div>
                <div className="border-t border-gray-400 mx-3 pt-1">Authorized Signature</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

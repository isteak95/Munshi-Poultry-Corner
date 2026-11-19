import React, { useState } from "react";
import { CreatedAtCell } from "../../utils/createdAtColumn.jsx";
import TableScroll from "../../components/common/TableScroll.jsx";
import { useDispatch } from "react-redux";
import { deleteSalesReturnPayment } from "../../store/slices/salesSlice.js";
import toast from "react-hot-toast";
import { X, Printer, Trash2, Receipt, FileText } from "lucide-react";

export default function ViewSalesReturnPaymentsModal({ salesReturn, isOpen, onClose, onSuccess }) {
  const dispatch = useDispatch();
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  if (!isOpen || !salesReturn) return null;

  const payments = salesReturn.payments || [];

  const handleDelete = async (paymentId) => {
    if (
      !window.confirm(
        "Are you sure you want to delete this refund payment? The amount will be restored back to the return due and customer balance!"
      )
    ) {
      return;
    }

    try {
      setDeletingId(paymentId);
      await dispatch(
        deleteSalesReturnPayment({ id: salesReturn._id, paymentId })
      ).unwrap();

      toast.success("Refund payment deleted and return balance restored");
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
        <div className="bg-[#00a2d3] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Receipt className="w-5 h-5" />
            <h3 className="text-base font-semibold">
              Return Refund History - {salesReturn.returnCode}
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

        <div className="bg-gray-50 border-b border-gray-200 px-6 py-3.5 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <div className="text-gray-500 font-medium">Customer Details</div>
            <div className="text-sm font-bold text-gray-900 mt-0.5">
              {salesReturn.customerName || salesReturn.customerId?.name}
            </div>
          </div>

          <div>
            <div className="text-gray-500 font-medium">Return Details</div>
            <div className="font-semibold text-gray-900 mt-0.5">
              Return #{salesReturn.returnCode}
            </div>
            <div className="text-gray-500">
              Date: {new Date(salesReturn.returnDate).toLocaleDateString()}
            </div>
            <div className="text-gray-700 font-medium">
              Grand Total: ৳{salesReturn.grandTotal?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
          </div>

          <div>
            <div className="text-gray-700">
              Refunded So Far: <span className="font-semibold text-emerald-600">৳{salesReturn.paidAmount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
            </div>
            <div className="text-gray-700 mt-1">
              Return Balance Due: <span className="font-bold text-rose-600">৳{salesReturn.dueAmount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
            </div>
          </div>
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          {payments.length === 0 ? (
            <div className="text-center py-8 text-gray-400">
              <FileText className="w-10 h-10 mx-auto text-gray-300 mb-2" />
              <p className="text-sm font-medium">No refund transactions recorded yet.</p>
            </div>
          ) : (
            <div className="border border-gray-200 rounded overflow-hidden">
              <TableScroll><table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#337ab7] text-white">
                    <th className="py-2.5 px-3 font-semibold">#</th>
                    <th className="py-2.5 px-3 font-semibold">Date</th>
                    <th className="py-2.5 px-3 font-semibold">Refund Amount</th>
                    <th className="py-2.5 px-3 font-semibold">Payment Type</th>
                    <th className="py-2.5 px-3 font-semibold">Note</th>
                    <th className="py-2.5 px-3 font-semibold">Created at</th>
                    <th className="py-2.5 px-3 font-semibold text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {payments.map((p, idx) => (
                    <tr key={p._id || idx} className="hover:bg-gray-50/70 transition">
                      <td className="py-2.5 px-3 text-gray-500 font-medium">{idx + 1}</td>
                      <td className="py-2.5 px-3 text-gray-800">
                        {p.paymentDate ? new Date(p.paymentDate).toLocaleDateString() : "-"}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-emerald-600">
                        ৳{p.amount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-3 text-gray-700">
                        <span className="px-2 py-0.5 bg-gray-100 rounded text-gray-800 font-medium">
                          {p.paymentTypeName || "Cash"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-gray-600 italic">{p.note || "-"}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap"><CreatedAtCell value={p.createdAt} /></td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-center space-x-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedReceipt(p)}
                            title="Print Refund Receipt"
                            className="p-1.5 bg-gray-100 text-gray-700 hover:bg-gray-200 rounded transition"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(p._id)}
                            disabled={deletingId === p._id}
                            title="Delete Refund Record"
                            className="p-1.5 bg-rose-600 text-white hover:bg-rose-700 rounded transition disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></TableScroll>
            </div>
          )}
        </div>

        <div className="bg-gray-50 px-6 py-3 border-t border-gray-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 hover:bg-gray-50 rounded transition shadow-sm"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

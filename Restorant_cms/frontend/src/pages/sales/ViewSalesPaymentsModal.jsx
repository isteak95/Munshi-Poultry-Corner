import React, { useState } from "react";
import { CreatedAtCell } from "../../utils/createdAtColumn.jsx";
import useMemoBrandVersion from "../../utils/useMemoBrands.js";
import TableScroll from "../../components/common/TableScroll.jsx";
import { PRINT_DOC_CSS, buildDocHeaderHtml, buildDocFooterHtml } from "../../utils/printBrand.js";
import { useDispatch } from "react-redux";
import { deleteSalePayment } from "../../store/slices/salesSlice.js";
import toast from "react-hot-toast";
import { X, Printer, Trash2, Receipt, FileText } from "lucide-react";
import { salePaymentType } from "../../utils/salePaymentType.js";

export default function ViewSalesPaymentsModal({ sale, isOpen, onClose, onSuccess }) {
  useMemoBrandVersion();
  const dispatch = useDispatch();
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  if (!isOpen || !sale) return null;

  const payments = sale.payments || [];

  const handleDelete = async (paymentId) => {
    if (
      !window.confirm(
        "Are you sure you want to delete this payment record? The amount will be restored back to the sales due and customer Baki ledger!"
      )
    ) {
      return;
    }

    try {
      setDeletingId(paymentId);
      await dispatch(
        deleteSalePayment({ id: sale._id, paymentId })
      ).unwrap();

      toast.success("Payment deleted and customer balance restored successfully");
      if (onSuccess) onSuccess();
    } catch (err) {
      toast.error(err || "Failed to delete payment");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-md shadow-2xl w-[95vw] sm:w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden border border-[#d2d6de]">
        {/* Modal Header */}
        <div className="bg-[#3c8dbc] text-white px-5 py-3.5 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2">
            <Receipt className="w-5 h-5 text-white" />
            <h3 className="text-base font-semibold">
              Payments - {sale.salesCode}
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
        <div className="bg-[#f9fafc] border-b border-[#d2d6de] px-4 sm:px-6 py-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs sm:text-sm">
          <div>
            <div className="text-slate-500 font-medium">Customer Details</div>
            <div className="text-sm sm:text-base font-bold text-slate-900 mt-0.5">
              {sale.customerName || sale.customerId?.name || "Walk-in customer"}
            </div>
            {sale.customerId?.mobile && (
              <div className="text-slate-500 mt-0.5">{sale.customerId.mobile}</div>
            )}
          </div>

          <div>
            <div className="text-slate-500 font-medium">Sales Details</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              Invoice #{sale.salesCode}
            </div>
            <div className="text-slate-500">
              Date: {new Date(sale.salesDate).toLocaleDateString()}
            </div>
            <div className="text-slate-700 font-semibold mt-0.5">
              Grand Total: ৳{sale.grandTotal?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
          </div>

          <div className="bg-white p-2.5 rounded border border-slate-200 shadow-2xs">
            <div className="text-slate-700 text-xs sm:text-sm">
              Paid Payment: <span className="font-semibold text-emerald-600">৳{sale.paidAmount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
            </div>
            <div className="text-slate-700 text-xs sm:text-sm mt-1">
              Due Amount: <span className="font-bold text-rose-600">৳{sale.dueAmount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
            </div>
            {/* Payment Type: "From Balance" or "<instant payment method> / From Balance" */}
            <div className="text-slate-700 text-xs sm:text-sm mt-1">
              Payment Type:{" "}
              <span className="font-semibold text-slate-900">{salePaymentType(sale)}</span>
            </div>
            {Number(sale.advanceAdjusted) > 0 && (
              <div className="text-slate-700 text-xs sm:text-sm mt-1">
                Adjusted from Balance:{" "}
                <span className="font-semibold text-indigo-700">
                  ৳{Number(sale.advanceAdjusted).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Payments Table */}
        <div className="p-4 sm:p-6 overflow-y-auto flex-1">
          {payments.length === 0 ? (
            <div className="text-center py-8 text-slate-400">
              <FileText className="w-10 h-10 mx-auto text-slate-300 mb-2" />
              <p className="text-sm font-medium">No payment transactions recorded yet.</p>
            </div>
          ) : (
            <div className="border border-[#d2d6de] rounded overflow-x-auto">
              <TableScroll><table className="w-full text-left text-xs sm:text-sm border-collapse min-w-[640px]">
                <thead>
                  <tr className="bg-[#3c8dbc] text-white">
                    <th className="py-2.5 px-3 font-semibold">#</th>
                    <th className="py-2.5 px-3 font-semibold">Payment Date</th>
                    <th className="py-2.5 px-3 font-semibold">Payment</th>
                    <th className="py-2.5 px-3 font-semibold">Payment Type</th>
                    <th className="py-2.5 px-3 font-semibold">Account</th>
                    <th className="py-2.5 px-3 font-semibold">Payment Note</th>
                    <th className="py-2.5 px-3 font-semibold">Created by</th>
                    <th className="py-2.5 px-3 font-semibold">Created at</th>
                    <th className="py-2.5 px-3 font-semibold text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p, idx) => (
                    <tr key={p._id || idx} className="hover:bg-slate-50/70 transition">
                      <td className="py-2.5 px-3 text-slate-500 font-medium">{idx + 1}</td>
                      <td className="py-2.5 px-3 text-slate-800">
                        {p.paymentDate
                          ? new Date(p.paymentDate).toLocaleDateString()
                          : "-"}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-emerald-600 tabular-nums">
                        ৳{p.amount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">
                        <span className="px-2 py-0.5 bg-slate-100 rounded text-slate-800 font-medium text-xs">
                          {p.paymentTypeName || "Cash"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-500">{p.accountName || "-None-"}</td>
                      <td className="py-2.5 px-3 text-slate-600 italic">
                        {p.note || "-"}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">
                        {p.createdBy?.name || "Admin"}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap"><CreatedAtCell value={p.createdAt} /></td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-center space-x-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedReceipt(p)}
                            title="Print Money Receipt"
                            className="p-1.5 bg-slate-100 text-slate-700 hover:bg-slate-200 rounded transition"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(p._id)}
                            disabled={deletingId === p._id}
                            title="Delete Payment Record"
                            className="p-1.5 bg-rose-600 text-white hover:bg-rose-700 rounded transition disabled:opacity-50"
                          >
                            <Trash2 className="w-4 h-4" />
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

        {/* Modal Footer */}
        <div className="bg-[#f9fafc] px-4 sm:px-6 py-3 border-t border-[#d2d6de] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 text-sm font-semibold text-slate-700 bg-white border border-[#d2d6de] hover:bg-slate-50 rounded transition shadow-xs"
          >
            Close
          </button>
        </div>
      </div>

      {/* Mini Receipt Modal */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/70 p-4">
          <div className="pd-sheet bg-white rounded-lg shadow-2xl w-full max-w-sm p-6 text-xs text-gray-800 space-y-4">
            <style>{PRINT_DOC_CSS}</style>
            <div
              dangerouslySetInnerHTML={{ __html: buildDocHeaderHtml({ type: "customer_payment", code: selectedReceipt.paymentCode, date: selectedReceipt.paymentDate, metaLines: ["Invoice: " + sale.salesCode] }) }}
            />
            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-gray-500">Receipt Code:</span>
                <span className="font-semibold">{selectedReceipt.paymentCode || "-"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Date:</span>
                <span>{new Date(selectedReceipt.paymentDate).toLocaleDateString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Customer:</span>
                <span className="font-semibold">{sale.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Payment Type:</span>
                <span>{selectedReceipt.paymentTypeName || "Cash"}</span>
              </div>
              <div className="flex justify-between text-sm font-bold pt-2 border-t text-emerald-700">
                <span>Amount Paid:</span>
                <span>৳{selectedReceipt.amount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between text-xs text-rose-600 font-semibold pt-1">
                <span>Remaining Due:</span>
                <span>৳{sale.dueAmount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
              </div>
            </div>
            {selectedReceipt.note && (
              <p className="text-xs text-gray-500 bg-gray-50 p-2 rounded">
                Note: {selectedReceipt.note}
              </p>
            )}
            <div
              dangerouslySetInnerHTML={{ __html: buildDocFooterHtml({ type: "customer_payment", code: selectedReceipt.paymentCode, signatures: ["গ্রাহকের স্বাক্ষর", "অনুমোদিত স্বাক্ষর"] }) }}
            />
            <div className="flex space-x-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-1.5 bg-[#00a2d3] text-white font-medium rounded hover:bg-[#008cb6] transition flex items-center justify-center space-x-1"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedReceipt(null)}
                className="py-1.5 px-4 bg-gray-200 text-gray-700 rounded hover:bg-gray-300 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

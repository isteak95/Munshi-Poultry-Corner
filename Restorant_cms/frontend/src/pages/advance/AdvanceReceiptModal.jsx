import React from "react";
import { X, Printer, Landmark, CheckCircle2 } from "lucide-react";
import { formatBDDate } from "../../utils/exportUtils.js";
import PrintDoc from "../../components/print/PrintDoc.jsx";

export default function AdvanceReceiptModal({ advance, isOpen, onClose }) {
  if (!isOpen || !advance) return null;

  const handlePrint = () => {
    window.print();
  };

  const amount = Number(advance.amount || 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-xs print:p-0 print:bg-white animate-in fade-in duration-150">
      <div className="bg-white rounded-md shadow-2xl w-[95vw] sm:w-full max-w-xl max-h-[90vh] overflow-y-auto border border-[#d2d6de] print:shadow-none print:border-none print:max-w-none">
        {/* Modal Top Bar */}
        <div className="bg-[#00a65a] text-white px-6 py-4 flex items-center justify-between print:hidden">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-200" />
            <h3 className="font-bold text-base">Advance Payment Receipt</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded text-xs font-semibold transition"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              onClick={onClose}
              className="text-white/80 hover:text-white p-1 rounded hover:bg-white/10 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Body */}
        <PrintDoc
          type="advance"
          code={advance.advanceCode}
          date={advance.advanceDate}
          signatures={["গ্রাহকের স্বাক্ষর (Customer Signature)", "আদায়কারীর স্বাক্ষর (Authorized Signature)"]}
          className="!max-w-none !shadow-none !border-0"
        >
          {/* Customer & Payment Info Card */}
          <div className="pd-info bg-gray-50 rounded-lg p-4 border border-gray-200 space-y-2.5">
            <div className="flex justify-between items-center border-b border-gray-200 pb-2">
              <span className="pd-label text-gray-600">Customer Name:</span>
              <span className="pd-party-name text-gray-900">
                {advance.customerName}
              </span>
            </div>
            <div className="flex justify-between items-center border-b border-gray-200 pb-2">
              <span className="pd-label text-gray-600">Payment Type:</span>
              <span className="font-semibold text-gray-800">
                {advance.paymentTypeName || "Cash"}
              </span>
            </div>
            <div className="flex justify-between items-center border-b border-gray-200 pb-2">
              <span className="pd-label text-gray-600">Receiving Account:</span>
              <span className="font-semibold text-gray-800">
                {advance.accountName || "Main Cash"}
              </span>
            </div>
            {advance.note && (
              <div className="flex justify-between items-start pt-1">
                <span className="pd-label text-gray-600">Purpose / Note:</span>
                <span className="font-medium text-gray-700 max-w-xs text-right">
                  {advance.note}
                </span>
              </div>
            )}
          </div>

          {/* Amount Box */}
          <div className="bg-emerald-50 border border-emerald-300 rounded-lg p-4 flex items-center justify-between">
            <div>
              <p className="pd-amount-label text-emerald-800 uppercase tracking-wide">
                Total Advance Received (মোট অগ্রিম গৃহীত)
              </p>
              <p className="text-xs text-emerald-600 mt-0.5">
                Credited to customer's ledger advance balance
              </p>
            </div>
            <div className="pd-amount text-emerald-700">
              ৳ {amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
          </div>

        </PrintDoc>
      </div>
    </div>
  );
}


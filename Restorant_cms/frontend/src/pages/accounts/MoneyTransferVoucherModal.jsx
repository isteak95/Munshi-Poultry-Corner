import React, { useRef } from "react";
import { Printer, X, ArrowRight, Landmark, Calendar, FileText, CheckCircle2 } from "lucide-react";
import { formatBDDate } from "../../utils/exportUtils.js";
import { bdDateTime } from "../../utils/bdTime.js";
import PrintDoc from "../../components/print/PrintDoc.jsx";
import { resolvePreparedBy } from "../../utils/printBrand.js";

export default function MoneyTransferVoucherModal({ transfer, isOpen, onClose }) {
  const printRef = useRef(null);

  if (!isOpen || !transfer) return null;

  const handlePrint = () => {
    window.print();
  };

  const amount = Number(transfer.amount || 0);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 print:hidden">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-cyan-100 flex items-center justify-center text-cyan-700">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">
                Money Transfer Voucher (ফান্ড ট্রান্সফার ভাউচার)
              </h2>
              <p className="text-xs text-slate-500 font-mono">
                {transfer.transferCode || "TR-VOUCHER"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-cyan-600 hover:bg-cyan-700 rounded shadow-xs transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>প্রিন্ট (Print)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Content */}
        <div ref={printRef}>
        <PrintDoc
          type="transfer"
          code={transfer.transferCode}
          date={transfer.transferDate}
          signatures={[((n) => (n ? `Prepared By (${n})` : "Prepared By"))(resolvePreparedBy(transfer.createdBy, transfer.createdByName)), "Authorized Signatory"]}
          className="!max-w-none !shadow-none !border-0"
        >
          {transfer.referenceNo && (
            <div className="text-xs bg-slate-50 p-3 rounded-lg border border-slate-100">
              <span className="text-slate-400 mr-2">Ref / Cheque / Txn:</span>
              <span className="font-mono font-semibold text-slate-800">{transfer.referenceNo}</span>
            </div>
          )}

          {/* Transfer Flow Visual */}
          <div className="border border-slate-200 rounded-xl p-4 bg-white shadow-xs">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">
              Account Transfer Details
            </div>
            <div className="flex items-center justify-between gap-3">
              {/* Debit / From */}
              <div className="flex-1 bg-rose-50/70 border border-rose-100 rounded-lg p-3">
                <div className="text-[10px] font-bold text-rose-500 uppercase tracking-wider">
                  From (উৎস একাউন্ট)
                </div>
                <div className="pd-party-name text-slate-800 mt-1 truncate">
                  {transfer.debitAccountName || "Debit Account"}
                </div>
                <div className="text-[11px] text-rose-700 font-mono mt-0.5 font-medium">
                  - ৳ {amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
              </div>

              {/* Arrow */}
              <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 shrink-0">
                <ArrowRight className="w-4 h-4" />
              </div>

              {/* Credit / To */}
              <div className="flex-1 bg-emerald-50/70 border border-emerald-100 rounded-lg p-3 text-right">
                <div className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">
                  To (গন্তব্য একাউন্ট)
                </div>
                <div className="pd-party-name text-slate-800 mt-1 truncate">
                  {transfer.creditAccountName || "Credit Account"}
                </div>
                <div className="text-[11px] text-emerald-700 font-mono mt-0.5 font-medium">
                  + ৳ {amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>
          </div>

          {/* Created by + Created at (BD time): visible to every role */}
          <div className="text-[11px] text-slate-500 bg-slate-50 px-3 py-2 rounded border border-slate-100">
            Created by: <span className="font-semibold text-slate-700">{(typeof transfer.createdBy === "object" ? transfer.createdBy?.name : transfer.createdBy) || "-"}</span>
            {" · "}Created at: <span className="font-semibold text-slate-700">{transfer.createdAt ? bdDateTime(transfer.createdAt) : "-"}</span>
          </div>

          {/* Amount Display */}
          <div className="bg-cyan-50/70 border border-cyan-200 rounded-xl p-4 flex items-center justify-between">
            <div>
              <span className="pd-amount-label text-cyan-800">Total Amount Transferred</span>
              <p className="text-xs text-slate-500 mt-0.5">স্থানান্তরিত মোট অর্থ</p>
            </div>
            <div className="text-right">
              <span className="pd-amount text-cyan-900 tabular-nums">
                ৳ {amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          {/* Notes */}
          {transfer.note && (
            <div className="pd-note text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-100">
              <span className="font-semibold text-slate-700 mr-1.5">Note:</span>
              <span>{transfer.note}</span>
            </div>
          )}

        </PrintDoc>
        </div>

        {/* Modal Footer */}
        <div className="bg-slate-50 px-6 py-3 border-t border-slate-100 flex items-center justify-end gap-2 print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 bg-slate-100 rounded transition"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="px-4 py-2 text-xs font-semibold text-white bg-cyan-600 hover:bg-cyan-700 rounded transition shadow-xs flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Slip</span>
          </button>
        </div>
      </div>
    </div>
  );
}


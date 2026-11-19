import React, { useRef } from "react";
import { Printer, X, Landmark, Calendar, FileText, CheckCircle2, PiggyBank } from "lucide-react";
import { formatBDDate, printA4Memo } from "../../utils/exportUtils.js";
import { bdDateTime } from "../../utils/bdTime.js";
import { resolvePreparedBy } from "../../utils/printBrand.js";

export default function DepositVoucherModal({ deposit, isOpen, onClose }) {
  const printRef = useRef(null);

  if (!isOpen || !deposit) return null;

  const handlePrint = () => {
    printA4Memo({
      type: "deposit",
      code: deposit.depositCode,
      date: deposit.depositDate,
      amount: deposit.amount,
      accountName: deposit.creditAccountName,
      sourceName: deposit.sourceName || deposit.debitAccountName,
      paymentType: deposit.paymentType || "Cash",
      referenceNo: deposit.referenceNo,
      note: deposit.note,
      warehouseName: deposit.warehouseName,
      createdBy: resolvePreparedBy(deposit.createdBy, deposit.createdByName),
    });
  };

  const amount = Number(deposit.amount || 0);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 print:hidden">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-emerald-100 flex items-center justify-center text-emerald-700">
              <PiggyBank className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">
                Money Deposit Receipt (টাকা জমা রশিদ)
              </h2>
              <p className="text-xs text-slate-500 font-mono">
                {deposit.depositCode || "DEP-RECEIPT"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded shadow-xs transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>রশিদ প্রিন্ট (Print)</span>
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
        <div ref={printRef} className="p-6 space-y-6">
          {/* Receipt Header */}
          <div className="text-center border-b border-dashed border-slate-300 pb-4">
            <h3 className="text-xl font-bold text-slate-900 tracking-tight">
              ENTERPRISE AGRO ERP
            </h3>
            <p className="text-xs text-slate-500">Official Money Deposit & Credit Receipt</p>
            <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-50 text-emerald-700 rounded-full text-xs font-semibold border border-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>DEPOSIT CREDITED</span>
            </div>
          </div>

          {/* Meta Grid */}
          <div className="grid grid-cols-2 gap-4 text-xs bg-slate-50 p-3.5 rounded-lg border border-slate-100">
            <div>
              <span className="text-slate-400 block mb-0.5">Deposit Code:</span>
              <span className="font-mono font-bold text-slate-800 text-sm">
                {deposit.depositCode || "-"}
              </span>
            </div>
            <div className="text-right">
              <span className="text-slate-400 block mb-0.5">Deposit Date:</span>
              <span className="font-semibold text-slate-800 text-sm flex items-center justify-end gap-1">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                {deposit.depositDate
                  ? formatBDDate(deposit.depositDate)
                  : "-"}
              </span>
            </div>
            {deposit.referenceNo && (
              <div className="col-span-2 pt-1 border-t border-slate-200/60">
                <span className="text-slate-400 mr-2">Ref / Slip / Txn No:</span>
                <span className="font-mono font-semibold text-slate-800">
                  {deposit.referenceNo}
                </span>
              </div>
            )}
          </div>

          {/* Deposit Info Card */}
          <div className="border border-slate-200 rounded-xl p-4 bg-white shadow-xs space-y-3">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
              Deposit Account Information
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Credit / Receiving Account */}
              <div className="bg-emerald-50/70 border border-emerald-100 rounded-lg p-3">
                <div className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider">
                  Credited Account (জমা হওয়া একাউন্ট)
                </div>
                <div className="text-sm font-bold text-slate-800 mt-1 truncate">
                  {deposit.creditAccountName || "Credit Account"}
                </div>
                <div className="text-[11px] text-emerald-700 font-mono mt-0.5 font-medium">
                  + ৳ {amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
              </div>

              {/* Source / Note */}
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  Source / Type (জমার উৎস)
                </div>
                <div className="text-sm font-bold text-slate-800 mt-1 truncate">
                  {deposit.note || deposit.debitAccountName || "Direct External / মূলধন জমা"}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 font-medium">
                  Direct Cash / Capital Addition
                </div>
              </div>
            </div>
          </div>

          {/* Created by + Created at (BD time): visible to every role */}
          <div className="text-[11px] text-slate-500 bg-slate-50 px-3 py-2 rounded border border-slate-100">
            Created by: <span className="font-semibold text-slate-700">{(typeof deposit.createdBy === "object" ? deposit.createdBy?.name : deposit.createdBy) || "-"}</span>
            {" · "}Created at: <span className="font-semibold text-slate-700">{deposit.createdAt ? bdDateTime(deposit.createdAt) : "-"}</span>
          </div>

          {/* Amount Display */}
          <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-4 flex items-center justify-between">
            <div>
              <span className="text-xs text-emerald-900 font-medium">Total Deposited Amount</span>
              <p className="text-xs text-slate-500 mt-0.5">জমা হওয়া মোট অর্থ</p>
            </div>
            <div className="text-right">
              <span className="text-2xl font-black text-emerald-800 font-mono tabular-nums">
                ৳ {amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          {/* Notes */}
          {deposit.note && (
            <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-100">
              <span className="font-semibold text-slate-700 mr-1.5">Note:</span>
              <span>{deposit.note}</span>
            </div>
          )}

          {/* Signatures */}
          <div className="grid grid-cols-2 gap-8 pt-8 mt-4 border-t border-slate-200 text-center text-xs text-slate-500">
            <div>
              <div className="border-t border-slate-300 w-36 mx-auto pt-1 font-medium text-slate-700">
                Prepared By{(() => { const n = resolvePreparedBy(deposit.createdBy, deposit.createdByName); return n ? ` (${n})` : ""; })()}
              </div>
            </div>
            <div>
              <div className="border-t border-slate-300 w-36 mx-auto pt-1 font-medium text-slate-700">
                Depositor / Authorized Signatory
              </div>
            </div>
          </div>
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
            className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded transition shadow-xs flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Receipt</span>
          </button>
        </div>
      </div>
    </div>
  );
}


import React, { useRef } from "react";
import { Printer, X, ArrowUpFromLine, Calendar, FileText, CheckCircle2 } from "lucide-react";
import { formatBDDate, printA4Memo } from "../../utils/exportUtils.js";
import { bdDateTime } from "../../utils/bdTime.js";

export default function WithdrawalVoucherModal({ withdrawal, isOpen, onClose }) {
  const printRef = useRef(null);

  if (!isOpen || !withdrawal) return null;

  const handlePrint = () => {
    printA4Memo({
      type: "withdrawal",
      code: withdrawal.withdrawalCode,
      date: withdrawal.withdrawalDate,
      amount: withdrawal.amount,
      accountName: withdrawal.accountName,
      recipientName: withdrawal.recipientName,
      paymentType: withdrawal.paymentType || "Cash",
      purpose: withdrawal.purpose,
      referenceNo: withdrawal.referenceNo,
      note: withdrawal.note,
      warehouseName: withdrawal.warehouseName,
      createdBy: typeof withdrawal.createdBy === "object" ? withdrawal.createdBy?.name : withdrawal.createdBy,
    });
  };

  const amount = Number(withdrawal.amount || 0);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-xl w-full overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50 print:hidden">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-rose-100 flex items-center justify-center text-rose-700">
              <ArrowUpFromLine className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">
                Cash Withdrawal Voucher (নগদ উত্তোলন ভাউচার)
              </h2>
              <p className="text-xs text-slate-500 font-mono">
                {withdrawal.withdrawalCode || "WD-VOUCHER"}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#dd4b39] hover:bg-[#d73925] rounded shadow-xs transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>ভাউচার প্রিন্ট (Print)</span>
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
          {/* Header */}
          <div className="text-center border-b border-dashed border-slate-300 pb-4">
            <h3 className="text-xl font-bold text-slate-900 tracking-tight">
              ENTERPRISE AGRO ERP
            </h3>
            <p className="text-xs text-slate-500">Official Cash Withdrawal Voucher / Owner Drawings</p>
            <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 bg-rose-50 text-rose-700 rounded-full text-xs font-semibold border border-rose-200">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>মালিকের ব্যক্তিগত উত্তোলন (Owner Drawings)</span>
            </div>
          </div>

          {/* Meta Info Grid */}
          <div className="grid grid-cols-2 gap-4 text-xs bg-slate-50/70 p-4 rounded-lg border border-slate-200">
            <div>
              <span className="text-slate-500 block">উত্তোলনের কোড / Voucher No:</span>
              <span className="font-mono font-bold text-slate-800 text-sm">
                {withdrawal.withdrawalCode || "-"}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">তারিখ / Date:</span>
              <span className="font-medium text-slate-800 flex items-center gap-1">
                <Calendar className="w-3 h-3 text-slate-400" />
                {withdrawal.withdrawalDate
                  ? formatBDDate(withdrawal.withdrawalDate)
                  : "-"}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">উৎস অ্যাকাউন্ট / From Account:</span>
              <span className="font-semibold text-slate-900">
                {withdrawal.accountName || "Cash Account"}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">উত্তোলনের খাত / Purpose:</span>
              <span className="font-semibold text-rose-700">
                {withdrawal.purpose || "Owner Drawings"}
              </span>
            </div>
            {withdrawal.referenceNo && (
              <div className="col-span-2">
                <span className="text-slate-500 block">রেফারেন্স / Slip No:</span>
                <span className="font-mono text-slate-700">{withdrawal.referenceNo}</span>
              </div>
            )}
          </div>

          {/* Created by + Created at (BD time): visible to every role */}
          <div className="text-[11px] text-slate-500 bg-slate-50 px-3 py-2 rounded border border-slate-100">
            Created by: <span className="font-semibold text-slate-700">{(typeof withdrawal.createdBy === "object" ? withdrawal.createdBy?.name : withdrawal.createdBy) || "-"}</span>
            {" · "}Created at: <span className="font-semibold text-slate-700">{withdrawal.createdAt ? bdDateTime(withdrawal.createdAt) : "-"}</span>
          </div>

          {/* Amount Box */}
          <div className="p-4 rounded-lg bg-rose-50/60 border border-rose-200 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-700">উত্তোলিত টাকার পরিমাণ (Net Amount):</span>
            <span className="text-2xl font-black text-rose-700 font-mono">
              ৳ {amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </span>
          </div>

          {/* Note */}
          {withdrawal.note && (
            <div className="text-xs text-slate-600 bg-white p-3 rounded border border-slate-200">
              <span className="font-semibold text-slate-700 block mb-0.5">মন্তব্য / বিবরণ:</span>
              <p className="italic">{withdrawal.note}</p>
            </div>
          )}

          {/* Signatures */}
          <div className="pt-12 grid grid-cols-2 text-center text-xs text-slate-600">
            <div className="border-t border-slate-300 mx-6 pt-1">
              উত্তোলনকারী / মালিকের স্বাক্ষর
            </div>
            <div className="border-t border-slate-300 mx-6 pt-1">
              ক্যাশিয়ার / অনুমোদকের স্বাক্ষর
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}


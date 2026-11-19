import React, { useRef } from "react";
import { X, Printer, DollarSign, Calendar, Tag, Building, CreditCard } from "lucide-react";
import PrintDoc from "../../components/print/PrintDoc.jsx";
import { formatBDDate } from "../../utils/exportUtils.js";

export default function ExpenseVoucherModal({ expense, onClose }) {
  const printRef = useRef(null);

  if (!expense) return null;

  // Bug fix: printCleanElement was called with one object instead of (element, options), so the
  // button threw. The voucher is a PrintDoc: the print engine prints only it, on one A4 page.
  const handlePrint = () => window.print();

  const expDate = expense.expenseDate
    ? formatBDDate(expense.expenseDate)
    : "-";

  const numAmount = Number(expense.amount) || 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Modal Header */}
        <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <DollarSign className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="text-sm font-bold">খরচের ভাউচার (Expense Voucher)</h3>
              <p className="text-[11px] text-slate-400 font-mono">Code: {expense.expenseCode}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 transition shadow-sm cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>প্রিন্ট / PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1 rounded-md transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-6 overflow-y-auto flex-1 bg-slate-50/50">
          {/* Printable Container */}
          <div
            ref={printRef}
            className="bg-white p-6 rounded-lg border border-slate-200 shadow-xs space-y-4"
          >
            <PrintDoc
              type="expense"
              code={expense.expenseCode}
              date={expense.expenseDate || expense.date}
              signatures={["Receiver (টাকা গ্রহণকারীর স্বাক্ষর)", "Authorized Accountant / ক্যাশিয়ার"]}
              className="!max-w-none !shadow-none !border-0 !p-0"
            >
            {/* Voucher Meta */}
            <div className="pd-info grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-100">
              <div>
                <span className="text-slate-500 block">Category (খাত):</span>
                <span className="font-bold text-blue-700">{expense.categoryName || "General Expense"}</span>
              </div>
              <div className="text-right">
                <span className="text-slate-500 block">Business Unit:</span>
                <span className="font-semibold uppercase text-slate-700">{expense.businessType || "Poultry"}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Paid From Account:</span>
                <span className="font-semibold text-slate-800">{expense.accountName || "Main Cash"}</span>
              </div>
              <div className="text-right">
                <span className="text-slate-500 block">Payment Method:</span>
                <span className="font-semibold text-slate-800">{expense.paymentTypeName || "Cash"}</span>
              </div>
            </div>

            {/* Expense Detail Breakdown */}
            <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-white">
              <div className="flex justify-between items-start text-xs border-b border-slate-100 pb-2">
                <span className="text-slate-500 font-medium">Expense For / গ্রহীতা / বিবরণ:</span>
                <span className="font-semibold text-slate-900 text-right max-w-xs">
                  {expense.expenseFor || "দোকানের দৈনন্দিন খরচ"}
                </span>
              </div>

              {expense.referenceNo && (
                <div className="flex justify-between items-center text-xs border-b border-slate-100 pb-2">
                  <span className="text-slate-500 font-medium">Reference / Receipt No:</span>
                  <span className="font-mono font-semibold text-slate-800">{expense.referenceNo}</span>
                </div>
              )}

              {expense.warehouseId && (
                <div className="flex justify-between items-center text-xs border-b border-slate-100 pb-2">
                  <span className="text-slate-500 font-medium">Store / Warehouse:</span>
                  <span className="font-semibold text-slate-800">
                    {expense.warehouseId?.name || expense.warehouseId?.warehouseName || "Central Godown"}
                  </span>
                </div>
              )}

              {/* Total Amount Box */}
              <div className="flex justify-between items-center p-3 bg-rose-50 border border-rose-200 rounded-lg">
                <span className="pd-amount-label text-rose-900 uppercase">
                  পরিশোধিত মোট টাকার পরিমাণ (Total Paid):
                </span>
                <span className="pd-amount text-rose-700">
                  ৳ {numAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {/* Note */}
            {expense.note && (
              <div className="pd-note p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="font-bold text-slate-700 block mb-0.5">Note / মন্তব্য:</span>
                <span className="text-slate-600">{expense.note}</span>
              </div>
            )}

            </PrintDoc>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="bg-slate-100 px-5 py-3 flex justify-end gap-2 border-t border-slate-200 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-white hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-md border border-slate-300 transition cursor-pointer"
          >
            বন্ধ করুন (Close)
          </button>
        </div>
      </div>
    </div>
  );
}


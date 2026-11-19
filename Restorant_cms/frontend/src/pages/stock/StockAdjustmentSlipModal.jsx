import React, { useRef } from "react";
import { X, Printer, Download, SlidersHorizontal, Warehouse, Calendar, CheckCircle2, AlertTriangle } from "lucide-react";
import { printA4Memo, formatBDDate } from "../../utils/exportUtils.js";

export default function StockAdjustmentSlipModal({ adjustment, onClose }) {
  const printRef = useRef(null);

  if (!adjustment) return null;

  const handlePrint = () => {
    printA4Memo({
      type: "adjustment",
      code: adjustment.referenceNo,
      date: adjustment.adjustmentDate,
      hideAmount: true,
      warehouseName:
        adjustment.warehouseId?.name || adjustment.warehouseId?.warehouseName || adjustment.warehouseName || "",
      purpose: adjustment.reasonType || "",
      note: adjustment.note || adjustment.adjustmentReason || "",
      lines: (adjustment.items || []).map((itm) => ({
        name: itm.itemName,
        qty: `${itm.type === "Addition" ? "+" : "-"} ${itm.quantity}`,
        price: "",
        total: "",
        note: `${itm.type === "Addition" ? "Addition" : "Subtraction"}${itm.unit ? ` | Unit: ${itm.unit}` : ""}`,
      })),
    });
  };

  const adjDate = adjustment.adjustmentDate
    ? formatBDDate(adjustment.adjustmentDate)
    : "-";

  const warehouseName =
    adjustment.warehouseId?.name ||
    adjustment.warehouseId?.warehouseName ||
    adjustment.warehouseName ||
    "Main Godown";

  const isMortality = adjustment.reasonType?.includes("Mortality");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Modal Header */}
        <div className="bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold">স্টক সমন্বয় ভাউচার (Stock Adjustment Slip)</h3>
              <p className="text-[11px] text-slate-400 font-mono">Ref: {adjustment.referenceNo}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-md flex items-center gap-1.5 transition shadow-sm cursor-pointer"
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
            {/* Slip Header */}
            <div className="text-center pb-3 border-b-2 border-slate-800">
              <h2 className="text-lg font-bold text-slate-900">বিসমিল্লাহ পোল্ট্রি অ্যান্ড ফিড</h2>
              <p className="text-xs text-slate-500 font-medium">
                সম্পূর্ণ আধুনিক পোল্ট্রি, ফিড ও ভেটেরিনারি মেডিসিন ম্যানেজমেন্ট
              </p>
              <div className="inline-block mt-2 px-3 py-0.5 bg-slate-100 text-slate-800 font-bold text-xs uppercase tracking-wider rounded border border-slate-300">
                Stock Adjustment Voucher / স্টক সমন্বয় স্লিপ
              </div>
            </div>

            {/* Meta Info Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-slate-50 p-3 rounded-lg border border-slate-100">
              <div>
                <span className="text-slate-500 block">Reference No:</span>
                <span className="font-mono font-bold text-slate-800">{adjustment.referenceNo}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Date (তারিখ):</span>
                <span className="font-semibold text-slate-800">{adjDate}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Warehouse (গুদাম):</span>
                <span className="font-semibold text-slate-800">{warehouseName}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Reason / Event:</span>
                <span className="font-bold text-slate-900">{adjustment.reasonType || "Normal Adjustment"}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Business Unit:</span>
                <span className="font-semibold uppercase text-slate-700">{adjustment.businessType || "Both"}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Created By:</span>
                <span className="font-semibold text-slate-700">
                  {adjustment.createdBy?.name || adjustment.createdBy?.fullName || "Administrator"}
                </span>
              </div>
            </div>

            {/* Items Table */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-700 font-bold uppercase border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 w-10 text-center">#</th>
                    <th className="py-2 px-3">Item Name & Code</th>
                    <th className="py-2 px-3 text-center w-28">Type</th>
                    <th className="py-2 px-3 text-right w-24">Quantity</th>
                    <th className="py-2 px-3 text-center w-20">Unit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(adjustment.items || []).map((itm, idx) => {
                    const isAddition = itm.type === "Addition";
                    return (
                      <tr key={idx} className="hover:bg-slate-50/60">
                        <td className="py-2 px-3 text-center text-slate-400 font-mono">{idx + 1}</td>
                        <td className="py-2 px-3">
                          <div className="font-semibold text-slate-900">{itm.itemName}</div>
                          {(itm.categoryName || itm.brandName || itm.itemId?.categoryId?.name || itm.itemId?.brandId?.name) && (
                            <div className="text-[11px] text-slate-500">
                              Category: {itm.categoryName || itm.itemId?.categoryId?.name || "-"} • Brand:{" "}
                              {itm.brandName || itm.itemId?.brandId?.name || "-"}
                            </div>
                          )}
                          {itm.itemCode && (
                            <div className="text-[10px] text-slate-400 font-mono">{itm.itemCode}</div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-center">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${
                              isAddition
                                ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                                : "bg-rose-100 text-rose-800 border border-rose-200"
                            }`}
                          >
                            {isAddition ? "(+) Addition" : "(-) Subtraction"}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                          {isAddition ? "+" : "-"} {itm.quantity}
                        </td>
                        <td className="py-2 px-3 text-center text-slate-600">{itm.unit || "Pcs"}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-slate-100/70 border-t border-slate-200 font-bold text-slate-800">
                  <tr>
                    <td colSpan={3} className="py-2 px-3 text-right">
                      Total Adjusted Quantity:
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-emerald-700">
                      {adjustment.totalQuantity || 0}
                    </td>
                    <td className="py-2 px-3 text-center text-slate-500">Units</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Note & Remarks */}
            {adjustment.note && (
              <div className="p-3 bg-amber-50/60 border border-amber-200 rounded-lg text-xs">
                <span className="font-bold text-amber-900 block mb-0.5">Note / সমন্বয় সংক্রান্ত মন্তব্য:</span>
                <span className="text-amber-800">{adjustment.note}</span>
              </div>
            )}

            {/* Signatures */}
            <div className="pt-10 grid grid-cols-2 gap-8 text-center text-xs text-slate-600">
              <div>
                <div className="border-t border-slate-300 pt-1 font-semibold">Store In-Charge / গোডাউন ইনচার্জ</div>
              </div>
              <div>
                <div className="border-t border-slate-300 pt-1 font-semibold">Authorized Signature / স্বত্বাধিকারী</div>
              </div>
            </div>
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


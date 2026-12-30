import React, { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { fetchSaleById } from "../../store/slices/salesSlice.js";
import { formatBDDate } from "../../utils/exportUtils.js";
import { isAdjustmentPayment } from "../../utils/salePaymentType.js";
import { partyBalanceParts } from "../../utils/balanceUtils.js";
import PrintDoc from "../../components/print/PrintDoc.jsx";
import {
  Printer,
  Edit,
  RotateCcw,
  ArrowLeft,
  FileText,
  Globe,
  Building,
} from "lucide-react";

// Helper for Amount in Words (English / BDT)
function numberToWords(num) {
  if (!num || isNaN(num)) return "Zero Taka Only";
  const a = [
    "",
    "One ",
    "Two ",
    "Three ",
    "Four ",
    "Five ",
    "Six ",
    "Seven ",
    "Eight ",
    "Nine ",
    "Ten ",
    "Eleven ",
    "Twelve ",
    "Thirteen ",
    "Fourteen ",
    "Fifteen ",
    "Sixteen ",
    "Seventeen ",
    "Eighteen ",
    "Nineteen ",
  ];
  const b = [
    "",
    "",
    "Twenty",
    "Thirty",
    "Forty",
    "Fifty",
    "Sixty",
    "Seventy",
    "Eighty",
    "Ninety",
  ];

  const inWords = (n) => {
    let str = "";
    if (n > 9999999) {
      str += inWords(Math.floor(n / 10000000)) + "Crore ";
      n %= 10000000;
    }
    if (n > 99999) {
      str += inWords(Math.floor(n / 100000)) + "Lakh ";
      n %= 100000;
    }
    if (n > 999) {
      str += inWords(Math.floor(n / 1000)) + "Thousand ";
      n %= 1000;
    }
    if (n > 99) {
      str += inWords(Math.floor(n / 100)) + "Hundred ";
      n %= 100;
    }
    if (n > 0) {
      if (str !== "") str += "and ";
      if (n < 20) str += a[n];
      else {
        str += b[Math.floor(n / 10)];
        if (n % 10 > 0) str += " " + a[n % 10];
      }
    }
    return str;
  };

  const rounded = Math.round(num);
  return (inWords(rounded).trim() + " Taka Only").replace(/\s+/g, " ");
}

export default function SalesInvoiceView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const shouldPrint = searchParams.get("print") === "true";
  const [blackPrint, setBlackPrint] = useState(false);
  const [colorPdf, setColorPdf] = useState(false);
  const dispatch = useDispatch();
  const { selectedSale: loadedSale, salesLoading } = useSelector((state) => state.sales);
  // Only the memo of THIS url (never one cached from an earlier page / user)
  const sale = loadedSale && String(loadedSale._id) === String(id) ? loadedSale : null;

  useEffect(() => {
    if (id) {
      dispatch(fetchSaleById(id));
    }
  }, [dispatch, id]);

  useEffect(() => {
    if (shouldPrint && sale && !salesLoading) {
      setTimeout(() => {
        window.print(); // print engine: only the memo, one A4 page
      }, 500);
    }
  }, [shouldPrint, sale, salesLoading]);

  useEffect(() => {
    if (!blackPrint) return;

    const handleAfterPrint = () => {
      setBlackPrint(false);
    };

    window.addEventListener("afterprint", handleAfterPrint);

    const timer = setTimeout(() => {
      window.print();
    }, 100);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("afterprint", handleAfterPrint);
    };
  }, [blackPrint]);
  useEffect(() => {
    if (!colorPdf) return;

    const handleAfterPrint = () => {
      setColorPdf(false);
    };

    window.addEventListener("afterprint", handleAfterPrint);

    const timer = setTimeout(() => {
      window.print();
    }, 100);

    return () => {
      clearTimeout(timer);
      window.removeEventListener("afterprint", handleAfterPrint);
    };
  }, [colorPdf]);

  if (salesLoading) {
    return (
      <div className="flex items-center justify-center min-h-100 text-gray-500 text-sm">
        Loading sales invoice...
      </div>
    );
  }

  if (!sale) {
    return (
      <div className="text-center py-12 text-gray-500">
        <FileText className="w-12 h-12 mx-auto text-gray-300 mb-2" />
        <p className="text-sm">Sales invoice not found</p>
        <button
          onClick={() => navigate("/sales")}
          className="mt-4 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-xs font-medium rounded transition"
        >
          Back to Sales List
        </button>
      </div>
    );
  }

  const items = sale.items || [];
  const payments = sale.payments || [];

  return (
    <div className="space-y-4">
      {/* Top Header matching sales-5.png (Hidden when printing) */}
      <div className="print:hidden flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800">Invoice</h1>
          <p className="text-xs text-gray-400 mt-0.5">
            Home &gt; Sales List &gt; New Sales &gt; Invoice
          </p>
        </div>
        <div className="flex items-center space-x-2 mt-2 sm:mt-0">
          <button
            type="button"
            onClick={() => navigate("/sales")}
            className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-medium rounded transition flex items-center space-x-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        </div>
      </div>

      {/* A4 Printable Invoice Card matching CLIMAX COMPUTER & Munshi Poultry Corner Bangla Cash Memo */}
      <PrintDoc
        type="sales"
        className={`pd-sales ${blackPrint ? "pd-black-print" : ""} ${colorPdf ? "pd-color-pdf" : ""}`}
        code={sale.salesCode}
        date={sale.createdAt || sale.salesDate}
        signatures={["ক্রেতার স্বাক্ষর (Customer's Signature)", "ডেলিভারি / ক্যাশিয়ার", "বিক্রেতার স্বাক্ষর (Authorized Signature)"]}
      >
        {/* Customer & Memo Details Bar */}

        <div className="pd-info grid grid-cols-2 gap-4 mb-4 p-3.5 bg-gray-50 border-2 border-gray-400 rounded text-gray-950 font-semibold">
          <div className="space-y-1">
            <div>
              <span className=" font-bold text-gray-950">ক্রেতার নাম (Customer): </span>
              <span className=" font-bold text-gray-950 ">
                {sale.customerName || sale.customerId?.name || "Walk-in customer"}
              </span>
            </div>

            {sale.customerId?.mobile && (
              <div>
                <span className="font-bold text-gray-950">মোবাইল (Mobile): </span>
                <span className="font-bold text-gray-950">{sale.customerId.mobile}</span>
              </div>
            )}

            {sale.customerId?.address && (
              <div>
                <span className="font-bold text-gray-950">ঠিকানা (Address): </span>
                <span className="font-semibold text-gray-950">{sale.customerId.address}</span>
              </div>
            )}

            {sale.warehouseName && (
              <div className="text-gray-950  font-bold">
                Warehouse: {sale.warehouseName}
              </div>
            )}
          </div>

          <div className="space-y-1 text-right">
            <div>
              <span className="pd-label font-bold text-gray-950">মেমো নং (Memo No): </span>
              <span className="pd-code-val font-semibold text-gray-950">{sale.salesCode}</span>
            </div>

            <div>
              <span className="pd-label font-bold text-gray-950">তারিখ (Date): </span>
              <span className="pd-sb font-semibold text-gray-950">
                {sale.salesDate
                  ? formatBDDate(sale.salesDate)
                  : formatBDDate(new Date())}
              </span>
            </div>

            <div>
              <span className="pd-label font-bold text-gray-950">সময় (Time): </span>
              <span className="pd-sb font-semibold text-gray-950">
                {new Date(sale.createdAt || sale.salesDate || Date.now()).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: true })}
              </span>
            </div>

            {sale.dueDate && (
              <div>
                <span className="font-bold text-gray-950">পরিশোধের তারিখ (Due Date): </span>
                <span className="font-semibold text-gray-950">{formatBDDate(sale.dueDate)}</span>
              </div>
            )}

            {(() => {
              const isReal = (v) => {
                const t = String(v ?? "").trim();
                return t !== "" && t !== "-" && t !== "—";
              };

              const parts = [];
              if (Number(sale.transportFare || 0) > 0) parts.push(Number(sale.transportFare));
              if (isReal(sale.challanNote)) parts.push(String(sale.challanNote).trim());
              if (parts.length === 0 && isReal(sale.referenceNo)) parts.push(String(sale.referenceNo).trim());
              if (parts.length === 0) return null;

              return (
                <div>
                  <span className="font-bold text-gray-950">গাড়ি ভাড়া / ডেলিভারি নোট / রেফারেন্স: </span>
                  <span className="font-semibold text-gray-950">{parts.join(" / ")}</span>
                </div>
              );
            })()}
          </div>
        </div>


        {/* Itemized Line Items Table */}
        <div className="overflow-x-auto border border-gray-300 rounded mb-4">
          <table className="pd-items w-full text-left border-collapse min-w-155 print:min-w-0">
            <thead>
              <tr className="bg-gray-800 text-white">
                <th className="py-2 px-2.5 w-10 text-center font-semibold">#</th>
                <th className="py-2 px-3 font-semibold">পণ্যের বিবরণ (Description of Items)</th>
                <th className="py-2 px-3 text-right font-semibold">দর (Rate)</th>
                <th className="py-2 px-3 text-center font-semibold">পরিমাণ (Qty)</th>
                <th className="py-2 px-3 text-right font-semibold">ছাড় (Discount)</th>
                <th className="py-2 px-3 text-right font-semibold">মোট টাকা (Total)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {items.map((row, idx) => {
                const qty = Number(row.quantity) || 0;
                const price = Number(row.unitPrice) || 0;
                return (
                  <tr key={idx} className="hover:bg-gray-50/50 font-extrabold">
                    <td className="py-2 px-2.5 text-center text-gray-500">{idx + 1}</td>
                    <td className="pd-item-name py-2 px-3 text-gray-900"
                      style={{ fontFamily: '"Noto Sans Bengali", sans-serif' }}>
                      <div className="flex items-center space-x-1 ">
                        {row.isBabyChick && <span className="mr-1">🐥</span>}
                        <span>{row.itemName}</span>
                      </div>
                      {row.lotNumber && (
                        <div className="pd-sub text-gray-500">
                          Lot: {row.lotNumber}
                        </div>
                      )}
                    </td>
                    <td className="pd-sb py-2 px-3 text-right">
                      ৳ {price.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-2 px-3 text-center font-bold">{qty}</td>
                    <td className="py-2 px-3 text-right text-gray-600">
                      {row.discountPerQty > 0 ? (
                        <span>
                          ৳{row.discountPerQty}/u (৳{(row.discount || 0)?.toLocaleString()})
                        </span>
                      ) : row.discount > 0 ? (
                        `৳${(row.discount || 0)?.toLocaleString()}`
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="py-2 px-3 text-right font-bold text-gray-900">
                      ৳ {(row.totalAmount || 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="pd-sb bg-gray-100 text-gray-900 border-t border-gray-300">
              <tr>
                <td colSpan="3" className="py-2 px-3 text-right text-black font-bold">
                  মোট পরিমাণ (Total Qty):
                </td>
                <td className="py-2 px-3 text-center">
                  {items.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0)}
                </td>
                <td className="py-2 px-3 text-right text-black font-bold">বিল উপমোট (Subtotal):</td>
                <td className="py-2 px-3 text-right text-emerald-800">
                  ৳ {(sale.subtotal || 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Ready Bird Buyback Deduction Banner (if entered) */}
        {sale.birdBuyback?.enabled && sale.birdBuyback?.totalAmount > 0 && (
          <div className="mb-4 p-2.5 bg-purple-50 border border-purple-300 rounded text-xs flex flex-wrap items-center justify-between text-purple-900">
            <div className="flex items-center space-x-2">
              <span className="font-bold text-sm">🐔 মুরগী বিক্রয় জমা (Ready Bird Buyback):</span>
              <span>
                {sale.birdBuyback.pieces > 0 && `${sale.birdBuyback.pieces} পিস | `}
                মোট ওজন: <strong>{sale.birdBuyback.weightKg}</strong> কেজি × দর: ৳
                <strong>{sale.birdBuyback.rate}</strong>
              </span>
            </div>
            <div className="font-bold text-sm text-purple-800">
              জমা কর্তন: - ৳{" "}
              {sale.birdBuyback.totalAmount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
          </div>
        )}

        {/* Bottom 2-Column Summary matching CLIMAX COMPUTER & Bangla Memo */}
        {(() => {
          const prevDue = Number(sale.previousDue ?? 0);
          const salesAmount = Number(sale.grandTotal ?? 0);
          // Advance used WHEN the memo was saved (print snapshot, like previousDue). advanceAdjusted is
          // the live allocation and moves with later entries; it is only the fallback for older memos.
          const advanceAdjusted = Number(sale.advanceUsedAtSale ?? sale.advanceAdjusted ?? 0);
          const murgiBikroy = Number(
            sale.birdBuyback?.enabled && sale.birdBuyback?.totalAmount
              ? sale.birdBuyback.totalAmount
              : 0
          );
          // Actual cash collection = real money rows on the memo (allocation rows from advance /
          // return / big chick are not cash)
          const actualPaidCash = Math.round(
            (sale.payments || [])
              .filter((p) => !isAdjustmentPayment(p))
              .reduce((t, p) => t + (Number(p.amount) || 0), 0) * 100
          ) / 100;
          const collection = actualPaidCash;
          const netOutstanding =
            sale.totalDueAfterSale !== undefined && sale.totalDueAfterSale !== null
              ? Number(sale.totalDueAfterSale)
              : Math.round((prevDue + salesAmount - advanceAdjusted - murgiBikroy - collection) * 100) / 100;

          // Customer Advance deposit tracking
          const currentCustAdvance = partyBalanceParts(sale.customerId, "customer").advance;
          const prevAdvance = Number(
            sale.previousAdvance !== undefined && sale.previousAdvance !== null && sale.previousAdvance > 0
              ? sale.previousAdvance
              : advanceAdjusted > 0
                ? advanceAdjusted + currentCustAdvance
                : currentCustAdvance
          );
          const remainingAdvance = Number(
            sale.remainingAdvance !== undefined && sale.remainingAdvance !== null
              ? sale.remainingAdvance
              : Math.max(0, prevAdvance - advanceAdjusted)
          );

          return (
            <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 gap-6 text-sm mb-6">
              {/* Left Column: Words, Notes & Terms (payment summary lives in the right column) */}
              <div className="space-y-3">
                {/* Amount in Words */}
                <div className="pd-words bg-gray-50 p-3.5 rounded border-2 border-gray-400">
                  <span className="font-black text-gray-900">IN WORD (কথায়): </span>
                  <span className="font-black text-gray-900 uppercase">
                    {numberToWords(sale.grandTotal)}
                  </span>
                </div>

                {sale.note && (
                  <div className="pd-note text-gray-600 italic bg-gray-50/60 p-2.5 rounded border border-dashed border-gray-300">
                    <span className="font-semibold text-gray-700">বিশেষ দ্রষ্টব্য (Note): </span>
                    {sale.note}
                  </div>
                )}
              </div>

              {/* Right Column: Invoice Calculation Totals & Balance Breakdown */}
              <div className="space-y-3">
                {/* Current Memo Bill Breakdown */}
                <div className="pd-totals space-y-2 bg-gray-50/80 p-4 rounded-lg border-2 border-gray-400 font-semibold">
                  <div className="flex justify-between items-center text-gray-700">
                    <span className="pd-sb">বিল উপমোট (Subtotal)</span>
                    <span className="pd-sb text-gray-900">
                      ৳ {(sale.subtotal || 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  {sale.discountOnAllAmount > 0 && (
                    <div className="flex justify-between items-center text-gray-700">
                      <span className="font-medium">বিশেষ ছাড় (Discount)</span>
                      <span className="font-semibold text-gray-800">
                        - ৳ {(sale.discountOnAllAmount || 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  )}

                  <div className="flex justify-between items-center text-gray-700">
                    <span className="pd-sb">অন্যান্য খরচ (Other Charges)</span>
                    <span className="pd-sb text-gray-800">
                      + ৳ {(sale.otherCharges || 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  {Number(sale.transportFare || 0) > 0 && (
                    <div className="flex justify-between items-center text-gray-700">
                      <span className="font-medium">গাড়ি ভাড়া / পরিবহন খরচ (Transport Fare)</span>
                      <span className="font-semibold text-gray-800">
                        + ৳ {Number(sale.transportFare).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  )}

                  <div className="pd-grand flex justify-between items-center pt-2 border-t-2 border-gray-500 text-gray-900">
                    <span>সর্বমোট বিল (Grand Total)</span>
                    <span className="pd-grand-val text-[#0284c7]">
                      ৳ {(sale.grandTotal || 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  {advanceAdjusted > 0 && (
                    <div className="pd-sb flex justify-between items-center text-indigo-700 pt-1">
                      <span>অগ্রিম সমন্বয় (Advance Adjusted)</span>
                      <span>
                        - ৳ {advanceAdjusted.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  )}

                  {murgiBikroy > 0 && (
                    <div className="flex justify-between items-center text-purple-700 font-semibold pt-1">
                      <span>মুরগী জমা বাদ (Bird Buyback Credit)</span>
                      <span>
                        - ৳ {murgiBikroy.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  )}

                  <div className="pd-sb flex justify-between items-center text-emerald-700 pt-1">
                    <span>নগদ জমা (Paid Cash)</span>
                    <span>
                      ৳ {actualPaidCash.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  <div className="pd-sb flex justify-between items-center text-amber-700 pt-1 border-t border-dashed">
                    <span>এই মেমোতে বাকি (Current Memo Due)</span>
                    <span>
                      ৳ {Math.max(0, (sale.grandTotal || 0) - advanceAdjusted - murgiBikroy - actualPaidCash).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>

                {/* Right-Side Balance Breakdown (when showBalanceOnPdf is true) */}
                {sale.showBalanceOnPdf !== false && (
                  <div className="border-2 border-gray-900 rounded-lg p-3.5 bg-white shadow-xs space-y-2 text-sm font-semibold">
                    <div className="pd-box-title text-gray-900 border-b-2 border-gray-500 pb-1 text-center uppercase tracking-wider">
                      মোট জমা ও মোট বাকি বিবরণী (Balance Breakdown)
                    </div>
                    <table className="w-full text-sm font-semibold">
                      <tbody>
                        {remainingAdvance > 0 && netOutstanding <= 0 ? (
                          /* Case A: When Customer has remaining advance balance (No due, surplus deposit) */
                          <>
                            <tr className="border-b border-gray-200 text-teal-800 font-medium">
                              <td className="py-1">গ্রাহকের পূর্বের জমা (Previous Advance):</td>
                              <td className="py-1 text-right font-bold">
                                ৳ {prevAdvance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                              </td>
                            </tr>
                            <tr className="border-b border-gray-200 text-indigo-800 font-medium">
                              <td className="py-1">আজকের বিলে কর্তন (Deducted for Bill):</td>
                              <td className="py-1 text-right font-bold">
                                - ৳ {advanceAdjusted.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                              </td>
                            </tr>
                            {collection > 0 && (
                              <tr className="border-b border-gray-200 text-emerald-700 font-medium">
                                <td className="py-1">আজকের অতিরিক্ত জমা (Cash Added):</td>
                                <td className="py-1 text-right font-bold">
                                  + ৳ {collection.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                </td>
                              </tr>
                            )}
                            <tr className="pd-final bg-emerald-50 text-emerald-800">
                              <td className="py-2 px-2">দোকানে অবশিষ্ট জমা (Remaining Advance):</td>
                              <td className="py-2 px-2 text-right">
                                ৳ {remainingAdvance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                              </td>
                            </tr>
                          </>
                        ) : (
                          /* Case B: Standard Hal-khata / Due breakdown */
                          <>
                            <tr className="border-b border-gray-200">
                              <td className="py-1 text-gray-700">Previous Due (সাবেক বাকি):</td>
                              <td className="py-1 text-right font-bold text-gray-900">
                                ৳ {prevDue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                              </td>
                            </tr>
                            <tr className="border-b border-gray-200">
                              <td className="py-1 text-gray-700">Sales Amount (আজকের বিল):</td>
                              <td className="py-1 text-right font-bold text-gray-900">
                                + ৳ {salesAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                              </td>
                            </tr>
                            {advanceAdjusted > 0 && (
                              <tr className="border-b border-gray-200 text-indigo-700 font-medium">
                                <td className="py-1">পূর্বের জমা থেকে সমন্বয় (Advance Adjusted):</td>
                                <td className="py-1 text-right font-bold">
                                  - ৳ {advanceAdjusted.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                </td>
                              </tr>
                            )}
                            {murgiBikroy > 0 && (
                              <tr className="border-b border-gray-200 text-purple-700 font-medium">
                                <td className="py-1">Less: Murgi Bikroy (মুরগী বিক্রয় জমা):</td>
                                <td className="py-1 text-right font-bold">
                                  - ৳ {murgiBikroy.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                </td>
                              </tr>
                            )}
                            {collection > 0 && (
                              <tr className="border-b border-gray-200 text-emerald-700 font-medium">
                                <td className="py-1">Collection (নগদ জমা):</td>
                                <td className="py-1 text-right font-bold">
                                  - ৳ {collection.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                                </td>
                              </tr>
                            )}

                            {/* Final Net Status Row */}
                            <tr className={`pd-final ${netOutstanding > 0 ? "bg-rose-50 text-rose-800" : remainingAdvance > 0 ? "bg-emerald-50 text-emerald-800" : "bg-sky-50 text-sky-800"}`}>
                              <td className="py-2 px-2">
                                {netOutstanding > 0
                                  ? "Net Outstanding (বর্তমান মোট বাকি):"
                                  : remainingAdvance > 0
                                    ? "Remaining Advance (দোকানে অবশিষ্ট জমা):"
                                    : "Net Status (হালখাতা পরিশোধিত):"}
                              </td>
                              <td className="py-2 px-2 text-right">
                                ৳ {(netOutstanding > 0 ? netOutstanding : remainingAdvance > 0 ? remainingAdvance : 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                              </td>
                            </tr>
                          </>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* Action Buttons matching sales-5.png (Hidden when printing) */}
        <div className="print:hidden flex flex-wrap items-center gap-2 pt-6 border-t border-gray-200 mt-6">
          <button
            type="button"
            onClick={() => navigate(`/sales/edit/${sale._id}`)}
            className="px-5 py-2 bg-[#00a65a] hover:bg-[#008d4c] text-white font-medium rounded transition flex items-center space-x-1.5 text-xs shadow-sm"
          >
            <Edit className="w-3.5 h-3.5" />
            <span>Edit</span>
          </button>

          <button
            type="button"
            onClick={() => setBlackPrint(true)}
            className="px-5 py-2 bg-[#f39c12] hover:bg-[#e08e0b] text-white font-medium rounded transition flex items-center space-x-1.5 text-xs shadow-sm"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Memo</span>
          </button>

          <button
            type="button"
            onClick={() => setColorPdf(true)}
            className="px-5 py-2 bg-[#337ab7] hover:bg-[#286090] text-white font-medium rounded transition flex items-center space-x-1.5 text-xs shadow-sm"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>

          <button
            type="button"
            onClick={() => navigate(`/sales/returns/create?saleId=${sale._id}`)}
            className="px-5 py-2 bg-[#dd4b39] hover:bg-[#c23321] text-white font-medium rounded transition flex items-center space-x-1.5 text-xs shadow-sm"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Sales Return</span>
          </button>
        </div>
      </PrintDoc>
    </div>
  );
}

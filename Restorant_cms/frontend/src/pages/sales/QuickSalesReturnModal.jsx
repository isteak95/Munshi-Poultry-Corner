import React, { useState, useEffect, useRef } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { fetchSaleById, createSalesReturn } from "../../store/slices/salesSlice.js";
import { fetchPaymentTypes } from "../../store/slices/catalogSlice.js";
import toast from "react-hot-toast";
import useBusinessScope from "../../hooks/useBusinessScope.js";
import {
  X,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Minus,
  Plus,
  DollarSign,
  Wallet,
  Receipt,
  Package,
  Layers,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";
import { todayBD } from "../../utils/bdTime.js";

export default function QuickSalesReturnModal({ sale, isOpen, onClose, onSuccess }) {
  // Old memos saved under another business are re-saved under the user's own (backend refuses others)
  const bizScope = useBusinessScope();
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const { activeBusiness } = useSelector((state) => state.business);
  const catalogState = useSelector((state) => state.catalog);
  const paymentTypes = Array.isArray(catalogState?.paymentTypes) ? catalogState.paymentTypes : [];

  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Synchronous lock: blocks a second submit fired before React re-renders the disabled button
  const submitLockRef = useRef(false);
  const [items, setItems] = useState([]);
  const [settlementMode, setSettlementMode] = useState("adjust_due"); // "adjust_due" | "cash_refund"
  const [refundAmount, setRefundAmount] = useState(0);
  const [paymentTypeId, setPaymentTypeId] = useState("");
  const [paymentTypeName, setPaymentTypeName] = useState("Cash");
  const [note, setNote] = useState("");

  const quickReasons = [
    "কাস্টমার ফেরত দিয়েছে",
    "পণ্য নষ্ট / মেয়াদোত্তীর্ণ",
    "ভুল আইটেম দেওয়া হয়েছিল",
    "অতিরিক্ত পণ্য ফেরত",
  ];

  // Load sale details & payment types when modal opens
  useEffect(() => {
    if (!isOpen || !sale) return;

    if (paymentTypes.length === 0) {
      dispatch(fetchPaymentTypes());
    }

    setSettlementMode("adjust_due");
    setNote("");

    // Initialize items from sale prop immediately
    const initItems = (rawItems) => {
      return (rawItems || []).map((it) => {
        const soldQty = Number(it.quantity) || 0;
        const unitPrice = Number(it.unitPrice) || 0;
        const discount = Number(it.discount) || 0;
        const taxPercentage = Number(it.taxPercentage) || 0;

        return {
          itemId: it.itemId?._id || it.itemId,
          itemName: it.itemName || it.name || "Item",
          itemCode: it.itemCode || "",
          unitName: it.unitName || "Piece",
          lotNumber: it.lotNumber || "",
          expiryDate: it.expiryDate || null,
          soldQuantity: soldQty,
          returnQuantity: soldQty, // default to returning all sold items
          unitPrice,
          discount,
          taxPercentage,
        };
      });
    };

    if (sale.items && sale.items.length > 0) {
      setItems(initItems(sale.items));
    }

    // Fetch full sale object in background to ensure all nested item fields are completely populated
    setLoading(true);
    dispatch(fetchSaleById(sale._id))
      .unwrap()
      .then((fullDoc) => {
        if (fullDoc && fullDoc.items && fullDoc.items.length > 0) {
          setItems(initItems(fullDoc.items));
        }
      })
      .catch((err) => {
        console.warn("Could not fetch full sale details, falling back to passed sale object:", err);
      })
      .finally(() => {
        setLoading(false);
      });
  }, [isOpen, sale, dispatch]);

  // Set default payment type when paymentTypes load
  useEffect(() => {
    if (paymentTypes.length > 0 && !paymentTypeId) {
      const cashType = paymentTypes.find((pt) => pt.name?.toLowerCase().includes("cash"));
      if (cashType) {
        setPaymentTypeId(cashType._id);
        setPaymentTypeName(cashType.name);
      } else {
        setPaymentTypeId(paymentTypes[0]._id);
        setPaymentTypeName(paymentTypes[0].name);
      }
    }
  }, [paymentTypes, paymentTypeId]);

  // Update return quantity for a specific row
  const handleQuantityChange = (index, newQty) => {
    setItems((prev) => {
      const updated = [...prev];
      const target = updated[index];
      const maxQty = target.soldQuantity || 0;
      const validQty = Math.max(0, Math.min(Number(newQty) || 0, maxQty));
      updated[index] = { ...target, returnQuantity: validQty };
      return updated;
    });
  };

  // Quick action: Return all items
  const handleSelectAll = () => {
    setItems((prev) => prev.map((it) => ({ ...it, returnQuantity: it.soldQuantity })));
  };

  // Quick action: Reset all return quantities to 0
  const handleResetAll = () => {
    setItems((prev) => prev.map((it) => ({ ...it, returnQuantity: 0 })));
  };

  // Calculate totals
  const calculatedItems = items.map((it) => {
    const returnQty = Number(it.returnQuantity) || 0;
    const soldQty = Number(it.soldQuantity) || 1;
    const unitPrice = Number(it.unitPrice) || 0;
    const proportionalDisc = soldQty > 0 ? (Number(it.discount || 0) / soldQty) * returnQty : 0;
    const priceAfterDisc = Math.max(0, unitPrice * returnQty - proportionalDisc);
    const taxAmt = (priceAfterDisc * (Number(it.taxPercentage) || 0)) / 100;
    const lineTotal = Math.round((priceAfterDisc + taxAmt) * 100) / 100;

    return {
      ...it,
      proportionalDisc: Math.round(proportionalDisc * 100) / 100,
      taxAmount: Math.round(taxAmt * 100) / 100,
      totalAmount: lineTotal,
    };
  });

  const activeReturnItems = calculatedItems.filter((it) => (Number(it.returnQuantity) || 0) > 0);
  const totalReturnQty = activeReturnItems.reduce((sum, it) => sum + (Number(it.returnQuantity) || 0), 0);
  const totalReturnAmount = Math.round(activeReturnItems.reduce((sum, it) => sum + it.totalAmount, 0) * 100) / 100;

  // Auto-sync refundAmount with totalReturnAmount when mode changes or total changes
  useEffect(() => {
    if (settlementMode === "cash_refund") {
      setRefundAmount(totalReturnAmount);
    } else {
      setRefundAmount(0);
    }
  }, [settlementMode, totalReturnAmount]);

  if (!isOpen || !sale) return null;

  const handleOpenFullForm = () => {
    onClose();
    navigate(`/sales/returns/create?saleId=${sale._id}`);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current) return; // a save is already in progress (double-click guard)

    if (activeReturnItems.length === 0 || totalReturnQty <= 0) {
      toast.error("অনুগ্রহ করে অন্তত একটি পণ্যের ফেরত পরিমাণ (১ বা তার বেশি) নির্ধারণ করুন");
      return;
    }

    const payloadItems = activeReturnItems.map((it) => ({
      itemId: it.itemId,
      itemName: it.itemName,
      itemCode: it.itemCode,
      unitName: it.unitName,
      lotNumber: it.lotNumber,
      expiryDate: it.expiryDate,
      quantity: it.returnQuantity,
      unitPrice: it.unitPrice,
      discount: it.proportionalDisc,
      taxPercentage: it.taxPercentage,
      taxAmount: it.taxAmount,
      totalAmount: it.totalAmount,
    }));

    const finalPaidAmount = settlementMode === "cash_refund" ? Number(refundAmount) || 0 : 0;

    const payload = {
      warehouseId: sale.warehouseId?._id || sale.warehouseId,
      warehouseName: sale.warehouseName || sale.warehouseId?.name,
      customerId: sale.customerId?._id || sale.customerId,
      customerName: sale.customerName || sale.customerId?.name,
      saleId: sale._id,
      originalSalesCode: sale.salesCode || "",
      returnDate: todayBD(),
      returnStatus: "Return",
      status: "Return",
      referenceNo: `RET-${sale.salesCode || ""}`,
      businessType: bizScope.clamp(sale.businessType || (activeBusiness !== "all" ? activeBusiness : "poultry")),
      items: payloadItems,
      otherCharges: 0,
      discountOnAll: 0,
      discountOnAllType: "Fixed",
      roundOff: 0,
      note: note.trim() || `Quick Sales Return for Invoice ${sale.salesCode}`,
      paidAmount: finalPaidAmount,
      paymentTypeId: settlementMode === "cash_refund" ? paymentTypeId || null : null,
      paymentTypeName: settlementMode === "cash_refund" ? paymentTypeName || "Cash" : "Cash",
      paymentNote: settlementMode === "cash_refund" ? `Instant refund for invoice ${sale.salesCode}` : "",
    };

    submitLockRef.current = true;
    try {
      setSubmitting(true);
      await dispatch(createSalesReturn(payload)).unwrap();
      toast.success(`চালান ${sale.salesCode}-এর বিক্রয় ফেরত ও স্টক সফলভাবে যুক্ত হয়েছে!`);
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      const msg = typeof err === "string" ? err : err?.message || "বিক্রয় ফেরত সম্পন্ন করা যায়নি";
      toast.error(msg);
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto animate-in fade-in duration-150">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col border border-gray-200 overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-orange-600 via-amber-600 to-orange-700 text-white flex items-center justify-between shadow-sm">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
              <RotateCcw className="w-4 h-4 text-white" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-bold text-base tracking-wide">দ্রুত বিক্রয় ফেরত (Quick Sales Return)</h3>
                <span className="px-2 py-0.5 text-xs bg-white/25 rounded-full font-mono font-semibold">
                  {sale.salesCode}
                </span>
              </div>
              <p className="text-xs text-orange-100">
                সহজেই পণ্য ফেরত নিয়ে স্টক ও কাস্টমার হিসাব সমন্বয় করুন
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/80 hover:text-white hover:bg-white/10 p-1.5 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 text-xs sm:text-sm text-gray-700">
          {/* Invoice Summary Card */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div>
              <span className="text-[11px] text-gray-500 block">কাস্টমার (Customer)</span>
              <span className="font-semibold text-gray-800 truncate block">
                {sale.customerName || sale.customerId?.name || "N/A"}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-gray-500 block">চালান তারিখ (Date)</span>
              <span className="font-semibold text-gray-800">
                {sale.salesDate ? new Date(sale.salesDate).toLocaleDateString() : "N/A"}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-gray-500 block">চালান মূল্য (Invoice Total)</span>
              <span className="font-bold text-gray-900">
                ৳{(sale.grandTotal || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-gray-500 block">বর্তমান বকেয়া (Due Amount)</span>
              <span
                className={`font-bold ${
                  (sale.dueAmount || 0) > 0 ? "text-amber-700" : "text-emerald-700"
                }`}
              >
                ৳{(sale.dueAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          {/* Items Return Table Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center space-x-1.5 font-semibold text-gray-800">
                <Package className="w-4 h-4 text-orange-600" />
                <span>ফেরতের পণ্য ও পরিমাণ নির্বাচন করুন (Select Return Items)</span>
              </div>
              <div className="flex items-center space-x-2 text-xs">
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="px-2.5 py-1 bg-orange-50 hover:bg-orange-100 text-orange-700 font-medium rounded border border-orange-200 transition-colors cursor-pointer"
                >
                  সবগুলো ফেরত (Return All)
                </button>
                <button
                  type="button"
                  onClick={handleResetAll}
                  className="px-2.5 py-1 bg-gray-50 hover:bg-gray-100 text-gray-600 font-medium rounded border border-gray-200 transition-colors cursor-pointer"
                >
                  রিসেট (0)
                </button>
              </div>
            </div>

            {loading ? (
              <div className="py-8 text-center text-gray-500 space-y-2">
                <div className="w-6 h-6 border-2 border-orange-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
                <p className="text-xs">চালানের পণ্য লোড হচ্ছে...</p>
              </div>
            ) : items.length === 0 ? (
              <div className="py-6 text-center text-gray-500 border border-dashed rounded-lg bg-gray-50">
                এই চালানে কোনো পণ্য পাওয়া যায়নি।
              </div>
            ) : (
              <div className="border border-gray-200 rounded-lg overflow-hidden shadow-xs">
                <TableScroll><table className="w-full text-left text-xs divide-y divide-gray-200">
                  <thead className="bg-gray-100 text-gray-700 font-semibold">
                    <tr>
                      <th className="py-2.5 px-3">পণ্য (Product)</th>
                      <th className="py-2.5 px-2 text-center">বিক্রিত (Sold)</th>
                      <th className="py-2.5 px-2 text-center w-36">ফেরত (Return Qty)</th>
                      <th className="py-2.5 px-3 text-right">দর (Price)</th>
                      <th className="py-2.5 px-3 text-right">মোট মূল্য (Total)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 bg-white">
                    {calculatedItems.map((item, idx) => {
                      const isReturning = (Number(item.returnQuantity) || 0) > 0;
                      return (
                        <tr
                          key={idx}
                          className={`transition-colors ${
                            isReturning ? "bg-orange-50/40" : "hover:bg-gray-50 text-gray-500"
                          }`}
                        >
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-gray-800">{item.itemName}</div>
                            {item.itemCode && (
                              <div className="text-[11px] text-gray-500 font-mono">
                                কোড: {item.itemCode}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-center font-medium">
                            {item.soldQuantity} {item.unitName}
                          </td>
                          <td className="py-2.5 px-2">
                            <div className="flex items-center justify-center space-x-1">
                              <button
                                type="button"
                                onClick={() =>
                                  handleQuantityChange(
                                    idx,
                                    (Number(item.returnQuantity) || 0) - 1
                                  )
                                }
                                disabled={(Number(item.returnQuantity) || 0) <= 0}
                                className="w-7 h-7 rounded border border-gray-300 bg-white hover:bg-gray-100 flex items-center justify-center text-gray-600 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <input
                                type="number"
                                min="0"
                                max={item.soldQuantity}
                                step="any"
                                value={item.returnQuantity}
                                onChange={(e) => handleQuantityChange(idx, e.target.value)}
                                className={`w-14 text-center py-1 border rounded font-semibold text-xs focus:ring-1 focus:ring-orange-500 ${
                                  isReturning
                                    ? "border-orange-500 bg-orange-50 text-orange-950 font-bold"
                                    : "border-gray-300 bg-white"
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  handleQuantityChange(
                                    idx,
                                    (Number(item.returnQuantity) || 0) + 1
                                  )
                                }
                                disabled={(Number(item.returnQuantity) || 0) >= item.soldQuantity}
                                className="w-7 h-7 rounded border border-gray-300 bg-white hover:bg-gray-100 flex items-center justify-center text-gray-600 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right text-gray-700">
                            ৳{item.unitPrice?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2.5 px-3 text-right font-bold text-gray-900">
                            ৳{item.totalAmount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-gray-50 border-t border-gray-200 font-bold text-gray-900">
                    <tr>
                      <td colSpan="2" className="py-2 px-3 text-right text-gray-600">
                        মোট ফেরতযোগ্য পরিমাণ:
                      </td>
                      <td className="py-2 px-2 text-center text-orange-700 font-extrabold">
                        {totalReturnQty} আইটেম
                      </td>
                      <td className="py-2 px-3 text-right text-gray-600">মোট টাকা:</td>
                      <td className="py-2 px-3 text-right text-orange-700 text-sm font-extrabold">
                        ৳{totalReturnAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  </tfoot>
                </table></TableScroll>
              </div>
            )}
          </div>

          {/* Refund / Settlement Mode (টাকা ফেরত অথবা বকেয়া সমন্বয়) */}
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-3.5 space-y-3">
            <label className="font-semibold text-gray-800 flex items-center space-x-1.5">
              <Wallet className="w-4 h-4 text-emerald-600" />
              <span>টাকা ফেরত বা সমন্বয় পদ্ধতি (Settlement Method)</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Option 1: Adjust Due */}
              <label
                className={`relative flex items-start p-3 border rounded-lg cursor-pointer transition-all ${
                  settlementMode === "adjust_due"
                    ? "border-emerald-600 bg-emerald-50/70 shadow-xs ring-1 ring-emerald-500"
                    : "border-gray-200 bg-white hover:bg-gray-50"
                }`}
              >
                <input
                  type="radio"
                  name="settlementMode"
                  value="adjust_due"
                  checked={settlementMode === "adjust_due"}
                  onChange={() => setSettlementMode("adjust_due")}
                  className="mt-0.5 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
                <div className="ml-2.5 text-xs">
                  <div className="font-bold text-gray-900 flex items-center space-x-1">
                    <span>কাস্টমার খাতার বকেয়া সমন্বয়</span>
                    <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-semibold">
                      প্রস্তাবিত
                    </span>
                  </div>
                  <p className="text-gray-500 text-[11px] mt-0.5 leading-relaxed">
                    কাস্টমারের বকেয়া থাকলে তা স্বয়ংক্রিয়ভাবে কমে যাবে, অথবা ক্রেডিটে জমা থাকবে। ক্যাশ বক্স থেকে টাকা বের হবে না।
                  </p>
                </div>
              </label>

              {/* Option 2: Instant Cash Refund */}
              <label
                className={`relative flex items-start p-3 border rounded-lg cursor-pointer transition-all ${
                  settlementMode === "cash_refund"
                    ? "border-orange-600 bg-orange-50/70 shadow-xs ring-1 ring-orange-500"
                    : "border-gray-200 bg-white hover:bg-gray-50"
                }`}
              >
                <input
                  type="radio"
                  name="settlementMode"
                  value="cash_refund"
                  checked={settlementMode === "cash_refund"}
                  onChange={() => setSettlementMode("cash_refund")}
                  className="mt-0.5 text-orange-600 focus:ring-orange-500 cursor-pointer"
                />
                <div className="ml-2.5 text-xs">
                  <div className="font-bold text-gray-900">নগদ / ব্যাংক রিফান্ড (Instant Refund)</div>
                  <p className="text-gray-500 text-[11px] mt-0.5 leading-relaxed">
                    কাস্টমারকে তাৎক্ষণিক ক্যাশ বা ব্যাংক থেকে রিফান্ডের টাকা প্রদান করবেন।
                  </p>
                </div>
              </label>
            </div>

            {/* If Instant Cash Refund is selected, show payment details */}
            {settlementMode === "cash_refund" && (
              <div className="pt-2 border-t border-gray-200 grid grid-cols-1 sm:grid-cols-2 gap-3 animate-in fade-in duration-200">
                <div>
                  <label className="block text-[11px] font-medium text-gray-700 mb-1">
                    রিফান্ডের পরিমাণ (Refund Amount ৳) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 text-gray-500 font-bold">৳</span>
                    <input
                      type="number"
                      min="0"
                      max={totalReturnAmount}
                      step="any"
                      value={refundAmount}
                      onChange={(e) => setRefundAmount(e.target.value)}
                      className="w-full pl-7 pr-3 py-1.5 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-orange-500 font-bold text-gray-900"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-gray-700 mb-1">
                    পেমেন্ট মেথড (Payment Method) *
                  </label>
                  <select
                    value={paymentTypeId}
                    onChange={(e) => {
                      const sel = paymentTypes.find((pt) => pt._id === e.target.value);
                      setPaymentTypeId(e.target.value);
                      setPaymentTypeName(sel ? sel.name : "Cash");
                    }}
                    className="w-full px-2.5 py-1.5 border border-gray-300 rounded text-xs bg-white focus:ring-1 focus:ring-orange-500"
                  >
                    {paymentTypes.map((pt) => (
                      <option key={pt._id} value={pt._id}>
                        {pt.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* Reason / Note & Quick Tag pills */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-gray-700">
                ফেরতের কারণ / নোট (Reason / Note)
              </label>
              <div className="flex flex-wrap gap-1">
                {quickReasons.map((r, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setNote(r)}
                    className="text-[10px] px-2 py-0.5 rounded bg-gray-100 hover:bg-orange-100 text-gray-600 hover:text-orange-800 border border-gray-200 transition-colors cursor-pointer"
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ফেরতের কারণ লিখুন (ঐচ্ছিক)..."
              className="w-full px-3 py-1.5 border border-gray-300 rounded text-xs focus:ring-1 focus:ring-orange-500"
            />
          </div>

          {/* Advanced Return Full Form Link */}
          <div className="pt-1 flex items-center justify-between text-xs text-gray-500 border-t border-gray-100">
            <span className="flex items-center space-x-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>ফেরত কনফার্ম করলে স্বয়ংক্রিয়ভাবে গুদামের স্টক বৃদ্ধি পাবে।</span>
            </span>
            <button
              type="button"
              onClick={handleOpenFullForm}
              className="text-orange-600 hover:text-orange-800 hover:underline flex items-center space-x-1 font-medium cursor-pointer"
            >
              <span>পূর্ণাঙ্গ ফর্মে যান (Advanced Form)</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 bg-gray-50 border-t border-gray-200 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-100 transition-colors cursor-pointer"
          >
            বাতিল (Cancel)
          </button>

          <button
            type="button"
            disabled={submitting || totalReturnQty <= 0}
            onClick={handleSubmit}
            className="px-5 py-2 text-xs font-bold text-white bg-gradient-to-r from-orange-600 to-amber-600 rounded-lg hover:from-orange-700 hover:to-amber-700 shadow-sm flex items-center space-x-2 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            {submitting ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                <span>প্রসেস হচ্ছে...</span>
              </>
            ) : (
              <>
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  ফেরত সম্পন্ন করুন (৳
                  {totalReturnAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })})
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}


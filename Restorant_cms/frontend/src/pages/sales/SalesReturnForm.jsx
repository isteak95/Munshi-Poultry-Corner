import React, { useState, useEffect, useRef } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import { playAddItemSound } from "../../utils/addItemSound.js";
import { returnCashRefund } from "../../utils/returnDisplay.js";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import api from "../../services/api.js";
import {
  createSalesReturn,
  updateSalesReturn,
  fetchSalesReturnById,
  clearSelectedSalesReturn,
  fetchSaleById,
} from "../../store/slices/salesSlice.js";
import { fetchWarehouses, fetchPaymentTypes, fetchCategories } from "../../store/slices/catalogSlice.js";
import { fetchCustomers } from "../../store/slices/partySlice.js";
import { fetchItems } from "../../store/slices/inventorySlice.js";
import toast from "react-hot-toast";
import {
  Barcode,
  Plus,
  Minus,
  Trash2,
  Save,
  X,
  RotateCcw,
  FileText,
  Search,
  Receipt,
  Layers,
  ChevronDown,
} from "lucide-react";
import { todayBD, bdDate } from "../../utils/bdTime.js";

export default function SalesReturnForm() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const saleId = searchParams.get("saleId");
  const isEdit = Boolean(id);

  const { activeBusiness } = useSelector((state) => state.business);
  const catalogState = useSelector((state) => state.catalog);
  const partyState = useSelector((state) => state.party);
  const inventoryState = useSelector((state) => state.inventory);
  const { selectedSalesReturn, returnsLoading } = useSelector((state) => state.sales);

  const warehouses = Array.isArray(catalogState?.warehouses) ? catalogState.warehouses : [];
  // Manager: warehouse is pinned from the first render so submit never sends ""
  const { isLocked, lockedId, soleWarehouseId } = useWarehouseScope();
  const paymentTypes = Array.isArray(catalogState?.paymentTypes) ? catalogState.paymentTypes : [];
  const allCustomers = Array.isArray(partyState?.customers)
    ? partyState.customers
    : Array.isArray(partyState?.customers?.customers)
    ? partyState.customers.customers
    : [];
  const allItems = Array.isArray(inventoryState?.items)
    ? inventoryState.items
    : Array.isArray(inventoryState?.items?.items)
    ? inventoryState.items.items
    : [];

  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const searchRef = useRef(null);

  // Form State
  const [warehouseId, setWarehouseId] = useState(lockedId || "");
  const [customerId, setCustomerId] = useState("");
  const [originalSalesCode, setOriginalSalesCode] = useState("");
  const [returnDate, setReturnDate] = useState(todayBD());
  const [returnStatus, setReturnStatus] = useState("Return");
  const [referenceNo, setReferenceNo] = useState("");
  const [selectedItems, setSelectedItems] = useState([]);

  // D3: customers and products of the selected warehouse only (the current customer of an old
  // voucher stays visible)
  const customers = React.useMemo(
    () =>
      warehouseId
        ? allCustomers.filter(
            (c) => String(c.warehouseId?._id || c.warehouseId || "") === String(warehouseId) || String(c._id) === String(customerId)
          )
        : [],
    [allCustomers, warehouseId, customerId]
  );
  const items = React.useMemo(
    () => (warehouseId ? allItems.filter((it) => (String(it.warehouseId?._id || it.warehouseId || "") === String(warehouseId) ||
          (it.warehouseStocks || []).some((ws) => String(ws.warehouseId?._id || ws.warehouseId || "") === String(warehouseId)))) : []),
    [allItems, warehouseId]
  );

  // Charges & Discounts
  const [otherCharges, setOtherCharges] = useState(0);
  const [discountOnAll, setDiscountOnAll] = useState(0);
  const [discountOnAllType, setDiscountOnAllType] = useState("Fixed");
  const [roundOff, setRoundOff] = useState(0);
  const [note, setNote] = useState("");

  // Refund Payment
  const [paidAmount, setPaidAmount] = useState(0);
  const [paymentTypeId, setPaymentTypeId] = useState("");
  const [paymentTypeName, setPaymentTypeName] = useState("Cash");
  const [paymentNote, setPaymentNote] = useState("");

  const [previousPayments, setPreviousPayments] = useState([]);

  // Customer Sales & Invoice-based Return
  const [customerSales, setCustomerSales] = useState([]);
  const [loadingCustomerSales, setLoadingCustomerSales] = useState(false);
  const [selectedSaleId, setSelectedSaleId] = useState("");

  // Quick Item Clicker State
  const categories = Array.isArray(catalogState?.categories) ? catalogState.categories : [];
  const [activeCategoryTab, setActiveCategoryTab] = useState("all");
  const [showItemClicker, setShowItemClicker] = useState(false);

  useEffect(() => {
    dispatch(fetchWarehouses());
    dispatch(fetchPaymentTypes());
    dispatch(fetchCategories({ businessType: activeBusiness }));
    dispatch(fetchItems({ businessType: activeBusiness, limit: 1000 }));
  }, [dispatch, activeBusiness]);

  useEffect(() => {
    if (warehouseId) dispatch(fetchCustomers({ businessType: activeBusiness, warehouseId }));
  }, [dispatch, activeBusiness, warehouseId]);

  // Fetch sales of selected customer to allow 1-click memo returns
  useEffect(() => {
    if (!customerId) {
      setCustomerSales([]);
      setSelectedSaleId("");
      return;
    }
    setLoadingCustomerSales(true);
    api
      .get("/sales", { params: { customerId, limit: 50, businessType: activeBusiness, warehouseId: warehouseId || undefined } })
      .then((res) => {
        const list = res.data?.data?.sales || [];
        setCustomerSales(list);
      })
      .catch(() => setCustomerSales([]))
      .finally(() => setLoadingCustomerSales(false));
  }, [customerId, activeBusiness, warehouseId]);

  const handleSelectSale = (sId) => {
    setSelectedSaleId(sId);
    if (!sId || sId === "MANUAL") {
      setOriginalSalesCode("");
      return;
    }
    const saleDoc = customerSales.find((s) => s._id === sId);
    if (saleDoc) {
      setOriginalSalesCode(saleDoc.salesCode || "");
      if (saleDoc.warehouseId?._id || saleDoc.warehouseId) {
        setWarehouseId(saleDoc.warehouseId?._id || saleDoc.warehouseId);
      }
      if (saleDoc.items && saleDoc.items.length > 0) {
        const mapped = saleDoc.items.map((it) => ({
          itemId: it.itemId?._id || it.itemId,
          itemName: it.itemName,
          itemCode: it.itemCode || "",
          unitName: it.unitName || "Piece",
          lotNumber: it.lotNumber || "",
          expiryDate: it.expiryDate || null,
          soldQty: it.quantity || 1,
          quantity: it.quantity || 1,
          unitPrice: it.unitPrice || 0,
          discount: it.discount || 0,
          taxPercentage: it.taxPercentage || 0,
          taxAmount: it.taxAmount || 0,
          totalAmount: it.totalAmount || 0,
        }));
        setSelectedItems(mapped);
        toast.success(`চালান ${saleDoc.salesCode}-এর ${mapped.length}টি পণ্য লোড করা হয়েছে!`);
      }
    }
  };

  useEffect(() => {
    if (isLocked) {
      if (warehouseId !== lockedId) setWarehouseId(lockedId);
      return;
    }
    // only the ONE warehouse is pre-selected - with several the user must choose
    if (!warehouseId && !isEdit && !saleId && soleWarehouseId) setWarehouseId(soleWarehouseId);
  }, [warehouseId, isLocked, lockedId, isEdit, saleId, soleWarehouseId]);

  // Changing the warehouse starts the voucher again: its customer, memo and products belong to the old one
  const changeWarehouse = (next) => {
    if (String(next || "") === String(warehouseId || "")) return;
    setWarehouseId(next);
    setCustomerId("");
    setSelectedSaleId("");
    setOriginalSalesCode("");
    setSelectedItems([]);
  };

  // Handle Edit Mode
  useEffect(() => {
    if (isEdit && id) {
      dispatch(fetchSalesReturnById(id));
    } else {
      dispatch(clearSelectedSalesReturn());
    }
  }, [dispatch, isEdit, id]);

  const fetchedSaleIdRef = useRef(null);

  // Handle pre-fill from an existing Sale
  useEffect(() => {
    if (saleId && !isEdit && fetchedSaleIdRef.current !== saleId) {
      fetchedSaleIdRef.current = saleId;
      dispatch(fetchSaleById(saleId))
        .unwrap()
        .then((saleDoc) => {
          if (saleDoc) {
            setWarehouseId(saleDoc.warehouseId?._id || saleDoc.warehouseId || "");
            setCustomerId(saleDoc.customerId?._id || saleDoc.customerId || "");
            setOriginalSalesCode(saleDoc.salesCode || "");
            setReferenceNo(saleDoc.referenceNo || "");
            setReturnStatus("Return");
            if (saleDoc.items && saleDoc.items.length > 0) {
              const mapped = saleDoc.items.map((it) => ({
                itemId: it.itemId?._id || it.itemId,
                itemName: it.itemName,
                itemCode: it.itemCode || "",
                unitName: it.unitName || "Piece",
                lotNumber: it.lotNumber || "",
                expiryDate: it.expiryDate || null,
                quantity: it.quantity || 1,
                unitPrice: it.unitPrice || 0,
                discount: it.discount || 0,
                taxPercentage: it.taxPercentage || 0,
                taxAmount: it.taxAmount || 0,
                totalAmount: it.totalAmount || 0,
              }));
              setSelectedItems(mapped);
            }
            toast.success(`Sales invoice ${saleDoc.salesCode} items loaded for return!`, {
              id: "sale-return-loaded",
            });
          }
        })
        .catch(() => {
          toast.error("Failed to load original sale details", {
            id: "sale-return-load-error",
          });
        });
    }
  }, [saleId, isEdit, dispatch]);

  useEffect(() => {
    if (isEdit && selectedSalesReturn) {
      setWarehouseId(
        selectedSalesReturn.warehouseId?._id || selectedSalesReturn.warehouseId || ""
      );
      setCustomerId(
        selectedSalesReturn.customerId?._id || selectedSalesReturn.customerId || ""
      );
      setOriginalSalesCode(selectedSalesReturn.originalSalesCode || "");
      setReturnDate(
        selectedSalesReturn.returnDate
          ? bdDate(selectedSalesReturn.returnDate)
          : todayBD()
      );
      setReturnStatus(selectedSalesReturn.returnStatus || "Return");
      setReferenceNo(selectedSalesReturn.referenceNo || "");
      setOtherCharges(selectedSalesReturn.otherCharges || 0);
      setDiscountOnAll(selectedSalesReturn.discountOnAll || 0);
      setDiscountOnAllType(selectedSalesReturn.discountOnAllType || "Fixed");
      setRoundOff(selectedSalesReturn.roundOff || 0);
      setNote(selectedSalesReturn.note || "");
      setSelectedItems(
        (selectedSalesReturn.items || []).map((it) => ({
          ...it,
          itemId: it.itemId?._id || it.itemId,
        }))
      );
      setPreviousPayments(selectedSalesReturn.payments || []);
    }
  }, [isEdit, selectedSalesReturn]);

  // Search Items
  useEffect(() => {
    if (!searchTerm.trim()) {
      setSearchResults([]);
      setShowDropdown(false);
      return;
    }
    const term = searchTerm.toLowerCase().trim();
    const filtered = items.filter(
      (item) =>
        (item.name && item.name.toLowerCase().includes(term)) ||
        (item.itemName && item.itemName.toLowerCase().includes(term)) ||
        (item.itemCode && item.itemCode.toLowerCase().includes(term))
    );
    setSearchResults(filtered.slice(0, 10));
    setShowDropdown(true);
  }, [searchTerm, items]);

  const handleAddItem = (item) => {
    const existingIndex = selectedItems.findIndex((it) => it.itemId === item._id);
    if (existingIndex !== -1) {
      const updated = [...selectedItems];
      // Number(): a typed quantity is text ("2"), so "2" + 1 would give 21
      updated[existingIndex].quantity = Number((Number(updated[existingIndex].quantity) + 1).toFixed(2));
      recalculateRow(updated, existingIndex);
      setSelectedItems(updated);
      playAddItemSound();
    } else {
      const price = Number(item.salesPrice || item.price || 0);
      const newItem = {
        itemId: item._id,
        itemName: item.name || item.itemName,
        itemCode: item.itemCode || "",
        unitName: item.unit?.name || item.unit || "Piece",
        lotNumber: item.lotNumber || "",
        expiryDate: item.expiryDate || null,
        quantity: 1,
        unitPrice: price,
        discount: 0,
        taxPercentage: 0,
        taxAmount: 0,
        totalAmount: price,
      };
      const updated = [...selectedItems, newItem];
      recalculateRow(updated, updated.length - 1);
      setSelectedItems(updated);
      playAddItemSound();
    }
    setSearchTerm("");
    setShowDropdown(false);
  };

  const handleRowChange = (index, field, value) => {
    const updated = [...selectedItems];
    updated[index][field] = value;
    recalculateRow(updated, index);
    setSelectedItems(updated);
  };

  const recalculateRow = (rows, index) => {
    const row = rows[index];
    const qty = Number(row.quantity) || 0;
    const price = Number(row.unitPrice) || 0;
    const disc = Number(row.discount) || 0;
    const priceAfterDisc = Math.max(0, price * qty - disc);
    const taxAmt = (priceAfterDisc * (Number(row.taxPercentage) || 0)) / 100;
    const total = priceAfterDisc + taxAmt;

    row.taxAmount = Math.round(taxAmt * 100) / 100;
    row.totalAmount = Math.round(total * 100) / 100;
  };

  const handleRemoveRow = (index) => {
    setSelectedItems((prev) => prev.filter((_, i) => i !== index));
  };

  const subtotal = selectedItems.reduce((sum, it) => sum + (it.totalAmount || 0), 0);
  const totalQuantity = selectedItems.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);

  const discountOnAllAmount =
    discountOnAllType === "Percentage"
      ? (subtotal * Number(discountOnAll)) / 100
      : Number(discountOnAll);

  const grandTotal = Math.max(
    0,
    Math.round((subtotal + Number(otherCharges) - discountOnAllAmount + Number(roundOff)) * 100) / 100
  );

  // Double-click guard: the ref blocks a second submit synchronously (before React re-renders),
  // the state disables the Save button while the request is running.
  const submitLockRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current) return;

    if (!warehouseId) {
      toast.error("Please select a warehouse");
      return;
    }

    if (!customerId) {
      toast.error("Please select a customer");
      return;
    }

    if (!returnStatus) {
      toast.error("Please select a return status");
      return;
    }

    if (selectedItems.length === 0) {
      toast.error("Please add at least one line item to return");
      return;
    }

    const payload = {
      warehouseId,
      customerId,
      // The memo picked in the dropdown is the link (URL ?saleId= when opened from the Sales List)
      saleId: saleId || (selectedSaleId && selectedSaleId !== "MANUAL" ? selectedSaleId : null),
      originalSalesCode: originalSalesCode.trim(),
      returnDate,
      returnStatus: returnStatus || "Return",
      status: returnStatus || "Return",
      referenceNo,
      businessType: activeBusiness !== "all" ? activeBusiness : "poultry",
      items: selectedItems,
      otherCharges: Number(otherCharges),
      discountOnAll: Number(discountOnAll),
      discountOnAllType,
      roundOff: Number(roundOff),
      note,
      paidAmount: Number(paidAmount) || 0,
      paymentTypeId: paymentTypeId || null,
      paymentTypeName,
      paymentNote,
    };

    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      if (isEdit) {
        await dispatch(updateSalesReturn({ id, data: payload })).unwrap();
        toast.success("Sales return voucher updated successfully!");
        navigate(`/sales/returns/view/${id}`);
      } else {
        const newReturn = await dispatch(createSalesReturn(payload)).unwrap();
        toast.success("Sales return recorded and stock replenished!");
        const cashDone = returnCashRefund(newReturn);
        if ((Number(paidAmount) || 0) > cashDone + 0.005) {
          toast(`নগদ ফেরত ৳${cashDone} পর্যন্ত সীমিত (মূল মেমোতে যা পরিশোধ হয়েছে)। বাকি ৳${Math.round(((Number(paidAmount) || 0) - cashDone) * 100) / 100} বাকি/ক্রেডিটে সমন্বয় হয়েছে।`, { icon: "ℹ️", duration: 7000 });
        }
        navigate(`/sales/returns/view/${newReturn._id}`);
      }
    } catch (err) {
      toast.error(err || "Failed to save sales return");
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Page Header matching sales-return-1.png */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center space-x-2">
            <span>Sales Return</span>
            <span className="text-xs font-normal text-gray-500 bg-gray-100 px-2 py-0.5 rounded">
              {isEdit ? "Edit Return Sales Entry" : "New Sales Return"}
            </span>
          </h1>
          <p className="text-xs text-gray-400 mt-0.5">
            Home &gt; New Sales &gt; Sales Return
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {/* Top Parameters - AdminLTE Style */}
        <div className="bg-white border border-[#d2d6de] border-t-[3px] border-t-[#00c0ef] rounded-md shadow-xs p-4 sm:p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Warehouse (গুদাম) <span className="text-rose-500">*</span>
              </label>
              <WarehouseSelect
                value={warehouseId}
                onChange={changeWarehouse}
                autoSelect={false}
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Customer Name (গ্রাহক) <span className="text-rose-500">*</span>
              </label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                required
                disabled={!warehouseId}
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium disabled:bg-gray-100"
              >
                <option value="">{warehouseId ? "-Select Customer-" : "-আগে গুদাম নির্বাচন করুন (Select warehouse first)-"}</option>
                {customers.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.customerCode ? `${c.customerCode} - ` : ""}
                    {c.name || c.customerName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1 flex items-center justify-between">
                <span>Sales Code (মূল মেমো নম্বর)</span>
                {loadingCustomerSales && <span className="text-[11px] text-blue-600 font-normal">চালান খোঁজা হচ্ছে...</span>}
              </label>
              {customerSales.length > 0 ? (
                <select
                  value={selectedSaleId}
                  onChange={(e) => handleSelectSale(e.target.value)}
                  className="w-full h-10 px-3 text-xs sm:text-sm border-2 border-emerald-500 bg-emerald-50/60 rounded focus:border-[#3c8dbc] outline-none font-bold text-gray-800 cursor-pointer"
                >
                  <option value="">-- চালান বেছে নিন ({customerSales.length}টি চালান পাওয়া গেছে) --</option>
                  {customerSales.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.salesCode} — {s.salesDate ? new Date(s.salesDate).toLocaleDateString() : ""} — ৳{(s.grandTotal || 0).toLocaleString()} ({s.paymentStatus || "Final"})
                    </option>
                  ))}
                  <option value="MANUAL">মেমো ছাড়া সরাসরি রিটার্ন (Manual Return)</option>
                </select>
              ) : (
                <input
                  type="text"
                  value={originalSalesCode}
                  onChange={(e) => setOriginalSalesCode(e.target.value)}
                  placeholder={customerId ? (loadingCustomerSales ? "চালান লোড হচ্ছে..." : "এই গ্রাহকের চালান নেই (e.g. SL0001)") : "প্রথমে গ্রাহক নির্বাচন করুন..."}
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium"
                />
              )}
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Date (তারিখ) <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={returnDate}
                onChange={(e) => setReturnDate(e.target.value)}
                required
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Status (স্ট্যাটাস) <span className="text-rose-500">*</span>
              </label>
              <select
                name="returnStatus"
                id="returnStatus"
                value={returnStatus || "Return"}
                onChange={(e) => setReturnStatus(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium"
              >
                <option value="Return">Return (ফেরত গ্রহণ ও স্টক বৃদ্ধি)</option>
                <option value="Returned">Returned (ফেরত সম্পন্ন)</option>
                <option value="Cancel">Cancel (বাতিল)</option>
              </select>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Reference No
              </label>
              <input
                type="text"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="e.g. RET/2026/01"
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white"
              />
            </div>
          </div>
        </div>

        {/* Item Search Bar */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 relative" ref={searchRef}>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
              <Barcode className="w-5 h-5" />
            </div>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Item name / Barcode / Itemcode to add to return"
              className="w-full pl-10 pr-4 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] outline-none bg-gray-50/50"
            />
          </div>

          {showDropdown && searchResults.length > 0 && (
            <div className="absolute left-4 right-4 z-20 mt-1 bg-white border border-gray-200 rounded-lg shadow-xl max-h-60 overflow-y-auto divide-y divide-gray-100">
              {searchResults.map((item) => (
                <div
                  key={item._id}
                  onClick={() => handleAddItem(item)}
                  className="p-3 hover:bg-blue-50 cursor-pointer flex items-center justify-between text-xs transition"
                >
                  <div>
                    <div className="font-bold text-gray-900">{item.name || item.itemName}</div>
                    <div className="text-[11px] text-gray-500">
                      Code: {item.itemCode || "-"} | Category: {item.categoryName || item.category || "-"} | Stock: <span className="font-bold text-emerald-700">{item.currentStock ?? 0}</span> {item.unit || item.unitName || ""}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-black text-emerald-800 text-sm">৳{(item.salesPrice || item.price || 0)?.toLocaleString()}</span>
                    <div className="text-[10px] text-blue-600 font-semibold">+ যোগ করুন</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quick Item Clicker Toggle & Grid */}
        <div className="bg-white rounded-lg shadow-xs border border-gray-200 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
            <span className="text-xs font-bold text-gray-800 uppercase tracking-wide flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-[#00c0ef]" />
              <span>Quick Item Clicker (ক্লিক করে সরাসরি ফেরত পণ্য যোগ করুন)</span>
            </span>
            <button
              type="button"
              onClick={() => setShowItemClicker(!showItemClicker)}
              className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer flex items-center gap-1"
            >
              <span>{showItemClicker ? "লুকান (Collapse)" : "পণ্য তালিকা দেখুন (Show Products)"}</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showItemClicker ? "rotate-180" : ""}`} />
            </button>
          </div>

          {showItemClicker && (
            <div className="mt-3 space-y-3">
              {/* Category Filter Tabs */}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveCategoryTab("all")}
                  className={`px-2.5 py-1 text-xs rounded font-semibold transition ${
                    activeCategoryTab === "all"
                      ? "bg-[#337ab7] text-white"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  সব পণ্য (All Items)
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat._id}
                    type="button"
                    onClick={() => setActiveCategoryTab(cat._id)}
                    className={`px-2.5 py-1 text-xs rounded font-semibold transition ${
                      activeCategoryTab === cat._id
                        ? "bg-[#337ab7] text-white"
                        : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>

              {/* Items Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2 max-h-64 overflow-y-auto p-1">
                {items
                  .filter((it) => activeCategoryTab === "all" || it.categoryId === activeCategoryTab || it.category === activeCategoryTab)
                  .map((it) => (
                    <div
                      key={it._id}
                      onClick={() => handleAddItem(it)}
                      className="p-2 border border-gray-200 rounded-md bg-gray-50 hover:bg-blue-50 hover:border-blue-300 cursor-pointer transition flex flex-col justify-between text-xs"
                    >
                      <span className="font-bold text-gray-800 truncate" title={it.name || it.itemName}>
                        {it.name || it.itemName}
                      </span>
                      <div className="flex items-center justify-between text-[11px] text-gray-500 mt-1">
                        <span>স্টক: {it.currentStock ?? 0}</span>
                        <span className="font-bold text-emerald-700">৳{(it.salesPrice || 0)?.toLocaleString()}</span>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>

        {/* Return Items Table matching sales-return-1.png */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <TableScroll stickyFirst headBg="#337ab7"><table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#337ab7] text-white">
                  <th className="py-2.5 px-3 font-semibold w-1/3">Item Name</th>
                  <th className="py-2.5 px-3 font-semibold text-center w-36">Quantity</th>
                  <th className="py-2.5 px-3 font-semibold text-right w-28">Unit Price</th>
                  <th className="py-2.5 px-3 font-semibold text-right w-24">Discount (৳)</th>
                  <th className="py-2.5 px-3 font-semibold text-right w-24">Tax Amount</th>
                  <th className="py-2.5 px-3 font-semibold text-right w-28">Total Amount</th>
                  <th className="py-2.5 px-3 font-semibold text-center w-14">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {selectedItems.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="text-center py-8 text-gray-400">
                      No items in return voucher.
                    </td>
                  </tr>
                ) : (
                  selectedItems.map((row, idx) => (
                    <tr key={idx} className="hover:bg-gray-50/50">
                      <td className="py-2.5 px-3 font-medium text-gray-900">
                        <div className="font-semibold">{row.itemName}</div>
                        {row.soldQty && (
                          <div className="text-[11px] text-amber-700 font-normal">
                            চালানে বিক্রয় ছিল: <strong>{row.soldQty}</strong> {row.unitName || ""}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-center space-x-1">
                          <button
                            type="button"
                            onClick={() =>
                              handleRowChange(
                                idx,
                                "quantity",
                                Math.max(0.01, Number((Number(row.quantity) - 1).toFixed(2)))
                              )
                            }
                            className="p-1 bg-gray-100 hover:bg-gray-200 rounded text-gray-600"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <input
                            type="number"
                            step="any"
                            min="0.01"
                            value={row.quantity}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => handleRowChange(idx, "quantity", e.target.value)}
                            className="w-16 text-center text-xs py-1 border border-gray-300 rounded font-semibold outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleRowChange(
                                idx,
                                "quantity",
                                Number((Number(row.quantity) + 1).toFixed(2))
                              )
                            }
                            className="p-1 bg-gray-100 hover:bg-gray-200 rounded text-gray-600"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          step="0.01"
                          value={row.unitPrice}
                          onChange={(e) => handleRowChange(idx, "unitPrice", e.target.value)}
                          className="w-24 text-right text-xs py-1 px-2 border border-gray-300 rounded font-semibold outline-none"
                        />
                      </td>

                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          step="0.01"
                          value={row.discount}
                          onChange={(e) => handleRowChange(idx, "discount", e.target.value)}
                          className="w-20 text-right text-xs py-1 px-2 border border-gray-300 rounded outline-none"
                        />
                      </td>

                      <td className="py-2.5 px-3 text-right font-medium text-gray-700">
                        ৳{row.taxAmount?.toFixed(2)}
                      </td>

                      <td className="py-2.5 px-3 text-right font-bold text-gray-900">
                        ৳{row.totalAmount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(idx)}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table></TableScroll>
          </div>
        </div>

        {/* Calculations Section matching sales-return-1.png */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 bg-white rounded-lg shadow-sm border border-gray-200 p-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs border-b pb-2">
              <span className="font-semibold text-gray-600">Quantity</span>
              <span className="text-base font-bold text-gray-900">{totalQuantity}</span>
            </div>

            <div className="grid grid-cols-2 gap-3 items-center">
              <label className="text-xs font-semibold text-gray-700">Other Charges</label>
              <input
                type="number"
                step="0.01"
                value={otherCharges}
                onChange={(e) => setOtherCharges(e.target.value)}
                placeholder="0.00"
                className="w-full text-xs py-1.5 px-2 border border-gray-300 rounded outline-none text-right font-medium"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 items-center">
              <label className="text-xs font-semibold text-gray-700">Discount on All</label>
              <div className="flex space-x-2">
                <input
                  type="number"
                  step="0.01"
                  value={discountOnAll}
                  onChange={(e) => setDiscountOnAll(e.target.value)}
                  placeholder="0.00"
                  className="w-1/2 text-xs py-1.5 px-2 border border-gray-300 rounded outline-none text-right font-medium"
                />
                <select
                  value={discountOnAllType}
                  onChange={(e) => setDiscountOnAllType(e.target.value)}
                  className="w-1/2 text-xs py-1.5 px-2 border border-gray-300 rounded outline-none bg-white font-medium"
                >
                  <option value="Fixed">Fixed (৳)</option>
                  <option value="Percentage">Per% (%)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Note</label>
              <textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Reason for return..."
                className="w-full text-xs p-2.5 border border-gray-300 rounded outline-none"
              />
            </div>
          </div>

          <div className="bg-gray-50/70 p-5 rounded-lg border border-gray-200 flex flex-col justify-between space-y-4 text-xs">
            <div className="space-y-3">
              <div className="flex justify-between items-center text-gray-600">
                <span className="font-medium">Subtotal</span>
                <span className="font-semibold text-gray-900 text-sm">
                  ৳{subtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>

              <div className="flex justify-between items-center text-gray-600">
                <span className="font-medium">Other Charges</span>
                <span className="font-semibold text-gray-900">
                  ৳{Number(otherCharges).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>

              <div className="flex justify-between items-center text-gray-600">
                <span className="font-medium">Discount on All</span>
                <span className="font-semibold text-gray-900">
                  ৳{discountOnAllAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>

              <div className="flex justify-between items-center text-gray-600">
                <span className="font-medium">Round Off</span>
                <input
                  type="number"
                  step="0.01"
                  value={roundOff}
                  onChange={(e) => setRoundOff(e.target.value)}
                  className="w-20 text-right text-xs py-1 px-1.5 border border-gray-300 rounded font-medium outline-none bg-white"
                />
              </div>

              <div className="flex justify-between items-center pt-3 border-t-2 border-gray-300 text-base font-bold text-gray-900">
                <span>Grand Total</span>
                <span className="text-xl text-[#00a2d3]">
                  ৳{grandTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Refund Payment Section matching sales-return-1.png */}
        {!isEdit && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wider">
                Refund Payment to Customer (Optional) :
              </h3>
            </div>

            <div className="bg-gray-50/70 p-4 rounded-lg border border-gray-200 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                    Refund Amount (Leave 0 for Credit Due)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full text-sm px-3 py-2 border border-gray-300 rounded font-semibold focus:ring-1 focus:ring-[#00a2d3] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                    Payment Type
                  </label>
                  <select
                    value={paymentTypeId}
                    onChange={(e) => {
                      const selectedPt = paymentTypes.find((pt) => pt._id === e.target.value);
                      setPaymentTypeId(e.target.value);
                      setPaymentTypeName(selectedPt ? selectedPt.name : "Cash");
                    }}
                    className="w-full text-sm px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] outline-none bg-white"
                  >
                    <option value="">Cash</option>
                    {paymentTypes.map((pt) => (
                      <option key={pt._id} value={pt._id}>
                        {pt.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                    Refund Note
                  </label>
                  <input
                    type="text"
                    value={paymentNote}
                    onChange={(e) => setPaymentNote(e.target.value)}
                    placeholder="e.g. Instant cash refund handed over"
                    className="w-full text-sm px-3 py-2 border border-gray-300 rounded outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-4 border-t border-[#d2d6de]">
          <button
            type="submit"
            disabled={returnsLoading || isSubmitting}
            className="w-full sm:w-auto min-w-[150px] py-2.5 px-6 bg-[#00a65a] hover:bg-[#008d4c] text-white font-semibold rounded shadow-xs transition flex items-center justify-center space-x-2 text-sm sm:text-base disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="w-4 h-4" />
            <span>{isSubmitting ? "Saving..." : isEdit ? "Update Return" : "Save Return"}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate("/sales/returns")}
            className="w-full sm:w-auto min-w-[130px] py-2.5 px-6 bg-[#f39c12] hover:bg-[#e08e0b] text-white font-semibold rounded shadow-xs transition flex items-center justify-center space-x-2 text-sm sm:text-base"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>
      </form>
    </div>
  );
}

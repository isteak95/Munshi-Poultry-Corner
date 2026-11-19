import React, { useState, useEffect, useRef } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import { playAddItemSound } from "../../utils/addItemSound.js";
import { returnCashRefund } from "../../utils/returnDisplay.js";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import { useNavigate, useParams, useLocation, Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  createPurchaseReturn,
  updatePurchaseReturn,
  fetchPurchaseReturnById,
  fetchPurchaseById,
} from "../../store/slices/purchaseSlice.js";
import { fetchSuppliers } from "../../store/slices/partySlice.js";
import { fetchItems } from "../../store/slices/inventorySlice.js";
import { fetchPaymentTypes, fetchWarehouses } from "../../store/slices/catalogSlice.js";
import QuickSupplierModal from "./QuickSupplierModal.jsx";
import toast from "react-hot-toast";
import useBusinessScope from "../../hooks/useBusinessScope.js";
import {
  Home,
  Save,
  X,
  Search,
  Plus,
  Minus,
  Trash2,
  RotateCcw,
  Package,
} from "lucide-react";
import { todayBD, bdDate } from "../../utils/bdTime.js";
import api from "../../services/api.js";

export default function PurchaseReturnForm() {
  // Old memos saved under another business are re-saved under the user's own (backend refuses others)
  const bizScope = useBusinessScope();
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();

  const { activeBusiness } = useSelector((state) => state.business);
  const partyState = useSelector((state) => state.party);
  const inventoryState = useSelector((state) => state.inventory);
  const catalogState = useSelector((state) => state.catalog);

  const allSuppliers = Array.isArray(partyState?.suppliers)
    ? partyState.suppliers
    : Array.isArray(partyState?.suppliers?.suppliers)
    ? partyState.suppliers.suppliers
    : [];
  const allCatalogItems = Array.isArray(inventoryState?.items)
    ? inventoryState.items
    : Array.isArray(inventoryState?.items?.items)
    ? inventoryState.items.items
    : [];
  const warehouses = Array.isArray(catalogState?.warehouses) ? catalogState.warehouses : [];
  // Manager: warehouse is pinned from the first render so submit never sends ""
  const { isLocked, lockedId, soleWarehouseId } = useWarehouseScope();
  const paymentTypes = Array.isArray(catalogState?.paymentTypes) ? catalogState.paymentTypes : [];

  const queryParams = new URLSearchParams(location.search);
  const sourcePurchaseId = queryParams.get("purchaseId");

  const [loading, setLoading] = useState(false);
  const [isQuickSupplierOpen, setIsQuickSupplierOpen] = useState(false);

  const [formData, setFormData] = useState({
    returnCode: "",
    purchaseId: null,
    originalPurchaseCode: "",
    referenceNo: "",
    returnDate: todayBD(),
    supplierId: "",
    supplierName: "",
    warehouseId: lockedId || "",
    warehouseName: "",
    businessType: activeBusiness !== "all" ? activeBusiness : "poultry",
    returnStatus: "Return",
    otherCharges: 0,
    discountOnAll: 0,
    discountOnAllType: "Fixed",
    roundOff: 0,
    note: "",
    returnReason: "",
    paidAmount: 0, // Refund received upfront
    paymentTypeId: "",
    paymentTypeName: "Cash",
    paymentNote: "",
  });

  const [lineItems, setLineItems] = useState([]);

  // Products that were actually purchased from the selected supplier (in the selected warehouse).
  // ONLY these can be added to the return, so the exact purchased product goes back to its supplier.
  const [supplierItems, setSupplierItems] = useState([]);
  const [supplierItemsLoading, setSupplierItemsLoading] = useState(false);
  useEffect(() => {
    if (!formData.supplierId) {
      setSupplierItems([]);
      return undefined;
    }
    let cancelled = false;
    setSupplierItemsLoading(true);
    api
      .get("/purchases/supplier-items", {
        params: { supplierId: formData.supplierId, warehouseId: formData.warehouseId || undefined },
      })
      .then((res) => {
        if (!cancelled) setSupplierItems(res.data?.data?.items || []);
      })
      .catch(() => {
        if (!cancelled) setSupplierItems([]);
      })
      .finally(() => {
        if (!cancelled) setSupplierItemsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [formData.supplierId, formData.warehouseId]);
  const catalogItems = supplierItems;

  // Quantity / Brand / Category of a row (rows of older returns carry no snapshot)
  const rowMeta = (row) => {
    const sup = supplierItems.find((i) => String(i._id) === String(row.itemId));
    const cat = allCatalogItems.find((i) => String(i._id) === String(row.itemId));
    return {
      brand: row.brandName || sup?.brandName || cat?.brandId?.name || "-",
      category: row.categoryName || sup?.categoryName || cat?.categoryId?.name || "-",
      stock: sup ? Number(sup.currentStock) || 0 : Number(cat?.currentStock) || 0,
      purchasedQty: sup ? Number(sup.purchasedQty) || 0 : null,
      returnedQty: sup ? Number(sup.returnedQty) || 0 : null,
      unit: row.unitName || sup?.unitName || "",
    };
  };

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const hasLoadedPurchaseRef = useRef(false);

  // D3: suppliers of the selected warehouse only (the current one of an old voucher stays visible)
  const suppliers = React.useMemo(
    () =>
      formData.warehouseId
        ? allSuppliers.filter(
            (s) =>
              String(s.warehouseId?._id || s.warehouseId || "") === String(formData.warehouseId) ||
              String(s._id) === String(formData.supplierId)
          )
        : [],
    [allSuppliers, formData.warehouseId, formData.supplierId]
  );

  useEffect(() => {
    dispatch(fetchWarehouses({ businessType: activeBusiness }));
    dispatch(fetchItems({ businessType: activeBusiness, limit: 2000 }));
    dispatch(fetchPaymentTypes());
  }, [dispatch, activeBusiness]);

  useEffect(() => {
    if (formData.warehouseId) dispatch(fetchSuppliers({ businessType: activeBusiness, warehouseId: formData.warehouseId }));
  }, [dispatch, activeBusiness, formData.warehouseId]);

  // Manager: always pinned to the assigned warehouse. Admin with exactly one warehouse: auto-select it.
  useEffect(() => {
    if (isLocked) {
      setFormData((prev) =>
        prev.warehouseId === lockedId ? prev : { ...prev, warehouseId: lockedId }
      );
    } else if (!isEdit && !sourcePurchaseId && soleWarehouseId) {
      // only the ONE warehouse is pre-selected - with several the user must choose
      const only = warehouses.find((w) => String(w._id) === soleWarehouseId);
      setFormData((prev) => (prev.warehouseId ? prev : { ...prev, warehouseId: soleWarehouseId, warehouseName: only?.name || "" }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLocked, lockedId, isEdit, warehouses, soleWarehouseId]);

  // If sourcePurchaseId is given, load original purchase to prefill return!
  useEffect(() => {
    if (sourcePurchaseId && !isEdit) {
      if (hasLoadedPurchaseRef.current) return;
      hasLoadedPurchaseRef.current = true;

      setLoading(true);
      dispatch(fetchPurchaseById(sourcePurchaseId))
        .unwrap()
        .then((pu) => {
          setFormData((prev) => ({
            ...prev,
            purchaseId: pu._id,
            originalPurchaseCode: pu.purchaseCode,
            supplierId: pu.supplierId?._id || pu.supplierId,
            supplierName: pu.supplierName || pu.supplierId?.name || "",
            warehouseId: pu.warehouseId?._id || pu.warehouseId,
            warehouseName: pu.warehouseName || pu.warehouseId?.name || "",
            businessType: bizScope.clamp(pu.businessType || prev.businessType),
            referenceNo: `RET-${pu.purchaseCode}`,
          }));

          if (Array.isArray(pu.items)) {
            setLineItems(
              pu.items.map((it) => ({
                itemId: it.itemId?._id || it.itemId,
                itemName: it.itemName,
                itemCode: it.itemCode || "",
                unitName: it.unitName || "Piece",
                brandName: it.brandName || "",
                categoryName: it.categoryName || "",
                lotNumber: it.lotNumber || "",
                expiryDate: it.expiryDate
                  ? bdDate(it.expiryDate)
                  : "",
                quantity: it.quantity || 1,
                purchasePrice: it.purchasePrice || 0,
                discount: it.discount || 0,
                taxPercentage: it.taxPercentage || 0,
                taxAmount: it.taxAmount || 0,
                unitCost: it.unitCost || 0,
                totalAmount: it.totalAmount || 0,
              }))
            );
          }
          toast.success(`Pre-filled return items from purchase invoice ${pu.purchaseCode}`, {
            id: `load-purchase-${sourcePurchaseId}`,
          });
        })
        .catch((err) => {
          toast.error(err || "Failed to load original purchase for return");
        })
        .finally(() => setLoading(false));
    }
  }, [dispatch, sourcePurchaseId, isEdit]);

  // If in edit mode, load existing return
  useEffect(() => {
    if (isEdit) {
      setLoading(true);
      dispatch(fetchPurchaseReturnById(id))
        .unwrap()
        .then((data) => {
          setFormData({
            returnCode: data.returnCode || "",
            purchaseId: data.purchaseId?._id || data.purchaseId || null,
            originalPurchaseCode: data.originalPurchaseCode || "",
            referenceNo: data.referenceNo || "",
            returnDate: data.returnDate
              ? bdDate(data.returnDate)
              : todayBD(),
            supplierId: data.supplierId?._id || data.supplierId || "",
            supplierName: data.supplierName || data.supplierId?.name || "",
            warehouseId: data.warehouseId?._id || data.warehouseId || "",
            warehouseName: data.warehouseName || data.warehouseId?.name || "",
            businessType: bizScope.clamp(data.businessType || "poultry"),
            returnStatus: data.returnStatus || "Return",
            otherCharges: data.otherCharges || 0,
            discountOnAll: data.discountOnAll || 0,
            discountOnAllType: data.discountOnAllType || "Fixed",
            roundOff: data.roundOff || 0,
            note: data.note || "",
            returnReason: data.returnReason || "",
            paidAmount: data.paidAmount || 0,
            paymentTypeId: "",
            paymentTypeName: "Cash",
            paymentNote: "",
          });

          if (Array.isArray(data.items)) {
            setLineItems(
              data.items.map((it) => ({
                itemId: it.itemId?._id || it.itemId,
                itemName: it.itemName,
                itemCode: it.itemCode || "",
                unitName: it.unitName || "Piece",
                brandName: it.brandName || "",
                categoryName: it.categoryName || "",
                lotNumber: it.lotNumber || "",
                expiryDate: it.expiryDate
                  ? bdDate(it.expiryDate)
                  : "",
                quantity: it.quantity || 1,
                purchasePrice: it.purchasePrice || 0,
                discount: it.discount || 0,
                taxPercentage: it.taxPercentage || 0,
                taxAmount: it.taxAmount || 0,
                unitCost: it.unitCost || 0,
                totalAmount: it.totalAmount || 0,
              }))
            );
          }
        })
        .catch((err) => {
          toast.error(err || "Failed to load purchase return");
          navigate("/purchases/returns");
        })
        .finally(() => setLoading(false));
    }
  }, [dispatch, id, isEdit, navigate]);

  // Search input handler
  const handleSearchChange = (e) => {
    const q = e.target.value;
    setSearchQuery(q);
    if (!q.trim()) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    const lower = q.toLowerCase();
    const matched = (catalogItems || []).filter(
      (item) =>
        item.name?.toLowerCase().includes(lower) ||
        item.itemName?.toLowerCase().includes(lower) ||
        item.itemCode?.toLowerCase().includes(lower)
    );
    setSearchResults(matched.slice(0, 8));
  };

  const handleSelectItem = (item) => {
    const existingIndex = lineItems.findIndex((li) => li.itemId === item._id);
    if (existingIndex !== -1) {
      updateLineItem(existingIndex, "quantity", Number(lineItems[existingIndex].quantity) + 1);
      playAddItemSound();
    } else {
      playAddItemSound();
      const pPrice = Number(item.purchasePrice) || Number(item.priceWithoutTax) || 0;
      const initialQty = 1;
      const totalAmount = pPrice * initialQty;

      setLineItems((prev) => [
        ...prev,
        {
          itemId: item._id,
          itemName: item.name || item.itemName,
          itemCode: item.itemCode || "",
          unitName: item.unitName || item.unitId?.name || "Piece",
          brandName: item.brandName || item.brandId?.name || "",
          categoryName: item.categoryName || item.categoryId?.name || "",
          lotNumber: item.lotNumber || "",
          expiryDate: item.expiryDate
            ? bdDate(item.expiryDate)
            : "",
          quantity: initialQty,
          purchasePrice: pPrice,
          discount: 0,
          taxPercentage: 0,
          taxAmount: 0,
          unitCost: pPrice,
          totalAmount,
        },
      ]);
    }
    setSearchQuery("");
    setSearchResults([]);
    setIsSearching(false);
  };

  const updateLineItem = (index, field, value) => {
    setLineItems((prev) => {
      const updated = [...prev];
      const row = { ...updated[index], [field]: value };

      // Inputs keep exactly what was typed (a box can be cleared and "0" / "0.5" typed);
      // the numbers are used only for the maths. Qty > 0 is checked on Save.
      const qty = Number(row.quantity) || 0;
      const price = Number(row.purchasePrice) || 0;
      const discount = Number(row.discount) || 0;
      const priceAfterDisc = Math.max(0, price * qty - discount);
      const taxPercentage = Number(row.taxPercentage) || 0;
      const taxAmount = (priceAfterDisc * taxPercentage) / 100;
      const totalAmount = priceAfterDisc + taxAmount;
      const unitCost = qty > 0 ? totalAmount / qty : price;

      row.taxAmount = Math.round(taxAmount * 100) / 100;
      row.unitCost = Math.round(unitCost * 100) / 100;
      row.totalAmount = Math.round(totalAmount * 100) / 100;

      updated[index] = row;
      return updated;
    });
  };

  const handleRemoveRow = (index) => {
    setLineItems((prev) => prev.filter((_, i) => i !== index));
  };

  // Totals
  const subtotal = lineItems.reduce((sum, item) => sum + (item.totalAmount || 0), 0);
  const totalQuantities = lineItems.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const otherChargesVal = Number(formData.otherCharges) || 0;
  const discOnAllVal = Number(formData.discountOnAll) || 0;
  const discountOnAllAmount =
    formData.discountOnAllType === "Percentage"
      ? (subtotal * discOnAllVal) / 100
      : discOnAllVal;
  const roundOffVal = Number(formData.roundOff) || 0;
  const grandTotal = Math.max(
    0,
    Math.round((subtotal + otherChargesVal - discountOnAllAmount + roundOffVal) * 100) / 100
  );

  // Synchronous lock: blocks a second submit fired before React re-renders the disabled button
  const submitLockRef = useRef(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current) return; // a save is already in progress (double-click guard)

    if (!formData.warehouseId) {
      toast.error("Please select a Warehouse");
      return;
    }

    if (!formData.supplierId) {
      toast.error("Please select a Supplier");
      return;
    }

    if (lineItems.length === 0) {
      toast.error("Please add at least one item to return");
      return;
    }
    const badQty = lineItems.find((li) => !(Number(li.quantity) > 0));
    if (badQty) {
      toast.error(`Quantity ০-এর বেশি হতে হবে: "${badQty.itemName}" (Quantity must be more than 0)`);
      return;
    }
    if (!formData.returnReason) {
      toast.error("ফেরতের কারণ নির্বাচন করুন (Return Reason is required)");
      return;
    }

    submitLockRef.current = true;
    try {
      setLoading(true);
      const payload = {
        ...formData,
        otherCharges: otherChargesVal,
        discountOnAll: discOnAllVal,
        roundOff: roundOffVal,
        items: lineItems.map((li) => ({
          ...li,
          quantity: Number(li.quantity) || 0,
          purchasePrice: Number(li.purchasePrice) || 0,
          discount: Number(li.discount) || 0,
        })),
        paidAmount: Number(formData.paidAmount) || 0,
      };

      if (isEdit) {
        await dispatch(updatePurchaseReturn({ id, data: payload })).unwrap();
        toast.success("Purchase return updated successfully!");
      } else {
        const newReturn = await dispatch(createPurchaseReturn(payload)).unwrap();
        toast.success("Purchase return recorded successfully! Stock deducted.");
        const cashDone = returnCashRefund(newReturn);
        if ((Number(payload.paidAmount) || 0) > cashDone + 0.005) {
          toast(`নগদ ফেরত ৳${cashDone} পর্যন্ত সীমিত (মূল মেমোতে যা পরিশোধ হয়েছে)। বাকি ৳${Math.round(((Number(payload.paidAmount) || 0) - cashDone) * 100) / 100} বাকি/ক্রেডিটে সমন্বয় হয়েছে।`, { icon: "ℹ️", duration: 7000 });
        }
      }

      navigate("/purchases/returns");
    } catch (err) {
      toast.error(err || "Failed to save purchase return");
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 pb-12">
      {/* Top Breadcrumb matching purchases-return-1.png */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800 tracking-tight flex items-center gap-2">
            <span>{isEdit ? "Edit Purchase Return" : "New Purchase Return"}</span>
            <span className="text-xs font-normal text-gray-500">
              {isEdit ? "Update return details" : "Add/Update Purchase Return"}
            </span>
          </h1>
        </div>

        <div className="flex items-center space-x-1.5 text-xs text-gray-500">
          <Link to="/" className="flex items-center hover:text-cyan-600">
            <Home className="w-3.5 h-3.5 mr-1" />
            Home
          </Link>
          <span>&gt;</span>
          <Link to="/purchases/returns" className="hover:text-cyan-600">
            Purchase Return List
          </Link>
          <span>&gt;</span>
          <span className="text-gray-700 font-medium">
            {isEdit ? "Edit Return" : "New Return"}
          </span>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {/* Master Details Card - AdminLTE Style */}
        <div className="bg-white rounded-md shadow-xs border border-[#d2d6de] border-t-[3px] border-t-[#00c0ef] p-4 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Warehouse Dropdown */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Warehouse (গুদাম) <span className="text-rose-500">*</span>
              </label>
              <WarehouseSelect
                value={formData.warehouseId}
                autoSelect={false}
                onChange={(v, wh) => {
                  if (String(v || "") === String(formData.warehouseId || "")) return;
                  // A new warehouse starts the voucher again: supplier, purchase and products belong to the old one
                  setFormData((prev) => ({
                    ...prev,
                    warehouseId: v,
                    warehouseName: wh ? wh.name : "",
                    supplierId: "",
                    supplierName: "",
                    purchaseId: null,
                    originalPurchaseCode: "",
                  }));
                  setLineItems([]);
                }}
                className="w-full h-10 px-3 border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none text-sm bg-white font-medium"
              />
            </div>

            {/* Supplier Dropdown */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1 flex items-center justify-between">
                <span>
                  Supplier Name (সরবরাহকারী) <span className="text-rose-500">*</span>
                </span>
                <button
                  type="button"
                  onClick={() => setIsQuickSupplierOpen(true)}
                  className="text-[#3c8dbc] hover:text-[#367fa9] flex items-center text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 mr-0.5" /> Quick Add
                </button>
              </label>
              <div className="flex items-center space-x-1.5">
                <select
                  name="supplierId"
                  value={formData.supplierId}
                  onChange={(e) => {
                    const supp = (Array.isArray(suppliers) ? suppliers : []).find((s) => String(s?._id) === String(e.target.value));
                    // Another supplier = another set of purchased products: start the list again
                    if (String(e.target.value) !== String(formData.supplierId) && lineItems.length > 0) {
                      setLineItems([]);
                      toast("সাপ্লায়ার পরিবর্তন হয়েছে — ফেরত তালিকা খালি করা হয়েছে", { icon: "ℹ️" });
                    }
                    setFormData((prev) => ({
                      ...prev,
                      supplierId: e.target.value,
                      supplierName: supp ? supp.name || supp.supplierName : "",
                      purchaseId: String(e.target.value) === String(prev.supplierId) ? prev.purchaseId : null,
                      originalPurchaseCode: String(e.target.value) === String(prev.supplierId) ? prev.originalPurchaseCode : "",
                    }));
                  }}
                  required
                  disabled={!formData.warehouseId}
                  className="w-full h-10 px-3 border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none text-sm bg-white font-medium disabled:bg-gray-100"
                >
                  <option value="">{formData.warehouseId ? "-Select Supplier-" : "-আগে গুদাম নির্বাচন করুন (Select warehouse first)-"}</option>
                  {suppliers?.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name || s.supplierName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setIsQuickSupplierOpen(true)}
                  className="h-10 px-3 bg-[#00c0ef] hover:bg-[#00acd6] text-white rounded transition shadow-xs flex items-center justify-center shrink-0 cursor-pointer"
                  title="New Supplier"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Return Date */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Return Date (তারিখ) <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                name="returnDate"
                value={formData.returnDate}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, returnDate: e.target.value }))
                }
                required
                className="w-full h-10 px-3 border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none text-sm bg-white font-medium"
              />
            </div>

            {/* Return Status */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Return Status <span className="text-rose-500">*</span>
              </label>
              <select
                name="returnStatus"
                value={formData.returnStatus}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, returnStatus: e.target.value }))
                }
                required
                className="w-full h-10 px-3 border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none text-sm bg-white font-medium"
              >
                <option value="Return">Return (ফেরত সম্পন্ন ও স্টক হ্রাস)</option>
                <option value="Cancel">Cancel (বাতিল)</option>
              </select>
            </div>
          </div>

          {formData.originalPurchaseCode && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Original Purchase Invoice (মূল ক্রয় চালান)
                </label>
                <input
                  type="text"
                  value={formData.originalPurchaseCode}
                  disabled
                  className="w-full px-3 py-2 border border-cyan-200 bg-cyan-50/50 rounded text-xs font-mono font-bold text-cyan-800"
                />
              </div>
            </div>
          )}
        </div>

        {/* Item Search Bar & Product Selector */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            {/* Search Input Box */}
            <div className="relative flex-1">
              <div className="flex items-center border border-gray-300 rounded-md focus-within:ring-2 focus-within:ring-cyan-500 bg-white">
                <span className="pl-3 text-gray-400">
                  <Search className="w-4 h-4" />
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={handleSearchChange}
                  onFocus={() => {
                    if (!searchQuery.trim() && (catalogItems || []).length > 0) {
                      setSearchResults((catalogItems || []).slice(0, 10));
                      setIsSearching(true);
                    }
                  }}
                  placeholder="Item Name / Barcode / Itemcode (পণ্য খুঁজুন ও ফেরত তালিকায় যোগ করুন...)"
                  className="w-full px-3 py-2.5 text-xs outline-none bg-transparent"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSearchResults([]);
                      setIsSearching(false);
                    }}
                    className="pr-3 text-gray-400 hover:text-gray-600"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {isSearching && searchResults.length > 0 && (
                <div className="absolute left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-50 max-h-60 overflow-y-auto divide-y divide-gray-100">
                  <div className="p-2 bg-gray-50 border-b border-gray-100 flex justify-between items-center text-[11px] text-gray-500 font-semibold">
                    <span>পণ্য নির্বাচন করুন (ক্লিক করুন):</span>
                    <button
                      type="button"
                      onClick={() => setIsSearching(false)}
                      className="text-gray-400 hover:text-gray-600 font-bold"
                    >
                      ✕ বন্ধ করুন
                    </button>
                  </div>
                  {searchResults.map((item) => (
                    <div
                      key={item._id}
                      onClick={() => {
                        handleSelectItem(item);
                        setIsSearching(false);
                        setSearchQuery("");
                      }}
                      className="p-3 hover:bg-cyan-50 cursor-pointer flex items-center justify-between text-xs transition"
                    >
                      <div>
                        <div className="font-semibold text-gray-900">{item.name || item.itemName}</div>
                        <div className="text-xs text-gray-500">
                          Code: {item.itemCode || "-"} • Brand: {item.brandName || "-"} • Category: {item.categoryName || "-"}
                        </div>
                        <div className="text-xs text-gray-500">
                          Purchased: {item.purchasedQty || 0} • Returned: {item.returnedQty || 0} • Stock: {item.currentStock || 0} {item.unitName || ""}
                        </div>
                      </div>
                      <div className="text-right font-bold text-cyan-700">
                        ৳ {(item.purchasePrice || 0).toLocaleString()}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Direct Product Select Dropdown */}
            <div className="md:w-80 shrink-0">
              <select
                onChange={(e) => {
                  if (!e.target.value) return;
                  const selectedItem = (catalogItems || []).find((i) => i._id === e.target.value);
                  if (selectedItem) {
                    handleSelectItem(selectedItem);
                    e.target.value = "";
                  }
                }}
                className="w-full h-10 px-3 border border-gray-300 rounded-md focus:ring-1 focus:ring-cyan-500 outline-none text-xs bg-white font-medium text-gray-800"
              >
                <option value="">
                  {formData.supplierId ? "- এই সাপ্লায়ারের পণ্য সিলেক্ট করুন -" : "- আগে সাপ্লায়ার নির্বাচন করুন -"}
                </option>
                {(catalogItems || []).map((item) => (
                  <option key={item._id} value={item._id}>
                    {item.name || item.itemName} | {item.brandName || "-"} | {item.categoryName || "-"} (স্টক: {item.currentStock || 0}) - ৳{Number(item.purchasePrice || 0).toLocaleString()}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Quick Default Products Selector Bar (Matching Screenshot 2 Marking) */}
          <div className="mt-3 pt-3 border-t border-gray-100">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-cyan-600" />
                <span>
                  {formData.supplierName
                    ? `"${formData.supplierName}" থেকে ক্রয়কৃত পণ্য (ক্লিক করলেই ফেরত তালিকায় যোগ হবে):`
                    : "সাপ্লায়ার থেকে ক্রয়কৃত পণ্য (আগে সাপ্লায়ার নির্বাচন করুন):"}
                </span>
              </span>
              <span className="text-[11px] text-gray-500 font-medium">
                উপলব্ধ পণ্য: {(catalogItems || []).length} টি
              </span>
            </div>
            <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto p-2 bg-slate-50/80 rounded-md border border-slate-200">
              {(catalogItems || []).length > 0 ? (
                (catalogItems || []).map((item) => (
                  <button
                    key={item._id}
                    type="button"
                    onClick={() => handleSelectItem(item)}
                    className="px-2.5 py-1.5 bg-white hover:bg-cyan-50 hover:border-cyan-400 border border-slate-300 rounded text-xs text-slate-800 font-medium flex items-center gap-2 transition shadow-2xs hover:shadow-xs cursor-pointer group"
                    title={`Click to add ${item.name || item.itemName} to return items`}
                  >
                    <span className="font-semibold group-hover:text-cyan-700">{item.name || item.itemName}</span>
                    <span className="text-[10px] text-slate-500">
                      {item.brandName || "-"} • {item.categoryName || "-"}
                    </span>
                    <span className="text-[10px] text-slate-500 bg-slate-100 px-1 py-0.5 rounded font-mono">
                      ক্রয়: {item.purchasedQty || 0} | স্টক: {item.currentStock || 0}
                    </span>
                    <span className="text-[11px] font-bold text-cyan-700">
                      ৳{Number(item.purchasePrice || 0).toLocaleString()}
                    </span>
                  </button>
                ))
              ) : (
                <span className="text-xs text-slate-400 italic p-1">
                  {!formData.supplierId
                    ? "প্রথমে একজন সাপ্লায়ার নির্বাচন করুন — শুধু তার কাছ থেকে কেনা পণ্য এখানে দেখাবে"
                    : supplierItemsLoading
                    ? "পণ্য লোড হচ্ছে..."
                    : "এই সাপ্লায়ারের কাছ থেকে (এই গুদামে) কোনো পণ্য ক্রয় করা হয়নি"}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Items Table */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-x-auto">
          <TableScroll stickyFirst headBg="#2c3e50"><table className="w-full text-left text-xs border-collapse min-w-[1150px]">
            <thead className="bg-[#2c3e50] text-white font-semibold">
              <tr>
                <th className="px-3 py-2.5">Item Name</th>
                <th className="px-3 py-2.5 w-28">Brand</th>
                <th className="px-3 py-2.5 w-28">Category</th>
                <th className="px-3 py-2.5 w-32 text-center">Quantity (Stock)</th>
                <th className="px-3 py-2.5 w-28 text-center">Return Quantity</th>
                <th className="px-3 py-2.5 w-28 text-right">Purchase Price</th>
                <th className="px-3 py-2.5 w-24 text-right">Discount</th>
                <th className="px-3 py-2.5 w-24 text-right">Tax (%)</th>
                <th className="px-3 py-2.5 w-24 text-right">Tax Amount</th>
                <th className="px-3 py-2.5 w-28 text-right">Total Amount</th>
                <th className="px-2 py-2.5 w-12 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {lineItems.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-gray-400">
                    <Package className="w-8 h-8 mx-auto text-gray-300 mb-1" />
                    No items selected for return yet. Search above to add items.
                  </td>
                </tr>
              ) : (
                lineItems.map((row, idx) => {
                  const meta = rowMeta(row);
                  return (
                  <tr key={idx} className="hover:bg-gray-50/80">
                    <td className="px-3 py-2 font-medium text-gray-800">
                      <div>{row.itemName}</div>
                      <div className="text-xs text-gray-500 font-mono">{row.itemCode}</div>
                      {(row.lotNumber || row.expiryDate) && (
                        <div className="text-[11px] text-gray-500">
                          {row.lotNumber ? `Lot: ${row.lotNumber}` : ""}
                          {row.lotNumber && row.expiryDate ? " • " : ""}
                          {row.expiryDate ? `Exp: ${row.expiryDate}` : ""}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-gray-700">{meta.brand}</td>
                    <td className="px-3 py-2 text-gray-700">{meta.category}</td>
                    <td className="px-3 py-2 text-center">
                      <div className="font-bold text-amber-700 tabular-nums">
                        {meta.stock.toLocaleString()} {meta.unit}
                      </div>
                      {meta.purchasedQty !== null && (
                        <div className="text-[10px] text-gray-500 whitespace-nowrap">
                          ক্রয়: {meta.purchasedQty} • ফেরত: {meta.returnedQty}
                        </div>
                      )}
                    </td>

                    <td className="px-2 py-2">
                      <div className="flex items-center justify-center border border-gray-300 rounded overflow-hidden">
                        <button
                          type="button"
                          onClick={() => updateLineItem(idx, "quantity", Math.max(1, row.quantity - 1))}
                          className="px-2 py-1 bg-gray-100 hover:bg-gray-200 text-gray-600"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          value={row.quantity}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => updateLineItem(idx, "quantity", e.target.value)}
                          className="w-14 px-1 py-1 text-center font-bold text-gray-800 outline-none text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => updateLineItem(idx, "quantity", Number(row.quantity) + 1)}
                          className="px-2 py-1 bg-gray-100 hover:bg-gray-200 text-gray-600"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </td>

                    <td className="px-2 py-2 text-right">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={row.purchasePrice}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => updateLineItem(idx, "purchasePrice", e.target.value)}
                        className="w-24 px-2 py-1 border border-gray-300 rounded text-right font-medium text-xs focus:ring-1 focus:ring-cyan-500"
                      />
                    </td>

                    <td className="px-2 py-2 text-right">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={row.discount}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => updateLineItem(idx, "discount", e.target.value)}
                        className="w-20 px-2 py-1 border border-gray-300 rounded text-right text-xs"
                      />
                    </td>

                    <td className="px-2 py-2 text-right">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={row.taxPercentage}
                        onChange={(e) => updateLineItem(idx, "taxPercentage", e.target.value)}
                        className="w-16 px-2 py-1 border border-gray-300 rounded text-right text-xs"
                      />
                    </td>

                    <td className="px-3 py-2 text-right font-medium text-gray-600">
                      ৳ {(row.taxAmount || 0).toLocaleString()}
                    </td>

                    <td className="px-3 py-2 text-right font-bold text-blue-700">
                      ৳ {(row.totalAmount || 0).toLocaleString()}
                    </td>

                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(idx)}
                        className="p-1 text-rose-500 hover:text-rose-700 rounded"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table></TableScroll>
        </div>

        {/* Calculation and Refund section */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 space-y-3">
            <div className="flex justify-between items-center py-1 border-b border-gray-100">
              <span className="font-semibold text-gray-700">Total Return Quantities</span>
              <span className="font-bold text-gray-900 text-sm">{totalQuantities}</span>
            </div>

            <div>
              <label className="block text-gray-600 font-medium mb-1">Other Charges (৳)</label>
              <input
                type="number"
                step="any"
                value={formData.otherCharges}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, otherCharges: e.target.value }))
                }
                className="w-full px-3 py-1.5 border border-gray-300 rounded text-xs"
              />
            </div>

            <div>
              <label className="block text-gray-600 font-medium mb-1">
                Return Reason (ফেরতের কারণ) <span className="text-rose-500">*</span>
              </label>
              <select
                value={formData.returnReason}
                onChange={(e) => setFormData((prev) => ({ ...prev, returnReason: e.target.value }))}
                className="w-full px-3 py-1.5 border border-gray-300 rounded text-xs bg-white"
              >
                <option value="">-- কারণ নির্বাচন করুন --</option>
                <option value="Expired (মেয়াদোত্তীর্ণ)">Expired (মেয়াদোত্তীর্ণ)</option>
                <option value="Damaged / Spoiled (নষ্ট)">Damaged / Spoiled (নষ্ট)</option>
                <option value="Wrong Product (ভুল পণ্য)">Wrong Product (ভুল পণ্য)</option>
                <option value="Quality Issue (মান সমস্যা)">Quality Issue (মান সমস্যা)</option>
                <option value="Other (অন্যান্য)">Other (অন্যান্য)</option>
              </select>
            </div>

            <div>
              <label className="block text-gray-600 font-medium mb-1">Return Note / Details</label>
              <textarea
                rows={2}
                value={formData.note}
                onChange={(e) => setFormData((prev) => ({ ...prev, note: e.target.value }))}
                placeholder="Reason for return: damaged goods, wrong shipment, expired batches"
                className="w-full px-3 py-1.5 border border-gray-300 rounded text-xs"
              />
            </div>
          </div>

          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 flex flex-col justify-between">
            <div className="space-y-2 text-xs divide-y divide-gray-100">
              <div className="flex justify-between py-1">
                <span className="text-gray-600">Subtotal</span>
                <span className="font-semibold text-gray-800">৳ {subtotal.toLocaleString()}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-gray-600">Other Charges</span>
                <span className="font-semibold text-gray-800">
                  ৳ {otherChargesVal.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between py-2.5 bg-blue-50 px-3 rounded text-sm font-bold text-blue-900 border border-blue-200">
                <span>Grand Total (ফেরত মূল্য)</span>
                <span className="text-base text-blue-700">৳ {grandTotal.toLocaleString()}</span>
              </div>
            </div>

            {/* Refund Received Section */}
            <div className="mt-4 pt-3 border-t border-gray-200 bg-gray-50 p-3 rounded space-y-2">
              <div className="flex items-center justify-between font-bold text-gray-800">
                <span>Refund Received (টাকা ফেরত গ্রহণ)</span>
                <button
                  type="button"
                  onClick={() => setFormData((prev) => ({ ...prev, paidAmount: grandTotal }))}
                  className="text-xs font-semibold text-blue-600 bg-white px-2 py-0.5 rounded border border-gray-300"
                >
                  Full Refund
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-gray-600 mb-0.5">Amount (৳)</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    max={grandTotal}
                    value={formData.paidAmount}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, paidAmount: e.target.value }))
                    }
                    placeholder="0.00 (0 for full return due)"
                    className="w-full px-2.5 py-1.5 border border-gray-300 rounded text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-600 mb-0.5">Payment Method</label>
                  <select
                    value={formData.paymentTypeId}
                    onChange={(e) => {
                      const pt = paymentTypes?.find((p) => p._id === e.target.value);
                      setFormData((prev) => ({
                        ...prev,
                        paymentTypeId: e.target.value,
                        paymentTypeName: pt ? pt.name : "Cash",
                      }));
                    }}
                    className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs"
                  >
                    <option value="">Cash</option>
                    {paymentTypes?.map((pt) => (
                      <option key={pt._id} value={pt._id}>
                        {pt.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-between text-xs pt-1">
                <span className="text-gray-500">
                  Pending Return Due:{" "}
                  <strong className="text-blue-600">
                    ৳ {Math.max(0, grandTotal - (Number(formData.paidAmount) || 0)).toLocaleString()}
                  </strong>
                </span>
                <span className="text-gray-500">
                  Status:{" "}
                  <span className="font-semibold text-emerald-700">
                    {(Number(formData.paidAmount) || 0) >= grandTotal && grandTotal > 0
                      ? "Fully Refunded"
                      : (Number(formData.paidAmount) || 0) > 0
                      ? "Partial Refund"
                      : "Unpaid Return Due"}
                  </span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-4 border-t border-[#d2d6de]">
          <button
            type="submit"
            disabled={loading}
            className="w-full sm:w-auto min-w-[150px] py-2.5 px-6 bg-[#00a65a] hover:bg-[#008d4c] text-white font-semibold rounded shadow-xs transition flex items-center justify-center space-x-2 text-sm sm:text-base disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{loading ? "Saving..." : isEdit ? "Update Return" : "Save Return"}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate("/purchases/returns")}
            className="w-full sm:w-auto min-w-[130px] py-2.5 px-6 bg-[#f39c12] hover:bg-[#e08e0b] text-white font-semibold rounded shadow-xs transition flex items-center justify-center space-x-2 text-sm sm:text-base"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>
      </form>

      {/* Quick Add Supplier Modal */}
      <QuickSupplierModal
        isOpen={isQuickSupplierOpen}
        onClose={() => setIsQuickSupplierOpen(false)}
        warehouseId={formData.warehouseId}
        onCreated={(newSupp) => {
          dispatch(fetchSuppliers({ businessType: activeBusiness, warehouseId: formData.warehouseId }));
          setFormData((prev) => ({
            ...prev,
            supplierId: newSupp._id,
            supplierName: newSupp.name || newSupp.supplierName,
          }));
        }}
      />
    </div>
  );
}

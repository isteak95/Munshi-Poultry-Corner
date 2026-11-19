import React, { useState, useEffect, useRef, useMemo } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import ScrollTabs from "../../components/common/ScrollTabs.jsx";
import { playAddItemSound } from "../../utils/addItemSound.js";
import { useNavigate, useParams, Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  createPurchase,
  updatePurchase,
  fetchPurchaseById,
} from "../../store/slices/purchaseSlice.js";
import { fetchSuppliers } from "../../store/slices/partySlice.js";
import { fetchItems } from "../../store/slices/inventorySlice.js";
import { fetchPaymentTypes, fetchTaxes, fetchWarehouses } from "../../store/slices/catalogSlice.js";
import { fetchAccounts } from "../../store/slices/accountSlice.js";
import QuickSupplierModal from "./QuickSupplierModal.jsx";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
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
  Calendar,
  AlertCircle,
  Package,
  Layers,
  ArrowLeft,
  Grid,
  ChevronUp,
  ChevronDown,
  Check,
} from "lucide-react";
import { todayBD, bdDate } from "../../utils/bdTime.js";

export default function PurchaseForm() {
  // Old memos saved under another business are re-saved under the user's own (backend refuses others)
  const bizScope = useBusinessScope();
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const { activeBusiness } = useSelector((state) => state.business);
  const partyState = useSelector((state) => state.party);
  const inventoryState = useSelector((state) => state.inventory);
  const catalogState = useSelector((state) => state.catalog);
  const accountState = useSelector((state) => state.account);

  const allSuppliers = Array.isArray(partyState?.suppliers)
    ? partyState.suppliers
    : Array.isArray(partyState?.suppliers?.suppliers)
    ? partyState.suppliers.suppliers
    : [];
  const { user: authUser } = useSelector((state) => state.auth);
  const authRole = String(authUser?.roleName || authUser?.role?.roleName || "").toLowerCase().trim();
  // ONE warehouse rule (hooks/useWarehouseScope): Manager locked to own warehouse
  const { lockedId: managerWarehouseId, isLocked: isManager, soleWarehouseId } = useWarehouseScope();

  const rawCatalogItems = Array.isArray(inventoryState?.items)
    ? inventoryState.items
    : Array.isArray(inventoryState?.items?.items)
    ? inventoryState.items.items
    : [];
  const warehouses = Array.isArray(catalogState?.warehouses) ? catalogState.warehouses : [];
  const paymentTypes = Array.isArray(catalogState?.paymentTypes) ? catalogState.paymentTypes : [];
  const taxes = Array.isArray(catalogState?.taxes) ? catalogState.taxes : [];
  const accounts = Array.isArray(accountState?.accounts) ? accountState.accounts : [];

  const [loading, setLoading] = useState(false);
  const [isQuickSupplierOpen, setIsQuickSupplierOpen] = useState(false);

  // Form Fields
  const [formData, setFormData] = useState({
    purchaseCode: "",
    warehouseId: managerWarehouseId,
    warehouseName: "",
    supplierId: "",
    supplierName: "",
    purchaseDate: todayBD(),
    purchaseStatus: "Received",
    referenceNo: "",
    businessType: activeBusiness !== "all" ? activeBusiness : "poultry",
    otherCharges: 0,
    otherChargesTaxId: "",
    discountOnAll: 0,
    discountOnAllType: "Fixed",
    roundOff: 0,
    note: "",
    // Payment fields (for new purchases)
    paidAmount: 0,
    paymentTypeId: "",
    paymentTypeName: "Cash",
    accountId: "",
    accountName: "",
    paymentNote: "",
  });

  // D3: suppliers of the selected warehouse only (the current one of an old memo stays visible)
  const suppliers = useMemo(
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

  // Managers only see products belonging to the selected (their own) warehouse
  const catalogItems = useMemo(() => {
    const target = String(formData.warehouseId || managerWarehouseId || "");
    if (!target) return [];
    return rawCatalogItems.filter((it) => {
      if (String(it.warehouseId?._id || it.warehouseId || "") === target) return true;
      return (it.warehouseStocks || []).some(
        (ws) => String(ws.warehouseId?._id || ws.warehouseId || "") === target
      );
    });
  }, [rawCatalogItems, formData.warehouseId, managerWarehouseId]);

  // Stock of a product inside the selected warehouse (falls back to the overall stock)
  const warehouseStockOf = (item) => {
    const target = String(formData.warehouseId || managerWarehouseId || "");
    const ws = (item?.warehouseStocks || []).find(
      (w) => String(w.warehouseId?._id || w.warehouseId || "") === target
    );
    return ws ? Number(ws.quantity) || 0 : Number(item?.currentStock) || 0;
  };
  const catalogById = useMemo(() => {
    const m = new Map();
    rawCatalogItems.forEach((it) => m.set(String(it._id), it));
    return m;
  }, [rawCatalogItems]);
  // Brand / Category / Previous Stock of a table row (rows of older memos have no snapshot yet)
  const rowMeta = (row) => {
    const it = catalogById.get(String(row.itemId));
    return {
      brand: row.brandName || it?.brandId?.name || "-",
      category: row.categoryName || it?.categoryId?.name || "-",
      previousStock:
        row.previousStock !== undefined && row.previousStock !== null
          ? Number(row.previousStock) || 0
          : it
          ? warehouseStockOf(it)
          : 0,
    };
  };

  const [lineItems, setLineItems] = useState([]);
  const [existingPayments, setExistingPayments] = useState([]);

  // Item Search State
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const searchRef = useRef(null);

  // Load initial data
  useEffect(() => {
    dispatch(fetchWarehouses({ businessType: activeBusiness }));
    dispatch(fetchItems({ businessType: activeBusiness, limit: 2000 }));
    dispatch(fetchPaymentTypes());
    dispatch(fetchTaxes());
    dispatch(fetchAccounts({ businessType: activeBusiness }));
  }, [dispatch, activeBusiness]);

  useEffect(() => {
    if (formData.warehouseId) dispatch(fetchSuppliers({ businessType: activeBusiness, warehouseId: formData.warehouseId }));
  }, [dispatch, activeBusiness, formData.warehouseId]);

  // Cashbox choice for the selected warehouse: warehouse account -> company-wide account -> any active
  // account the user can see (the server applies the same fallback, so a user is never falsely blocked).
  const accountList = Array.isArray(accounts) ? accounts : [];
  // Super Admin sees every company's cashboxes: only offer the selected warehouse's company
  const isSuperRole = authRole === "super admin" || authRole === "superadmin";
  const selectedWarehouse = warehouses.find((w) => String(w._id) === String(formData.warehouseId));
  const warehouseCompany = String(selectedWarehouse?.adminId?._id || selectedWarehouse?.adminId || "");
  const activeAccountList = accountList
    .filter((a) => String(a?.status || "Active").toLowerCase() === "active")
    .filter(
      (a) => !isSuperRole || !selectedWarehouse || String(a?.adminId?._id || a?.adminId || "") === warehouseCompany
    );
  const acctWh = (a) => String(a?.warehouseId?._id || a?.warehouseId || "");
  const exactAccountList = activeAccountList.filter((a) => formData.warehouseId && acctWh(a) === String(formData.warehouseId));
  const wideAccountList = activeAccountList.filter((a) => !acctWh(a));
  // Never another warehouse's cashbox (the server refuses it as well)
  const usableAccountList = exactAccountList.length ? exactAccountList : wideAccountList;

  // Set default account (re-evaluated when the warehouse changes; a single account is auto-selected)
  useEffect(() => {
    if (usableAccountList.length === 0) return;
    const stillValid = formData.accountId && usableAccountList.some((a) => String(a._id) === String(formData.accountId));
    if (stillValid || (isEdit && formData.accountId)) return;
    const def = usableAccountList.find((a) => a.accountName?.toLowerCase().includes("cash")) || usableAccountList[0];
    if (def) {
      setFormData((prev) => ({ ...prev, accountId: def._id, accountName: def.accountName }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts, formData.accountId, formData.warehouseId, isEdit]);

  // Set default warehouse & supplier if available on create
  useEffect(() => {
    if (!isEdit) {
      if (isManager) {
        const mw = warehouses.find((w) => String(w._id) === managerWarehouseId);
        setFormData((prev) => ({
          ...prev,
          warehouseId: managerWarehouseId,
          warehouseName: mw ? mw.name : prev.warehouseName,
        }));
      }
      // Only the ONE warehouse is pre-selected; a Supplier must still be chosen explicitly
      if (!isManager && soleWarehouseId) {
        const only = warehouses.find((w) => String(w._id) === soleWarehouseId);
        setFormData((prev) => (prev.warehouseId ? prev : { ...prev, warehouseId: soleWarehouseId, warehouseName: only?.name || "" }));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [warehouses, isEdit, soleWarehouseId]);

  // Load existing purchase if in edit mode
  useEffect(() => {
    if (isEdit) {
      setLoading(true);
      dispatch(fetchPurchaseById(id))
        .unwrap()
        .then((data) => {
          setFormData({
            purchaseCode: data.purchaseCode || "",
            warehouseId: data.warehouseId?._id || data.warehouseId || "",
            warehouseName: data.warehouseName || data.warehouseId?.name || "",
            supplierId: data.supplierId?._id || data.supplierId || "",
            supplierName: data.supplierName || data.supplierId?.name || "",
            purchaseDate: data.purchaseDate
              ? bdDate(data.purchaseDate)
              : todayBD(),
            purchaseStatus: data.purchaseStatus || "Received",
            referenceNo: data.referenceNo || "",
            businessType: bizScope.clamp(data.businessType || "poultry"),
            otherCharges: data.otherCharges || 0,
            otherChargesTaxId: data.otherChargesTaxId?._id || data.otherChargesTaxId || "",
            discountOnAll: data.discountOnAll || 0,
            discountOnAllType: data.discountOnAllType || "Fixed",
            roundOff: data.roundOff || 0,
            note: data.note || "",
            paidAmount: data.paidAmount || 0,
            paymentTypeId: "",
            paymentTypeName: "Cash",
            paymentNote: "",
          });

          if (Array.isArray(data.items)) {
            setLineItems(
              data.items.map((it) => ({
                itemId: it.itemId?._id || it.itemId,
                itemName: it.itemName || it.itemId?.name || "Item",
                itemCode: it.itemCode || it.itemId?.itemCode || "",
                unitName: it.unitName || "Piece",
                brandName: it.brandName || "",
                categoryName: it.categoryName || "",
                previousStock: it.previousStock ?? undefined,
                lotNumber: it.lotNumber || "",
                expiryDate: it.expiryDate
                  ? bdDate(it.expiryDate)
                  : "",
                quantity: it.quantity || 1,
                purchasePrice: it.purchasePrice || 0,
                discountType: it.discountType || "Percentage",
                discount: it.discount || 0,
                taxId: it.taxId?._id || it.taxId || "",
                taxName: it.taxName || "",
                taxPercentage: it.taxPercentage || 0,
                taxAmount: it.taxAmount || 0,
                unitCost: it.unitCost || 0,
                totalAmount: it.totalAmount || 0,
              }))
            );
          }

          if (Array.isArray(data.payments)) {
            setExistingPayments(data.payments);
          }
        })
        .catch((err) => {
          toast.error(err || "Failed to load purchase details");
          navigate("/purchases");
        })
        .finally(() => setLoading(false));
    }
  }, [dispatch, id, isEdit, navigate]);

  // Handle Search Input Change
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
        item.itemCode?.toLowerCase().includes(lower) ||
        item.sku?.toLowerCase().includes(lower)
    );
    setSearchResults(matched.slice(0, 8));
  };

  // Add Item to Line Items Table
  const handleSelectItem = (item) => {
    const existingIndex = lineItems.findIndex((li) => li.itemId === item._id);
    if (existingIndex !== -1) {
      // Increase quantity
      updateLineItem(existingIndex, "quantity", Number(lineItems[existingIndex].quantity) + 1);
      toast.success(`Increased quantity for ${item.name}`);
      playAddItemSound();
    } else {
      let taxPercentage = 0;
      let taxName = "";
      if (item.taxId) {
        const taxObj = taxes?.find((t) => t._id === (item.taxId?._id || item.taxId));
        if (taxObj) {
          taxPercentage = taxObj.percentage || 0;
          taxName = taxObj.name || "";
        }
      }

      const pPrice = Number(item.purchasePrice) || Number(item.priceWithoutTax) || 0;
      const initialQty = 1;
      const initialDiscount = Number(item.discount) || 0;
      const priceAfterDisc = Math.max(0, pPrice * initialQty - initialDiscount);
      const taxAmount = (priceAfterDisc * taxPercentage) / 100;
      const lineTotal = priceAfterDisc + taxAmount;

      const newLineItem = {
        itemId: item._id,
        itemName: item.name || item.itemName,
        itemCode: item.itemCode || "",
        unitName: item.unitId?.name || "Piece",
        brandName: item.brandId?.name || "",
        categoryName: item.categoryId?.name || "",
        previousStock: warehouseStockOf(item),
        lotNumber: item.lotNumber || "",
        expiryDate: "",
        quantity: initialQty,
        purchasePrice: pPrice,
        discountType: "Percentage",
        discount: 0,
        taxId: item.taxId?._id || item.taxId || "",
        taxName,
        taxPercentage,
        taxAmount: Math.round(taxAmount * 100) / 100,
        unitCost: Math.round(lineTotal * 100) / 100,
        totalAmount: Math.round(lineTotal * 100) / 100,
      };

      setLineItems((prev) => [...prev, newLineItem]);
      toast.success(`Added ${item.name}`);
      playAddItemSound();
    }

    setSearchQuery("");
    setSearchResults([]);
    setIsSearching(false);
  };

  // Update Line Item Values & Recalculate
  const updateLineItem = (index, field, value) => {
    setLineItems((prev) => {
      const updated = [...prev];
      const row = { ...updated[index], [field]: value };

      // Inputs keep exactly what was typed (so a box can be cleared and "0" / "0.5" typed);
      // the numbers are used only for the maths. Qty > 0 is checked on Save.
      const qty = Number(row.quantity) || 0;
      const price = Number(row.purchasePrice) || 0;
      const discountVal = Number(row.discount) || 0;

      const discountAmount =
        row.discountType === "Percentage" ? (price * qty * discountVal) / 100 : discountVal;

      const priceAfterDiscount = Math.max(0, price * qty - discountAmount);

      let taxPercentage = Number(row.taxPercentage) || 0;
      if (field === "taxId") {
        const taxObj = taxes?.find((t) => t._id === value);
        taxPercentage = taxObj ? taxObj.percentage || 0 : 0;
        row.taxName = taxObj ? taxObj.name : "";
        row.taxPercentage = taxPercentage;
      }

      const taxAmount = (priceAfterDiscount * taxPercentage) / 100;
      const totalAmount = priceAfterDiscount + taxAmount;
      const unitCost = qty > 0 ? totalAmount / qty : price;

      row.taxAmount = Math.round(taxAmount * 100) / 100;
      row.unitCost = Math.round(unitCost * 100) / 100;
      row.totalAmount = Math.round(totalAmount * 100) / 100;

      updated[index] = row;
      return updated;
    });
  };

  // Remove Line Item
  const handleRemoveRow = (index) => {
    setLineItems((prev) => prev.filter((_, i) => i !== index));
  };

  // Totals Calculation
  const subtotal = lineItems.reduce((sum, item) => sum + (item.totalAmount || 0), 0);
  const totalQuantities = lineItems.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

  const otherChargesVal = Number(formData.otherCharges) || 0;
  let otherChargesTaxPercentage = 0;
  if (formData.otherChargesTaxId) {
    const ocTax = taxes?.find((t) => t._id === formData.otherChargesTaxId);
    if (ocTax) otherChargesTaxPercentage = ocTax.percentage || 0;
  }
  const otherChargesTaxAmount = (otherChargesVal * otherChargesTaxPercentage) / 100;
  const totalOtherCharges = otherChargesVal + otherChargesTaxAmount;

  const discOnAllVal = Number(formData.discountOnAll) || 0;
  const discountOnAllAmount =
    formData.discountOnAllType === "Percentage"
      ? (subtotal * discOnAllVal) / 100
      : discOnAllVal;

  const roundOffVal = Number(formData.roundOff) || 0;
  const rawGrandTotal = subtotal + totalOtherCharges - discountOnAllAmount + roundOffVal;
  const grandTotal = Math.max(0, Math.round(rawGrandTotal * 100) / 100);

  // Quick Clicker Panel State
  const [clickerCategory, setClickerCategory] = useState("all");
  const [clickerSearch, setClickerSearch] = useState("");
  const [showQuickClicker, setShowQuickClicker] = useState(true);

  const categoryTabs = [
    { id: "all", label: "All Items" },
    { id: "feed", label: "🌾 Feed" },
    { id: "medicine", label: "💊 Medicine" },
    { id: "chicks", label: "🐥 Chicks" },
  ];

  const clickerItems = catalogItems.filter((item) => {
    const name = (item.name || item.itemName || "").toLowerCase();
    const code = (item.itemCode || "").toLowerCase();
    const catName = (item.categoryId?.name || item.category || "").toLowerCase();
    const searchMatch =
      !clickerSearch.trim() ||
      name.includes(clickerSearch.toLowerCase()) ||
      code.includes(clickerSearch.toLowerCase());
    if (!searchMatch) return false;

    if (clickerCategory === "all") return true;
    if (clickerCategory === "feed")
      return catName.includes("feed") || name.includes("feed") || name.includes("ফিড");
    if (clickerCategory === "medicine")
      return catName.includes("med") || name.includes("med") || name.includes("ওষুধ");
    if (clickerCategory === "chicks")
      return catName.includes("chick") || name.includes("chick") || name.includes("বাচ্চা");
    return true;
  });

  const selectedItemMap = lineItems.reduce((acc, row) => {
    acc[String(row.itemId)] = (acc[String(row.itemId)] || 0) + (Number(row.quantity) || 0);
    return acc;
  }, {});

  const selectedSupplier = (Array.isArray(suppliers) ? suppliers : []).find(
    (s) => String(s?._id) === String(formData.supplierId)
  );
  const previousDue =
    (Number(selectedSupplier?.openingBalance) || 0) +
    (Number(selectedSupplier?.purchaseDue) || 0);
  const currentBill = grandTotal;
  const cashPaid = Number(formData.paidAmount) || 0;
  const netPayable = Math.max(0, previousDue + currentBill - cashPaid);

  // Quick Pay Full Button Handler
  const handlePayFull = () => {
    setFormData((prev) => ({ ...prev, paidAmount: grandTotal }));
  };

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
      toast.error("Please add at least one item to the purchase table");
      return;
    }

    if (!formData.purchaseDate) {
      toast.error("Purchase Date আবশ্যক");
      return;
    }
    const badQty = lineItems.find((li) => !(Number(li.quantity) > 0));
    if (badQty) {
      toast.error(`Quantity ০-এর বেশি হতে হবে: "${badQty.itemName}" (Quantity must be more than 0)`);
      return;
    }
    const missingExpiry = lineItems.find((li) => !li.expiryDate);
    if (missingExpiry) {
      toast.error(`Expiry Date আবশ্যক: "${missingExpiry.itemName}"`);
      return;
    }

    submitLockRef.current = true;
    try {
      setLoading(true);
      const payload = {
        ...formData,
        otherCharges: otherChargesVal,
        otherChargesTaxId: formData.otherChargesTaxId || null,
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
        await dispatch(updatePurchase({ id, data: payload })).unwrap();
        toast.success("Purchase updated successfully!");
      } else {
        await dispatch(createPurchase(payload)).unwrap();
        toast.success("Purchase recorded successfully! Stock and dues synced.");
      }

      navigate("/purchases");
    } catch (err) {
      toast.error(err || "Failed to save purchase");
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 pb-12">
      {/* Top Breadcrumb matching screenshot purchases-1.png */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800 tracking-tight flex items-center gap-2">
            <span>{isEdit ? "Edit Purchase" : "New Purchase"}</span>
            <span className="text-xs font-normal text-gray-500">
              {isEdit ? "Update purchase details" : "Add/Update Purchase"}
            </span>
          </h1>
        </div>

        <div className="flex items-center space-x-1.5 text-xs text-gray-500">
          <Link to="/" className="flex items-center hover:text-cyan-600">
            <Home className="w-3.5 h-3.5 mr-1" />
            Home
          </Link>
          <span>&gt;</span>
          <Link to="/purchases" className="hover:text-cyan-600">
            Purchases List
          </Link>
          <span>&gt;</span>
          <span className="text-gray-700 font-medium">
            {isEdit ? "Edit Purchase" : "New Purchase"}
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
                  // A new warehouse starts the memo again: supplier and products belong to the old one
                  setFormData((prev) => ({
                    ...prev,
                    warehouseId: v,
                    warehouseName: wh ? wh.name : "",
                    supplierId: "",
                    supplierName: "",
                  }));
                  setLineItems([]);
                }}
                className="w-full h-10 px-3 border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none text-sm bg-white font-medium"
              />
            </div>

            {/* Supplier Dropdown with Quick Add button */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1 flex items-center justify-between">
                <span>
                  Supplier Name (সরবরাহকারী) <span className="text-rose-500">*</span>
                </span>
                <button
                  type="button"
                  onClick={() => setIsQuickSupplierOpen(true)}
                  className="text-[#3c8dbc] hover:text-[#367fa9] flex items-center text-xs font-bold cursor-pointer"
                  title="Quick Add New Supplier"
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
                    setFormData((prev) => ({
                      ...prev,
                      supplierId: e.target.value,
                      supplierName: supp ? supp.name || supp.supplierName : "",
                    }));
                  }}
                  required
                  disabled={!formData.warehouseId}
                  className="w-full h-10 px-3 border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none text-sm bg-white font-medium disabled:bg-gray-100"
                >
                  <option value="">{formData.warehouseId ? "-Select Supplier-" : "-আগে গুদাম নির্বাচন করুন (Select warehouse first)-"}</option>
                  {suppliers?.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.name || s.supplierName} (Due: ৳
                      {((s.openingBalance || 0) + (s.purchaseDue || 0)).toLocaleString()})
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

            {/* Purchase Date */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Purchase Date (তারিখ) <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                name="purchaseDate"
                value={formData.purchaseDate}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, purchaseDate: e.target.value }))
                }
                required
                className="w-full h-10 px-3 border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none text-sm bg-white font-medium"
              />
            </div>

            {/* Purchase Status */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Status <span className="text-rose-500">*</span>
              </label>
              <select
                name="purchaseStatus"
                value={formData.purchaseStatus}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, purchaseStatus: e.target.value }))
                }
                required
                className="w-full h-10 px-3 border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none text-sm bg-white font-medium"
              >
                <option value="Received">Received (মাল গ্রহণ ও স্টক বৃদ্ধি)</option>
                <option value="Pending">Pending (অপেক্ষমাণ)</option>
                <option value="Ordered">Ordered (অর্ডার দেওয়া হয়েছে)</option>
              </select>
            </div>
          </div>

          {/* Supplier Live Balance Breakdown Banner */}
          {selectedSupplier && (
            <div className="bg-gradient-to-r from-amber-50 via-slate-50 to-blue-50 border border-amber-200 rounded-md p-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-600 font-medium">সাবেক বাকি (Previous Due):</span>
                <span className="font-bold text-rose-700">৳{previousDue.toLocaleString()}</span>
              </div>
              <div className="text-slate-300 font-bold">+</div>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-600 font-medium">আজকের বিল (Current Bill):</span>
                <span className="font-bold text-blue-700">৳{currentBill.toLocaleString()}</span>
              </div>
              <div className="text-slate-300 font-bold">-</div>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-600 font-medium">নগদ পরিশোধ (Cash Paid):</span>
                <span className="font-bold text-emerald-700">৳{cashPaid.toLocaleString()}</span>
              </div>
              <div className="text-slate-300 font-bold">=</div>
              <div className="flex items-center gap-1.5 bg-white px-3 py-1 rounded border border-gray-200 shadow-2xs">
                <span className="text-slate-800 font-bold">সর্বমোট মহাজন পাওনা (Net Payable):</span>
                <span className="font-bold text-purple-800 text-sm">৳{netPayable.toLocaleString()}</span>
              </div>
            </div>
          )}
        </div>

        {/* Quick Item Clicker Panel (POS-style No-Type Item Selection) */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
          <div className="bg-gradient-to-r from-blue-50 to-indigo-50/40 px-4 py-3 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-2">
              <div className="p-1.5 bg-[#00a2d3] text-white rounded">
                <Grid className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-gray-800 flex items-center gap-2">
                  <span>Quick Item Clicker (ক্লিক করে সহজে পণ্য ক্রয় করুন)</span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                    {clickerItems.length} items
                  </span>
                </h3>
                <p className="text-xs text-gray-500">
                  ক্রয়ের জন্য পণ্যের কার্ডে ক্লিক করুন — স্টক ও ক্রয়মূল্য নিচে প্রদর্শিত হচ্ছে
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={clickerSearch}
                  onChange={(e) => setClickerSearch(e.target.value)}
                  placeholder="Filter clicker..."
                  className="text-xs pl-8 pr-2.5 py-1.5 border border-gray-300 rounded-md bg-white focus:outline-none focus:ring-1 focus:ring-[#00a2d3] w-36 sm:w-48"
                />
                {clickerSearch && (
                  <button
                    type="button"
                    onClick={() => setClickerSearch("")}
                    className="absolute right-2 top-2 text-gray-400 hover:text-gray-600 text-xs"
                  >
                    ×
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowQuickClicker(!showQuickClicker)}
                className="px-2.5 py-1.5 text-xs text-gray-600 bg-white border border-gray-200 hover:bg-gray-100 rounded-md font-medium flex items-center gap-1 shadow-2xs cursor-pointer"
              >
                {showQuickClicker ? (
                  <>
                    <span>Collapse</span>
                    <ChevronUp className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    <span>Expand</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>

          {showQuickClicker && (
            <div className="p-3 space-y-3">
              {/* Category Tabs */}
              <ScrollTabs className="gap-1.5 pb-1">
                {categoryTabs.map((tab) => {
                  const isActive = clickerCategory === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      data-active={isActive}
                      onClick={() => setClickerCategory(tab.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 ${
                        isActive
                          ? "bg-[#337ab7] text-white shadow-xs"
                          : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                      }`}
                    >
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </ScrollTabs>

              {/* Items Grid */}
              {clickerItems.length === 0 ? (
                <div className="py-6 text-center text-gray-400 text-xs">
                  কোনো পণ্য পাওয়া যায়নি (No items in this category)
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 max-h-64 overflow-y-auto pr-1">
                  {clickerItems.map((item) => {
                    const addedQty = selectedItemMap[String(item._id)] || 0;
                    const pPrice = Number(item.purchasePrice || item.priceWithoutTax || 0);
                    const stock = warehouseStockOf(item);

                    return (
                      <button
                        key={item._id}
                        type="button"
                        onClick={() => handleSelectItem(item)}
                        className={`relative text-left p-2.5 rounded-lg border transition duration-150 cursor-pointer flex flex-col justify-between group ${
                          addedQty > 0
                            ? "bg-blue-50/60 border-blue-400 ring-1 ring-blue-300 shadow-xs"
                            : "bg-white border-gray-200 hover:border-blue-400 hover:shadow-md"
                        }`}
                      >
                        <div className="flex items-center justify-between w-full mb-1">
                          <span className="text-[10px] text-gray-400 font-mono truncate max-w-[70px]">
                            {item.itemCode || "ITEM"}
                          </span>
                          {addedQty > 0 ? (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-600 text-white flex items-center gap-0.5 shadow-2xs">
                              <Check className="w-2.5 h-2.5" />
                              {addedQty}
                            </span>
                          ) : (
                            <span className="text-[10px] px-1.5 py-0.5 rounded font-medium bg-gray-100 text-gray-600">
                              স্টক: {stock}
                            </span>
                          )}
                        </div>

                        <div className="text-xs font-bold text-gray-800 line-clamp-2 leading-snug mb-1.5 group-hover:text-blue-600">
                          {item.name || item.itemName}
                        </div>

                        <div className="flex items-center justify-between pt-1 border-t border-gray-100 text-[11px]">
                          <span className="text-cyan-700 font-bold">
                            ৳{pPrice.toLocaleString()}
                          </span>
                        </div>
                        <div className="mt-1 text-[10px] text-gray-500 leading-tight truncate" title="Brand • Category">
                          {item.brandId?.name || "No Brand"} • {item.categoryId?.name || "No Category"}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Item Search Bar */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
          <div className="relative" ref={searchRef}>
            <div className="flex items-center border border-gray-300 rounded-md focus-within:ring-2 focus-within:ring-cyan-500 focus-within:border-cyan-500 bg-white">
              <span className="pl-3 text-gray-400">
                <Search className="w-4 h-4" />
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={handleSearchChange}
                placeholder="Item Name / Barcode / Itemcode (দ্রুত পণ্য খুঁজুন...)"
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

            {/* Instant Search Results Dropdown */}
            {isSearching && searchResults.length > 0 && (
              <div className="absolute left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-xl z-50 max-h-60 overflow-y-auto divide-y divide-gray-100">
                {searchResults.map((item) => (
                  <div
                    key={item._id}
                    onClick={() => handleSelectItem(item)}
                    className="p-3 hover:bg-cyan-50 cursor-pointer flex items-center justify-between text-xs transition"
                  >
                    <div>
                      <div className="font-semibold text-gray-900 flex items-center gap-1.5">
                        <span>{item.name || item.itemName}</span>
                        <span className="text-xs px-1.5 py-0.2 bg-gray-100 text-gray-600 rounded">
                          {item.businessType}
                        </span>
                      </div>
                      <div className="text-xs text-gray-500 flex items-center space-x-2 mt-0.5">
                        <span>Code: {item.itemCode || "-"}</span>
                        <span>•</span>
                        <span>Brand: {item.brandId?.name || "-"}</span>
                        <span>•</span>
                        <span>Category: {item.categoryId?.name || "-"}</span>
                        <span>•</span>
                        <span>Previous Stock: {warehouseStockOf(item)}</span>
                        {item.lotNumber && (
                          <>
                            <span>•</span>
                            <span>Lot: {item.lotNumber}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-cyan-700">
                        ৳ {(item.purchasePrice || item.priceWithoutTax || 0).toLocaleString()}
                      </div>
                      <div className="text-xs text-gray-400">Click to add</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Dynamic Line Items Table */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-x-auto">
          <TableScroll stickyFirst headBg="#2c3e50"><table className="w-full text-left text-xs border-collapse min-w-[1180px]">
            <thead className="bg-[#2c3e50] text-white font-semibold">
              <tr>
                <th className="px-3 py-2.5">Item Name</th>
                <th className="px-3 py-2.5 w-28">Brand</th>
                <th className="px-3 py-2.5 w-28">Category</th>
                <th className="px-3 py-2.5 w-28 text-center">Previous Stock</th>
                <th className="px-3 py-2.5 w-28 text-center">Quantity</th>
                <th className="px-3 py-2.5 w-28 text-right">Purchase Price</th>
                <th className="px-3 py-2.5 w-24 text-right">Discount</th>
                <th className="px-3 py-2.5 w-28">Lot No</th>
                <th className="px-3 py-2.5 w-32">Expiry Date</th>
                <th className="px-3 py-2.5 w-24 text-right">Unit Cost</th>
                <th className="px-3 py-2.5 w-28 text-right">Total Amount</th>
                <th className="px-2 py-2.5 w-12 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {lineItems.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-8 text-center text-gray-400">
                    <Package className="w-8 h-8 mx-auto text-gray-300 mb-1" />
                    Please search and select items from above to add to this purchase.
                  </td>
                </tr>
              ) : (
                lineItems.map((row, idx) => {
                  const meta = rowMeta(row);
                  return (
                  <tr key={idx} className="hover:bg-gray-50/80">
                    {/* Item Name (+ previous stock right under it) */}
                    <td className="px-3 py-2 font-medium text-gray-800">
                      <div>{row.itemName}</div>
                      <div className="text-xs text-gray-500 font-mono">{row.itemCode}</div>
                      <div className="text-[11px] font-semibold text-amber-700">
                        আগের স্টক (Previous Stock): {meta.previousStock.toLocaleString()}
                      </div>
                    </td>

                    {/* Brand */}
                    <td className="px-3 py-2 text-gray-700">{meta.brand}</td>

                    {/* Category */}
                    <td className="px-3 py-2 text-gray-700">{meta.category}</td>

                    {/* Previous Stock Quantity */}
                    <td className="px-3 py-2 text-center font-bold text-amber-700 tabular-nums">
                      {meta.previousStock.toLocaleString()}
                    </td>

                    {/* Quantity with +/- buttons */}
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

                    {/* Purchase Price */}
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

                    {/* Discount */}
                    <td className="px-2 py-2 text-right">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={row.discount}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => updateLineItem(idx, "discount", e.target.value)}
                        className="w-20 px-2 py-1 border border-gray-300 rounded text-right text-xs focus:ring-1 focus:ring-cyan-500"
                      />
                    </td>

                    {/* Lot Number */}
                    <td className="px-2 py-2">
                      <input
                        type="text"
                        value={row.lotNumber || ""}
                        onChange={(e) => updateLineItem(idx, "lotNumber", e.target.value)}
                        placeholder="Lot #"
                        className="w-24 px-2 py-1 border border-gray-300 rounded text-xs font-mono"
                      />
                    </td>

                    {/* Expiry Date */}
                    <td className="px-2 py-2">
                      <input
                        type="date"
                        required
                        value={row.expiryDate || ""}
                        onChange={(e) => updateLineItem(idx, "expiryDate", e.target.value)}
                        className="w-28 px-1.5 py-1 border border-gray-300 rounded text-xs"
                      />
                    </td>

                    {/* Unit Cost */}
                    <td className="px-3 py-2 text-right font-semibold text-gray-700">
                      ৳ {(row.unitCost || 0).toLocaleString()}
                    </td>

                    {/* Total Amount */}
                    <td className="px-3 py-2 text-right font-bold text-cyan-800">
                      ৳ {(row.totalAmount || 0).toLocaleString()}
                    </td>

                    {/* Remove Action */}
                    <td className="px-2 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(idx)}
                        className="p-1 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded"
                        title="Remove Item"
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

        {/* Bottom 2-Column Calculation Panel matching screenshot purchases-1.png */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Left Column: Totals & Charges */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 space-y-3">
            <div className="flex justify-between items-center py-1 border-b border-gray-100">
              <span className="font-semibold text-gray-700">Total Quantities</span>
              <span className="font-bold text-gray-900 text-sm">{totalQuantities}</span>
            </div>

            <div>
              <label className="block text-gray-600 font-medium mb-1">Other Charges (অন্যান্য খরচ)</label>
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

            <div className="grid grid-cols-2 gap-3 items-center">
              <div>
                <label className="block text-gray-600 font-medium mb-1">Discount on All</label>
                <input
                  type="number"
                  step="any"
                  value={formData.discountOnAll}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, discountOnAll: e.target.value }))
                  }
                  className="w-full px-3 py-1.5 border border-gray-300 rounded text-xs"
                />
              </div>
              <div>
                <label className="block text-gray-600 font-medium mb-1">Discount Type</label>
                <select
                  value={formData.discountOnAllType}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, discountOnAllType: e.target.value }))
                  }
                  className="w-full px-3 py-1.5 border border-gray-300 rounded text-xs"
                >
                  <option value="Fixed">Fixed (৳)</option>
                  <option value="Percentage">Percentage (%)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-gray-600 font-medium mb-1">Note</label>
              <textarea
                rows={2}
                value={formData.note}
                onChange={(e) => setFormData((prev) => ({ ...prev, note: e.target.value }))}
                placeholder="Purchase remarks or supplier delivery notes"
                className="w-full px-3 py-1.5 border border-gray-300 rounded text-xs"
              />
            </div>
          </div>

          {/* Right Column: Live Summary Box matching purchases-1.png */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 flex flex-col justify-between">
            <div className="space-y-2 text-xs divide-y divide-gray-100">
              <div className="flex justify-between py-1.5">
                <span className="text-gray-600">Subtotal</span>
                <span className="font-semibold text-gray-800">৳ {subtotal.toLocaleString()}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-gray-600">Other Charges (+ Tax)</span>
                <span className="font-semibold text-gray-800">
                  ৳ {totalOtherCharges.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-gray-600">Discount on All</span>
                <span className="font-semibold text-rose-600">
                  - ৳ {discountOnAllAmount.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between items-center py-1.5">
                <span className="text-gray-600">Round Off</span>
                <input
                  type="number"
                  step="any"
                  value={formData.roundOff}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, roundOff: e.target.value }))
                  }
                  className="w-24 px-2 py-1 border border-gray-300 rounded text-right text-xs"
                />
              </div>
              <div className="flex justify-between py-3 bg-[#e8f4f8] px-3 rounded text-sm font-bold text-gray-900 border border-[#bce2ed]">
                <span className="text-[#008cb6]">Grand Total</span>
                <span className="text-[#008cb6] text-base">৳ {grandTotal.toLocaleString()}</span>
              </div>
            </div>

            {/* Make Payment section at the bottom */}
            <div className="mt-4 pt-3 border-t border-gray-200 bg-gray-50 p-3 rounded space-y-2">
              <div className="flex items-center justify-between font-bold text-gray-800">
                <span>Make Payment (বিল পরিশোধ)</span>
                <button
                  type="button"
                  onClick={handlePayFull}
                  className="text-xs font-semibold text-cyan-600 hover:text-cyan-700 bg-white px-2 py-0.5 rounded border border-gray-300"
                >
                  Pay Full Amount
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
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
                    placeholder="0.00 (0 for full due)"
                    className="w-full px-2.5 py-1.5 border border-gray-300 rounded text-xs font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs text-gray-600 mb-0.5">Payment Type</label>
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
                    className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs bg-white"
                  >
                    <option value="">Cash</option>
                    {paymentTypes?.map((pt) => (
                      <option key={pt._id} value={pt._id}>
                        {pt.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-gray-600 mb-0.5">Account</label>
                  <select
                    value={formData.accountId}
                    onChange={(e) => {
                      const acc = accounts?.find((a) => a._id === e.target.value);
                      setFormData((prev) => ({
                        ...prev,
                        accountId: e.target.value,
                        accountName: acc ? acc.accountName : "",
                      }));
                    }}
                    className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs bg-white"
                  >
                    <option value="">-Select-</option>
                    {accounts?.map((acc) => (
                      <option key={acc._id} value={acc._id}>
                        {acc.accountName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <input
                  type="text"
                  value={formData.paymentNote}
                  onChange={(e) =>
                    setFormData((prev) => ({ ...prev, paymentNote: e.target.value }))
                  }
                  placeholder="Payment note / TrxID / Ref"
                  className="w-full px-2.5 py-1 border border-gray-300 rounded text-xs"
                />
              </div>

              <div className="flex justify-between text-xs pt-1">
                <span className="text-gray-500">
                  Calculated Due:{" "}
                  <strong className="text-rose-600">
                    ৳ {Math.max(0, grandTotal - (Number(formData.paidAmount) || 0)).toLocaleString()}
                  </strong>
                </span>
                <span className="text-gray-500">
                  Status:{" "}
                  <span className="font-semibold text-emerald-700">
                    {(Number(formData.paidAmount) || 0) >= grandTotal && grandTotal > 0
                      ? "Paid"
                      : (Number(formData.paidAmount) || 0) > 0
                      ? "Partial"
                      : "Unpaid (Baki)"}
                  </span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Existing Payments (When Editing) */}
        {isEdit && existingPayments.length > 0 && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 space-y-2">
            <h4 className="font-bold text-gray-800 text-xs">Previous Payments Information</h4>
            <div className="overflow-x-auto">
              <TableScroll><table className="w-full text-xs text-left">
                <thead className="bg-gray-100 text-gray-600">
                  <tr>
                    <th className="px-3 py-1.5">Date</th>
                    <th className="px-3 py-1.5">Code</th>
                    <th className="px-3 py-1.5">Type</th>
                    <th className="px-3 py-1.5 text-right">Amount</th>
                    <th className="px-3 py-1.5">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {existingPayments.map((p, i) => (
                    <tr key={i} className="hover:bg-gray-50">
                      <td className="px-3 py-1.5">
                        {new Date(p.paymentDate).toLocaleDateString()}
                      </td>
                      <td className="px-3 py-1.5 font-mono">{p.paymentCode}</td>
                      <td className="px-3 py-1.5">{p.paymentTypeName || "Cash"}</td>
                      <td className="px-3 py-1.5 text-right font-bold text-emerald-600">
                        ৳ {(p.amount || 0).toLocaleString()}
                      </td>
                      <td className="px-3 py-1.5 text-gray-500">{p.note || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table></TableScroll>
            </div>
          </div>
        )}

        {/* Bottom Actions matching AdminLTE style */}
        <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-4 border-t border-[#d2d6de]">
          <button
            type="submit"
            disabled={loading}
            className="w-full sm:w-auto min-w-[150px] py-2.5 px-6 bg-[#00a65a] hover:bg-[#008d4c] text-white font-semibold rounded shadow-xs transition flex items-center justify-center space-x-2 text-sm sm:text-base disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{loading ? "Saving..." : isEdit ? "Update Purchase" : "Save Purchase"}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate("/purchases")}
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

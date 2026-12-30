import React, { useState, useEffect, useRef } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import ScrollTabs from "../../components/common/ScrollTabs.jsx";
import { playAddItemSound } from "../../utils/addItemSound.js";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate, useParams } from "react-router-dom";
import {
  createSale,
  updateSale,
  fetchSaleById,
  clearSelectedSale,
  fetchQuotationById,
} from "../../store/slices/salesSlice.js";
import { fetchWarehouses, fetchCategories, fetchTaxes, fetchPaymentTypes } from "../../store/slices/catalogSlice.js";
import { fetchCustomers } from "../../store/slices/partySlice.js";
import { sendSmsMessage } from "../../store/slices/settingsSlice.js";
import { compareByExpiry, stockBatches, daysToExpiry } from "../../utils/expiry.js";
import { fetchItems } from "../../store/slices/inventorySlice.js";
import { fetchAccounts } from "../../store/slices/accountSlice.js";
import { FROM_BALANCE, isAdjustmentPayment } from "../../utils/salePaymentType.js";
import { partyBalanceParts } from "../../utils/balanceUtils.js";
import QuickCustomerModal from "./QuickCustomerModal.jsx";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import toast from "react-hot-toast";
import {
  Barcode,
  Plus,
  Minus,
  Trash2,
  Save,
  X,
  UserPlus,
  HelpCircle,
  FileText,
  Search,
  CheckSquare,
  Square,
  Calculator,
  Grid,
  ChevronDown,
  ChevronUp,
  Check,
} from "lucide-react";
import { todayBD, bdDate } from "../../utils/bdTime.js";

export default function SalesForm() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { id } = useParams();
  // Price Estimate (Quote) is switched off: a ?quotationId= link no longer loads a quote into the sale
  // (the conversion code below stays inert; the server also refuses quotationId)
  const quotationId = null;
  const isEdit = Boolean(id);

  const { activeBusiness } = useSelector((state) => state.business);
  const catalogState = useSelector((state) => state.catalog);
  const partyState = useSelector((state) => state.party);
  const inventoryState = useSelector((state) => state.inventory);
  const accountState = useSelector((state) => state.account);
  const { selectedSale, salesLoading } = useSelector((state) => state.sales);

  const warehouses = Array.isArray(catalogState?.warehouses) ? catalogState.warehouses : [];
  const categories = Array.isArray(catalogState?.categories) ? catalogState.categories : [];
  const taxes = Array.isArray(catalogState?.taxes) ? catalogState.taxes : [];
  const paymentTypes = Array.isArray(catalogState?.paymentTypes) ? catalogState.paymentTypes : [];
  const allCustomers = Array.isArray(partyState?.customers)
    ? partyState.customers
    : Array.isArray(partyState?.customers?.customers)
      ? partyState.customers.customers
      : [];
  const { user: authUser } = useSelector((state) => state.auth);
  const authRole = String(authUser?.roleName || authUser?.role?.roleName || "").toLowerCase().trim();
  // ONE warehouse rule (hooks/useWarehouseScope): Manager locked to own warehouse
  const { lockedId: managerWarehouseId, isLocked: isManager, soleWarehouseId } = useWarehouseScope();

  const allItems = Array.isArray(inventoryState?.items)
    ? inventoryState.items
    : Array.isArray(inventoryState?.items?.items)
      ? inventoryState.items.items
      : [];
  const accounts = Array.isArray(accountState?.accounts) ? accountState.accounts : [];

  const [isQuickCustomerOpen, setIsQuickCustomerOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const searchRef = useRef(null);
  useEffect(() => {
    const onDocClick = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) setShowDropdown(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  // Form State
  const [warehouseId, setWarehouseId] = useState(managerWarehouseId);

  // Managers only see products belonging to the selected (their own) warehouse
  const items = React.useMemo(() => {
    const target = String(warehouseId || managerWarehouseId || "");
    if (!target) return [];
    return allItems
      .filter((it) => {
        const direct = String(it.warehouseId?._id || it.warehouseId || "");
        if (direct === target) return true;
        return (it.warehouseStocks || []).some(
          (ws) => String(ws.warehouseId?._id || ws.warehouseId || "") === target
        );
      })
      // Expiry-first: earliest remaining batch expiry on top, non-expiry products last
      .sort(compareByExpiry(target));
  }, [allItems, warehouseId, managerWarehouseId]);

  // Stock of an item inside the selected warehouse only
  const warehouseStockOf = (it) => {
    const target = String(warehouseId || managerWarehouseId || "");
    const ws = (it.warehouseStocks || []).find(
      (w) => String(w.warehouseId?._id || w.warehouseId || "") === target
    );
    return ws ? Number(ws.quantity) || 0 : 0;
  };
  const [customerId, setCustomerId] = useState("");
  // D3: only customers of the selected warehouse (the current one is kept visible on an old memo)
  const customers = React.useMemo(
    () =>
      warehouseId
        ? allCustomers.filter(
          (c) => String(c.warehouseId?._id || c.warehouseId || "") === String(warehouseId) || String(c._id) === String(customerId)
        )
        : [],
    [allCustomers, warehouseId, customerId]
  );
  const [salesDate, setSalesDate] = useState(todayBD());
  const [dueDate, setDueDate] = useState("");
  const [challanNote, setChallanNote] = useState("");
  const [salesStatus, setSalesStatus] = useState("Final");
  const [referenceNo, setReferenceNo] = useState("");
  const [selectedItems, setSelectedItems] = useState([]);

  // Quick Section 1: Baby Chick (১ দিনের বাচ্চা)
  const [showBabyChickSection, setShowBabyChickSection] = useState(false);
  const [babyChickType, setBabyChickType] = useState("১ দিনের সোনালী বাচ্চা");
  const [babyChickCustom, setBabyChickCustom] = useState(""); // optional free-text breed (overrides the list)
  const [babyChickPieces, setBabyChickPieces] = useState("");
  const [babyChickRate, setBabyChickRate] = useState("");

  // Quick Section 2: Ready Bird Buyback from Farmer (মুরগী বিক্রয় জমা)
  const [showBirdBuyback, setShowBirdBuyback] = useState(false);
  const [birdPieces, setBirdPieces] = useState("");
  const [birdWeightKg, setBirdWeightKg] = useState("");
  const [birdRate, setBirdRate] = useState("");
  const [birdNote, setBirdNote] = useState("");

  // Charges & Discounts
  const [otherCharges, setOtherCharges] = useState(0);
  const [transportFare, setTransportFare] = useState(0);
  const [otherChargesTaxId, setOtherChargesTaxId] = useState("");
  const [discountOnAll, setDiscountOnAll] = useState(0);
  const [discountOnAllType, setDiscountOnAllType] = useState("Fixed");
  const [roundOff, setRoundOff] = useState(0);
  const [note, setNote] = useState("");
  const [sendSms, setSendSms] = useState(false);

  // PDF Visibility Option
  const [showBalanceOnPdf, setShowBalanceOnPdf] = useState(false); // OFF by default on a new memo

  // Payment Section
  const [showPaymentAdjustment, setShowPaymentAdjustment] = useState(false);
  const [paidAmount, setPaidAmount] = useState(0);
  const [paymentTypeId, setPaymentTypeId] = useState("");
  const [paymentTypeName, setPaymentTypeName] = useState("Cash");
  // Invoice Payment Method: only "From Balance" exists (client rule). A cash / bank / bKash amount
  // entered in the Payment / Adjustment section makes the memo's Payment Type "<Method> / From Balance".
  const paymentDefaultedRef = useRef(false);
  const [accountId, setAccountId] = useState("");
  const [accountName, setAccountName] = useState("");
  const [paymentNote, setPaymentNote] = useState("");

  // Previous payments when editing
  const [previousPayments, setPreviousPayments] = useState([]);

  // Load prerequisites
  useEffect(() => {
    dispatch(fetchWarehouses());
    dispatch(fetchCategories({ businessType: activeBusiness }));
    dispatch(fetchTaxes());
    dispatch(fetchPaymentTypes());
    dispatch(fetchItems({ businessType: activeBusiness, limit: 1000 }));
    dispatch(fetchAccounts({ businessType: activeBusiness }));
  }, [dispatch, activeBusiness]);

  // Customers of the selected warehouse only
  useEffect(() => {
    if (warehouseId) dispatch(fetchCustomers({ businessType: activeBusiness, withLedger: true, warehouseId }));
  }, [dispatch, activeBusiness, warehouseId]);

  // Usable cashboxes for the selected warehouse, most specific first:
  //   1. Active account bound to this warehouse
  //   2. Active company-wide account (no warehouse)
  //   3. any other active account the user can see (the server applies the same fallback)
  const isActiveAccount = (a) => String(a?.status || "Active").toLowerCase() === "active";
  const accountWarehouseOf = (a) => String(a?.warehouseId?._id || a?.warehouseId || "");
  // Super Admin sees every company's cashboxes: only offer the selected warehouse's company
  const isSuperRole = authRole === "super admin" || authRole === "superadmin";
  const selectedWarehouse = warehouses.find((w) => String(w._id) === String(warehouseId));
  const warehouseCompany = String(selectedWarehouse?.adminId?._id || selectedWarehouse?.adminId || "");
  const sameCompany = (a) =>
    !isSuperRole || !selectedWarehouse || String(a?.adminId?._id || a?.adminId || "") === warehouseCompany;
  const activeAccounts = accounts.filter(isActiveAccount).filter(sameCompany);
  const exactAccounts = activeAccounts.filter((a) => warehouseId && accountWarehouseOf(a) === String(warehouseId));
  const companyWideAccounts = activeAccounts.filter((a) => !accountWarehouseOf(a));
  // Never another warehouse's cashbox (the server refuses it as well)
  const usableAccounts = exactAccounts.length ? exactAccounts : companyWideAccounts;

  // Set default account (re-evaluated when the warehouse changes; a single account is auto-selected)
  useEffect(() => {
    if (usableAccounts.length === 0) return;
    const stillValid = accountId && usableAccounts.some((a) => String(a._id) === String(accountId));
    if (stillValid) return;
    if (isEdit && accountId) return; // keep the account of an existing invoice
    const def =
      usableAccounts.find((a) => a.accountName?.toLowerCase().includes("cash")) || usableAccounts[0];
    if (def) {
      setAccountId(def._id);
      setAccountName(def.accountName);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts, warehouseId, accountId, isEdit]);

  // Default warehouse: a Manager's own one, or the ONLY warehouse - never "the first of several"
  useEffect(() => {
    if (isManager) {
      if (warehouseId !== managerWarehouseId && !isEdit) setWarehouseId(managerWarehouseId);
      return;
    }
    if (!warehouseId && !isEdit && !quotationId && soleWarehouseId) setWarehouseId(soleWarehouseId);
  }, [warehouseId, isManager, managerWarehouseId, isEdit, quotationId, soleWarehouseId]);

  // Changing the warehouse starts the memo again: its customer and products belong to the old one
  const changeWarehouse = (next) => {
    if (String(next || "") === String(warehouseId || "")) return;
    setWarehouseId(next);
    setCustomerId("");
    setSelectedItems([]);
  };

  // Payment method options. Company payment types come first; Cash / bKash / Nagad / Bank are
  // always offered even when they were not created under Settings > Payment Types.
  const methodOptions = (() => {
    const opts = paymentTypes.map((pt) => ({ value: String(pt._id), id: String(pt._id), name: pt.name || "" }));
    ["Cash", "bKash", "Nagad", "Bank"].forEach((name) => {
      const exists = opts.some((o) => o.name.toLowerCase().includes(name.toLowerCase()));
      if (!exists) opts.push({ value: `name:${name}`, id: "", name });
    });
    return opts;
  })();
  // The <select> value for a stored { id, name } pair
  const methodSelectValue = (options, id, name) => {
    if (id && options.some((o) => o.value === String(id))) return String(id);
    const wanted = String(name || "").trim().toLowerCase();
    const byName = options.find((o) => o.name.toLowerCase() === wanted) || options.find((o) => wanted && o.name.toLowerCase().includes(wanted));
    return byName ? byName.value : options[0]?.value || "";
  };
  const pickMethod = (options, value) => options.find((o) => o.value === value) || null;

  // Set default payment type
  useEffect(() => {
    if (paymentTypes.length > 0 && !paymentTypeId && !paymentDefaultedRef.current) {
      paymentDefaultedRef.current = true;
      const def = paymentTypes.find((pt) => pt.name?.toLowerCase().includes("cash")) || paymentTypes[0];
      if (def) {
        setPaymentTypeId(def._id);
        setPaymentTypeName(def.name);
      }
    }
  }, [paymentTypes, paymentTypeId]);

  // Handle Edit Mode or Quotation Conversion Mode
  useEffect(() => {
    if (isEdit && id) {
      dispatch(fetchSaleById(id));
    } else {
      dispatch(clearSelectedSale());
    }
  }, [dispatch, isEdit, id]);

  useEffect(() => {
    if (quotationId && !isEdit) {
      dispatch(fetchQuotationById(quotationId))
        .unwrap()
        .then((quotation) => {
          if (quotation) {
            if (quotation.warehouseId?._id) setWarehouseId(quotation.warehouseId._id);
            if (quotation.customerId?._id) setCustomerId(quotation.customerId._id);
            setReferenceNo(quotation.referenceNo || quotation.quotationCode || "");
            setOtherCharges(quotation.otherCharges || 0);
            setOtherChargesTaxId(
              quotation.otherChargesTaxId?._id || quotation.otherChargesTaxId || ""
            );
            setDiscountOnAll(quotation.discountOnAll || 0);
            setDiscountOnAllType(quotation.discountOnAllType || "Fixed");
            setRoundOff(quotation.roundOff || 0);
            setNote(quotation.note || `Converted from quotation ${quotation.quotationCode}`);

            if (quotation.items && quotation.items.length > 0) {
              const mapped = quotation.items.map((it) => ({
                itemId: it.itemId?._id || it.itemId,
                itemName: it.itemName,
                itemCode: it.itemCode || "",
                unitName: it.unitName || "Piece",
                lotNumber: "",
                expiryDate: null,
                availableStock: 100,
                quantity: it.quantity || 1,
                unitPrice: it.unitPrice || 0,
                discountType: it.discountType || "Percentage",
                discount: it.discount || 0,
                discountPerQty: it.discountPerQty || 0,
                isBabyChick: Boolean(it.isBabyChick),
                categoryName: it.categoryName || "",
                taxId: it.taxId?._id || it.taxId || null,
                taxPercentage: it.taxPercentage || 0,
                taxName: it.taxName || "",
                taxAmount: it.taxAmount || 0,
                unitCost: it.unitPrice || 0,
                totalAmount: it.totalAmount || 0,
              }));
              setSelectedItems(mapped);
            }
            toast.success(`Quotation ${quotation.quotationCode} loaded into sales entry!`);
          }
        })
        .catch(() => {
          toast.error("Failed to load quotation details");
        });
    }
  }, [quotationId, isEdit, dispatch]);

  useEffect(() => {
    if (isEdit && selectedSale) {
      setWarehouseId(selectedSale.warehouseId?._id || selectedSale.warehouseId || "");
      setCustomerId(selectedSale.customerId?._id || selectedSale.customerId || "");
      setSalesDate(
        selectedSale.salesDate
          ? bdDate(selectedSale.salesDate)
          : todayBD()
      );
      setDueDate(
        selectedSale.dueDate
          ? bdDate(selectedSale.dueDate)
          : ""
      );
      setChallanNote(selectedSale.challanNote || "");
      setSalesStatus(selectedSale.salesStatus || "Final");
      setReferenceNo(selectedSale.referenceNo || "");
      setOtherCharges(selectedSale.otherCharges || 0);
      setTransportFare(selectedSale.transportFare || 0);
      setOtherChargesTaxId(
        selectedSale.otherChargesTaxId?._id || selectedSale.otherChargesTaxId || ""
      );
      setDiscountOnAll(selectedSale.discountOnAll || 0);
      setDiscountOnAllType(selectedSale.discountOnAllType || "Fixed");
      setRoundOff(selectedSale.roundOff || 0);
      setNote(selectedSale.note || "");
      setSendSms(selectedSale.sendSms || false);
      setShowBalanceOnPdf(selectedSale.showBalanceOnPdf !== false);
      if (Number(selectedSale.paidAmount) > 0) setShowPaymentAdjustment(true);

      if (selectedSale.birdBuyback && selectedSale.birdBuyback.enabled) {
        setShowBirdBuyback(true);
        setBirdPieces(selectedSale.birdBuyback.pieces || "");
        setBirdWeightKg(selectedSale.birdBuyback.weightKg || "");
        setBirdRate(selectedSale.birdBuyback.rate || "");
        setBirdNote(selectedSale.birdBuyback.note || "");
      }

      setSelectedItems(
        (selectedSale.items || []).map((it) => ({
          ...it,
          itemId: it.itemId?._id || it.itemId,
          discountPerQty: it.discountPerQty || 0,
          isBabyChick: Boolean(it.isBabyChick),
          categoryName: it.categoryName || "",
        }))
      );
      setPreviousPayments(selectedSale.payments || []);
      if (selectedSale.accountId) setAccountId(selectedSale.accountId);
      if (selectedSale.accountName) setAccountName(selectedSale.accountName);
    }
  }, [isEdit, selectedSale]);

  // Selected Customer details
  const selectedCustomer = (Array.isArray(customers) ? customers : []).find(
    (c) => String(c?._id) === String(customerId)
  );

  // Search Items
  useEffect(() => {
    if (!searchTerm.trim()) {
      // Empty search: keep the expiry-first list available on focus
      setSearchResults(items.slice(0, 30));
      return;
    }
    const term = searchTerm.toLowerCase().trim();
    const filtered = items.filter(
      (item) =>
        (item.name && item.name.toLowerCase().includes(term)) ||
        (item.itemName && item.itemName.toLowerCase().includes(term)) ||
        (item.itemCode && item.itemCode.toLowerCase().includes(term)) ||
        (item.sku && item.sku.toLowerCase().includes(term))
    );
    setSearchResults(filtered.slice(0, 30));
    setShowDropdown(true);
  }, [searchTerm, items]);

  const handleAddItem = (item) => {
    const existingIndex = selectedItems.findIndex(
      (it) => String(it.itemId?._id || it.itemId) === String(item._id)
    );
    if (existingIndex !== -1) {
      const updated = [...selectedItems];
      // Number(): a typed quantity is text ("2"), so "2" + 1 would give 21
      updated[existingIndex].quantity = Number((Number(updated[existingIndex].quantity) + 1).toFixed(2));
      recalculateRow(updated, existingIndex);
      setSelectedItems(updated);
      playAddItemSound();
    } else {
      const price = Number(item.salesPrice || item.price || 0);
      const nearestInStock = stockBatches(item, warehouseId).find((b) => b.expiryDate);
      const taxObj = taxes.find((t) => t._id === item.taxId);
      const taxPercent = taxObj ? taxObj.percentage : 0;
      const taxName = taxObj ? taxObj.name : "";

      const newItem = {
        itemId: item._id,
        itemName: item.name || item.itemName,
        itemCode: item.itemCode || "",
        unitName: item.unit?.name || item.unit || "Piece",
        lotNumber: nearestInStock?.lotNumber || item.lotNumber || item.batchNumber || "",
        expiryDate: nearestInStock?.expiryDate || item.expiryDate || null,
        availableStock: warehouseStockOf(item),
        quantity: 1,
        unitPrice: price,
        discountType: "Percentage",
        discount: 0,
        discountPerQty: 0,
        isBabyChick:
          item.name?.includes("বাচ্চা") ||
          item.itemName?.includes("বাচ্চা") ||
          item.name?.toLowerCase().includes("doc") ||
          false,
        categoryName: item.categoryId?.name || item.category || "",
        taxId: taxObj ? taxObj._id : null,
        taxPercentage: taxPercent,
        taxName,
        taxAmount: 0,
        unitCost: price,
        totalAmount: price,
      };

      const updated = [...selectedItems, newItem];
      recalculateRow(updated, updated.length - 1);
      setSelectedItems(updated);
      playAddItemSound();
    }

    toast.success(`+1 ${item.name || item.itemName}`, {
      id: `quick-add-${item._id}`,
      duration: 1200,
    });
    setSearchTerm("");
    setShowDropdown(false);
  };

  // Quick Item Clicker (POS-style) states
  const [clickerCategory, setClickerCategory] = useState("all");
  const [clickerSearch, setClickerSearch] = useState("");
  const [showQuickClicker, setShowQuickClicker] = useState(true);

  // Map of selected items for instant badge counts on clicker buttons
  const selectedItemMap = React.useMemo(() => {
    const map = {};
    for (const it of selectedItems) {
      if (it && it.itemId) {
        const idKey = String(it.itemId?._id || it.itemId);
        map[idKey] = (map[idKey] || 0) + (Number(it.quantity) || 0);
      }
    }
    return map;
  }, [selectedItems]);

  // Dynamic category tabs for the Quick Clicker
  const categoryTabs = React.useMemo(() => {
    const tabs = [{ id: "all", label: "All Items (সব পণ্য)" }];

    // Add categories from catalogState
    if (categories && categories.length > 0) {
      categories.forEach((cat) => {
        if (cat && cat.name) {
          tabs.push({ id: cat._id, label: cat.name });
        }
      });
    } else {
      // Derive distinct categories from items
      const catMap = new Map();
      items.forEach((it) => {
        const catName = it.categoryId?.name || it.category || it.categoryName;
        const catId = it.categoryId?._id || it.categoryId || catName;
        if (catName && catId && !catMap.has(catId)) {
          catMap.set(catId, catName);
        }
      });
      catMap.forEach((label, id) => {
        tabs.push({ id, label });
      });
    }

    // Ensure common agro categories exist if matching items are present
    const hasFeed = tabs.some(
      (t) => t.label?.toLowerCase().includes("feed") || t.label?.includes("ফিড")
    );
    const hasMedicine = tabs.some(
      (t) =>
        t.label?.toLowerCase().includes("med") ||
        t.label?.includes("ওষুধ") ||
        t.label?.includes("ঔষধ")
    );
    const hasChicks = tabs.some(
      (t) =>
        t.label?.toLowerCase().includes("chick") || t.label?.includes("বাচ্চা")
    );

    if (
      !hasFeed &&
      items.some(
        (it) =>
          (it.name || it.itemName || "").includes("ফিড") ||
          (it.name || it.itemName || "").toLowerCase().includes("feed")
      )
    ) {
      tabs.push({ id: "feed", label: "ফিড (Feed)" });
    }
    if (
      !hasMedicine &&
      items.some(
        (it) =>
          (it.name || it.itemName || "").includes("ওষুধ") ||
          (it.name || it.itemName || "").includes("ঔষধ") ||
          (it.name || it.itemName || "").toLowerCase().includes("med")
      )
    ) {
      tabs.push({ id: "medicine", label: "ওষুধ (Medicine)" });
    }
    if (
      !hasChicks &&
      items.some(
        (it) =>
          (it.name || it.itemName || "").includes("বাচ্চা") ||
          (it.name || it.itemName || "").toLowerCase().includes("chick")
      )
    ) {
      tabs.push({ id: "chicks", label: "১ দিনের বাচ্চা (Chicks)" });
    }

    return tabs;
  }, [categories, items]);

  // Filtered items displayed in the Quick Clicker grid
  const clickerItems = React.useMemo(() => {
    let list = Array.isArray(items) ? items : [];

    // When searching, search globally across all items (name, code, brand, category)
    if (clickerSearch.trim()) {
      const q = clickerSearch.toLowerCase().trim();
      return list.filter(
        (it) =>
          (it.name && it.name.toLowerCase().includes(q)) ||
          (it.itemName && it.itemName.toLowerCase().includes(q)) ||
          (it.itemCode && it.itemCode.toLowerCase().includes(q)) ||
          (it.brandId?.name && it.brandId.name.toLowerCase().includes(q)) ||
          (it.brand && typeof it.brand === "string" && it.brand.toLowerCase().includes(q)) ||
          (it.categoryId?.name && it.categoryId.name.toLowerCase().includes(q)) ||
          (it.category && typeof it.category === "string" && it.category.toLowerCase().includes(q))
      );
    }

    if (clickerCategory !== "all") {
      if (clickerCategory === "feed") {
        list = list.filter((it) => {
          const n = (it.name || it.itemName || "").toLowerCase();
          const c = (it.categoryId?.name || it.category || "").toLowerCase();
          return (
            n.includes("ফিড") ||
            n.includes("feed") ||
            c.includes("ফিড") ||
            c.includes("feed")
          );
        });
      } else if (clickerCategory === "medicine") {
        list = list.filter((it) => {
          const n = (it.name || it.itemName || "").toLowerCase();
          const c = (it.categoryId?.name || it.category || "").toLowerCase();
          return (
            n.includes("ওষুধ") ||
            n.includes("ঔষধ") ||
            n.includes("med") ||
            c.includes("ওষুধ") ||
            c.includes("med")
          );
        });
      } else if (clickerCategory === "chicks") {
        list = list.filter((it) => {
          const n = (it.name || it.itemName || "").toLowerCase();
          const c = (it.categoryId?.name || it.category || "").toLowerCase();
          return (
            n.includes("বাচ্চা") ||
            n.includes("chick") ||
            c.includes("বাচ্চা") ||
            c.includes("chick")
          );
        });
      } else {
        list = list.filter((it) => {
          const cId = it.categoryId?._id || it.categoryId;
          const cName = it.categoryId?.name || it.category;
          return String(cId) === String(clickerCategory) || cName === clickerCategory;
        });
      }
    }

    return list;
  }, [items, clickerCategory, clickerSearch]);

  // Quick Add Baby Chick
  const handleAddBabyChickenQuick = () => {
    const pieces = Number(babyChickPieces) || 0;
    const rate = Number(babyChickRate) || 0;
    if (pieces <= 0 || rate <= 0) {
      toast.error("বাচ্চার পিস ও সঠিক দর উল্লেখ করুন");
      return;
    }

    const chickName = babyChickCustom.trim() || babyChickType.trim() || "১ দিনের বাচ্চা (DOC)";

    // Baby chicks are NON-STOCK: sold live, never held as inventory. The line carries no product id
    // (itemId: null) - it is a normal invoice line (qty x rate, totals, dues, ledger) with no stock
    // check or FEFO deduction. The server treats a flagged line with no real product as non-stock.
    const lineTotal = pieces * rate;
    const newDocRow = {
      itemId: null,
      itemName: chickName,
      itemCode: "DOC-CHICK",
      unitName: "Piece",
      lotNumber: "",
      expiryDate: null,
      availableStock: 0,
      quantity: pieces,
      unitPrice: rate,
      discountType: "Percentage",
      discount: 0,
      discountPerQty: 0,
      isBabyChick: true,
      categoryName: "Baby Chick (বাচ্চা)",
      taxId: null,
      taxPercentage: 0,
      taxName: "",
      taxAmount: 0,
      unitCost: rate,
      totalAmount: lineTotal,
    };

    setSelectedItems((prev) => [...prev, newDocRow]);
    toast.success(`🐥 ${pieces} পিস ${chickName} টেবিলে যোগ করা হয়েছে!`);
    setBabyChickPieces("");
    setBabyChickCustom("");
  };

  const handleRowChange = (index, field, value) => {
    const updated = [...selectedItems];
    updated[index][field] = value;
    recalculateRow(updated, index);
    setSelectedItems(updated);
  };

  // Recalculate row with Discount per Quantity support
  const recalculateRow = (rows, index) => {
    const row = rows[index];
    const qty = Number(row.quantity) || 0;
    const price = Number(row.unitPrice) || 0;
    const discPerQty = Number(row.discountPerQty) || 0;
    const disc = Number(row.discount) || 0;

    let discAmt = 0;
    if (discPerQty > 0) {
      discAmt = discPerQty * qty;
      row.discount = discAmt;
      row.discountType = "PerUnit";
    } else if (row.discountType === "PerUnit") {
      // per-unit discount was cleared / set to 0: no discount left on the line
      row.discount = 0;
      row.discountType = "Fixed";
    } else if (row.discountType === "Percentage") {
      discAmt = (price * qty * disc) / 100;
    } else {
      discAmt = disc;
    }
    discAmt = Math.min(discAmt, price * qty);

    const priceAfterDisc = Math.max(0, price * qty - discAmt);
    const taxAmt = (priceAfterDisc * (Number(row.taxPercentage) || 0)) / 100;
    const total = priceAfterDisc + taxAmt;

    row.taxAmount = Math.round(taxAmt * 100) / 100;
    row.totalAmount = Math.round(total * 100) / 100;
    row.unitCost = qty > 0 ? Math.round((total / qty) * 100) / 100 : price;
  };

  const handleRemoveRow = (index) => {
    setSelectedItems((prev) => prev.filter((_, i) => i !== index));
  };

  // Calculations
  const subtotal = selectedItems.reduce((sum, it) => sum + (it.totalAmount || 0), 0);
  const totalQuantity = selectedItems.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);

  const selectedOtherChargesTax = taxes.find((t) => t._id === otherChargesTaxId);
  const otherChargesTaxPercentage = selectedOtherChargesTax ? selectedOtherChargesTax.percentage : 0;
  const otherChargesTaxAmount = (Number(otherCharges) * otherChargesTaxPercentage) / 100;
  const totalOtherCharges = Number(otherCharges) + otherChargesTaxAmount;
  const transportFareVal = Number(transportFare) || 0;

  const discountOnAllAmount =
    discountOnAllType === "Percentage"
      ? (subtotal * Number(discountOnAll)) / 100
      : Number(discountOnAll);

  const grandTotal = Math.max(
    0,
    Math.round((subtotal + totalOtherCharges + transportFareVal - discountOnAllAmount + Number(roundOff)) * 100) / 100
  );

  // Ready Bird Buyback Amount Calculation (0 on entry form per client request)
  const birdBuybackAmount = showBirdBuyback
    ? Math.round(Number(birdWeightKg || 0) * Number(birdRate || 0) * 100) / 100
    : 0;

  // Customer position BEFORE this memo = the ledger closing balance (partyBalanceParts): the exact
  // figure the Customer List, the Party Ledger and the server (previousDue on save) use.
  // Editing a memo: its own saved effect is taken out again, exactly like the server's updateSale.
  const editingSameCustomer =
    isEdit && selectedSale && selectedCustomer &&
    String(selectedSale.customerId?._id || selectedSale.customerId) === String(selectedCustomer._id);
  const savedMemoCash = editingSameCustomer
    ? Math.round(
      (selectedSale.payments || [])
        .filter((p) => !isAdjustmentPayment(p))
        .reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100
    ) / 100
    : 0;
  const savedMemoEffect = editingSameCustomer
    ? (Number(selectedSale.grandTotal) || 0) -
    (selectedSale.birdBuyback?.enabled ? Number(selectedSale.birdBuyback.totalAmount) || 0 : 0) -
    savedMemoCash
    : 0;
  const customerNetBefore = selectedCustomer
    ? Math.round((partyBalanceParts(selectedCustomer, "customer").net - savedMemoEffect) * 100) / 100
    : 0;
  const customerPreviousDue = Math.max(0, customerNetBefore);
  const customerAdvanceBalance = Math.max(0, -customerNetBefore);
  // Cash already recorded on the memo being edited stays on it
  const memoCashKept = isEdit ? savedMemoCash : 0;

  // Advance automatically covers the bill if customer has existing advance balance in account
  const advanceAdjustedAmount = Math.min(customerAdvanceBalance, Math.max(0, grandTotal - birdBuybackAmount - memoCashKept));

  // Net Balance before Cash = (Previous Due - Previous Advance) + (Current Memo - Bird Buyback)
  const totalBalanceBeforeCash = (customerPreviousDue - customerAdvanceBalance) + (grandTotal - birdBuybackAmount);

  // Cash Paid (only active when Adjustment is toggled ON)
  const cashPaid = showPaymentAdjustment ? (Number(paidAmount) || 0) : 0;
  const effectivePaid = cashPaid + advanceAdjustedAmount;
  const currentInvoiceDue = Math.max(
    0,
    Math.round((grandTotal - birdBuybackAmount - effectivePaid - memoCashKept) * 100) / 100
  );

  // Customer overall Net Balance after this sale and payment (Halkhata status)
  // (Previous Due - Previous Advance) + (Current Bill - Bird Buyback) - Cash Paid
  const finalCustomerNet = Math.round(
    (customerNetBefore + (grandTotal - birdBuybackAmount) - cashPaid - memoCashKept) * 100
  ) / 100;

  const handleFillFullDue = () => {
    // Fill only the remaining bill amount after existing advance balance
    const remainingToPay = Math.max(0, grandTotal - birdBuybackAmount - advanceAdjustedAmount);
    setPaidAmount(remainingToPay);
  };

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

    // A sale needs at least one usable active Cashbox: one bound to this warehouse, a company-wide
    // one, or (Admin) any active company account. The server resolves/links it automatically.
    if (!isEdit && activeAccounts.length === 0) {
      toast.error(
        "কোনো সক্রিয় ক্যাশবক্স/অ্যাকাউন্ট নেই। প্রথমে একটি অ্যাকাউন্ট তৈরি করুন। (No active Cashbox/Account exists. Please create an Account first.)"
      );
      return;
    }

    if (selectedItems.length === 0) {
      toast.error("Please add at least one line item");
      return;
    }

    // Stock guard: no invoice if any product lacks required quantity in this warehouse
    if (salesStatus === "Final") {
      const need = {};
      for (const row of selectedItems) {
        if (!row.itemId) continue; // non-stock baby-chick line: no stock to check
        need[row.itemId] = (need[row.itemId] || 0) + Number(row.quantity || 0);
      }
      for (const [iid, qty] of Object.entries(need)) {
        const prod = allItems.find((p) => String(p._id) === String(iid));
        if (!prod) continue; // special rows (e.g. chick placeholder) are validated server-side
        let avail = warehouseStockOf(prod);
        if (isEdit && selectedSale?.salesStatus === "Final" && String(selectedSale.warehouseId?._id || selectedSale.warehouseId) === String(warehouseId)) {
          avail += (selectedSale.items || [])
            .filter((o) => String(o.itemId?._id || o.itemId) === String(iid))
            .reduce((a, o) => a + Number(o.quantity || 0), 0);
        }
        if (qty > avail) {
          toast.error(`স্টক পর্যাপ্ত নয়: "${prod.name || prod.itemName}" — প্রয়োজন ${qty}, মজুদ ${avail}`);
          return;
        }
      }
    }

    const payload = {
      warehouseId,
      customerId,
      salesDate,
      dueDate: dueDate || null,
      challanNote: challanNote.trim(),
      salesStatus,
      referenceNo,
      quotationId: quotationId || null,
      businessType: activeBusiness !== "all" ? activeBusiness : "poultry",
      items: selectedItems.map((it) => ({ ...it, discountPerQty: Number(it.discountPerQty) || 0 })),
      otherCharges: Number(otherCharges) || 0,
      otherChargesTaxId: otherChargesTaxId || null,
      transportFare: Number(transportFare) || 0,
      discountOnAll: Number(discountOnAll),
      discountOnAllType,
      roundOff: Number(roundOff),
      showBalanceOnPdf,
      sendSms,
      note,
      birdBuyback: {
        enabled: showBirdBuyback && birdBuybackAmount > 0,
        pieces: Number(birdPieces) || 0,
        weightKg: Number(birdWeightKg) || 0,
        rate: Number(birdRate) || 0,
        totalAmount: birdBuybackAmount,
        note: birdNote.trim(),
      },
      paidAmount: showPaymentAdjustment ? (Number(paidAmount) || 0) : 0,
      adjustAdvance: true,
      invoicePaymentTypeName: FROM_BALANCE,
      paymentTypeId: paymentTypeId || null,
      paymentTypeName: paymentTypeName || "Cash",
      accountId: showPaymentAdjustment && accountId ? accountId : null,
      accountName: showPaymentAdjustment && accountName ? accountName : (accounts.find((a) => a._id === accountId)?.accountName || "Safayet"),
      paymentNote: showPaymentAdjustment ? paymentNote : "",
    };

    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      if (isEdit) {
        await dispatch(updateSale({ id, data: payload })).unwrap();
        toast.success("Sales invoice updated successfully!");
        navigate(`/sales/view/${id}`);
      } else {
        const newSale = await dispatch(createSale(payload)).unwrap();

        toast.success("Sales invoice created successfully!");

        if (sendSms) {
          toast.success("Customer SMS notification processed.");
        }

        navigate(`/sales/view/${newSale._id}`);
      }
    } catch (err) {
      toast.error(err || "Failed to save sales invoice");
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center space-x-2">
            <span>Sales Entry (বিক্রয় মেমো)</span>
            <span className="text-xs font-normal text-gray-500 bg-gray-100 px-2 py-0.5 rounded">
              {isEdit ? "Update Sales" : "Add/Update Sales"}
            </span>
          </h1>
          <p className="text-xs text-gray-400 mt-0.5">
            Home &gt; Sales List &gt; {isEdit ? "Edit Sales" : "New Sales"} &gt; Sales
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Top Parameter Card - AdminLTE Style */}
        <div className="bg-white border border-[#d2d6de] border-t-[3px] border-t-[#00c0ef] rounded-md shadow-xs p-4 sm:p-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Warehouse */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Warehouse (গুদাম) <span className="text-rose-500">*</span>
              </label>
              <WarehouseSelect
                value={warehouseId}
                onChange={changeWarehouse}
                autoSelect={false}
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white"
              />
            </div>

            {/* Customer with + Button and Live Previous Due */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-sm font-semibold text-slate-700">
                  Customer Name (গ্রাহক) <span className="text-rose-500">*</span>
                </label>
              </div>
              <div className="flex space-x-0.5">
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  required
                  disabled={!warehouseId}
                  className="flex-1 h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium disabled:bg-gray-100"
                >
                  <option value="">{warehouseId ? "-Select Customer-" : "-আগে গুদাম নির্বাচন করুন (Select warehouse first)-"}</option>
                  {customers.map((cust) => (
                    <option key={cust._id} value={cust._id}>
                      {cust.customerCode ? `${cust.customerCode} - ` : ""}
                      {cust.name || cust.customerName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setIsQuickCustomerOpen(true)}
                  title="Quick Add Customer"
                  className="h-10 px-3.5 bg-[#00c0ef] hover:bg-[#00acd6] text-white rounded transition shadow-xs flex items-center justify-center shrink-0"
                >
                  <UserPlus className="w-4 h-4" />
                </button>
              </div>
              {/* Customer's Previous Due & Advance display */}
              {selectedCustomer && (
                <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm mt-1.5 font-semibold">
                  <span className="text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                    সাবেক বাকি: ৳
                    {customerPreviousDue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                  {customerAdvanceBalance > 0 && (
                    <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                      অগ্রিম জমা: ৳
                      {customerAdvanceBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Sales Date */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Sales Date (বিক্রয় তারিখ) <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={salesDate}
                onChange={(e) => setSalesDate(e.target.value)}
                required
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium"
              />
            </div>

            {/* Sales Status */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Status <span className="text-rose-500">*</span>
              </label>
              <select
                value={salesStatus}
                onChange={(e) => setSalesStatus(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium"
              >
                <option value="Final">Final (Stock & Baki Ledger Synchronized)</option>
                {/* "Quotation (Draft)" status is switched off; shown only to open an OLD draft sale */}
                {isEdit && selectedSale?.salesStatus === "Quotation" && (
                  <option value="Quotation">Quotation (old draft)</option>
                )}
              </select>
            </div>

            {/* Reference No */}
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Reference No.
              </label>
              <input
                type="text"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="e.g. PO/REF/2026/01"
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white"
              />
            </div>

            {/* Due Date & Challan Note */}
            <div className="space-y-2">
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1">
                  Due Date (পরিশোধের শেষ তারিখ)
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white"
                />
              </div>

              <div className="bg-amber-50/80 p-2.5 rounded border border-amber-300 space-y-1.5">
                <label className="block text-xs font-bold text-amber-950">
                  গাড়ি ভাড়া ও ডেলিভারি নোট (Transport Fare & Delivery Note)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="relative">
                    <span className="absolute left-2.5 top-2 text-xs font-bold text-amber-800">৳</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={transportFare === 0 ? "" : transportFare}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setTransportFare(e.target.value)}
                      placeholder="ভাড়ার টাকা (যেমন: ২০০)"
                      className="w-full text-xs pl-6 pr-2.5 py-1.5 border border-amber-300 rounded focus:border-amber-500 outline-none bg-white font-bold text-amber-950 placeholder:text-gray-400 placeholder:font-normal"
                    />
                  </div>
                  <input
                    type="text"
                    value={challanNote}
                    onChange={(e) => setChallanNote(e.target.value)}
                    placeholder="চালান নং / ড্রাইভার / নোট..."
                    className="w-full text-xs px-2.5 py-1.5 border border-amber-300 rounded focus:border-amber-500 outline-none bg-white font-medium text-gray-800"
                  />
                </div>
                {Number(transportFare) > 0 && (
                  <p className="text-[11px] text-amber-900 leading-snug">
                    গাড়ি ভাড়া ক্যাশবক্স থেকে খরচ (Expense) হিসেবে কাটা হবে এবং মেমোর বিলে কাস্টমারের নামে যোগ হবে।
                    <span className="text-amber-800"> (Paid from the Cash Box as an Expense and charged to the customer on this memo.)</span>
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Barcode / Item Search Bar */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 relative" ref={searchRef}>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
              <Barcode className="w-5 h-5" />
            </div>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onFocus={() => setShowDropdown(true)}
              placeholder="Item name / Barcode / Itemcode (Type to search & click or press Enter)"
              className="w-full pl-10 pr-4 py-2.5 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] focus:border-[#00a2d3] outline-none bg-gray-50/50"
            />
          </div>

          {/* Search Dropdown */}
          {showDropdown && searchResults.length > 0 && (
            <div className="absolute left-4 right-4 z-20 mt-1 bg-white border border-gray-200 rounded-lg shadow-xl max-h-60 overflow-y-auto divide-y divide-gray-100">
              {searchResults.map((item) => (
                <div
                  key={item._id}
                  onClick={() => handleAddItem(item)}
                  className="p-3 hover:bg-blue-50 cursor-pointer flex items-center justify-between text-xs transition"
                >
                  <div>
                    <span className="font-semibold text-gray-900">
                      {item.name || item.itemName}
                    </span>
                    <span className="text-gray-400 ml-2">[{item.itemCode || "N/A"}]</span>
                    {item.businessType && (
                      <span className="ml-2 px-1.5 py-0.2 bg-blue-100 text-blue-800 rounded text-xs uppercase">
                        {item.businessType}
                      </span>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-gray-900">
                      ৳{(item.salesPrice || item.price || 0)?.toLocaleString()}
                    </span>
                    <span className="text-gray-400 ml-2">
                      Stock:{" "}
                      <span
                        className={
                          warehouseStockOf(item) > 0
                            ? "text-emerald-600 font-semibold"
                            : "text-rose-500 font-semibold"
                        }
                      >
                        {warehouseStockOf(item)}
                      </span>
                    </span>
                    {(() => {
                      const batches = stockBatches(item, warehouseId).filter((b) => b.expiryDate);
                      if (!batches.length) return null;
                      const first = batches[0];
                      const d = daysToExpiry(first.expiryDate);
                      const cls = d < 0 ? "text-red-700 bg-red-100" : d <= 30 ? "text-amber-800 bg-amber-100" : "text-emerald-700 bg-emerald-50";
                      return (
                        <div className="mt-1 space-y-0.5">
                          <span className={`inline-block px-1.5 rounded font-semibold ${cls}`}>
                            Exp {new Date(first.expiryDate).toLocaleDateString("en-GB")} ·{" "}
                            {d < 0 ? "Expired" : d === 0 ? "today" : `${d}d left`}
                          </span>
                          <div className="text-[10px] text-gray-500">
                            {batches.slice(0, 3).map((b, i) => (
                              <span key={i} className="mr-2">
                                {b.lotNumber || b.purchaseCode || "Batch"}: {b.remainingQuantity} (
                                {new Date(b.expiryDate).toLocaleDateString("en-GB")})
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Requirement 2.3: Quick Sections directly below Search Bar */}
          <div className="mt-4 pt-3 border-t border-gray-200 space-y-3">
            <div className="flex flex-wrap items-center gap-6">
              {/* Checkbox 1: Baby Chick (১ দিনের বাচ্চা) */}
              <label className="inline-flex items-center space-x-2 cursor-pointer bg-amber-50 px-3 py-1.5 rounded-lg border border-amber-200 hover:bg-amber-100 transition">
                <input
                  type="checkbox"
                  checked={showBabyChickSection}
                  onChange={(e) => setShowBabyChickSection(e.target.checked)}
                  className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4"
                />
                <span className="text-xs font-bold text-amber-900">
                  🐥 Baby Chick (১ দিনের বাচ্চা কুইক এন্ট্রি)
                </span>
              </label>
            </div>

            {/* Quick Baby Chick Inputs */}
            {showBabyChickSection && (
              <div className="p-3.5 bg-amber-50/90 rounded border border-amber-300 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div>
                  <label className="block text-xs font-semibold text-amber-900 mb-1">
                    বাচ্চার ধরন / জাত
                  </label>

                  <select
                    value={babyChickType}
                    onChange={(e) => setBabyChickType(e.target.value)}
                    className="w-full h-10 px-2 py-1.5 border border-amber-300 rounded bg-white text-sm font-medium"
                    style={{ fontFamily: '"Noto Sans Bengali", sans-serif' }}
                  >
                    <option value="১ দিনের সোনালী বাচ্চা">১ দিনের সোনালী বাচ্চা</option>
                    <option value="১ দিনের ব্রয়লার বাচ্চা">১ দিনের ব্রয়লার বাচ্চা</option>
                    <option value="১ দিনের লেয়ার বাচ্চা">১ দিনের লেয়ার বাচ্চা</option>
                    <option value="১ দিনের কর্ক বাচ্চা">১ দিনের কর্ক বাচ্চা</option>
                    <option value="১ দিনের টাইগার বাচ্চা">১ দিনের টাইগার বাচ্চা</option>
                  </select>

                </div>

                <div>
                  <label className="block text-xs font-semibold text-amber-900 mb-1">
                    অন্য জাত (ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    value={babyChickCustom}
                    onChange={(e) => setBabyChickCustom(e.target.value)}
                    placeholder="যেমন: ১ দিনের পাকিস্তানি কক"
                    className="w-full h-10 px-2 py-1.5 border border-amber-300 rounded bg-white text-sm font-medium"
                    style={{ fontFamily: '"Noto Sans Bengali", sans-serif' }}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-amber-900 mb-1">
                    1. Piece (পিস)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={babyChickPieces}
                    onChange={(e) => setBabyChickPieces(e.target.value)}
                    placeholder="e.g. 500"
                    className="w-full h-10 px-2.5 py-1.5 border border-amber-300 rounded text-sm font-bold text-center bg-white tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-amber-900 mb-1">
                    2. Rate (দর ৳)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    value={babyChickRate}
                    onChange={(e) => setBabyChickRate(e.target.value)}
                    placeholder="e.g. 45"
                    className="w-full h-10 px-2.5 py-1.5 border border-amber-300 rounded text-sm font-bold text-right bg-white tabular-nums"
                  />
                </div>

                <div>
                  <button
                    type="button"
                    onClick={handleAddBabyChickenQuick}
                    className="w-full h-10 px-4 bg-amber-600 hover:bg-amber-700 text-white rounded font-bold shadow-xs transition flex items-center justify-center space-x-1"
                  >
                    <Plus className="w-4 h-4" />
                    <span>টেবিলে যুক্ত করুন</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Requirement 1: Quick Item Clicker Panel (POS-style No-Type Item Selection) */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
          {/* Panel Header */}
          <div className="bg-linear-to-r from-blue-50 to-indigo-50/40 px-4 py-3 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-2">
              <div className="p-1.5 bg-[#00a2d3] text-white rounded">
                <Grid className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-gray-800 flex items-center gap-2">
                  <span>Quick Item Clicker (ক্লিক করে সহজে পণ্য যোগ করুন)</span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-blue-100 text-blue-800">
                    {clickerItems.length} items
                  </span>
                </h3>
                <p className="text-xs text-gray-500">
                  টাইপ করার প্রয়োজন নেই — সরাসরি ক্লিক করলেই ইনভয়েসে যুক্ত হয়ে যাবে
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              {/* Quick Search inside Clicker */}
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
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 ${isActive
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
                <div className="py-8 text-center text-gray-400 text-xs">
                  কোনো পণ্য পাওয়া যায়নি (No items in this category)
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 max-h-72 overflow-y-auto pr-1">
                  {clickerItems.map((item) => {
                    const addedQty = selectedItemMap[String(item._id)] || 0;
                    const price = Number(item.salesPrice || item.price || 0);
                    const stock = Number(item.currentStock || 0);
                    const isOutOfStock = stock <= 0;

                    return (
                      <button
                        key={item._id}
                        type="button"
                        onClick={() => handleAddItem(item)}
                        className={`relative text-left p-2.5 rounded-lg border transition duration-150 cursor-pointer flex flex-col justify-between group ${addedQty > 0
                          ? "bg-blue-50/60 border-blue-400 ring-1 ring-blue-300 shadow-xs"
                          : "bg-white border-gray-200 hover:border-blue-400 hover:shadow-md"
                          }`}
                      >
                        {/* Top Badge: Added quantity counter or Code */}
                        <div className="flex items-center justify-between w-full mb-1">
                          <span className="text-[10px] text-gray-400 font-mono truncate max-w-17.5">
                            {item.itemCode || "ITEM"}
                          </span>
                          {addedQty > 0 ? (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-600 text-white flex items-center gap-0.5 shadow-2xs">
                              <Check className="w-2.5 h-2.5" />
                              {addedQty}
                            </span>
                          ) : (
                            <span
                              className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${isOutOfStock
                                ? "bg-rose-100 text-rose-700 font-bold"
                                : "bg-gray-100 text-gray-600"
                                }`}
                            >
                              {isOutOfStock ? "Stock: 0" : `Stock: ${stock}`}
                            </span>
                          )}
                        </div>

                        {/* Item Name */}
                        <div
                          className="font-semibold text-xs text-gray-800 line-clamp-2 leading-tight my-1 group-hover:text-blue-700"
                          title={item.name || item.itemName}
                        >
                          {item.name || item.itemName}
                        </div>

                        {/* Bottom: Price & Quick Add Button */}
                        <div className="flex items-center justify-between w-full mt-1.5 pt-1.5 border-t border-gray-100">
                          <div className="text-xs font-bold text-[#0073b7] tabular-nums">
                            ৳{price.toLocaleString()}
                          </div>
                          <span className="text-[10px] font-semibold text-blue-600 group-hover:bg-blue-600 group-hover:text-white px-1.5 py-0.5 rounded transition">
                            + Add
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Dynamic Line Items Table supporting Discount Per Quantity */}
        <div className="bg-white rounded-md shadow-xs border border-[#d2d6de] overflow-hidden">
          <div className="min-w-0">
            <TableScroll stickyFirst headBg="#3c8dbc"><table className="w-full min-w-190 text-left text-sm border-collapse">
              <thead>
                <tr className="bg-[#3c8dbc] text-white">
                  <th className="py-2.5 px-3 font-semibold w-1/4">Item Name</th>
                  <th className="py-2.5 px-3 font-semibold text-center w-36">Quantity</th>
                  <th className="py-2.5 px-3 font-semibold text-right w-28">Unit Price (৳)</th>
                  <th className="py-2.5 px-3 font-semibold text-right w-28 bg-[#367fa9]">
                    ছাড়/পিস (Disc/Qty ৳)
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right w-24">Discount (৳)</th>
                  <th className="py-2.5 px-3 font-semibold text-right w-28">Total Amount</th>
                  <th className="py-2.5 px-3 font-semibold text-center w-14">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {selectedItems.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="text-center py-8 text-gray-400">
                      <FileText className="w-8 h-8 mx-auto text-gray-300 mb-1" />
                      <span>কোনো পণ্য যোগ করা হয়নি। উপরে সার্চ করুন অথবা বাচ্চা কুইক সেকশন ব্যবহার করুন।</span>
                    </td>
                  </tr>
                ) : (
                  selectedItems.map((row, idx) => (
                    <tr
                      key={idx}
                      className={`hover:bg-gray-50/50 transition ${row.isBabyChick ? "bg-amber-50/30" : ""
                        }`}
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-gray-900 flex items-center space-x-1.5">
                          {row.isBabyChick && <span>🐥</span>}
                          <span>{row.itemName}</span>
                        </div>
                        <div className="text-xs text-gray-400">
                          {row.itemCode && <span>Code: {row.itemCode} | </span>}
                          {row.itemId ? (
                            <span>Stock: {row.availableStock}</span>
                          ) : (
                            <span className="text-amber-700 font-medium">বাচ্চা (স্টক ছাড়া)</span>
                          )}
                        </div>
                      </td>

                      {/* Quantity stepper */}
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
                            className="p-1 bg-gray-100 hover:bg-gray-200 rounded text-gray-600 transition"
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
                            className="w-16 text-center text-xs py-1 border border-gray-300 rounded font-semibold focus:ring-1 focus:ring-[#00a2d3] outline-none"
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
                            className="p-1 bg-gray-100 hover:bg-gray-200 rounded text-gray-600 transition"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>

                      {/* Unit Price */}
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          step="0.01"
                          value={row.unitPrice}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => handleRowChange(idx, "unitPrice", e.target.value)}
                          className="w-24 text-right text-xs py-1 px-2 border border-gray-300 rounded font-semibold focus:ring-1 focus:ring-[#00a2d3] outline-none"
                        />
                      </td>

                      {/* Requirement 2.2: Discount Per Quantity (প্রতি বস্তা/পিসে ছাড়) */}
                      <td className="py-2.5 px-3 text-right bg-blue-50/40">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={row.discountPerQty === 0 ? "" : row.discountPerQty ?? ""}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) =>
                            // keep the typed text ("0", "0.5" ...); recalculateRow does the maths
                            handleRowChange(idx, "discountPerQty", e.target.value)
                          }
                          placeholder="0.00"
                          title="প্রতি বস্তা বা পিসে ছাড় (স্বয়ংক্রিয়ভাবে মোট হিসাব করবে)"
                          className="w-20 text-right text-xs py-1 px-1.5 border border-blue-300 rounded font-bold text-blue-900 focus:ring-1 focus:ring-blue-500 outline-none bg-white"
                        />
                      </td>

                      {/* Total Line Discount */}
                      <td className="py-2.5 px-3 text-right">
                        <input
                          type="number"
                          step="0.01"
                          value={row.discount}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => {
                            handleRowChange(idx, "discountPerQty", 0);
                            handleRowChange(idx, "discount", e.target.value);
                          }}
                          className="w-20 text-right text-xs py-1 px-2 border border-gray-300 rounded font-semibold focus:ring-1 focus:ring-[#00a2d3] outline-none"
                        />
                      </td>

                      {/* Total Amount */}
                      <td className="py-2.5 px-3 text-right font-bold text-gray-900">
                        ৳{row.totalAmount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>

                      {/* Action */}
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(idx)}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded transition"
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

        {/* Bottom 2-Column Calculation Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 bg-white rounded-lg shadow-sm border border-gray-200 p-5">
          {/* Left Column: Quantities, Charges, Discount, Note */}
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs border-b pb-2">
              <span className="font-semibold text-gray-600">Total Line Items Quantity</span>
              <span className="text-base font-bold text-gray-900">{totalQuantity}</span>
            </div>

            {/* Other Charges */}
            <div className="grid grid-cols-2 gap-3 items-center">
              <label className="text-xs font-semibold text-gray-700">Other Charges (অন্যান্য খরচ)</label>
              <div className="flex space-x-2">
                <input
                  type="number"
                  step="0.01"
                  value={otherCharges}
                  onChange={(e) => setOtherCharges(e.target.value)}
                  placeholder="0.00"
                  className="w-full text-xs py-1.5 px-2 border border-gray-300 rounded outline-none text-right font-medium"
                />
              </div>
            </div>

            {/* Discount on All */}
            <div className="grid grid-cols-2 gap-3 items-center">
              <label className="text-xs font-semibold text-gray-700">Discount on All (সার্বিক ছাড়)</label>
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

            {/* Note */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Note (মেমো নোট)</label>
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Sales invoice remarks or instructions..."
                className="w-full text-xs p-2.5 border border-gray-300 rounded outline-none"
              />
            </div>

            {/* Send SMS Checkbox */}
            <div className="pt-2">
              <label className="flex items-center space-x-2 text-xs font-medium text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendSms}
                  onChange={(e) => setSendSms(e.target.checked)}
                  className="rounded border-gray-300 text-[#00a2d3] focus:ring-[#00a2d3]"
                />
                <span>Send SMS to Customer</span>
                <HelpCircle className="w-3.5 h-3.5 text-gray-400" />
              </label>
            </div>

            {/* Payment Type for Today's Sale (Dynamic from database) */}
            <div className="pt-3">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Invoice Payment Method
              </label>
              <select
                value={FROM_BALANCE}
                onChange={() => { }}
                className="w-full sm:w-64 h-9 px-2.5 text-xs border border-gray-300 rounded outline-none bg-white focus:border-[#00a2d3]"
              >
                <option value={FROM_BALANCE}>{FROM_BALANCE}</option>
              </select>
              <p className="text-[11px] text-gray-500 mt-1">
                A cash / bank / bKash amount entered in Payment / Adjustment below shows this memo as
                "&lt;Method&gt; / From Balance" (e.g. Cash / From Balance).
              </p>
            </div>
          </div>

          {/* Right Column: Live Summary Numbers & Live Balance Breakdown (Page 2 top marking) */}
          <div className="bg-gray-50/70 p-5 rounded-lg border border-gray-200 flex flex-col justify-between space-y-4 text-xs">
            <div className="space-y-2.5">
              <div className="flex justify-between items-center text-gray-600">
                <span className="font-medium">Subtotal</span>
                <span className="font-semibold text-gray-900 text-sm">
                  ৳{subtotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>

              <div className="flex justify-between items-center text-gray-600">
                <span className="font-medium">Other Charges</span>
                <span className="font-semibold text-gray-900">
                  ৳{totalOtherCharges.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>

              {transportFareVal > 0 && (
                <div className="flex justify-between items-center text-gray-600">
                  <span className="font-medium">Transport Fare</span>
                  <span className="font-semibold text-gray-900">
                    ৳{transportFareVal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>
              )}

              <div className="flex justify-between items-center text-gray-600">
                <span className="font-medium">Discount on All</span>
                <span className="font-semibold text-gray-900">
                  ৳{discountOnAllAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>

              <div className="flex justify-between items-center text-gray-600">
                <span className="font-medium flex items-center space-x-1">
                  <span>Round Off</span>
                </span>
                <input
                  type="number"
                  step="0.01"
                  value={roundOff}
                  onChange={(e) => setRoundOff(e.target.value)}
                  className="w-20 text-right text-xs py-1 px-1.5 border border-gray-300 rounded font-medium outline-none bg-white"
                />
              </div>

              <div className="flex justify-between items-center pt-2 border-t-2 border-gray-300 text-base font-bold text-gray-900">
                <span>Grand Total (আজকের বিল)</span>
                <span className="text-xl text-[#00a2d3]">
                  ৳{grandTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>

              {/* Requirement 2.4: Right-Side Live Balance Breakdown Box */}
              <div className="mt-3 p-3 bg-white rounded-lg border-2 border-slate-300 shadow-sm space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-gray-800 pb-1 border-b border-gray-200">
                  <span>হিসাব বিবরণী (Live Balance Breakdown)</span>
                  <Calculator className="w-3.5 h-3.5 text-slate-500" />
                </div>

                <div className="flex justify-between items-center text-gray-700">
                  <span>সাবেক বাকি (Previous Balance or Due):</span>
                  <span className="font-bold text-rose-600">
                    ৳{customerPreviousDue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>

                {customerAdvanceBalance > 0 && (
                  <div className="flex justify-between items-center text-emerald-700 font-medium">
                    <span>দোকানে জমা (Previous Advance):</span>
                    <span className="font-bold text-emerald-700">
                      - ৳{customerAdvanceBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                )}

                <div className="flex justify-between items-center text-gray-700">
                  <span>আজকের বিল (Current Memo Total):</span>
                  <span className="font-bold text-gray-900">
                    + ৳{grandTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>

                <div className="flex justify-between items-center pt-1 border-t border-dashed font-bold text-sm text-gray-900">
                  <span>
                    {totalBalanceBeforeCash >= 0
                      ? "মোট পাওনা (Total Balance or due Before Cash):"
                      : "দোকানে জমা উদ্বৃত্ত (Net Advance):"}
                  </span>
                  <span className={totalBalanceBeforeCash >= 0 ? "text-rose-700" : "text-emerald-700"}>
                    ৳{Math.abs(totalBalanceBeforeCash).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>

                {/* PDF Visibility Checkbox */}
                <div className="pt-2 border-t border-gray-100">
                  <label className="flex items-center space-x-2 text-xs font-semibold text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showBalanceOnPdf}
                      onChange={(e) => setShowBalanceOnPdf(e.target.checked)}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="text-emerald-900 font-bold">
                      [✓] প্রিন্ট ও PDF মেমোতে সাবেক বাকি ও ব্যালেন্স দেখান (Show Balance on PDF)
                    </span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Previous Payments Information (When editing) */}
        {isEdit && previousPayments.length > 0 && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-5">
            <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider mb-3">
              Previous Payments Information :
            </h3>
            <div className="border border-gray-200 rounded overflow-hidden">
              <TableScroll><table className="w-full text-left text-xs">
                <thead className="bg-gray-100 text-gray-700 font-semibold">
                  <tr>
                    <th className="py-2 px-3">#</th>
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Payment Type</th>
                    <th className="py-2 px-3">Account</th>
                    <th className="py-2 px-3">Payment Note</th>
                    <th className="py-2 px-3 text-right">Payment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {previousPayments.map((p, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3">{idx + 1}</td>
                      <td className="py-2 px-3">
                        {p.paymentDate ? new Date(p.paymentDate).toLocaleDateString() : "-"}
                      </td>
                      <td className="py-2 px-3">{p.paymentTypeName || "Cash"}</td>
                      <td className="py-2 px-3">{p.accountName || "Cash Counter"}</td>
                      <td className="py-2 px-3">{p.note || "-"}</td>
                      <td className="py-2 px-3 text-right font-bold text-emerald-600">
                        ৳{p.amount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></TableScroll>
            </div>
          </div>
        )}

        {/* Requirement 2.5: Payment / Adjustment Section */}
        {!isEdit && (
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
            {/* Header with Adjustment Checkbox */}
            <div className="p-4 bg-slate-50 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center space-x-3">
                <label className="inline-flex items-center space-x-2.5 cursor-pointer select-none bg-white px-3.5 py-2 rounded-lg border-2 border-emerald-300 hover:border-emerald-500 shadow-2xs transition">
                  <input
                    type="checkbox"
                    checked={showPaymentAdjustment}
                    onChange={(e) => {
                      const val = e.target.checked;
                      setShowPaymentAdjustment(val);
                      if (!val) {
                        setPaidAmount(0);
                        setPaymentNote("");
                      }
                    }}
                    className="w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                  />
                  <span className="text-xs sm:text-sm font-bold text-gray-900">
                    Payment / Adjustment (টাকা জমা দিলে অন করুন)
                  </span>
                </label>
                <span className="text-xs text-gray-500 hidden sm:inline">
                  (কাস্টমার পণ্য নেওয়ার পাশাপাশি টাকা জমা দিলে টিক দিন)
                </span>
              </div>

              {selectedCustomer && (
                <div className="flex items-center space-x-2 text-xs">
                  {customerAdvanceBalance > 0 ? (
                    <span className="bg-emerald-50 text-emerald-800 font-bold px-3 py-1 rounded border border-emerald-300">
                      গ্রাহকের পূর্বের জমা: ৳ {customerAdvanceBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </span>
                  ) : customerPreviousDue > 0 ? (
                    <span className="bg-rose-50 text-rose-800 font-bold px-3 py-1 rounded border border-rose-300">
                      গ্রাহকের পূর্বের বকেয়া: ৳ {customerPreviousDue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </span>
                  ) : (
                    <span className="bg-gray-100 text-gray-700 font-medium px-3 py-1 rounded border border-gray-300">
                      পূর্বের বকেয়া/জমা: ৳ 0.00
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Money Deposit Inputs: ONLY appear when showPaymentAdjustment is TRUE */}
            {showPaymentAdjustment ? (
              <div className="p-4 sm:p-5 bg-white space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-gray-700 uppercase tracking-wider">
                        Amount (নগদ টাকা জমা) *
                      </label>
                      <button
                        type="button"
                        onClick={handleFillFullDue}
                        className="text-xs font-medium text-[#00a2d3] hover:underline cursor-pointer"
                      >
                        {advanceAdjustedAmount > 0 ? "Remaining Bill (বাকি বিল জমা)" : "Full Bill (আজকের পুরো বিল)"}
                      </button>
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={paidAmount}
                      onChange={(e) => setPaidAmount(e.target.value)}
                      placeholder="0.00"
                      className="w-full text-sm px-3 py-2 border border-gray-300 rounded font-bold text-emerald-700 focus:ring-1 focus:ring-[#00a2d3] outline-none bg-white"
                      autoFocus
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider mb-1">
                      Payment Type (পেমেন্ট পদ্ধতি)
                    </label>
                    <select
                      value={methodSelectValue(methodOptions, paymentTypeId, paymentTypeName)}
                      onChange={(e) => {
                        const m = pickMethod(methodOptions, e.target.value);
                        setPaymentTypeId(m ? m.id : "");
                        setPaymentTypeName(m ? m.name : "Cash");
                      }}
                      className="w-full text-sm px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] outline-none bg-white font-medium"
                    >
                      {methodOptions.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1">
                      Account (হিসাব / ব্যাংক / ক্যাশ)
                    </label>
                    <select
                      value={accountId}
                      onChange={(e) => {
                        const sel = (Array.isArray(accounts) ? accounts : []).find((a) => String(a?._id) === String(e.target.value));
                        setAccountId(e.target.value);
                        setAccountName(sel ? sel.accountName : "");
                      }}
                      className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium"
                    >
                      <option value="">-Select Account-</option>
                      {(usableAccounts.some((a) => String(a._id) === String(accountId)) || !accountId ? usableAccounts : [...usableAccounts, ...accounts.filter((a) => String(a._id) === String(accountId))]).map((acc) => (
                        <option key={acc._id} value={acc._id}>
                          {acc.accountName} ({acc.accountNumber}) - ৳{Number(acc.currentBalance || 0).toLocaleString()}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-1">
                    Payment Note (মন্তব্য)
                  </label>
                  <input
                    type="text"
                    value={paymentNote}
                    onChange={(e) => setPaymentNote(e.target.value)}
                    placeholder="পেমেন্ট ট্রানজেকশন আইডি বা রেফারেন্স..."
                    className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded outline-none bg-white"
                  />
                </div>
              </div>
            ) : (
              <div className="p-3.5 bg-slate-50/60 text-center text-xs text-gray-400 italic">
                কোনো টাকা জমা নেওয়া হচ্ছে না — সম্পূর্ণ বিলটি স্বয়ংক্রিয়ভাবে গ্রাহকের অ্যাকাউন্টে সমন্বয় হবে। গ্রাহক টাকা জমা দিলে উপরের চেকবক্সে টিক দিন।
              </div>
            )}

            {/* The 2 requested live calculated balance fields */}
            <div className="p-4 bg-gray-50/80 border-t border-[#d2d6de]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* 1. এই মেমোতে বাকি */}
                <div
                  className={`p-4 rounded-lg border-2 transition ${currentInvoiceDue > 0
                    ? "bg-amber-50/90 border-amber-400 text-amber-950"
                    : "bg-emerald-50/90 border-emerald-400 text-emerald-950"
                    }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs sm:text-sm font-bold uppercase tracking-wide">
                      ১. এই মেমোতে বাকি (Current Invoice Due):
                    </span>
                    <span
                      className={`text-[11px] font-black px-2 py-0.5 rounded ${currentInvoiceDue > 0
                        ? "bg-amber-200 text-amber-950"
                        : "bg-emerald-200 text-emerald-950"
                        }`}
                    >
                      {currentInvoiceDue > 0 ? "বকেয়া / Due" : "পরিশোধিত / Paid"}
                    </span>
                  </div>
                  <div className="text-2xl font-black tabular-nums">
                    ৳ {currentInvoiceDue.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-xs text-gray-600 mt-1">
                    Grand Total (৳{grandTotal.toLocaleString()}) - জমা ও সমন্বয় (৳{effectivePaid.toLocaleString()})
                  </div>
                </div>

                {/* 2. কাস্টমারের সার্বিক অবস্থা */}
                <div
                  className={`p-4 rounded-lg border-2 transition ${finalCustomerNet > 0
                    ? "bg-rose-50/90 border-rose-400 text-rose-950"
                    : finalCustomerNet < 0
                      ? "bg-emerald-50/90 border-emerald-400 text-emerald-950"
                      : "bg-sky-50/90 border-sky-400 text-sky-950"
                    }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs sm:text-sm font-bold uppercase tracking-wide">
                      ২. কাস্টমারের সার্বিক অবস্থা (Net Balance / হাল খাতা):
                    </span>
                    <span
                      className={`text-[11px] font-black px-2 py-0.5 rounded ${finalCustomerNet > 0
                        ? "bg-rose-200 text-rose-950"
                        : finalCustomerNet < 0
                          ? "bg-emerald-200 text-emerald-950"
                          : "bg-sky-200 text-sky-950"
                        }`}
                    >
                      {finalCustomerNet > 0
                        ? "বকেয়া পাওনা (Due)"
                        : finalCustomerNet < 0
                          ? "দোকানে জমা (Advance)"
                          : "পরিশোধিত / Settled"}
                    </span>
                  </div>
                  <div className="text-2xl font-black tabular-nums">
                    ৳ {Math.abs(finalCustomerNet).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-xs text-gray-600 mt-1">
                    {finalCustomerNet > 0 ? (
                      <span>
                        সাবেক বাকি (৳{customerPreviousDue.toLocaleString()}) + আজকের বিল (৳{grandTotal.toLocaleString()}) - জমা (৳{effectivePaid.toLocaleString()})
                      </span>
                    ) : finalCustomerNet < 0 ? (
                      <span>
                        গ্রাহকের জমা ছিল (৳{customerAdvanceBalance.toLocaleString()}) — বিলের পর এখনও জমা অবশিষ্ট
                      </span>
                    ) : (
                      <span>গ্রাহকের আগের বা বর্তমান কোনো বকেয়া বা অতিরিক্ত জমা নেই</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-4 border-t border-[#d2d6de]">
          <button
            type="submit"
            disabled={salesLoading || isSubmitting}
            className="w-full sm:w-auto min-w-37.5 py-2.5 px-6 bg-[#00a65a] hover:bg-[#008d4c] text-white font-semibold rounded shadow-xs transition flex items-center justify-center space-x-2 text-sm sm:text-base disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Save className="w-4 h-4" />
            <span>{isSubmitting ? "Saving..." : isEdit ? "Update Invoice" : "Save Invoice"}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate("/sales")}
            className="w-full sm:w-auto min-w-32.5 py-2.5 px-6 bg-[#f39c12] hover:bg-[#e08e0b] text-white font-semibold rounded shadow-xs transition flex items-center justify-center space-x-2 text-sm sm:text-base"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>
      </form>

      {/* Quick Add Customer Modal */}
      <QuickCustomerModal
        isOpen={isQuickCustomerOpen}
        onClose={() => setIsQuickCustomerOpen(false)}
        warehouseId={warehouseId}
        onCreated={(newCust) => {
          setCustomerId(newCust._id);
          dispatch(fetchCustomers({ businessType: activeBusiness, withLedger: true, warehouseId }));
        }}
      />
    </div>
  );
}

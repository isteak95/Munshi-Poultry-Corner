import React, { useState, useEffect, useRef } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import ScrollTabs from "../../components/common/ScrollTabs.jsx";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate, useParams } from "react-router-dom";
import {
  createQuotation,
  updateQuotation,
  fetchQuotationById,
  clearSelectedQuotation,
} from "../../store/slices/salesSlice.js";
import { fetchWarehouses, fetchTaxes } from "../../store/slices/catalogSlice.js";
import { fetchCustomers } from "../../store/slices/partySlice.js";
import { fetchItems } from "../../store/slices/inventorySlice.js";
import QuickCustomerModal from "../sales/QuickCustomerModal.jsx";
import toast from "react-hot-toast";
import {
  Barcode,
  Plus,
  Minus,
  Trash2,
  Save,
  X,
  UserPlus,
  FileText,
  Grid,
  Search,
  ChevronUp,
  ChevronDown,
  Check,
} from "lucide-react";
import { todayBD, bdDate } from "../../utils/bdTime.js";

export default function QuotationForm() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { id } = useParams();
  const isEdit = Boolean(id);

  const { activeBusiness } = useSelector((state) => state.business);
  const catalogState = useSelector((state) => state.catalog);
  const partyState = useSelector((state) => state.party);
  const inventoryState = useSelector((state) => state.inventory);
  const { selectedQuotation, quotationsLoading } = useSelector((state) => state.sales);

  const warehouses = Array.isArray(catalogState?.warehouses) ? catalogState.warehouses : [];
  // Manager: warehouse is pinned from the first render so submit never sends ""
  const { isLocked, lockedId, soleWarehouseId } = useWarehouseScope();
  const taxes = Array.isArray(catalogState?.taxes) ? catalogState.taxes : [];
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

  const [isQuickCustomerOpen, setIsQuickCustomerOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const searchRef = useRef(null);

  // Form State
  const [warehouseId, setWarehouseId] = useState(lockedId || "");
  const [customerId, setCustomerId] = useState("");
  const [quotationDate, setQuotationDate] = useState(todayBD());
  const [expireDate, setExpireDate] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [selectedItems, setSelectedItems] = useState([]);

  // D3: customers and products of the selected warehouse only (the current customer of an old
  // quotation stays visible)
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
    () =>
      warehouseId
        ? allItems.filter(
            (it) =>
              String(it.warehouseId?._id || it.warehouseId || "") === String(warehouseId) ||
              (it.warehouseStocks || []).some((ws) => String(ws.warehouseId?._id || ws.warehouseId || "") === String(warehouseId))
          )
        : [],
    [allItems, warehouseId]
  );

  // Charges & Discounts
  const [otherCharges, setOtherCharges] = useState(0);
  const [otherChargesTaxId, setOtherChargesTaxId] = useState("");
  const [discountOnAll, setDiscountOnAll] = useState(0);
  const [discountOnAllType, setDiscountOnAllType] = useState("Fixed");
  const [roundOff, setRoundOff] = useState(0);
  const [note, setNote] = useState("");
  const [termsAndConditions, setTermsAndConditions] = useState("");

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

  const clickerItems = items.filter((item) => {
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

  const selectedItemMap = selectedItems.reduce((acc, row) => {
    acc[String(row.itemId)] = (acc[String(row.itemId)] || 0) + (Number(row.quantity) || 0);
    return acc;
  }, {});

  useEffect(() => {
    dispatch(fetchWarehouses());
    dispatch(fetchTaxes());
    dispatch(fetchItems({ businessType: activeBusiness, limit: 1000 }));
  }, [dispatch, activeBusiness]);

  useEffect(() => {
    if (warehouseId) dispatch(fetchCustomers({ businessType: activeBusiness, warehouseId }));
  }, [dispatch, activeBusiness, warehouseId]);

  useEffect(() => {
    if (isLocked) {
      if (warehouseId !== lockedId) setWarehouseId(lockedId);
      return;
    }
    // only the ONE warehouse is pre-selected - with several the user must choose
    if (!warehouseId && !isEdit && soleWarehouseId) setWarehouseId(soleWarehouseId);
  }, [warehouseId, isLocked, lockedId, isEdit, soleWarehouseId]);

  // Changing the warehouse starts the quotation again: its customer and products belong to the old one
  const changeWarehouse = (next) => {
    if (String(next || "") === String(warehouseId || "")) return;
    setWarehouseId(next);
    setCustomerId("");
    setSelectedItems([]);
  };

  useEffect(() => {
    if (isEdit && id) {
      dispatch(fetchQuotationById(id));
    } else {
      dispatch(clearSelectedQuotation());
    }
  }, [dispatch, isEdit, id]);

  useEffect(() => {
    if (isEdit && selectedQuotation) {
      setWarehouseId(
        selectedQuotation.warehouseId?._id || selectedQuotation.warehouseId || ""
      );
      setCustomerId(
        selectedQuotation.customerId?._id || selectedQuotation.customerId || ""
      );
      setQuotationDate(
        selectedQuotation.quotationDate
          ? bdDate(selectedQuotation.quotationDate)
          : todayBD()
      );
      setExpireDate(
        selectedQuotation.expireDate
          ? bdDate(selectedQuotation.expireDate)
          : ""
      );
      setReferenceNo(selectedQuotation.referenceNo || "");
      setOtherCharges(selectedQuotation.otherCharges || 0);
      setOtherChargesTaxId(
        selectedQuotation.otherChargesTaxId?._id ||
          selectedQuotation.otherChargesTaxId ||
          ""
      );
      setDiscountOnAll(selectedQuotation.discountOnAll || 0);
      setDiscountOnAllType(selectedQuotation.discountOnAllType || "Fixed");
      setRoundOff(selectedQuotation.roundOff || 0);
      setNote(selectedQuotation.note || "");
      setTermsAndConditions(selectedQuotation.termsAndConditions || "");
      setSelectedItems(
        (selectedQuotation.items || []).map((it) => ({
          ...it,
          itemId: it.itemId?._id || it.itemId,
        }))
      );
    }
  }, [isEdit, selectedQuotation]);

  const selectedCustomer = (Array.isArray(customers) ? customers : []).find(
    (c) => String(c?._id) === String(customerId)
  );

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
      updated[existingIndex].quantity = Number((updated[existingIndex].quantity + 1).toFixed(2));
      recalculateRow(updated, existingIndex);
      setSelectedItems(updated);
    } else {
      const price = Number(item.salesPrice || item.price || 0);
      const taxObj = taxes.find((t) => t._id === item.taxId);
      const taxPercent = taxObj ? taxObj.percentage : 0;
      const taxName = taxObj ? taxObj.name : "";

      const newItem = {
        itemId: item._id,
        itemName: item.name || item.itemName,
        itemCode: item.itemCode || "",
        unitName: item.unit?.name || item.unit || "Piece",
        quantity: 1,
        unitPrice: price,
        discountType: "Percentage",
        discount: 0,
        taxId: taxObj ? taxObj._id : null,
        taxPercentage: taxPercent,
        taxName,
        taxAmount: 0,
        totalAmount: price,
      };

      const updated = [...selectedItems, newItem];
      recalculateRow(updated, updated.length - 1);
      setSelectedItems(updated);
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

    let discAmt = row.discountType === "Percentage" ? (price * qty * disc) / 100 : disc;
    discAmt = Math.min(discAmt, price * qty);

    const priceAfterDisc = Math.max(0, price * qty - discAmt);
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

  const selectedOtherChargesTax = taxes.find((t) => t._id === otherChargesTaxId);
  const otherChargesTaxPercentage = selectedOtherChargesTax ? selectedOtherChargesTax.percentage : 0;
  const otherChargesTaxAmount = (Number(otherCharges) * otherChargesTaxPercentage) / 100;
  const totalOtherCharges = Number(otherCharges) + otherChargesTaxAmount;

  const discountOnAllAmount =
    discountOnAllType === "Percentage"
      ? (subtotal * Number(discountOnAll)) / 100
      : Number(discountOnAll);

  const grandTotal = Math.max(
    0,
    Math.round((subtotal + totalOtherCharges - discountOnAllAmount + Number(roundOff)) * 100) / 100
  );

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!warehouseId) {
      toast.error("Please select a warehouse");
      return;
    }

    if (!customerId) {
      toast.error("Please select a customer");
      return;
    }

    if (selectedItems.length === 0) {
      toast.error("Please add at least one line item");
      return;
    }

    const payload = {
      warehouseId,
      customerId,
      quotationDate,
      expireDate: expireDate || null,
      referenceNo,
      businessType: activeBusiness !== "all" ? activeBusiness : "poultry",
      items: selectedItems,
      otherCharges: Number(otherCharges),
      otherChargesTaxId: otherChargesTaxId || null,
      discountOnAll: Number(discountOnAll),
      discountOnAllType,
      roundOff: Number(roundOff),
      note,
      termsAndConditions,
    };

    try {
      if (isEdit) {
        await dispatch(updateQuotation({ id, data: payload })).unwrap();
        toast.success("Quotation updated successfully!");
        navigate(`/quotations/view/${id}`);
      } else {
        const newQuotation = await dispatch(createQuotation(payload)).unwrap();
        toast.success("Quotation created successfully!");
        navigate(`/quotations/view/${newQuotation._id}`);
      }
    } catch (err) {
      toast.error(err || "Failed to save quotation");
    }
  };

  return (
    <div className="space-y-4">
      {/* Page Header matching quotations-1.png */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center space-x-2">
            <span>Quotation</span>
            <span className="text-xs font-normal text-gray-500 bg-gray-100 px-2 py-0.5 rounded">
              {isEdit ? "Update Quotation" : "Add/Update Quotation"}
            </span>
          </h1>
          <p className="text-xs text-gray-400 mt-0.5">
            Home &gt; Quotation List &gt; {isEdit ? "Edit Quotation" : "New Quotation"} &gt; Quotation
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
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
              <div className="flex space-x-1.5">
                <select
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  required
                  disabled={!warehouseId}
                  className="flex-1 h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium disabled:bg-gray-100"
                >
                  <option value="">{warehouseId ? "-Select Customer-" : "-আগে গুদাম নির্বাচন করুন (Select warehouse first)-"}</option>
                  {customers.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.customerCode ? `${c.customerCode} - ` : ""}
                      {c.name || c.customerName}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setIsQuickCustomerOpen(true)}
                  className="h-10 px-3.5 bg-[#00c0ef] hover:bg-[#00acd6] text-white rounded transition shadow-xs flex items-center justify-center shrink-0"
                >
                  <UserPlus className="w-4 h-4" />
                </button>
              </div>
              {selectedCustomer && (
                <div className="text-xs sm:text-sm font-semibold text-rose-700 mt-1 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                  সাবেক বাকি: ৳
                  {(
                    (selectedCustomer.openingBalance || 0) + (selectedCustomer.salesDue || 0)
                  )?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Quotation Date (তারিখ) <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={quotationDate}
                onChange={(e) => setQuotationDate(e.target.value)}
                required
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Expire Date (মেয়াদ শেষ)
              </label>
              <input
                type="date"
                value={expireDate}
                onChange={(e) => setExpireDate(e.target.value)}
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white"
              />
            </div>
          </div>
        </div>

        {/* Quick Item Clicker Panel (POS-style No-Type Selection) */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
          <div className="bg-gradient-to-r from-blue-50 to-indigo-50/40 px-4 py-3 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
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
                  পণ্য নির্বাচনের জন্য ক্লিক করুন — সাথে সাথে তালিকায় যুক্ত হবে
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
                    const price = Number(item.salesPrice || item.price || 0);

                    return (
                      <button
                        key={item._id}
                        type="button"
                        onClick={() => handleAddItem(item)}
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
                          {addedQty > 0 && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-600 text-white flex items-center gap-0.5 shadow-2xs">
                              <Check className="w-2.5 h-2.5" />
                              {addedQty}
                            </span>
                          )}
                        </div>

                        <div className="text-xs font-bold text-gray-800 line-clamp-2 leading-snug mb-1.5 group-hover:text-blue-600">
                          {item.name || item.itemName}
                        </div>

                        <div className="flex items-center justify-between pt-1 border-t border-gray-100 text-[11px]">
                          <span className="text-emerald-700 font-bold">
                            ৳{price.toLocaleString()}
                          </span>
                          <span className="text-gray-400 text-[10px]">
                            {item.unit?.name || item.unit || "Unit"}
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

        {/* Item Search Bar matching quotations-1.png */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 relative" ref={searchRef}>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-gray-400">
              <Barcode className="w-5 h-5" />
            </div>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Item name / Barcode / Itemcode (Type to search & add to quotation)"
              className="w-full pl-10 pr-4 py-2.5 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] outline-none bg-gray-50/50"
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
                    <span className="font-semibold text-gray-900">{item.name || item.itemName}</span>
                    <span className="text-gray-400 ml-2">[{item.itemCode || "N/A"}]</span>
                  </div>
                  <span className="font-bold text-gray-900">৳{(item.salesPrice || 0)?.toLocaleString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Line Items Table matching quotations-1.png */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <TableScroll stickyFirst headBg="#337ab7"><table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#337ab7] text-white">
                  <th className="py-2.5 px-3 font-semibold w-1/4">Item Name</th>
                  <th className="py-2.5 px-3 font-semibold text-center w-36">Quantity</th>
                  <th className="py-2.5 px-3 font-semibold text-right w-28">Unit Price</th>
                  <th className="py-2.5 px-3 font-semibold text-right w-24">Discount (৳)</th>
                  <th className="py-2.5 px-3 font-semibold text-right w-28">Total Amount</th>
                  <th className="py-2.5 px-3 font-semibold text-center w-14">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {selectedItems.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="text-center py-8 text-gray-400">
                      <FileText className="w-8 h-8 mx-auto text-gray-300 mb-1" />
                      <span>No items in quotation. Search by name or barcode above to add items.</span>
                    </td>
                  </tr>
                ) : (
                  selectedItems.map((row, idx) => (
                    <tr key={idx} className="hover:bg-gray-50/50">
                      <td className="py-2.5 px-3 font-medium text-gray-900">
                        {row.itemName}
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

        {/* Calculations Section matching quotations-1.png */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 bg-white rounded-lg shadow-sm border border-gray-200 p-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs border-b pb-2">
              <span className="font-semibold text-gray-600">Quantity</span>
              <span className="text-base font-bold text-gray-900">{totalQuantity}</span>
            </div>

            <div className="grid grid-cols-2 gap-3 items-center">
              <label className="text-xs font-semibold text-gray-700">Other Charges</label>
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
                placeholder="Quotation remarks or delivery instructions..."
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
                  ৳{totalOtherCharges.toLocaleString(undefined, { minimumFractionDigits: 2 })}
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

        {/* Buttons matching AdminLTE enterprise style */}
        <div className="flex flex-col sm:flex-row items-center justify-end gap-3 pt-4 border-t border-[#d2d6de]">
          <button
            type="submit"
            disabled={quotationsLoading}
            className="w-full sm:w-auto min-w-[150px] py-2.5 px-6 bg-[#00a65a] hover:bg-[#008d4c] text-white font-semibold rounded shadow-xs transition flex items-center justify-center space-x-2 text-sm sm:text-base disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{isEdit ? "Update Quotation" : "Save Quotation"}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate("/quotations")}
            className="w-full sm:w-auto min-w-[130px] py-2.5 px-6 bg-[#f39c12] hover:bg-[#e08e0b] text-white font-semibold rounded shadow-xs transition flex items-center justify-center space-x-2 text-sm sm:text-base"
          >
            <X className="w-4 h-4" />
            <span>Close</span>
          </button>
        </div>
      </form>

      <QuickCustomerModal
        isOpen={isQuickCustomerOpen}
        onClose={() => setIsQuickCustomerOpen(false)}
        warehouseId={warehouseId}
        onCreated={(newCust) => {
          setCustomerId(newCust._id);
          dispatch(fetchCustomers({ businessType: activeBusiness, warehouseId }));
        }}
      />
    </div>
  );
}

import React, { useState, useEffect, useMemo } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import { playAddItemSound } from "../../utils/addItemSound.js";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import {
  SlidersHorizontal,
  Warehouse,
  Calendar,
  Search,
  Trash2,
  Save,
  ArrowLeft,
  AlertTriangle,
  PlusCircle,
  MinusCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Package,
} from "lucide-react";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import toast from "react-hot-toast";
import useBusinessScope from "../../hooks/useBusinessScope.js";
import api from "../../services/api.js";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import { fetchItems } from "../../store/slices/inventorySlice.js";
import { todayBD, bdDate } from "../../utils/bdTime.js";

const ADJUSTMENT_REASONS = [
  { value: "Normal Adjustment", label: "Normal Adjustment / শারীরিক গণনা সমন্বয়" },
  { value: "Poultry Mortality (মুরগি মারা যাওয়া)", label: "🐔 Poultry Mortality (মুরগি মারা যাওয়া)" },
  { value: "Weight Loss / Shrinkage", label: "⚖️ Weight Loss / Shrinkage (ওজন ঘাটতি)" },
  { value: "Expired Medicine (মেয়াদোত্তীর্ণ ওষুধ)", label: "💊 Expired Medicine (মেয়াদোত্তীর্ণ ওষুধ)" },
  { value: "Damaged Goods", label: "📦 Damaged / Broken Goods (ভাঙাচোরা পণ্য)" },
];

export default function StockAdjustmentForm() {
  // Single-business users may only save their own business (backend refuses others)
  const bizScope = useBusinessScope();
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const [searchParams] = useSearchParams();
  const initialItemId = searchParams.get("itemId");

  const { activeBusiness } = useSelector((state) => state.business);
  const { warehouses } = useSelector((state) => state.catalog);
  const { items } = useSelector((state) => state.inventory);

  const rawWarehouses = Array.isArray(warehouses) ? warehouses : [];
  // Manager: warehouse is pinned from the first render so submit never sends ""
  const { isLocked, lockedId, soleWarehouseId } = useWarehouseScope();
  const allRawItems = Array.isArray(items) ? items : items?.items || [];

  const [loading, setLoading] = useState(false);
  const [fetchingExisting, setFetchingExisting] = useState(isEdit);
  const [formData, setFormData] = useState({
    adjustmentDate: todayBD(),
    warehouseId: lockedId || "",
    businessType: activeBusiness === "all" ? "both" : activeBusiness,
    reasonType: "Normal Adjustment",
    note: "",
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [adjustedItems, setAdjustedItems] = useState([]);
  // Products of the selected warehouse only
  const adjWh = isLocked ? lockedId : formData.warehouseId;
  const rawItems = useMemo(
    () => (adjWh ? allRawItems.filter((it) => (String(it.warehouseId?._id || it.warehouseId || "") === String(adjWh) ||
          (it.warehouseStocks || []).some((ws) => String(ws.warehouseId?._id || ws.warehouseId || "") === String(adjWh)))) : []),
    [allRawItems, adjWh]
  );

  // Quantity in the selected warehouse (falls back to the overall stock), plus Category / Brand
  const stockOf = (item) => {
    const target = String((isLocked ? lockedId : formData.warehouseId) || "");
    const ws = (item?.warehouseStocks || []).find(
      (w) => String(w.warehouseId?._id || w.warehouseId || "") === target
    );
    return ws ? Number(ws.quantity) || 0 : Number(item?.currentStock ?? 0);
  };
  const categoryOf = (item) => item?.categoryId?.name || item?.categoryName || item?.category || "";
  const brandOf = (item) => item?.brandId?.name || item?.brandName || item?.brand || "";
  const metaOf = (row) => {
    const it = rawItems.find((i) => String(i._id || i.id) === String(row.itemId));
    return {
      category: row.categoryName || categoryOf(it) || "-",
      brand: row.brandName || brandOf(it) || "-",
    };
  };

  // Quick Item Clicker (POS-style) states
  const [clickerCategory, setClickerCategory] = useState("all");
  const [clickerSearch, setClickerSearch] = useState("");
  const [showQuickClicker, setShowQuickClicker] = useState(true);

  useEffect(() => {
    dispatch(fetchWarehouses());
    dispatch(fetchItems({ limit: 2000 }));
  }, [dispatch]);

  // Set default warehouse
  useEffect(() => {
    if (isLocked) {
      setFormData((prev) => (prev.warehouseId === lockedId ? prev : { ...prev, warehouseId: lockedId }));
      return;
    }
    // only the ONE warehouse is pre-selected - with several the user must choose
    if (soleWarehouseId && !formData.warehouseId && !isEdit) {
      setFormData((prev) => ({ ...prev, warehouseId: soleWarehouseId }));
    }
  }, [soleWarehouseId, formData.warehouseId, isEdit, isLocked, lockedId]);

  // Load existing adjustment in edit mode
  useEffect(() => {
    if (isEdit && id) {
      setFetchingExisting(true);
      api
        .get(`/stock-adjustments/${id}`)
        .then((res) => {
          const adj = res.data?.data;
          if (adj) {
            setFormData({
              adjustmentDate: adj.adjustmentDate
                ? bdDate(adj.adjustmentDate)
                : todayBD(),
              warehouseId: adj.warehouseId?._id || adj.warehouseId || "",
              businessType: bizScope.clamp(adj.businessType || "both"),
              reasonType: adj.reasonType || "Normal Adjustment",
              note: adj.note || "",
            });

            if (Array.isArray(adj.items)) {
              setAdjustedItems(
                adj.items.map((itm) => ({
                  itemId: itm.itemId?._id || itm.itemId,
                  itemName: itm.itemName || itm.itemId?.name,
                  itemCode: itm.itemCode || itm.itemId?.itemCode,
                  unit: itm.unit || "Piece",
                  categoryName: itm.categoryName || itm.itemId?.categoryId?.name || "",
                  brandName: itm.brandName || itm.itemId?.brandId?.name || "",
                  currentStock: (() => {
                    const whId = String(adj.warehouseId?._id || adj.warehouseId || "");
                    const ws = (itm.itemId?.warehouseStocks || []).find(
                      (w) => String(w.warehouseId?._id || w.warehouseId || "") === whId
                    );
                    return ws ? Number(ws.quantity) || 0 : itm.itemId?.currentStock ?? 0;
                  })(),
                  type: itm.type || "Addition",
                  quantity: itm.quantity || 1,
                }))
              );
            }
          }
        })
        .catch((err) => {
          toast.error("Failed to load adjustment details for editing");
        })
        .finally(() => setFetchingExisting(false));
    }
  }, [isEdit, id]);

  // Pre-load item from ?itemId=... query parameter
  useEffect(() => {
    if (initialItemId && rawItems.length > 0 && adjustedItems.length === 0 && !isEdit) {
      const match = rawItems.find((i) => i._id === initialItemId || i.id === initialItemId);
      if (match) {
        setAdjustedItems([
          {
            itemId: match._id || match.id,
            itemName: match.name || match.itemName,
            itemCode: match.itemCode,
            unit: match.unitId?.name || match.unit || "Piece",
            categoryName: categoryOf(match),
            brandName: brandOf(match),
            currentStock: stockOf(match),
            type: "Subtraction",
            quantity: 1,
          },
        ]);
      }
    }
  }, [initialItemId, rawItems, adjustedItems.length, isEdit]);

  // Map of selected items for badge counts
  const selectedItemMap = useMemo(() => {
    const map = {};
    for (const it of adjustedItems) {
      if (it && it.itemId) {
        map[String(it.itemId)] = Number(it.quantity) || 1;
      }
    }
    return map;
  }, [adjustedItems]);

  // Dynamic category tabs for the Quick Clicker
  const categoryTabs = useMemo(() => {
    return [
      { id: "all", label: "সব পণ্য (All Items)" },
      { id: "feed", label: "ফিড (Feed)" },
      { id: "medicine", label: "ওষুধ (Medicine)" },
      { id: "chicks", label: "বাচ্চা (Chicks)" },
    ];
  }, []);

  // Filtered items for the Quick Clicker
  const clickerItems = useMemo(() => {
    let list = rawItems;
    if (clickerCategory !== "all") {
      if (clickerCategory === "feed") {
        list = list.filter((it) => {
          const n = (it.name || it.itemName || "").toLowerCase();
          const c = (it.categoryId?.name || it.category || it.categoryName || "").toLowerCase();
          return n.includes("feed") || n.includes("ফিড") || c.includes("feed") || c.includes("ফিড");
        });
      } else if (clickerCategory === "medicine") {
        list = list.filter((it) => {
          const n = (it.name || it.itemName || "").toLowerCase();
          const c = (it.categoryId?.name || it.category || it.categoryName || "").toLowerCase();
          return (
            n.includes("med") || n.includes("ওষুধ") || n.includes("ঔষধ") || n.includes("vaccine") ||
            c.includes("med") || c.includes("ওষুধ")
          );
        });
      } else if (clickerCategory === "chicks") {
        list = list.filter((it) => {
          const n = (it.name || it.itemName || "").toLowerCase();
          const c = (it.categoryId?.name || it.category || it.categoryName || "").toLowerCase();
          return n.includes("chick") || n.includes("বাচ্চা") || c.includes("chick") || c.includes("বাচ্চা");
        });
      }
    }

    if (clickerSearch.trim()) {
      const q = clickerSearch.toLowerCase().trim();
      list = list.filter((it) => {
        const n = (it.name || it.itemName || "").toLowerCase();
        const code = (it.itemCode || "").toLowerCase();
        return n.includes(q) || code.includes(q);
      });
    }

    return list;
  }, [rawItems, clickerCategory, clickerSearch]);

  const filteredItems = searchQuery.trim()
    ? rawItems.filter((itm) => {
        const q = searchQuery.toLowerCase();
        return (
          (itm.name && itm.name.toLowerCase().includes(q)) ||
          (itm.itemCode && itm.itemCode.toLowerCase().includes(q))
        );
      })
    : [];

  const handleAddItem = (item) => {
    const existing = adjustedItems.find((a) => a.itemId === item._id || a.itemId === item.id);
    if (existing) {
      toast.success(`'${item.name || item.itemName}' already in adjustment list. Updating quantity.`);
      handleUpdateItem(existing.itemId, "quantity", Number(existing.quantity) + 1);
      playAddItemSound();
      return;
    }

    // Default to Subtraction if mortality, expired, weight loss, or damaged
    const isSubtractionDefault =
      formData.reasonType.includes("Mortality") ||
      formData.reasonType.includes("Expired") ||
      formData.reasonType.includes("Weight Loss") ||
      formData.reasonType.includes("Damaged");

    const curStock = stockOf(item);

    playAddItemSound();
    setAdjustedItems((prev) => [
      ...prev,
      {
        itemId: item._id || item.id,
        itemName: item.name || item.itemName,
        itemCode: item.itemCode,
        unit: item.unitId?.name || item.unit || "Piece",
        categoryName: categoryOf(item),
        brandName: brandOf(item),
        currentStock: curStock,
        type: isSubtractionDefault ? "Subtraction" : "Addition",
        quantity: 1,
      },
    ]);
    setSearchQuery("");
  };

  const handleUpdateItem = (itemId, field, value) => {
    setAdjustedItems((prev) =>
      prev.map((itm) => {
        if (itm.itemId === itemId) {
          const updated = { ...itm, [field]: value };

          // Validation Guard against subtracting more than currentStock
          if (field === "quantity" && updated.type === "Subtraction") {
            const num = Number(value);
            if (num > updated.currentStock) {
              toast.error(
                `সতর্কতা: '${updated.itemName}' কমানোর পরিমাণ (${num}) বর্তমান স্টকের (${updated.currentStock}) চেয়ে বেশি হতে পারবে না!`,
                { id: `stock-warn-${itemId}` }
              );
              updated.quantity = updated.currentStock > 0 ? updated.currentStock : 1;
            }
          }

          if (field === "type" && value === "Subtraction") {
            if (Number(updated.quantity) > updated.currentStock) {
              toast.error(
                `সতর্কতা: '${updated.itemName}' কমানোর পরিমাণ বর্তমান স্টকের (${updated.currentStock}) চেয়ে বেশি হতে পারবে না!`,
                { id: `stock-warn-${itemId}` }
              );
              updated.quantity = updated.currentStock > 0 ? updated.currentStock : 1;
            }
          }

          return updated;
        }
        return itm;
      })
    );
  };

  const handleRemoveItem = (itemId) => {
    setAdjustedItems((prev) => prev.filter((a) => a.itemId !== itemId));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.warehouseId) {
      toast.error("Please select a Warehouse for stock adjustment");
      return;
    }

    if (adjustedItems.length === 0) {
      toast.error("Please add at least one item to adjust");
      return;
    }

    for (const itm of adjustedItems) {
      const qty = Number(itm.quantity);
      if (!qty || qty <= 0) {
        toast.error(`Adjustment quantity for '${itm.itemName}' must be greater than zero`);
        return;
      }
      if (itm.type === "Subtraction" && qty > itm.currentStock) {
        toast.error(
          `'${itm.itemName}' এর জন্য কমানোর পরিমাণ (${qty}) বর্তমান স্টকের (${itm.currentStock}) চেয়ে বেশি হতে পারবে না!`
        );
        return;
      }
    }

    try {
      setLoading(true);
      const payload = {
        ...formData,
        items: adjustedItems,
      };

      if (isEdit) {
        await api.put(`/stock-adjustments/${id}`, payload);
        toast.success("Stock adjustment successfully updated & inventory synced!");
      } else {
        await api.post("/stock-adjustments", payload);
        toast.success("Stock adjustment successfully recorded & inventory synced!");
      }
      navigate("/stock/adjustment");
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to record stock adjustment");
    } finally {
      setLoading(false);
    }
  };

  if (fetchingExisting) {
    return (
      <div className="p-12 text-center text-slate-500 text-xs">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600 mx-auto mb-3" />
        Loading stock adjustment data...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <ERPPageHeader
        title={isEdit ? "Edit Stock Adjustment" : "New Stock Adjustment (স্টক সমন্বয়)"}
        breadcrumbs={[
          { label: "Dashboard", link: "/dashboard" },
          { label: "Stock Adjustment", link: "/stock/adjustment" },
          { label: isEdit ? "Edit Adjustment" : "New Adjustment" },
        ]}
        actionButton={
          <Link
            to="/stock/adjustment"
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 text-xs font-semibold rounded transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Adjustment List</span>
          </Link>
        }
      />

      {/* Main Stock Adjustment Form */}
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-gray-200 gap-2">
            <div className="flex items-center space-x-2">
              <SlidersHorizontal className="w-5 h-5 text-emerald-600" />
              <h2 className="text-sm font-bold text-gray-800 uppercase tracking-tight">
                {isEdit ? "Update Stock Adjustment & Reconciliation" : "Stock Reconciliation & Loss Entry"}
              </h2>
            </div>
            <span className="text-xs text-amber-700 font-semibold bg-amber-50 px-2.5 py-1 rounded border border-amber-200 self-start sm:self-auto">
              মৃত মুরগি, মেয়াদোত্তীর্ণ ওষুধ বা ঘাটতি সমন্বয় করুন
            </span>
          </div>

          {/* Form Top Fields */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Adjustment Date */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Adjustment Date (তারিখ) <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                value={formData.adjustmentDate}
                onChange={(e) => setFormData({ ...formData, adjustmentDate: e.target.value })}
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500"
                required
              />
            </div>

            {/* Warehouse */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Warehouse (গুদাম) <span className="text-red-500">*</span>
              </label>
              <WarehouseSelect
                value={isLocked ? lockedId : formData.warehouseId}
                autoSelect={false}
                onChange={(nextWh) => {
                  if (String(nextWh || "") === String(formData.warehouseId || "")) return;
                  // Products belong to a warehouse: a new warehouse starts the adjustment again
                  setFormData((prev) => ({ ...prev, warehouseId: nextWh }));
                  setAdjustedItems([]);
                }}
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-emerald-500 font-semibold"
              />
            </div>

            {/* Reason Type */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Reason / Cause (সমন্বয়ের কারণ) <span className="text-red-500">*</span>
              </label>
              <select
                value={formData.reasonType}
                onChange={(e) => setFormData({ ...formData, reasonType: e.target.value })}
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-emerald-500 font-bold text-gray-800"
              >
                {ADJUSTMENT_REASONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* POS-Style Quick Item Clicker Panel */}
          <div className="border border-blue-200 bg-blue-50/20 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-gradient-to-r from-blue-50 to-indigo-50 border-b border-blue-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-blue-600" />
                <h3 className="text-xs font-bold text-slate-800">
                  Quick Item Clicker / দ্রুত পণ্য নির্বাচন প্যানেল (ক্লিক করলেই যুক্ত হবে)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickClicker(!showQuickClicker)}
                className="text-xs text-blue-700 hover:text-blue-900 font-semibold flex items-center gap-1 cursor-pointer"
              >
                <span>{showQuickClicker ? "সংক্ষেপ করুন (Collapse)" : "দেখান (Expand)"}</span>
                {showQuickClicker ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            {showQuickClicker && (
              <div className="p-3.5 space-y-3">
                {/* Category Filter Tabs & Instant Search */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {categoryTabs.map((tab) => {
                      const isActive = clickerCategory === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setClickerCategory(tab.id)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition cursor-pointer ${
                            isActive
                              ? "bg-blue-600 text-white shadow-xs"
                              : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-100"
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative w-full sm:w-60">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-gray-400" />
                    <input
                      type="text"
                      placeholder="পণ্য খুঁজুন (Search)..."
                      value={clickerSearch}
                      onChange={(e) => setClickerSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Clickable Item Cards Grid */}
                {clickerItems.length === 0 ? (
                  <div className="py-6 text-center text-gray-400 text-xs">
                    কোনো পণ্য পাওয়া যায়নি (No items found in this category)
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 max-h-64 overflow-y-auto pr-1">
                    {clickerItems.map((item) => {
                      const addedQty = selectedItemMap[String(item._id || item.id)] || 0;
                      const stock = stockOf(item);

                      return (
                        <button
                          key={item._id || item.id}
                          type="button"
                          onClick={() => handleAddItem(item)}
                          className={`relative text-left p-2.5 rounded-lg border transition duration-150 cursor-pointer flex flex-col justify-between group ${
                            addedQty > 0
                              ? "bg-emerald-50 border-emerald-400 ring-1 ring-emerald-300 shadow-xs"
                              : "bg-white border-gray-200 hover:border-blue-400 hover:shadow-xs"
                          }`}
                        >
                          <div className="flex items-center justify-between w-full mb-1">
                            <span className="text-[10px] text-gray-400 font-mono truncate max-w-[70px]">
                              {item.itemCode || "ITEM"}
                            </span>
                            {addedQty > 0 ? (
                              <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-emerald-600 text-white flex items-center gap-0.5">
                                <Check className="w-2.5 h-2.5" />
                                {addedQty}
                              </span>
                            ) : (
                              <span
                                className={`text-[10px] px-1.5 py-0.2 rounded font-medium ${
                                  stock <= 0
                                    ? "bg-rose-100 text-rose-700 font-bold"
                                    : "bg-gray-100 text-gray-600"
                                }`}
                              >
                                {stock <= 0 ? "Stock: 0" : `Stock: ${stock}`}
                              </span>
                            )}
                          </div>

                          <div
                            className="font-semibold text-xs text-gray-800 line-clamp-2 leading-tight my-1 group-hover:text-blue-700"
                            title={item.name || item.itemName}
                          >
                            {item.name || item.itemName}
                          </div>

                          <div className="text-[10px] text-gray-500 font-medium leading-tight">
                            <div className="truncate">Category: {categoryOf(item) || "-"}</div>
                            <div className="truncate">Brand: {brandOf(item) || "-"}</div>
                            <div>Qty: {stock}</div>
                            <div>Unit: {item.unitId?.name || item.unit || "Pcs"}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Text Search Fallback */}
          <div className="relative">
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              অথবা নাম বা কোড দিয়ে দ্রুত আইটেম খুঁজুন (Quick Search Bar):
            </label>
            <div className="flex items-center border border-gray-300 rounded-lg px-3 py-2 bg-gray-50 focus-within:bg-white focus-within:ring-1 focus-within:ring-emerald-500">
              <Search className="w-4 h-4 text-gray-400 mr-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="পণ্যের নাম বা কোড লিখুন..."
                className="w-full text-xs bg-transparent focus:outline-none text-gray-800"
              />
            </div>

            {searchQuery.trim() && (
              <div className="absolute left-0 right-0 z-30 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-56 overflow-y-auto divide-y divide-gray-100">
                {filteredItems.length === 0 ? (
                  <div className="p-3 text-xs text-gray-500 text-center">কোনো পণ্য পাওয়া যায়নি</div>
                ) : (
                  filteredItems.map((item) => (
                    <button
                      key={item._id || item.id}
                      type="button"
                      onClick={() => handleAddItem(item)}
                      className="w-full p-2.5 text-left hover:bg-emerald-50 flex items-center justify-between text-xs transition cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-gray-900">{item.name || item.itemName}</div>
                        <div className="text-xs text-gray-500 font-mono">Code: {item.itemCode}</div>
                        <div className="text-xs text-gray-500">
                          Category: {categoryOf(item) || "-"} • Brand: {brandOf(item) || "-"}
                        </div>
                      </div>
                      <span className="font-bold text-gray-700">
                        Quantity: {stockOf(item)}
                        <span className="block text-[11px] font-medium text-gray-500">
                          Unit: {item.unitId?.name || item.unit || "Pcs"}
                        </span>
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Adjusted Items Table */}
          <div className="overflow-x-auto border border-gray-200 rounded-lg">
            <TableScroll><table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-gray-700 uppercase text-xs border-b border-gray-200">
                <tr>
                  <th className="p-3 w-10 text-center">#</th>
                  <th className="p-3">Item Details (পণ্যের বিবরণ)</th>
                  <th className="p-3">Category</th>
                  <th className="p-3">Brand</th>
                  <th className="p-3 text-center">Quantity (Current Stock)</th>
                  <th className="p-3 w-48 text-center">Adjustment Type</th>
                  <th className="p-3 w-36 text-center">Quantity (পরিমাণ)</th>
                  <th className="p-3 text-center">Unit</th>
                  <th className="p-3 text-right w-20">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {adjustedItems.length === 0 ? (
                  <tr>
                    <td colSpan="9" className="p-8 text-center text-gray-400 italic">
                      এখনও কোনো পণ্য যোগ করা হয়নি। উপরের কুইক ক্লিকার অথবা সার্চ বার ব্যবহার করে পণ্য যোগ করুন।
                    </td>
                  </tr>
                ) : (
                  adjustedItems.map((item, idx) => (
                    <tr key={item.itemId} className="hover:bg-gray-50">
                      <td className="p-3 text-center font-mono text-gray-400">{idx + 1}</td>
                      <td className="p-3">
                        <div className="font-bold text-gray-900">{item.itemName}</div>
                        <div className="font-mono text-[10px] text-gray-500">{item.itemCode}</div>
                      </td>
                      <td className="p-3 text-gray-700">{metaOf(item).category}</td>
                      <td className="p-3 text-gray-700">{metaOf(item).brand}</td>
                      <td className="p-3 text-center">
                        <span className="font-bold text-slate-700 font-mono">
                          {Number(item.currentStock || 0).toLocaleString()}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center space-x-1">
                          <button
                            type="button"
                            onClick={() => handleUpdateItem(item.itemId, "type", "Addition")}
                            className={`px-2.5 py-1 text-xs font-bold rounded flex items-center space-x-1 cursor-pointer transition ${
                              item.type === "Addition"
                                ? "bg-emerald-600 text-white shadow-xs"
                                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                            }`}
                          >
                            <PlusCircle className="w-3.5 h-3.5" />
                            <span>(+) যোগ</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateItem(item.itemId, "type", "Subtraction")}
                            className={`px-2.5 py-1 text-xs font-bold rounded flex items-center space-x-1 cursor-pointer transition ${
                              item.type === "Subtraction"
                                ? "bg-rose-600 text-white shadow-xs"
                                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                            }`}
                          >
                            <MinusCircle className="w-3.5 h-3.5" />
                            <span>(-) বিয়োগ</span>
                          </button>
                        </div>
                      </td>
                      <td className="p-3 text-center">
                        <input
                          type="number"
                          step="any"
                          min="0.01"
                          max={item.type === "Subtraction" ? item.currentStock : undefined}
                          value={item.quantity}
                          onChange={(e) => handleUpdateItem(item.itemId, "quantity", e.target.value)}
                          className="w-24 text-center font-bold px-2 py-1 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 font-mono"
                        />
                      </td>
                      <td className="p-3 text-center font-medium text-gray-600">{item.unit}</td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.itemId)}
                          className="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50 transition cursor-pointer"
                          title="Remove item"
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

          {/* Note Input */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Note / মন্তব্য (ঐচ্ছিক)
            </label>
            <textarea
              rows={2}
              value={formData.note}
              onChange={(e) => setFormData({ ...formData, note: e.target.value })}
              placeholder="সমন্বয়ের বিস্তারিত কারণ বা চালান নম্বর এখানে লিখতে পারেন..."
              className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500"
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end space-x-3">
          <Link
            to="/stock/adjustment"
            className="px-5 py-2 border border-gray-300 text-gray-700 rounded-md text-xs font-semibold hover:bg-gray-50 transition"
          >
            বাতিল (Cancel)
          </Link>
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-bold shadow-sm transition flex items-center space-x-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{loading ? "সংরক্ষণ হচ্ছে..." : isEdit ? "সমন্বয় আপডেট করুন (Update)" : "সমন্বয় সংরক্ষণ করুন (Save)"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

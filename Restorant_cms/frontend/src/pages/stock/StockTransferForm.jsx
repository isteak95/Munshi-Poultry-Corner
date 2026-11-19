import React, { useState, useEffect, useMemo } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import { playAddItemSound } from "../../utils/addItemSound.js";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import {
  ArrowLeftRight,
  Warehouse,
  Calendar,
  Search,
  Trash2,
  Save,
  ArrowLeft,
  AlertCircle,
  Package,
  Check,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import toast from "react-hot-toast";
import useBusinessScope from "../../hooks/useBusinessScope.js";
import api from "../../services/api.js";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import { fetchItems } from "../../store/slices/inventorySlice.js";
import { todayBD, bdDate } from "../../utils/bdTime.js";

export default function StockTransferForm() {
  // Single-business users may only save their own business (backend refuses others)
  const bizScope = useBusinessScope();
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const { activeBusiness } = useSelector((state) => state.business);
  const { warehouses } = useSelector((state) => state.catalog);
  const { items } = useSelector((state) => state.inventory);

  const rawWarehouses = Array.isArray(warehouses) ? warehouses : [];
  // Manager: the SOURCE is always their own warehouse (pinned from first render); the DESTINATION may
  // be any other warehouse of the company, so it is loaded separately (a manager's normal warehouse
  // list only contains their own warehouse, which would leave the destination dropdown empty).
  const { isLocked, lockedId } = useWarehouseScope();
  const [companyWarehouses, setCompanyWarehouses] = useState([]);
  const destWarehouses = companyWarehouses.length > 0 ? companyWarehouses : rawWarehouses;
  const allRawItems = Array.isArray(items) ? items : items?.items || [];

  const [loading, setLoading] = useState(false);
  const [fetchingExisting, setFetchingExisting] = useState(isEdit);
  const [formData, setFormData] = useState({
    transferDate: todayBD(),
    fromWarehouseId: lockedId || "",
    toWarehouseId: "",
    businessType: activeBusiness === "all" ? "both" : activeBusiness,
    note: "",
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [transferItems, setTransferItems] = useState([]);
  // Products held by the source warehouse only
  const sourceWh = isLocked ? lockedId : formData.fromWarehouseId;
  const rawItems = useMemo(
    () => (sourceWh ? allRawItems.filter((it) => (String(it.warehouseId?._id || it.warehouseId || "") === String(sourceWh) ||
          (it.warehouseStocks || []).some((ws) => String(ws.warehouseId?._id || ws.warehouseId || "") === String(sourceWh)))) : []),
    [allRawItems, sourceWh]
  );

  // Quick Item Clicker (POS-style) states
  const [clickerCategory, setClickerCategory] = useState("all");
  const [clickerSearch, setClickerSearch] = useState("");
  const [showQuickClicker, setShowQuickClicker] = useState(true);

  useEffect(() => {
    dispatch(fetchWarehouses());
    dispatch(fetchItems());
    api
      .get("/warehouses", { params: { scope: "company" } })
      .then((res) => setCompanyWarehouses(Array.isArray(res.data?.data) ? res.data.data : []))
      .catch(() => setCompanyWarehouses([]));
  }, [dispatch]);

  // Manager: keep the source pinned to the assigned warehouse
  useEffect(() => {
    if (isLocked) {
      setFormData((prev) => (prev.fromWarehouseId === lockedId ? prev : { ...prev, fromWarehouseId: lockedId }));
    }
  }, [isLocked, lockedId]);

  // Manager with exactly one possible destination, or Admin with exactly two warehouses: pre-select
  useEffect(() => {
    if (isEdit) return;
    if (isLocked) {
      const others = destWarehouses.filter((w) => String(w._id) !== String(lockedId));
      if (others.length === 1) {
        setFormData((prev) => (prev.toWarehouseId ? prev : { ...prev, toWarehouseId: others[0]._id }));
      }
    }
  }, [isLocked, lockedId, destWarehouses, isEdit]);


  // Load existing transfer in edit mode
  useEffect(() => {
    if (isEdit && id) {
      setFetchingExisting(true);
      api
        .get(`/stock-transfers/${id}`)
        .then((res) => {
          const tr = res.data?.data;
          if (tr) {
            setFormData({
              transferDate: tr.transferDate
                ? bdDate(tr.transferDate)
                : todayBD(),
              fromWarehouseId: tr.fromWarehouseId?._id || tr.fromWarehouseId || "",
              toWarehouseId: tr.toWarehouseId?._id || tr.toWarehouseId || "",
              businessType: bizScope.clamp(tr.businessType || "both"),
              note: tr.note || "",
            });

            if (Array.isArray(tr.items)) {
              setTransferItems(
                tr.items.map((itm) => ({
                  itemId: itm.itemId?._id || itm.itemId,
                  itemName: itm.itemName || itm.itemId?.name,
                  itemCode: itm.itemCode || itm.itemId?.itemCode,
                  unit: itm.unit || "Piece",
                  availableStock: itm.itemId?.currentStock ?? itm.quantity,
                  quantity: itm.quantity || 1,
                }))
              );
            }
          }
        })
        .catch(() => {
          toast.error("Failed to load stock transfer details for editing");
        })
        .finally(() => setFetchingExisting(false));
    }
  }, [isEdit, id]);

  // Helper to get available stock of an item in the selected fromWarehouse
  const getItemAvailableStock = (item, warehouseId) => {
    if (!item) return 0;
    if (warehouseId && Array.isArray(item.warehouseStocks)) {
      const match = item.warehouseStocks.find(
        (ws) => (ws.warehouseId && ws.warehouseId._id === warehouseId) || ws.warehouseId === warehouseId
      );
      if (match) return match.quantity;
    }
    return item.currentStock ?? 0;
  };

  // Map of selected items for badge counts
  const selectedItemMap = useMemo(() => {
    const map = {};
    for (const it of transferItems) {
      if (it && it.itemId) {
        map[String(it.itemId)] = Number(it.quantity) || 1;
      }
    }
    return map;
  }, [transferItems]);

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
    if (!formData.fromWarehouseId) {
      toast.error("অনুগ্রহ করে আগে প্রেরক গুদাম (Source Warehouse) নির্বাচন করুন");
      return;
    }

    const existing = transferItems.find((t) => t.itemId === item._id || t.itemId === item.id);
    if (existing) {
      const available = getItemAvailableStock(item, formData.fromWarehouseId);
      const nextQty = Number(existing.quantity) + 1;
      if (nextQty > available) {
        toast.error(`'${item.name || item.itemName}' এর স্টক অপর্যাপ্ত (Available: ${available})`);
        return;
      }
      handleUpdateQty(existing.itemId, nextQty);
      playAddItemSound();
      toast.success(`'${item.name || item.itemName}' পরিমাণ বৃদ্ধি করা হয়েছে`);
      return;
    }

    const available = getItemAvailableStock(item, formData.fromWarehouseId);
    if (available <= 0) {
      toast.error(`'${item.name || item.itemName}' এই গুদামে কোনো স্টক নেই (Available: 0)`);
      return;
    }

    playAddItemSound();
    setTransferItems((prev) => [
      ...prev,
      {
        itemId: item._id || item.id,
        itemName: item.name || item.itemName,
        itemCode: item.itemCode,
        unit: item.unitId?.name || item.unit || "Piece",
        availableStock: available,
        quantity: 1,
      },
    ]);
    setSearchQuery("");
  };

  const handleUpdateQty = (itemId, newQty) => {
    const qty = Number(newQty);
    setTransferItems((prev) =>
      prev.map((itm) => {
        if (itm.itemId === itemId) {
          if (qty > itm.availableStock) {
            toast.error(
              `স্থানান্তরের পরিমাণ (${qty}) বিদ্যমান স্টকের (${itm.availableStock}) চেয়ে বেশি হতে পারবে না!`,
              { id: `qty-warn-${itemId}` }
            );
            return { ...itm, quantity: itm.availableStock };
          }
          return { ...itm, quantity: qty };
        }
        return itm;
      })
    );
  };

  const handleRemoveItem = (itemId) => {
    setTransferItems((prev) => prev.filter((t) => t.itemId !== itemId));
  };

  const totalTransferQty = transferItems.reduce((acc, curr) => acc + (Number(curr.quantity) || 0), 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.fromWarehouseId || !formData.toWarehouseId) {
      toast.error("Please select both Source and Destination Warehouses");
      return;
    }

    if (formData.fromWarehouseId === formData.toWarehouseId) {
      toast.error("Source and Destination warehouses cannot be identical (উৎস ও গন্তব্য গুদাম এক হতে পারবে না)");
      return;
    }

    if (transferItems.length === 0) {
      toast.error("Please add at least one item to transfer");
      return;
    }

    // Validate quantities
    for (const itm of transferItems) {
      const qty = Number(itm.quantity);
      if (!qty || qty <= 0) {
        toast.error(`Transfer quantity for '${itm.itemName}' must be greater than zero`);
        return;
      }
      if (qty > itm.availableStock) {
        toast.error(
          `'${itm.itemName}' এর পরিমাণ (${qty}) স্টকের (${itm.availableStock}) চেয়ে বেশি হতে পারবে না!`
        );
        return;
      }
    }

    try {
      setLoading(true);
      const payload = {
        ...formData,
        items: transferItems,
      };

      if (isEdit) {
        await api.put(`/stock-transfers/${id}`, payload);
        toast.success("Stock transfer updated and inventory adjusted successfully!");
      } else {
        await api.post("/stock-transfers", payload);
        toast.success("Stock transfer completed and inventory updated!");
      }
      navigate("/stock/transfer");
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to process stock transfer");
    } finally {
      setLoading(false);
    }
  };

  if (fetchingExisting) {
    return (
      <div className="p-12 text-center text-slate-500 text-xs">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-cyan-600 mx-auto mb-3" />
        Loading stock transfer data...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <ERPPageHeader
        title={isEdit ? "Edit Stock Transfer" : "New Stock Transfer (স্টক স্থানান্তর)"}
        breadcrumbs={[
          { label: "Dashboard", link: "/dashboard" },
          { label: "Stock Transfer", link: "/stock/transfer" },
          { label: isEdit ? "Edit Transfer" : "New Transfer" },
        ]}
        actionButton={
          <Link
            to="/stock/transfer"
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 text-xs font-semibold rounded transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Transfer List</span>
          </Link>
        }
      />

      {/* Main Stock Transfer Form */}
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-gray-200 gap-2">
            <div className="flex items-center space-x-2">
              <ArrowLeftRight className="w-5 h-5 text-cyan-600" />
              <h2 className="text-sm font-bold text-gray-800 uppercase tracking-tight">
                {isEdit ? "Update Warehouse Stock Movement" : "Inter-Warehouse Stock Transfer Challan"}
              </h2>
            </div>
            <span className="text-xs text-cyan-700 font-semibold bg-cyan-50 px-2.5 py-1 rounded border border-cyan-200 self-start sm:self-auto">
              গুদাম থেকে দোকানে বা এক গোডাউন থেকে অন্য গোডাউনে মাল স্থানান্তর
            </span>
          </div>

          {/* Transfer Route & Date */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-slate-50/70 p-4 rounded-lg border border-slate-200">
            {/* Transfer Date */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Transfer Date (চালান তারিখ) <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                value={formData.transferDate}
                onChange={(e) => setFormData({ ...formData, transferDate: e.target.value })}
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-cyan-500"
                required
              />
            </div>

            {/* From Warehouse */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                From Warehouse (উৎস গুদাম) <span className="text-red-500">*</span>
              </label>
              <WarehouseSelect
                value={isLocked ? lockedId : formData.fromWarehouseId}
                autoSelect={false}
                placeholder="-- Select Source Godown --"
                onChange={(newFrom) => {
                  if (String(newFrom || "") === String(formData.fromWarehouseId || "")) return;
                  setFormData((prev) => ({
                    ...prev,
                    fromWarehouseId: newFrom,
                    // Auto-fix if same as destination
                    toWarehouseId: prev.toWarehouseId === newFrom ? "" : prev.toWarehouseId,
                  }));
                  // Products belong to the source warehouse: a new source starts the list again
                  setTransferItems([]);
                }}
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-cyan-500 font-semibold text-gray-800"
              />
            </div>

            {/* To Warehouse */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                To Warehouse (গন্তব্য গুদাম) <span className="text-red-500">*</span>
              </label>
              <select
                value={formData.toWarehouseId}
                onChange={(e) => {
                  const newTo = e.target.value;
                  if (newTo === formData.fromWarehouseId) {
                    toast.error("উৎস গুদাম এবং গন্তব্য গুদাম এক হতে পারবে না!");
                    return;
                  }
                  setFormData((prev) => ({ ...prev, toWarehouseId: newTo }));
                }}
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-cyan-500 font-semibold text-emerald-700"
                required
              >
                <option value="">-- Select Destination Godown --</option>
                {destWarehouses
                  .filter((w) => String(w._id) !== String(isLocked ? lockedId : formData.fromWarehouseId))
                  .map((w) => (
                    <option key={w._id} value={w._id}>
                      {w.name || w.warehouseName} ({w.businessType})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {/* POS-Style Quick Item Clicker Panel */}
          <div className="border border-cyan-200 bg-cyan-50/20 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 bg-gradient-to-r from-cyan-50 to-blue-50 border-b border-cyan-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-cyan-700" />
                <h3 className="text-xs font-bold text-slate-800">
                  Quick Item Clicker / দ্রুত স্থানান্তর নির্বাচন (ক্লিক করলেই যুক্ত হবে)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowQuickClicker(!showQuickClicker)}
                className="text-xs text-cyan-700 hover:text-cyan-900 font-semibold flex items-center gap-1 cursor-pointer"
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
                              ? "bg-cyan-700 text-white shadow-xs"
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
                      className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:outline-none"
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
                      const available = getItemAvailableStock(item, formData.fromWarehouseId);

                      return (
                        <button
                          key={item._id || item.id}
                          type="button"
                          onClick={() => handleAddItem(item)}
                          className={`relative text-left p-2.5 rounded-lg border transition duration-150 cursor-pointer flex flex-col justify-between group ${
                            addedQty > 0
                              ? "bg-cyan-50 border-cyan-400 ring-1 ring-cyan-300 shadow-xs"
                              : "bg-white border-gray-200 hover:border-cyan-400 hover:shadow-xs"
                          }`}
                        >
                          <div className="flex items-center justify-between w-full mb-1">
                            <span className="text-[10px] text-gray-400 font-mono truncate max-w-[70px]">
                              {item.itemCode || "ITEM"}
                            </span>
                            {addedQty > 0 ? (
                              <span className="text-[10px] font-bold px-1.5 py-0.2 rounded-full bg-cyan-700 text-white flex items-center gap-0.5">
                                <Check className="w-2.5 h-2.5" />
                                {addedQty}
                              </span>
                            ) : (
                              <span
                                className={`text-[10px] px-1.5 py-0.2 rounded font-medium ${
                                  available <= 0
                                    ? "bg-rose-100 text-rose-700 font-bold"
                                    : "bg-emerald-50 text-emerald-700 font-bold"
                                }`}
                              >
                                {available <= 0 ? "Stock: 0" : `Avail: ${available}`}
                              </span>
                            )}
                          </div>

                          <div
                            className="font-semibold text-xs text-gray-800 line-clamp-2 leading-tight my-1 group-hover:text-cyan-800"
                            title={item.name || item.itemName}
                          >
                            {item.name || item.itemName}
                          </div>

                          <div className="text-[10px] text-gray-500 font-medium">
                            Unit: {item.unitId?.name || item.unit || "Piece"}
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
              অথবা সার্চ বার দিয়ে পণ্য যুক্ত করুন:
            </label>
            <div className="flex items-center border border-gray-300 rounded-lg px-3 py-2 bg-gray-50 focus-within:bg-white focus-within:ring-1 focus-within:ring-cyan-500">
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
                  filteredItems.map((item) => {
                    const available = getItemAvailableStock(item, formData.fromWarehouseId);
                    return (
                      <button
                        key={item._id || item.id}
                        type="button"
                        onClick={() => handleAddItem(item)}
                        className="w-full p-2.5 text-left hover:bg-cyan-50 flex items-center justify-between text-xs transition cursor-pointer"
                      >
                        <div>
                          <div className="font-bold text-gray-900">{item.name || item.itemName}</div>
                          <div className="text-xs text-gray-500 font-mono">Code: {item.itemCode}</div>
                        </div>
                        <span className="font-bold text-slate-700">
                          Avail in Godown: {available} {item.unitId?.name || item.unit || "Piece"}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Transfer Items Table */}
          <div className="overflow-x-auto border border-gray-200 rounded-lg">
            <TableScroll><table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-gray-700 uppercase text-xs border-b border-gray-200">
                <tr>
                  <th className="p-3 w-10 text-center">#</th>
                  <th className="p-3">Item Details (পণ্যের বিবরণ)</th>
                  <th className="p-3 text-center">Available Stock in Godown</th>
                  <th className="p-3 w-40 text-center">Transfer Qty (পরিমাণ)</th>
                  <th className="p-3 text-center">Unit</th>
                  <th className="p-3 text-right w-20">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {transferItems.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="p-8 text-center text-gray-400 italic">
                      এখনও কোনো পণ্য স্থানান্তর তালিকায় যোগ করা হয়নি। উপরের ক্লিকার বা সার্চ বার দিয়ে যোগ করুন।
                    </td>
                  </tr>
                ) : (
                  transferItems.map((item, idx) => (
                    <tr key={item.itemId} className="hover:bg-gray-50">
                      <td className="p-3 text-center font-mono text-gray-400">{idx + 1}</td>
                      <td className="p-3">
                        <div className="font-bold text-gray-900">{item.itemName}</div>
                        <div className="font-mono text-[10px] text-gray-500">{item.itemCode}</div>
                      </td>
                      <td className="p-3 text-center">
                        <span className="font-bold text-emerald-700 font-mono bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          {item.availableStock} {item.unit}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <input
                          type="number"
                          step="any"
                          min="0.01"
                          max={item.availableStock}
                          value={item.quantity}
                          onChange={(e) => handleUpdateQty(item.itemId, e.target.value)}
                          className="w-24 text-center font-bold px-2 py-1 border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 font-mono text-gray-900"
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
              {transferItems.length > 0 && (
                <tfoot className="bg-slate-50 border-t border-gray-200 font-bold text-xs text-gray-800">
                  <tr>
                    <td colSpan={3} className="p-3 text-right">
                      Total Transfer Quantity (মোট চালান পরিমাণ):
                    </td>
                    <td className="p-3 text-center font-mono text-cyan-800 text-sm">
                      {totalTransferQty}
                    </td>
                    <td colSpan={2} className="p-3 text-gray-500 font-normal">
                      Units
                    </td>
                  </tr>
                </tfoot>
              )}
            </table></TableScroll>
          </div>

          {/* Note Input */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Note / চালানের বিশেষ বিবরণ বা ড্রাইভারের তথ্য (ঐচ্ছিক)
            </label>
            <textarea
              rows={2}
              value={formData.note}
              onChange={(e) => setFormData({ ...formData, note: e.target.value })}
              placeholder="গাড়ি নম্বর, ড্রাইভারের নাম বা বিশেষ কোনো মন্তব্য থাকলে লিখুন..."
              className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500"
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end space-x-3">
          <Link
            to="/stock/transfer"
            className="px-5 py-2 border border-gray-300 text-gray-700 rounded-md text-xs font-semibold hover:bg-gray-50 transition"
          >
            বাতিল (Cancel)
          </Link>
          <button
            type="submit"
            disabled={loading}
            className="px-6 py-2 bg-cyan-700 hover:bg-cyan-800 text-white rounded-md text-xs font-bold shadow-sm transition flex items-center space-x-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{loading ? "সংরক্ষণ হচ্ছে..." : isEdit ? "স্থানান্তর আপডেট করুন (Update)" : "স্থানান্তর সম্পন্ন করুন (Confirm)"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

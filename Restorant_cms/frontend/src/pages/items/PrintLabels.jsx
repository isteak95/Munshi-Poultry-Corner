import React, { useState, useEffect, useMemo } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import { playAddItemSound } from "../../utils/addItemSound.js";
import { Link, useSearchParams } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import {
  Printer,
  Search,
  Trash2,
  Settings,
  Eye,
  RefreshCw,
  ArrowLeft,
  Barcode,
  Layers,
  Plus,
  Minus,
  Sparkles,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import toast from "react-hot-toast";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import { fetchItems } from "../../store/slices/inventorySlice.js";
import axiosInstance from "../../api/axiosInstance.js";

// Helper SVG barcode generator (Deterministic Code128-like pattern)
function BarcodeSVG({ value }) {
  const bars = [];
  const codeStr = value || "000000";
  let x = 10;
  for (let i = 0; i < codeStr.length; i++) {
    const charCode = codeStr.charCodeAt(i);
    const pattern = [
      (charCode % 3) + 1,
      ((charCode >> 1) % 2) + 1,
      ((charCode >> 2) % 3) + 1,
      1,
    ];
    pattern.forEach((width, pIdx) => {
      const isBlack = pIdx % 2 === 0;
      if (isBlack) {
        bars.push(
          <rect
            key={`${i}-${pIdx}`}
            x={x}
            y="0"
            width={width * 1.5}
            height="35"
            fill="#000"
          />
        );
      }
      x += width * 1.5 + 1;
    });
  }

  return (
    <svg
      viewBox={`0 0 ${Math.max(x + 10, 160)} 40`}
      className="w-full h-10 max-w-[170px] mx-auto"
    >
      {bars}
    </svg>
  );
}

export default function PrintLabels() {
  const dispatch = useDispatch();
  const [searchParams] = useSearchParams();
  const initialItemId =
    searchParams.get("itemId") ||
    searchParams.get("id") ||
    searchParams.get("item_id");

  const { items, loading: itemsLoading } = useSelector(
    (state) => state.inventory
  );
  const { activeBusiness } = useSelector((state) => state.business);

  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedItems, setSelectedItems] = useState([]);
  const [showPreview, setShowPreview] = useState(false);
  const [showQuickClicker, setShowQuickClicker] = useState(true);

  // Barcode Printing Configuration
  const [config, setConfig] = useState({
    paperSize: "24-a4", // "continuous", "24-a4", "40-a4"
    showBusinessName: true,
    showItemName: true,
    showPrice: true,
    showBarcodeCode: true,
  });

  useEffect(() => {
    dispatch(fetchItems());
    // Also load categories for clicker category tabs
    axiosInstance
      .get("/categories")
      .then((res) => {
        if (res.data?.success && Array.isArray(res.data.data)) {
          setCategories(res.data.data);
        }
      })
      .catch(() => {});
  }, [dispatch]);

  // If navigated with ?itemId=... or ?id=..., auto-add that item
  useEffect(() => {
    if (initialItemId && items.length > 0) {
      const match = items.find((itm) => itm._id === initialItemId);
      if (match && !selectedItems.some((s) => s._id === match._id)) {
        setSelectedItems([{ ...match, labelQty: 4 }]);
        setShowPreview(true);
      }
    }
  }, [initialItemId, items]);

  // Fast lookup for selected items quantity badge
  const selectedQtyMap = useMemo(() => {
    const map = {};
    selectedItems.forEach((s) => {
      map[s._id] = s.labelQty || 1;
    });
    return map;
  }, [selectedItems]);

  // Category filter tabs
  const categoryTabs = useMemo(() => {
    const tabs = [{ id: "all", label: "All Items (সব পণ্য)" }];
    if (Array.isArray(categories)) {
      categories.forEach((cat) => {
        tabs.push({ id: cat._id, label: cat.name });
      });
    }
    return tabs;
  }, [categories]);

  // Filtered items for quick clicker panel
  const clickerItems = useMemo(() => {
    let list = Array.isArray(items) ? items : [];

    // Business filter
    if (activeBusiness && activeBusiness !== "all") {
      list = list.filter(
        (itm) =>
          itm.businessType === activeBusiness || itm.businessType === "both"
      );
    }

    // Category filter
    if (selectedCategory !== "all") {
      list = list.filter((itm) => {
        const catId = itm.categoryId?._id || itm.categoryId;
        return String(catId) === String(selectedCategory);
      });
    }

    // Search query filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter((itm) => {
        const name = (itm.name || itm.itemName || "").toLowerCase();
        const code = (itm.itemCode || "").toLowerCase();
        const sku = (itm.sku || "").toLowerCase();
        return name.includes(q) || code.includes(q) || sku.includes(q);
      });
    }

    return list;
  }, [items, activeBusiness, selectedCategory, searchQuery]);

  const handleAddItem = (item) => {
    const existing = selectedItems.find((s) => s._id === item._id);
    if (existing) {
      setSelectedItems(
        selectedItems.map((s) =>
          s._id === item._id ? { ...s, labelQty: s.labelQty + 1 } : s
        )
      );
    } else {
      setSelectedItems([...selectedItems, { ...item, labelQty: 4 }]);
    }
    setShowPreview(true);
    playAddItemSound();
    toast.success(`+1 Label for ${item.name || item.itemName}`, {
      id: `print-add-${item._id}`,
      duration: 1200,
    });
  };

  const handleUpdateQty = (id, newQty) => {
    const qty = Math.max(1, parseInt(newQty, 10) || 1);
    setSelectedItems(
      selectedItems.map((s) => (s._id === id ? { ...s, labelQty: qty } : s))
    );
  };

  const handleRemoveItem = (id) => {
    setSelectedItems(selectedItems.filter((s) => s._id !== id));
  };

  const handleClearAll = () => {
    setSelectedItems([]);
  };

  const handlePrint = () => {
    window.print();
  };

  // Generate flat list of individual label stickers
  const labelStickers = useMemo(() => {
    const stickers = [];
    selectedItems.forEach((item) => {
      const qty = item.labelQty || 1;
      for (let i = 0; i < qty; i++) {
        stickers.push(item);
      }
    });
    return stickers;
  }, [selectedItems]);

  return (
    <div className="space-y-6">
      {/* Hide on print */}
      <div className="print:hidden space-y-6">
        <ERPPageHeader
          title="Print Barcode Labels (বারকোড লেবেল প্রিন্ট)"
          subtitle="Generate and print barcode stickers for items"
          breadcrumbs={[
            { label: "Dashboard", link: "/dashboard" },
            { label: "Items List", link: "/items" },
            { label: "Print Labels" },
          ]}
          actionButton={
            <Link
              to="/items"
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 text-xs font-semibold rounded transition"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Items</span>
            </Link>
          }
        />

        {/* TOP: Quick Item Clicker Panel (POS-style No-Type Selection) */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
          <div className="bg-gradient-to-r from-emerald-50 to-teal-50/50 px-4 py-3 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-2.5">
              <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-gray-800 flex items-center gap-2">
                  <span>Quick Item Clicker (ক্লিক করে সরাসরি পণ্য যোগ করুন)</span>
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                    {clickerItems.length} items
                  </span>
                </h3>
                <p className="text-xs text-gray-500">
                  Click any item card below to immediately add it to the label printing queue
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter items..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-white border border-gray-200 rounded-md focus:outline-none focus:ring-1 focus:ring-emerald-500 w-44 md:w-56"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowQuickClicker(!showQuickClicker)}
                className="px-2.5 py-1.5 text-xs text-gray-600 bg-white border border-gray-200 hover:bg-gray-100 rounded-md font-medium flex items-center gap-1 shadow-2xs cursor-pointer"
              >
                {showQuickClicker ? (
                  <>
                    <span>Hide Panel</span>
                    <ChevronUp className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    <span>Show Items</span>
                    <ChevronDown className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>

          {showQuickClicker && (
            <div className="p-4 space-y-3">
              {/* Category Filter Tabs */}
              {categoryTabs.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
                  {categoryTabs.map((tab) => {
                    const isSelected = selectedCategory === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSelectedCategory(tab.id)}
                        className={`px-3 py-1 text-xs rounded-full whitespace-nowrap transition cursor-pointer font-medium ${
                          isSelected
                            ? "bg-emerald-600 text-white shadow-xs"
                            : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Items Grid */}
              {clickerItems.length === 0 ? (
                <div className="py-8 text-center text-gray-400 text-xs italic">
                  No items found matching the selected filter.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 max-h-72 overflow-y-auto pr-1">
                  {clickerItems.map((item) => {
                    const inQueueQty = selectedQtyMap[item._id] || 0;
                    return (
                      <button
                        key={item._id}
                        type="button"
                        onClick={() => handleAddItem(item)}
                        className={`p-2.5 rounded-lg border text-left transition relative flex flex-col justify-between hover:shadow-md cursor-pointer ${
                          inQueueQty > 0
                            ? "border-emerald-500 bg-emerald-50/50"
                            : "border-gray-200 bg-white hover:border-emerald-300"
                        }`}
                      >
                        {inQueueQty > 0 && (
                          <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 bg-emerald-600 text-white text-[10px] font-bold rounded-full shadow-xs">
                            {inQueueQty} in queue
                          </span>
                        )}

                        <div>
                          <div className="text-[11px] font-bold text-gray-800 line-clamp-2 leading-tight">
                            {item.name || item.itemName}
                          </div>
                          <div className="text-[10px] text-gray-400 font-mono mt-0.5">
                            {item.itemCode || "-"}
                          </div>
                        </div>

                        <div className="mt-2 pt-1.5 border-t border-gray-100 flex items-center justify-between text-xs">
                          <span className="font-bold text-emerald-700">
                            ৳ {item.salesPrice || 0}
                          </span>
                          <span className="text-[10px] text-gray-500">
                            Stock: {item.currentStock || 0}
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

        {/* Selected Items & Print Layout Settings Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Left Column: Selected Items Queue Table */}
          <div className="md:col-span-2 bg-white rounded-lg shadow-sm border border-gray-200 p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-200 pb-2">
              <div className="flex items-center space-x-2 text-xs font-bold text-gray-800 uppercase">
                <Barcode className="w-4 h-4 text-emerald-600" />
                <span>Selected Items For Printing ({selectedItems.length})</span>
              </div>
              {selectedItems.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="text-xs text-rose-600 hover:text-rose-700 font-semibold"
                >
                  Clear All
                </button>
              )}
            </div>

            {/* Selected Items Table */}
            <div className="overflow-x-auto border border-gray-200 rounded-lg">
              <TableScroll><table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-gray-700 uppercase text-xs border-b border-gray-200">
                  <tr>
                    <th className="p-2.5">Item Name</th>
                    <th className="p-2.5">Item Code</th>
                    <th className="p-2.5">Price</th>
                    <th className="p-2.5 w-36 text-center">Sticker Qty</th>
                    <th className="p-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {selectedItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan="5"
                        className="p-8 text-center text-gray-400 italic"
                      >
                        No items added yet. Click on any item above to add to the label printing queue.
                      </td>
                    </tr>
                  ) : (
                    selectedItems.map((item) => (
                      <tr key={item._id} className="hover:bg-gray-50">
                        <td className="p-2.5 font-bold text-gray-800">
                          {item.name || item.itemName}
                        </td>
                        <td className="p-2.5 font-mono text-gray-600">
                          {item.itemCode}
                        </td>
                        <td className="p-2.5 font-semibold text-emerald-700">
                          ৳ {item.salesPrice}
                        </td>
                        <td className="p-2.5 text-center">
                          <div className="inline-flex items-center border border-gray-300 rounded overflow-hidden">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateQty(item._id, (item.labelQty || 1) - 1)
                              }
                              className="px-2 py-1 bg-gray-100 hover:bg-gray-200 text-gray-700 transition"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min="1"
                              value={item.labelQty || 1}
                              onChange={(e) =>
                                handleUpdateQty(item._id, e.target.value)
                              }
                              className="w-14 text-xs py-1 border-x border-gray-300 font-bold text-center outline-none"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateQty(item._id, (item.labelQty || 1) + 1)
                              }
                              className="px-2 py-1 bg-gray-100 hover:bg-gray-200 text-gray-700 transition"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                        <td className="p-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item._id)}
                            className="text-red-500 hover:text-red-700 p-1 rounded inline-block"
                            title="Remove"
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

            {selectedItems.length > 0 && (
              <div className="flex items-center justify-between text-xs text-gray-600 bg-gray-50 p-2.5 rounded-lg border border-gray-200">
                <span>
                  Total Items: <strong>{selectedItems.length}</strong>
                </span>
                <span>
                  Total Stickers to Print:{" "}
                  <strong className="text-emerald-700 font-bold">
                    {labelStickers.length}
                  </strong>
                </span>
              </div>
            )}
          </div>

          {/* Right Column: Barcode Settings */}
          <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-5 space-y-4">
            <div className="flex items-center space-x-2 text-xs font-bold text-gray-800 uppercase border-b border-gray-200 pb-2">
              <Settings className="w-4 h-4 text-emerald-600" />
              <span>Label Layout Settings</span>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Sheet Size / Layout (কাগজের সাইজ)
                </label>
                <select
                  value={config.paperSize}
                  onChange={(e) =>
                    setConfig({ ...config, paperSize: e.target.value })
                  }
                  className="w-full text-xs px-2.5 py-2 border border-gray-300 rounded bg-white outline-none focus:ring-1 focus:ring-emerald-500"
                >
                  <option value="24-a4">A4 Sheet (24 Labels - 3 x 8 grid)</option>
                  <option value="40-a4">A4 Sheet (40 Labels - 4 x 10 grid)</option>
                  <option value="continuous">
                    Continuous Thermal Barcode Roll (50mm x 30mm)
                  </option>
                </select>
              </div>

              <div className="space-y-2 pt-2 border-t border-gray-100">
                <span className="block text-xs font-bold text-gray-600">
                  Print Information (স্টিকারে যা দেখাবে):
                </span>

                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.showBusinessName}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        showBusinessName: e.target.checked,
                      })
                    }
                    className="rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Show Store Name (Billing Book)</span>
                </label>

                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.showItemName}
                    onChange={(e) =>
                      setConfig({ ...config, showItemName: e.target.checked })
                    }
                    className="rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Show Item Name (পণ্যের নাম)</span>
                </label>

                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.showPrice}
                    onChange={(e) =>
                      setConfig({ ...config, showPrice: e.target.checked })
                    }
                    className="rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Show Sales Price (বিক্রয় মূল্য)</span>
                </label>

                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.showBarcodeCode}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        showBarcodeCode: e.target.checked,
                      })
                    }
                    className="rounded text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Show Barcode Number (কোড)</span>
                </label>
              </div>

              <div className="pt-3 border-t border-gray-200 flex flex-col space-y-2">
                <button
                  type="button"
                  onClick={() => setShowPreview(true)}
                  disabled={selectedItems.length === 0}
                  className="w-full inline-flex items-center justify-center space-x-1.5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded font-bold text-xs shadow-xs transition disabled:opacity-50 cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  <span>Preview Labels ({labelStickers.length} Stickers)</span>
                </button>

                <button
                  type="button"
                  onClick={handlePrint}
                  disabled={labelStickers.length === 0}
                  className="w-full inline-flex items-center justify-center space-x-1.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold text-xs shadow-xs transition disabled:opacity-50 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Barcode Sheet (প্রিন্ট করুন)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* PRINTABLE BARCODE PREVIEW AREA */}
      {showPreview && labelStickers.length > 0 && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-6 space-y-4 print:p-0 print:border-none print:shadow-none">
          <div className="print:hidden flex items-center justify-between pb-3 border-b border-gray-200">
            <div className="flex items-center space-x-2">
              <Printer className="w-4 h-4 text-emerald-600" />
              <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wide">
                Live Barcode Print Preview ({labelStickers.length} stickers)
              </h3>
            </div>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center space-x-1.5 px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded shadow-xs transition cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print Now</span>
            </button>
          </div>

          {/* Barcode Grid */}
          <div
            className={`grid gap-3 p-2 bg-slate-50/60 rounded border border-gray-200 print:bg-white print:border-none print:p-0 ${
              config.paperSize === "continuous"
                ? "grid-cols-1 max-w-xs mx-auto"
                : config.paperSize === "40-a4"
                ? "grid-cols-2 md:grid-cols-4 print:grid-cols-4 gap-2"
                : "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 print:grid-cols-3 gap-3"
            }`}
          >
            {labelStickers.map((item, index) => (
              <div
                key={index}
                className="bg-white p-3 border border-gray-300 rounded shadow-xs flex flex-col items-center justify-between text-center print:border print:border-black print:shadow-none break-inside-avoid"
              >
                {config.showBusinessName && (
                  <div className="text-xs font-extrabold tracking-wider text-gray-700 uppercase">
                    Billing Book ERP
                  </div>
                )}

                {config.showItemName && (
                  <div className="text-xs font-bold text-gray-900 line-clamp-1 mt-0.5">
                    {item.name || item.itemName}
                  </div>
                )}

                {/* Barcode Lines Graphics */}
                <div className="my-1 w-full px-2">
                  <BarcodeSVG value={item.itemCode || "IT0001"} />
                </div>

                {config.showBarcodeCode && (
                  <div className="font-mono text-xs tracking-widest text-gray-700">
                    *{item.itemCode || "IT0001"}*
                  </div>
                )}

                {config.showPrice && (
                  <div className="text-xs font-black text-gray-900 mt-1 border-t border-gray-100 pt-1 w-full">
                    Price: ৳ {(Number(item.salesPrice) || 0).toFixed(2)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

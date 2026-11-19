import React, { useState, useEffect } from "react";
import { createdAtColumn } from "../../utils/createdAtColumn.jsx";
import { Link, useNavigate } from "react-router-dom";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import useDebouncedValue from "../../hooks/useDebouncedValue.js";
import { useSelector, useDispatch } from "react-redux";
import {
  Package,
  Plus,
  Printer,
  FileSpreadsheet,
  Search,
  RotateCcw,
  Clock,
  Filter,
  Edit2,
  Trash2,
  Sliders,
  RefreshCw,
  BookOpen,
} from "lucide-react";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import ItemThumbnail from "../../components/common/ItemThumbnail.jsx";
import CreatedByCell from "../../components/common/CreatedByCell.jsx";
import ItemStockHistoryModal from "./ItemStockHistoryModal.jsx";
import usePermissions from "../../hooks/usePermissions.js";
import useBusinessScope from "../../hooks/useBusinessScope.js";
import {
  fetchItems,
  deleteItem,
  toggleItemStatus,
} from "../../store/slices/inventorySlice.js";
import {
  fetchCategories,
  fetchBrands,
  fetchWarehouses,
} from "../../store/slices/catalogSlice.js";

export default function ItemList() {
  const bizScope = useBusinessScope();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { can, isAdmin } = usePermissions();


  const { activeBusiness } = useSelector((state) => state.business);
  const { items, loading } = useSelector((state) => state.inventory);
  const { categories, brands } = useSelector((state) => state.catalog);

  // Filters
  const [filterWarehouse, setFilterWarehouse] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterBrand, setFilterBrand] = useState("");
  const [filterStock, setFilterStock] = useState("all"); // all | in | low | out
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 400);
  // Manager/staff are locked to their assigned warehouse; admins can filter by any warehouse.
  const { isLocked, lockedId, warehouses: scopedWarehouses } = useWarehouseScope();
  const managerWarehouseId = lockedId;
  const [filterExpiry, setFilterExpiry] = useState("all");

  // Stock History Modal
  const [selectedItemForHistory, setSelectedItemForHistory] = useState(null);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);

  useEffect(() => {
    dispatch(fetchCategories());
    dispatch(fetchBrands());
    dispatch(fetchWarehouses());
  }, [dispatch]);

  // Reload items when activeBusiness or filters change
  const loadData = () => {
    const params = {};
    if (activeBusiness && activeBusiness !== "all") {
      params.businessType = activeBusiness;
    }
    if (filterType) params.businessType = filterType;
    if (lockedId || filterWarehouse) params.warehouseId = lockedId || filterWarehouse;
    if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
    if (filterCategory) params.categoryId = filterCategory;
    if (filterBrand) params.brandId = filterBrand;
    if (filterStock !== "all") params.stockStatus = filterStock;
    // Expiry filter + expiry-first ordering (shortest remaining expiry on top)
    if (filterExpiry !== "all") params.expiryFilter = filterExpiry;
    params.sortBy = "expiry";

    dispatch(fetchItems(params));
  };

  useEffect(() => {
    loadData();
  }, [dispatch, activeBusiness, filterType, filterWarehouse, filterCategory, filterBrand, filterStock, filterExpiry, debouncedSearch, lockedId]);

  const handleDelete = async (idOrRow) => {
    const id = typeof idOrRow === "object" ? idOrRow?._id : idOrRow;
    const itm = items.find((i) => i._id === id);
    const name = itm ? itm.name || itm.itemName : "this item";
    const curStock = Number(itm?.currentStock || 0);

    if (curStock > 0) {
      await Swal.fire({
        icon: "warning",
        title: "Active Stock Detected",
        html: `Cannot delete <b>"${name}"</b> because it currently has <b>${curStock}</b> units in stock.<br/><span class="text-xs text-gray-500">স্টক ০ না করে ডিলিট করা সম্ভব নয়। প্রয়োজনে স্টক সমন্বয় করুন বা স্ট্যাটাস Inactive করুন।</span>`,
      });
      return;
    }

    const result = await Swal.fire({
      title: "Delete Item?",
      html: `Are you sure you want to delete item <b>"${name}"</b>?<br/><span class="text-xs text-gray-500">This action cannot be undone if not referenced.</span>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Yes, delete item",
      cancelButtonText: "Cancel",
    });

    if (!result.isConfirmed) return;

    try {
      await dispatch(deleteItem(id)).unwrap();
      Swal.fire({
        icon: "success",
        title: "Deleted!",
        text: `Item "${name}" deleted successfully.`,
        timer: 1800,
        showConfirmButton: false,
      });
      toast.success("Item deleted successfully");
      loadData();
    } catch (err) {
      const errMsg = typeof err === "string" ? err : err?.message || "Failed to delete item";
      Swal.fire({
        icon: "error",
        title: "Cannot Delete Item",
        text: errMsg,
      });
      toast.error(errMsg);
    }
  };

  const handleToggleStatus = async (idOrRow) => {
    const id = typeof idOrRow === "object" ? idOrRow?._id : idOrRow;
    try {
      await dispatch(toggleItemStatus(id)).unwrap();
      toast.success("Item status updated");
      loadData();
    } catch (err) {
      toast.error(err || "Failed to update item status");
    }
  };

  const handleOpenStockHistory = (row) => {
    setSelectedItemForHistory(row);
    setIsHistoryModalOpen(true);
  };

  const scopeWarehouseId = managerWarehouseId || filterWarehouse;
  const stockInScope = (row) => {
    if (!scopeWarehouseId) return Number(row.currentStock ?? 0);
    const ws = (row.warehouseStocks || []).find(
      (w) => String(w.warehouseId?._id || w.warehouseId || "") === String(scopeWarehouseId)
    );
    return Number(ws?.quantity ?? 0);
  };

  const allColumns = [
    {
      header: "Image",
      accessor: "image",
      sortable: false,
      render: (row) => (
        <ItemThumbnail
          src={row.image || row.itemImage}
          alt={row.name || row.itemName}
          type={row.businessType}
          size="md"
        />
      ),
    },
    {
      header: "Item Code",
      accessor: "itemCode",
      sortable: true,
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-gray-800 bg-gray-100 px-2 py-0.5 rounded border border-gray-200">
          {row.itemCode || "—"}
        </span>
      ),
    },
    {
      header: "Item Name",
      accessor: "name",
      sortable: true,
      render: (row) => (
        <div>
          <div className="font-bold text-gray-900 text-xs hover:text-emerald-600 transition">
            {row.name || row.itemName}
          </div>
          <div className="flex items-center space-x-2 text-xs text-gray-500 mt-0.5">
            {row.businessType && (
              <span
                className={`px-1.5 py-0.2 rounded font-semibold ${
                  row.businessType === "poultry"
                    ? "bg-amber-100 text-amber-800"
                    : row.businessType === "medicine"
                    ? "bg-blue-100 text-blue-800"
                    : "bg-purple-100 text-purple-800"
                }`}
              >
                {row.businessType}
              </span>
            )}
            {row.description && (
              <span className="text-gray-400 truncate max-w-[150px]">
                {row.description}
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      header: "Category",
      accessor: "categoryId",
      exportValue: (r) => r.categoryId?.name || "",
      sortable: true,
      render: (row) => (row.categoryId?.name ? row.categoryId.name : "—"),
    },
    {
      header: "Brand",
      accessor: "brandId",
      exportValue: (r) => r.brandId?.name || "",
      sortable: true,
      render: (row) => (row.brandId?.name ? row.brandId.name : "—"),
    },
    {
      header: "Unit",
      accessor: "unitId",
      exportValue: (r) => r.unitId?.name || "",
      sortable: false,
      render: (row) => row.unitId?.name || "—",
    },
    {
      header: "Stock Quantity",
      accessor: "currentStock",
      sortable: true,
      exportValue: (r) => stockInScope(r),
      render: (row) => {
        // Warehouse-specific quantity when a warehouse is selected / the user is a manager
        const val = stockInScope(row);
        const alertQty = row.alertQuantity ?? 5;
        const isLow = val <= alertQty;

        return (
          <div className="space-y-1">
            <div className="flex items-center space-x-1.5">
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold font-mono ${
                  val === 0
                    ? "bg-red-100 text-red-800 border border-red-200"
                    : isLow
                    ? "bg-amber-100 text-amber-800 border border-amber-200"
                    : "bg-emerald-100 text-emerald-800 border border-emerald-200"
                }`}
              >
                {val}
              </span>
              {isLow && (
                <span
                  title={`Low Stock! Alert at <= ${alertQty}`}
                  className="px-1.5 py-0.5 rounded text-[10px] bg-rose-50 text-rose-700 border border-rose-200 font-bold"
                >
                  ⚠️ Low
                </span>
              )}
            </div>
          </div>
        );
      },
    },
    {
      header: "Purchase Price",
      adminOnly: true,
      accessor: "purchasePrice",
      exportValue: (r) => r.purchasePrice ?? r.priceWithoutTax ?? 0,
      sortable: true,
      align: "right",
      render: (row) => (
        <span className="font-mono font-medium text-slate-700">
          ৳ {(Number(row.purchasePrice ?? row.priceWithoutTax ?? 0)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      header: "Sales Price",
      accessor: "salesPrice",
      sortable: true,
      align: "right",
      render: (row) => (
        <span className="font-mono font-bold text-slate-900">
          ৳ {(Number(row.salesPrice || 0)).toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    createdAtColumn(),
    {
      header: "Expiry Date (মেয়াদ)",
      accessor: "expiryDate",
      exportValue: (r) => { const d = r.nearestExpiryDate || r.expiryDate; return d ? new Date(d).toLocaleDateString("en-GB") : ""; },
      sortable: true,
      render: (row) => {
        const rowExpiry = row.nearestExpiryDate || row.expiryDate;
        if (!rowExpiry) {
          return <span className="text-gray-400 text-xs italic">—</span>;
        }

        const expDate = new Date(rowExpiry);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const targetDate = new Date(expDate);
        targetDate.setHours(0, 0, 0, 0);

        const diffTime = targetDate - today;
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        const alertThreshold = Number(row.expiryAlertDays) || 30;

        const isExpired = diffDays < 0;
        const isExpiringSoon = !isExpired && diffDays <= alertThreshold;

        return (
          <div className="space-y-1">
            <div className="font-mono text-xs font-semibold text-gray-800">
              {expDate.toLocaleDateString("en-GB")}
            </div>
            {isExpired && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-red-100 text-red-700 border border-red-300 font-bold uppercase tracking-wider">
                ⚠️ Expired
              </span>
            )}
            {isExpiringSoon && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-amber-100 text-amber-800 border border-amber-300 font-bold">
                ⏳ {diffDays === 0 ? "Expires today" : `Expires in ${diffDays}d`}
              </span>
            )}
            {!isExpired && !isExpiringSoon && (
              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                Safe ({diffDays}d)
              </span>
            )}
          </div>
        );
      },
    },
    {
      header: "Created By (তৈরি করেছেন)",
      accessor: "createdBy",
      render: (row) => <CreatedByCell row={row} />,
    },
    {
      header: "Status",
      accessor: "status",
      sortable: true,
      render: (row) => (
        <span
          className={`px-2 py-0.5 rounded text-xs font-semibold ${
            row.status === "Active"
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-gray-100 text-gray-600"
          }`}
        >
          {row.status || "Active"}
        </span>
      ),
    },
  ];

  // Purchase (cost) price is confidential: only Admin / Super Admin see it
  const columns = allColumns.filter((c) => !c.adminOnly || isAdmin);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <ERPPageHeader
        title="Items List (পণ্য তালিকা)"
        breadcrumbs={[
          { label: "Dashboard", link: "/dashboard" },
          { label: "Items", link: "/items" },
          { label: "Items List" },
        ]}
        actionButton={
          <div className="flex items-center space-x-2">
            <Link
              to="/items/import"
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded shadow-sm transition"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Import Items</span>
            </Link>
            <Link
              to="/items/labels"
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold rounded shadow-sm transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Labels</span>
            </Link>
            {can("items", "add") && (
              <Link
                to="/items/create"
                className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded shadow-sm transition"
              >
                <Plus className="w-4 h-4" />
                <span>+ New Item</span>
              </Link>
            )}
          </div>
        }
      />

      {/* TOP FILTERS BAR */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
        <div className="flex items-center space-x-2 pb-3 mb-3 border-b border-gray-100 text-xs font-bold text-gray-700 uppercase">
          <Filter className="w-4 h-4 text-emerald-600" />
          <span>Filter Items</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
          {/* Search */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Search</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-gray-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name, code or SKU..."
                className="w-full text-xs pl-8 pr-2.5 py-1.5 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-emerald-500 outline-none"
              />
            </div>
          </div>

          {/* Warehouse Filter */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">
              Warehouse
            </label>
            <select
              value={lockedId || filterWarehouse}
              onChange={(e) => setFilterWarehouse(e.target.value)}
              disabled={isLocked}
              title={isLocked ? "Locked to your assigned warehouse" : undefined}
              className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-emerald-500 font-medium disabled:bg-gray-100 disabled:cursor-not-allowed"
            >
              {!isLocked && <option value="">All Warehouses</option>}
              {scopedWarehouses.map((w) => (
                <option key={w._id} value={w._id}>
                  {w.name || w.warehouseName}
                </option>
              ))}
            </select>
          </div>

          {/* Business Type Filter */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">
              Item Type
            </label>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-emerald-500 font-medium"
            >
              {!bizScope.isLocked && <option value="">All Types (Poultry & Medicine)</option>}
              {bizScope.isAllowed("poultry") && <option value="poultry">🐔 Poultry Only</option>}
              {bizScope.isAllowed("medicine") && <option value="medicine">💊 Medicine Only</option>}
            </select>
          </div>

          {/* Category Filter */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">
              Category
            </label>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-emerald-500 font-medium"
            >
              <option value="">All Categories</option>
              {categories.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Brand Filter */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">
              Brand
            </label>
            <select
              value={filterBrand}
              onChange={(e) => setFilterBrand(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-emerald-500 font-medium"
            >
              <option value="">All Brands</option>
              {brands.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>

          {/* Stock Status Filter */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Stock Status</label>
            <select
              value={filterStock}
              onChange={(e) => setFilterStock(e.target.value)}
              className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded bg-white focus:ring-1 focus:ring-emerald-500 font-medium"
            >
              <option value="all">All</option>
              <option value="in">In Stock</option>
              <option value="low">Low Stock</option>
              <option value="out">Out of Stock / 0 Stock</option>
            </select>
          </div>

          {/* Expiry Filter */}
          <div>
            <label className="block text-xs font-semibold text-gray-600 mb-1">Expiry (মেয়াদ)</label>
            <select
              value={filterExpiry}
              onChange={(e) => setFilterExpiry(e.target.value)}
              className="w-full h-8 px-2 border border-gray-300 rounded text-xs bg-white"
            >
              <option value="all">All (nearest expiry first)</option>
              <option value="soon7">Expiring within 7 days</option>
              <option value="soon30">Expiring within 30 days</option>
              <option value="soon">Expiring within 60 days</option>
              <option value="expired">Already Expired</option>
              <option value="none">Non-Expiry products</option>
            </select>
          </div>

          {/* Reset */}
          {((!isLocked && filterWarehouse) || filterType || filterCategory || filterBrand || filterStock !== "all" || filterExpiry !== "all" || search) && (
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => {
                  setFilterWarehouse("");
                  setFilterType("");
                  setFilterCategory("");
                  setFilterBrand("");
                  setFilterStock("all");
                  setSearch("");
                  setFilterExpiry("all");
                }}
                className="w-full py-1.5 px-3 rounded text-xs font-semibold border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Clear Filters</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ERP Master Data Table */}
      <ERPDataTable
        title="Items Records"
        permissionModule="items"
        data={items}
        columns={columns}
        loading={loading}
        exportFileName="items_catalog"
        actionDropdownWidth="w-60"
        renderCustomActions={(row, close) => (
          <div className="py-1 text-xs">
            {/* 1. View Stock History */}
            <button
              type="button"
              onClick={() => {
                close();
                handleOpenStockHistory(row);
              }}
              className="w-full flex items-center px-3.5 py-2 text-slate-700 hover:bg-slate-100 hover:text-emerald-700 transition font-medium cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 mr-2.5 text-emerald-600" />
              <span>স্টক খতিয়ান ও বিস্তারিত (Stock History)</span>
            </button>

            {/* 2. Print Labels */}
            <button
              type="button"
              onClick={() => {
                close();
                navigate(`/items/print-labels?itemId=${row._id}`);
              }}
              className="w-full flex items-center px-3.5 py-2 text-slate-700 hover:bg-slate-100 hover:text-indigo-700 transition font-medium cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 mr-2.5 text-indigo-600" />
              <span>লেবেল প্রিন্ট (Print Labels)</span>
            </button>

            {/* 3. Stock Adjustment */}
            {can("stock_adjustments", "add") && (
              <button
                type="button"
                onClick={() => {
                  close();
                  navigate(`/stock/adjustment/create?itemId=${row._id}`);
                }}
                className="w-full flex items-center px-3.5 py-2 text-slate-700 hover:bg-slate-100 hover:text-amber-700 transition font-medium cursor-pointer"
              >
                <Sliders className="w-3.5 h-3.5 mr-2.5 text-amber-600" />
                <span>স্টক সমন্বয় (Stock Adjustment)</span>
              </button>
            )}

            {/* 4. Edit Item */}
            {can("items", "edit") && (
              <button
                type="button"
                onClick={() => {
                  close();
                  navigate(`/items/edit/${row._id}`);
                }}
                className="w-full flex items-center px-3.5 py-2 text-slate-700 hover:bg-slate-100 hover:text-blue-700 transition font-medium cursor-pointer border-t border-gray-100"
              >
                <Edit2 className="w-3.5 h-3.5 mr-2.5 text-blue-600" />
                <span>এডিট (Edit Item)</span>
              </button>
            )}

            {/* 5. Toggle Status */}
            {can("items", "edit") && (
              <button
                type="button"
                onClick={() => {
                  close();
                  handleToggleStatus(row);
                }}
                className="w-full flex items-center px-3.5 py-2 text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition font-medium cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 mr-2.5 text-slate-500" />
                <span>
                  {row.status === "Active"
                    ? "ইন-অ্যাক্টিভ করুন (Make Inactive)"
                    : "অ্যাক্টিভ করুন (Make Active)"}
                </span>
              </button>
            )}

            {/* 6. Delete Item */}
            {can("items", "delete") && (
              <button
                type="button"
                onClick={() => {
                  close();
                  handleDelete(row);
                }}
                className="w-full flex items-center px-3.5 py-2 text-rose-600 hover:bg-rose-50 transition font-medium cursor-pointer border-t border-gray-100"
              >
                <Trash2 className="w-3.5 h-3.5 mr-2.5 text-rose-500" />
                <span>ডিলিট (Delete Item)</span>
              </button>
            )}
          </div>
        )}
      />

      {/* Stock History Modal */}
      {isHistoryModalOpen && selectedItemForHistory && (
        <ItemStockHistoryModal
          item={selectedItemForHistory}
          isOpen={isHistoryModalOpen}
          onClose={() => {
            setIsHistoryModalOpen(false);
            setSelectedItemForHistory(null);
          }}
        />
      )}
    </div>
  );
}

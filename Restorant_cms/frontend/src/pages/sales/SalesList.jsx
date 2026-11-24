import React, { useState, useEffect } from "react";
import { createdAtColumn } from "../../utils/createdAtColumn.jsx";
import TableScroll from "../../components/common/TableScroll.jsx";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { fetchSales, deleteSale } from "../../store/slices/salesSlice.js";
import { fetchWarehouses, fetchCategories } from "../../store/slices/catalogSlice.js";
import { fetchCustomers } from "../../store/slices/partySlice.js";
import ViewSalesPaymentsModal from "./ViewSalesPaymentsModal.jsx";
import QuickSalesReturnModal from "./QuickSalesReturnModal.jsx";
import ActionDropdownPortal from "../../components/common/ActionDropdownPortal.jsx";
import CreatedByCell from "../../components/common/CreatedByCell.jsx";
import { CreatedAtCell } from "../../utils/createdAtColumn.jsx";
import usePermissions from "../../hooks/usePermissions.js";
import toast from "react-hot-toast";
import DatePresetSelect from "../../components/common/DatePresetSelect.jsx";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import useDebouncedValue from "../../hooks/useDebouncedValue.js";
import Swal from "sweetalert2";
import { printCleanTable } from "../../utils/exportUtils.js";
import api from "../../services/api.js";
import { bdDateLabel, bdTime, bdDateTime } from "../../utils/bdTime.js";
import { memoShopName } from "../../utils/printBrand.js";
import { salePaymentType } from "../../utils/salePaymentType.js";
import { saleStatusLabel, ADJUSTED_BY_RETURN } from "../../utils/returnDisplay.js";

// Item categories of a memo (Feed, Medicine, ...), sent by the API as `categoryNames`
const saleCategories = (row) => (Array.isArray(row?.categoryNames) ? row.categoryNames : []);
const saleCategoryText = (row) => saleCategories(row).join(", ") || "-";
// Total quantity of all lines in a memo
const saleQuantity = (row) =>
  Number(row?.totalQuantity) ||
  (row?.items || []).reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
const fmtQty = (n) => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
const fmtMoney = (n) => Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
import {
  ShoppingBag,
  CreditCard,
  MinusCircle,
  Plus,
  Eye,
  Edit,
  Trash2,
  Printer,
  RotateCcw,
  Search,
  ChevronDown,
  FileText,
  Filter,
} from "lucide-react";
// Products sold in this sales memo

// Safely extract product name (prevents [object Object])
const safeProductName = (value) => {
  if (typeof value === "string" || typeof value === "number") {
    return String(value);
  }

  if (value && typeof value === "object") {
    return String(
      value.nameBangla ||
      value.name ||
      value.title ||
      value.productName ||
      "নাম পাওয়া যায়নি"
    );
  }

  return "নাম পাওয়া যায়নি";
};

// Products with their individual quantities
const getSaleProductLines = (row) =>
  (Array.isArray(row?.items) ? row.items : []).map((item) => {
    const rawName =
      item?.productName ||
      item?.productId?.nameBangla ||
      item?.product?.nameBangla ||
      item?.productId?.name ||
      item?.product?.name ||
      item?.nameBangla ||
      item?.name ||
      item?.itemName ||
      item?.description;

    const productName = safeProductName(rawName);
    const quantity = fmtQty(item?.quantity ?? item?.qty ?? 0);

    return `${productName} — Qty: ${quantity}`;
  });

const saleProductNames = (row) =>
  getSaleProductLines(row).join(" | ") || "-";

// Due amount
const saleDue = (row) =>
  Number(row?.dueAmount ?? (
    (Number(row?.grandTotal) || 0) -
    (Number(row?.paidAmount) || 0)
  ));

export default function SalesList() {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const { activeBusiness } = useSelector((state) => state.business);
  const { sales = [], salesSummary = {}, salesLoading } = useSelector((state) => state.sales);
  const { categories = [] } = useSelector((state) => state.catalog);
  const { customers = [] } = useSelector((state) => state.party);

  // Filters
  const [warehouseId, setWarehouseId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [category, setCategory] = useState("all");
  const [paymentStatus, setPaymentStatus] = useState("all");
  const [dueFilter, setDueFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearch = useDebouncedValue(searchTerm, 400);
  const { isLocked, lockedId, warehouses: scopedWarehouses } = useWarehouseScope();
  const effectiveWarehouseId = lockedId || warehouseId;

  // Permissions
  const { can, hasPermission, isSuperAdmin, isAdmin } = usePermissions();
  const canAdd = can("sales", "add");
  const canEdit = can("sales", "edit");
  const canDelete = can("sales", "delete");
  const canReturn = can("sales_returns", "add");

  // Modals
  const [viewingPaymentsSale, setViewingPaymentsSale] = useState(null);
  const [returningSale, setReturningSale] = useState(null);
  const [openActionId, setOpenActionId] = useState(null);

  // Load data
  const loadData = () => {
    dispatch(
      fetchSales({
        businessType: activeBusiness,
        warehouseId: effectiveWarehouseId || undefined,
        customerId: customerId || undefined,
        category: category !== "all" ? category : undefined,
        paymentStatus: paymentStatus !== "all" ? paymentStatus : undefined,
        dueFilter: dueFilter !== "all" ? dueFilter : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        search: searchTerm.trim() || undefined,
      })
    );
  };

  useEffect(() => {
    dispatch(fetchWarehouses());
    dispatch(fetchCategories());
    dispatch(fetchCustomers({ businessType: activeBusiness, warehouseId: effectiveWarehouseId || undefined }));
    // A category picked under another business may not exist here - start from "All" again
    setCategory("all");
  }, [dispatch, activeBusiness, effectiveWarehouseId]);

  useEffect(() => {
    loadData();
  }, [dispatch, activeBusiness, effectiveWarehouseId, customerId, category, paymentStatus, dueFilter, startDate, endDate, debouncedSearch]);


  // Fetch all sales matching the currently applied filters
  const getAllFilteredSales = async () => {
    const res = await api.get("/sales", {
      params: {
        businessType: activeBusiness,
        warehouseId: effectiveWarehouseId || undefined,
        customerId: customerId || undefined,
        category: category !== "all" ? category : undefined,
        paymentStatus: paymentStatus !== "all" ? paymentStatus : undefined,
        dueFilter: dueFilter !== "all" ? dueFilter : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        search: searchTerm.trim() || undefined,
        page: 1,
        limit: 100000,
      },
    });

    if (Array.isArray(res.data?.data?.sales)) {
      return res.data.data.sales;
    }

    throw new Error("Could not load filtered sales data");
  };

  // Handle Search Enter
  const handleSearchKeyDown = (e) => {
    if (e.key === "Enter") {
      loadData();
    }
  };

  const handleDelete = async (id, salesCode) => {
    setOpenActionId(null);
    if (!canDelete) {
      toast.error("You do not have permission to delete sales invoices");
      return;
    }

    const result = await Swal.fire({
      title: "Are you sure?",
      html: `
        <div class="text-left text-sm text-gray-700">
          <p class="mb-2">Are you sure you want to delete sales memo <span class="font-bold text-rose-600">${salesCode || id}</span>?</p>
          <div class="bg-amber-50 border border-amber-200 rounded p-2.5 text-xs text-amber-900 space-y-1">
            <p class="font-semibold text-amber-950">Safe Rollback Guarantee:</p>
            <p>• Stock quantities will be returned to inventory</p>
            <p>• Customer Baki due ledger will be rolled back</p>
            <p>• Cash/Bank payments will be reversed</p>
            <p>• Advance adjustments will be refunded to customer</p>
          </div>
        </div>
      `,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Yes, delete invoice!",
      cancelButtonText: "Cancel",
      reverseButtons: true,
    });

    if (!result.isConfirmed) {
      return;
    }

    try {
      await dispatch(deleteSale(id)).unwrap();
      Swal.fire({
        icon: "success",
        title: "Deleted!",
        text: `Sales invoice ${salesCode} deleted and rolled back successfully.`,
        timer: 2000,
        showConfirmButton: false,
      });
      toast.success(`Sales invoice ${salesCode} deleted and rolled back successfully`);
      loadData();
    } catch (err) {
      const errMsg = typeof err === "string" ? err : err?.message || "Failed to delete sales invoice";
      Swal.fire({
        icon: "error",
        title: "Error Deleting Sale",
        text: errMsg,
      });
      toast.error(errMsg);
    }
  };


  const handleCopy = async () => {
    try {
      const rows = await getAllFilteredSales();

      if (rows.length === 0) {
        toast.error("No data to copy");
        return;
      }

      const headers = [
        "Sales Date",
        "Time (BD)",
        "Sales Code",
        "Category",
        "Customer",
        "Products",
        "Quantity",
        "Total",
        "Paid",
        "Due",
        "Payment Status",
        "Created at",
      ].join("\t");

      const copiedRows = rows.map((r) =>
        [
          r.salesDate ? bdDateLabel(r.salesDate) : "",
          r.salesDate ? bdTime(r.salesDate) : "",
          r.salesCode || "",
          saleCategoryText(r),
          r.customerName || r.customerId?.name || "",
          saleProductNames(r),
          saleQuantity(r),
          r.grandTotal || 0,
          r.paidAmount || 0,
          saleDue(r),
          saleStatusLabel(r),
          r.createdAt ? bdDateTime(r.createdAt) : "",
        ].join("\t")
      );

      await navigator.clipboard.writeText(
        [headers, ...copiedRows].join("\n")
      );

      toast.success("All filtered sales copied successfully!");
    } catch (error) {
      console.error("Copy sales error:", error);
      toast.error("Failed to copy sales data");
    }
  };



  const handleExportCSV = async () => {
    try {
      const rows = await getAllFilteredSales();

      if (rows.length === 0) {
        toast.error("No data to export");
        return;
      }

      const headers = [
        "Sales Date",
        "Time (BD)",
        "Sales Code",
        "Category",
        "Customer",
        "Products",
        "Quantity",
        "Total",
        "Paid",
        "Due",
        "Payment Type",
        "Payment Status",
        "Created at",
      ];

      const exportRows = rows.map((r) => [
        r.salesDate ? bdDateLabel(r.salesDate) : "",
        r.salesDate ? bdTime(r.salesDate) : "",
        r.salesCode || "",
        saleCategoryText(r),
        r.customerName || r.customerId?.name || "",
        saleProductNames(r),
        saleQuantity(r),
        r.grandTotal || 0,
        r.paidAmount || 0,
        saleDue(r),
        salePaymentType(r),
        saleStatusLabel(r),
        r.createdAt ? bdDateTime(r.createdAt) : "",
      ]);

      const csvCell = (value) =>
        `"${String(value ?? "").replace(/"/g, '""')}"`;

      const csvContent =
        "\uFEFF" +
        [
          headers.map(csvCell).join(","),
          ...exportRows.map((row) => row.map(csvCell).join(",")),
        ].join("\n");

      const blob = new Blob([csvContent], {
        type: "text/csv;charset=utf-8;",
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = `sales_list_${Date.now()}.csv`;

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      URL.revokeObjectURL(url);

      toast.success("CSV Export downloaded!");
    } catch (error) {
      console.error("CSV export error:", error);
      toast.error("Failed to export sales data");
    }
  };


  // Print / PDF: a clean statement-style report built from data (never the on-screen table).
  // Header = shop name, warehouse and every applied filter; body = the COMPLETE filtered list
  // (re-fetched without the screen's row limit); last row = totals.
  const [printing, setPrinting] = useState(false);
  const handlePrintClean = async () => {
    if (printing) return;
    setPrinting(true);
    let rows = sales;
    try {
      const res = await api.get("/sales", {
        params: {
          businessType: activeBusiness,
          warehouseId: effectiveWarehouseId || undefined,
          customerId: customerId || undefined,
          category: category !== "all" ? category : undefined,
          paymentStatus: paymentStatus !== "all" ? paymentStatus : undefined,
          dueFilter: dueFilter !== "all" ? dueFilter : undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          search: searchTerm.trim() || undefined,
          page: 1,
          limit: 100000,
        },
      });
      if (Array.isArray(res.data?.data?.sales)) rows = res.data.data.sales;
    } catch {
      toast.error("Could not load the full list; printing the rows shown on screen");
    } finally {
      setPrinting(false);
    }

    if (rows.length === 0) {
      toast.error("No data to print");
      return;
    }


    const columns = [
      {
        header: "Date",
        accessor: "salesDate",
        render: (row) => (row.salesDate ? bdDateLabel(row.salesDate) : "-"),
      },
      {
        header: "Time (BD)",
        accessor: "salesTime",
        render: (row) => (row.salesDate ? bdTime(row.salesDate) : "-"),
      },
      { header: "Sales Code", accessor: "salesCode" },
      {
        header: "Category",
        accessor: "categoryNames",
        render: (row) => saleCategoryText(row),
      },
      {
        header: "Customer Name",
        accessor: "customerName",
        render: (row) => row.customerName || row.customerId?.name || "-",
      },
      {
        header: "Products",
        accessor: "items",
        render: (row) => saleProductNames(row),
      },
      {
        header: "Quantity",
        accessor: "totalQuantity",
        align: "right",
        render: (row) => fmtQty(saleQuantity(row)),
      },
      {
        header: "Total (৳)",
        accessor: "grandTotal",
        align: "right",
        render: (row) => fmtMoney(row.grandTotal),
      },
      {
        header: "Paid (৳)",
        accessor: "paidAmount",
        align: "right",
        render: (row) => fmtMoney(row.paidAmount),
      },
      {
        header: "Due (৳)",
        accessor: "dueAmount",
        align: "right",
        render: (row) => fmtMoney(saleDue(row)),
      },
      {
        header: "Payment Type",
        accessor: "paymentType",
        render: (row) => salePaymentType(row),
      },
      {
        header: "Payment Status",
        accessor: "paymentStatus",
        render: (row) => saleStatusLabel(row),
      },
    ];


    const sum = (fn) => rows.reduce((acc, r) => acc + (Number(fn(r)) || 0), 0);
    // one entry per column above (the "#" column gets the "Total" label automatically)

    const totals = [
      "",                         // Date
      "",                         // Time
      `${rows.length} memo(s)`,   // Sales Code
      "",                         // Category
      "",                         // Customer
      "",                         // Products
      fmtQty(sum(saleQuantity)),  // Quantity
      fmtMoney(sum((r) => r.grandTotal)), // Total
      fmtMoney(sum((r) => r.paidAmount)), // Paid
      fmtMoney(sum(saleDue)),     // Due
      "",                         // Payment Type
      "",                         // Payment Status
    ];


    const warehouseName = effectiveWarehouseId
      ? scopedWarehouses.find((w) => String(w._id) === String(effectiveWarehouseId))?.name || "Selected warehouse"
      : "All Warehouses";
    const customerObj = customerId ? customers.find((c) => String(c._id) === String(customerId)) : null;
    const customerLabel = customerObj
      ? `${customerObj.name || customerObj.customerName}${customerObj.customerCode ? ` (${customerObj.customerCode})` : ""}`
      : "All Customers";
    const dueLabels = { overdue: "Overdue", today: "Due Today", upcoming: "Upcoming" };
    const shopName = memoShopName();

    printCleanTable({
      title: "Sales Memo Report",
      subtitle: `${rows.length} memo(s)`,
      businessName: shopName,
      metaLines: [
        { label: "Shop", value: shopName },
        { label: "Warehouse", value: warehouseName },
        { label: "Customer", value: customerLabel },
        { label: "Category", value: category !== "all" ? category : "All Categories" },
        { label: "Payment Status", value: paymentStatus !== "all" ? paymentStatus : "All" },
        { label: "Due Date", value: dueFilter !== "all" ? dueLabels[dueFilter] || dueFilter : "All" },
        { label: "From Date", value: startDate || "Beginning" },
        { label: "To Date", value: endDate || "Today" },
        { label: "Search", value: searchTerm.trim() || "-" },
      ],
      columns,
      data: rows,
      totals,
    });
  };

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800">Sales List</h1>
          <p className="text-xs text-gray-400 mt-0.5">Home &gt; Sales List</p>
        </div>
      </div>

      {/* Top 4 Summary Cards matching sales-4.png */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Invoices */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 flex overflow-hidden">
          <div className="bg-[#337ab7] w-20 flex items-center justify-center text-white">
            <ShoppingBag className="w-8 h-8" />
          </div>
          <div className="p-4 flex-1">
            <div className="text-2xl font-bold text-[#337ab7]">
              {salesSummary.totalInvoices || 0}
            </div>
            <div className="text-xs font-medium text-gray-500 uppercase mt-1">
              Total Invoices
            </div>
          </div>
        </div>

        {/* Total Invoices Amount */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 flex overflow-hidden">
          <div className="bg-[#d9534f] w-20 flex items-center justify-center text-white">
            <span className="text-3xl font-bold">৳</span>
          </div>
          <div className="p-4 flex-1">
            <div className="text-xl font-bold text-[#d9534f]">
              ৳{(salesSummary.totalSalesAmount || salesSummary.totalInvoicesAmount || 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
            <div className="text-xs font-medium text-gray-500 uppercase mt-1">
              Total Invoices Amount
            </div>
          </div>
        </div>

        {/* Total Received Amount */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 flex overflow-hidden">
          <div className="bg-[#5cb85c] w-20 flex items-center justify-center text-white">
            <CreditCard className="w-8 h-8" />
          </div>
          <div className="p-4 flex-1">
            <div className="text-xl font-bold text-[#5cb85c]">
              ৳{(salesSummary.totalReceivedAmount || salesSummary.totalPaidAmount || 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
            <div className="text-xs font-medium text-gray-500 uppercase mt-1">
              Total Received Amount
            </div>
          </div>
        </div>

        {/* Total Sales Due */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 flex overflow-hidden">
          <div className="bg-[#f0ad4e] w-20 flex items-center justify-center text-white">
            <MinusCircle className="w-8 h-8" />
          </div>
          <div className="p-4 flex-1">
            <div className="text-xl font-bold text-[#f0ad4e]">
              ৳{(salesSummary.totalSalesDue || 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
            <div className="text-xs font-medium text-gray-500 uppercase mt-1">
              Total Sales Due (বাকি)
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar with + New Sales Button matching sales-4.png */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            {/* Warehouse */}
            <div className="w-48">
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Warehouse *
              </label>
              <select
                value={effectiveWarehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                disabled={isLocked}
                title={isLocked ? "Locked to your assigned warehouse" : undefined}
                className="w-full text-sm px-3 py-1.5 border border-[#d2d6de] rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none bg-white disabled:bg-gray-100 disabled:cursor-not-allowed"
              >
                {!isLocked && <option value="">-All Warehouses-</option>}
                {scopedWarehouses.map((wh) => (
                  <option key={wh._id} value={wh._id}>
                    {wh.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Customer */}
            <div className="w-48">
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Customer
              </label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full text-sm px-3 py-1.5 border border-[#d2d6de] rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none bg-white"
              >
                <option value="">-All Customers-</option>
                {customers.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name || c.customerName}
                  </option>
                ))}
              </select>
            </div>

            {/* Product Category / Type Filter (Page 3 marking) */}
            <div className="w-48">
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Category / Type
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full text-sm px-3 py-1.5 border border-[#d2d6de] rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none bg-white font-medium"
              >
                <option value="all">All Categories (সকল)</option>
                {activeBusiness !== "medicine" && (
                  <>
                    <option value="Baby Chick">Baby Chick (বাচ্চা)</option>
                    <option value="Buyback">Bird Buyback (মুরগী বিক্রয়)</option>
                  </>
                )}
                {categories
                  .filter((c, i, arr) => arr.findIndex((x) => String(x.name).trim().toLowerCase() === String(c.name).trim().toLowerCase()) === i)
                  .map((c) => (
                    <option key={c._id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>

            {/* Payment Status */}
            <div className="w-36">
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Payment Status
              </label>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value)}
                className="w-full text-sm px-3 py-1.5 border border-[#d2d6de] rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none bg-white"
              >
                <option value="all">All Statuses</option>
                <option value="Paid">Paid</option>
                <option value="Partial">Partial</option>
                <option value="Unpaid">Unpaid</option>
              </select>
            </div>

            {/* Due Date status */}
            <div className="w-36">
              <label className="block text-sm font-semibold text-slate-700 mb-1">Due Date</label>
              <select
                value={dueFilter}
                onChange={(e) => setDueFilter(e.target.value)}
                className="w-full text-sm px-3 py-1.5 border border-[#d2d6de] rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none bg-white"
              >
                <option value="all">All</option>
                <option value="overdue">Overdue</option>
                <option value="today">Due Today</option>
                <option value="upcoming">Upcoming</option>
              </select>
            </div>

            {/* Quick date presets (BD time) */}
            <DatePresetSelect
              className="w-36"
              startDate={startDate}
              endDate={endDate}
              onChange={(s, e) => { setStartDate(s); setEndDate(e); }}
            />

            {/* From Date */}
            <div className="w-36">
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                From Date
              </label>
              <DateFilterInput
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full text-sm px-3 py-1.5 border border-[#d2d6de] rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
              />
            </div>

            {/* To Date */}
            <div className="w-36">
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                To Date
              </label>
              <DateFilterInput
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] outline-none"
              />
            </div>

            {((!isLocked && warehouseId) || customerId || category !== "all" || paymentStatus !== "all" || dueFilter !== "all" || startDate || endDate || searchTerm) && (
              <button
                type="button"
                onClick={() => {
                  setWarehouseId("");
                  setCustomerId("");
                  setCategory("all");
                  setPaymentStatus("all");
                  setDueFilter("all");
                  setStartDate("");
                  setEndDate("");
                  setSearchTerm("");
                }}
                className="self-end inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-gray-300 rounded bg-white hover:bg-gray-100 text-gray-700 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Clear Filters
              </button>
            )}
          </div>

          {/* + New Sales Button */}
          {canAdd && (
            <div>
              <button
                type="button"
                onClick={() => navigate("/sales/create")}
                className="px-4 py-2 bg-[#00c0ef] hover:bg-[#00acd6] text-white font-medium rounded transition shadow-sm flex items-center space-x-1.5 text-xs"
              >
                <Plus className="w-4 h-4" />
                <span>+ New Sales</span>
              </button>
            </div>
          )}
        </div>

        {/* Search & Export Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-gray-100 export-toolbar print:hidden">
          <div className="flex items-center flex-wrap gap-3">
            <div className="text-xs text-gray-500 font-medium">
              Showing <span className="font-bold text-gray-800">{sales.length}</span> invoices
            </div>
            {/* Export Buttons */}
            <div className="flex items-center flex-wrap gap-1">
              <button
                type="button"
                onClick={handleCopy}
                className="px-2.5 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs shadow-2xs transition cursor-pointer"
                title="Copy to clipboard"
              >
                Copy
              </button>
              <button
                type="button"
                onClick={handleExportCSV}
                className="px-2.5 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs shadow-2xs transition cursor-pointer"
                title="Export Excel"
              >
                Excel
              </button>
              <button
                type="button"
                onClick={handlePrintClean}
                className="px-2.5 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs shadow-2xs transition cursor-pointer"
                title="Export / Save as PDF"
              >
                PDF
              </button>
              <button
                type="button"
                onClick={handlePrintClean}
                className="px-2.5 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs shadow-2xs transition cursor-pointer"
                title="Print Clean Table"
              >
                Print
              </button>
              <button
                type="button"
                onClick={handleExportCSV}
                className="px-2.5 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs shadow-2xs transition cursor-pointer"
                title="Export CSV"
              >
                CSV
              </button>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <div className="relative">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search invoice, customer name or mobile..."
                className="text-xs pl-8 pr-3 py-1.5 border border-gray-300 rounded w-60 outline-none focus:ring-1 focus:ring-[#00a2d3]"
              />
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-2" />
            </div>
            <button
              type="button"
              onClick={loadData}
              className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-medium rounded transition"
            >
              Search
            </button>
          </div>
        </div>
      </div>

      {/* ERP Data Table matching sales-4.png */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto w-full min-h-[300px]">
          <TableScroll><table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#337ab7] text-white">
                <th className="py-2.5 px-4 font-semibold whitespace-nowrap min-w-[110px]">Sales Date</th>
                <th className="py-2.5 px-4 font-semibold whitespace-nowrap min-w-[110px]">Sales Code</th>
                <th className="py-2.5 px-4 font-semibold whitespace-nowrap min-w-[140px]">Category</th>
                <th className="py-2.5 px-4 font-semibold whitespace-nowrap min-w-[180px] sm:min-w-[220px]">Customer Name</th>
                <th className="py-2.5 px-4 font-semibold whitespace-nowrap min-w-[200px]">
                  Product
                </th>
                <th className="py-2.5 px-4 font-semibold text-right whitespace-nowrap min-w-[90px]">Quantity</th>
                <th className="py-2.5 px-4 font-semibold text-right whitespace-nowrap min-w-[110px]">Total (৳)</th>
                <th className="py-2.5 px-4 font-semibold text-right whitespace-nowrap min-w-[110px]">Paid Payment (৳)</th>
                <th className="py-2.5 px-4 font-semibold text-right whitespace-nowrap min-w-[110px]">
                  Due Amount (৳)
                </th>
                <th className="py-2.5 px-4 font-semibold whitespace-nowrap min-w-[150px]">Payment Type</th>
                <th className="py-2.5 px-4 font-semibold text-center whitespace-nowrap min-w-[110px]">Payment Status</th>
                <th className="py-2.5 px-4 font-semibold whitespace-nowrap min-w-[110px]">Created by</th>
                <th className="py-2.5 px-4 font-semibold whitespace-nowrap min-w-[90px]">Created at</th>
                <th className="py-2.5 px-4 font-semibold text-center whitespace-nowrap min-w-[100px] w-28 action-column print:hidden" data-action-col="true">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {salesLoading ? (
                <tr>
                  <td colSpan="14" className="text-center py-10 text-gray-400">
                    Loading sales invoices...
                  </td>
                </tr>
              ) : sales.length === 0 ? (
                <tr>
                  <td colSpan="14" className="text-center py-10 text-gray-400">
                    <FileText className="w-8 h-8 mx-auto text-gray-300 mb-1" />
                    <span>No sales invoices found matching your filters.</span>
                  </td>
                </tr>
              ) : (
                sales.map((row) => {
                  const rowCategories = saleCategories(row);
                  const hasBirdBuyback =
                    row.birdBuyback?.enabled &&
                    (row.birdBuyback?.totalAmount > 0 || row.birdBuyback?.weightKg > 0);
                  const hasTakaJoma = row.paidAmount > 0;

                  return (
                    <tr key={row._id} className="hover:bg-[#f9fafc] transition-colors border-b border-[#f4f4f4]">
                      {/* Date with Bangladesh time underneath */}
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap text-sm min-w-[110px]">
                        <div>{row.salesDate ? bdDateLabel(row.salesDate) : "-"}</div>
                        {row.salesDate && (
                          <div className="text-xs text-slate-500 tabular-nums">{bdTime(row.salesDate)}</div>
                        )}
                      </td>

                      <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap text-sm min-w-[110px]">
                        <div>{row.salesCode}</div>
                        {row.hasReturn && (
                          <span className="inline-block px-2 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 rounded text-xs font-semibold mt-0.5 whitespace-nowrap">
                            ↺ Return Raised
                          </span>
                        )}
                      </td>

                      {/* Item categories of the memo (Feed, Medicine, ...) */}
                      <td className="py-3 px-4 min-w-[140px]">
                        <div className="flex flex-wrap gap-1.5 items-center">
                          {rowCategories.map((cat) => (
                            <span
                              key={cat}
                              className="inline-flex items-center px-2.5 py-1 rounded text-xs font-semibold whitespace-nowrap bg-blue-50 text-blue-800 border border-blue-200"
                            >
                              {cat}
                            </span>
                          ))}
                          {rowCategories.length === 0 && <span className="text-xs text-slate-400">-</span>}
                          {hasBirdBuyback && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold whitespace-nowrap bg-slate-100 text-slate-800 border border-slate-300">
                              🐔 মুরগী জমা (৳{Number(row.birdBuyback.totalAmount || 0).toLocaleString()})
                            </span>
                          )}
                          {hasTakaJoma && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold whitespace-nowrap bg-emerald-50 text-emerald-800 border border-emerald-200">
                              💵 জমা
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-4 min-w-[180px] sm:min-w-[220px]">
                        <div className="font-semibold text-slate-800 text-sm whitespace-nowrap">
                          {row.customerName || row.customerId?.name || "Walk-in customer"}
                        </div>
                        {row.customerId?.nameBangla && (
                          <div className="text-xs text-slate-500 whitespace-nowrap">
                            {row.customerId.nameBangla}
                          </div>
                        )}
                        {row.customerId?.mobile && (
                          <div className="text-xs text-slate-400 whitespace-nowrap">
                            {row.customerId.mobile}
                          </div>
                        )}
                      </td>


                      {/* Products Sold with Individual Quantity */}
                      <td className="py-3 px-4 min-w-[220px] text-slate-700">
                        <div
                          className="flex flex-col gap-1.5"
                          style={{ fontFamily: '"Noto Sans Bengali", sans-serif' }}
                        >
                          {(row.items || []).map((item, index) => {
                            const productName =
                              item.productName ||
                              item.productId?.nameBangla ||
                              item.product?.nameBangla ||
                              item.productId?.name ||
                              item.product?.name ||
                              item.nameBangla ||
                              item.name ||
                              item.itemName ||
                              item.description ||
                              "নাম পাওয়া যায়নি";

                            const productQty = Number(item.quantity ?? item.qty ?? 0);

                            return (
                              <div
                                key={item._id || item.productId?._id || index}
                                className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-cyan-400 border border-blue-200"
                              >
                                <span className="text-xs font-medium text-black-800 break-words">
                                  {productName}
                                </span>

                                <span className="shrink-0 px-2 py-0.5 rounded bg-white border border-blue-200 text-blue-700 font-bold text-xs tabular-nums">
                                  {fmtQty(productQty)}
                                </span>
                              </div>
                            );
                          })}

                          {(!row.items || row.items.length === 0) && (
                            <span className="text-slate-400">-</span>
                          )}
                        </div>
                      </td>



                      <td className="py-3 px-4 text-right font-semibold text-slate-800 whitespace-nowrap tabular-nums text-sm min-w-[90px]">
                        {fmtQty(saleQuantity(row))}
                      </td>

                      <td className="py-3 px-4 text-right font-semibold text-slate-900 whitespace-nowrap tabular-nums text-sm min-w-[110px]">
                        ৳{row.grandTotal?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>

                      <td className="py-3 px-4 text-right font-semibold text-[#00a65a] whitespace-nowrap tabular-nums text-sm min-w-[110px]">
                        ৳{row.paidAmount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                      </td>
                      {/* Due Amount */}
                      <td className="py-3 px-4 text-right font-semibold text-rose-600 whitespace-nowrap tabular-nums text-sm min-w-[110px]">
                        ৳{saleDue(row).toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                      </td>

                      {/* Payment Type: "From Balance" or "<Method> / From Balance" */}
                      <td className="py-3 px-4 whitespace-nowrap text-sm min-w-[150px]">
                        {(() => {
                          const pt = salePaymentType(row);
                          const instant = pt.includes(" / ");
                          return (
                            <span
                              className={`px-2 py-0.5 rounded text-xs font-semibold border ${instant
                                ? "bg-sky-50 text-sky-700 border-sky-200"
                                : "bg-slate-50 text-slate-600 border-slate-200"
                                }`}
                            >
                              {pt}
                            </span>
                          );
                        })()}
                      </td>

                      <td className="py-3 px-4 text-center min-w-[110px]">
                        <span
                          className={`px-2.5 py-0.5 rounded text-xs font-semibold whitespace-nowrap ${saleStatusLabel(row) === ADJUSTED_BY_RETURN
                            ? "bg-sky-50 text-sky-700 border border-sky-300"
                            : row.paymentStatus === "Paid"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-300"
                              : row.paymentStatus === "Partial"
                                ? "bg-amber-50 text-amber-700 border border-amber-300"
                                : "bg-rose-50 text-rose-700 border border-rose-300"
                            }`}
                        >
                          {saleStatusLabel(row)}
                        </span>
                      </td>


                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap text-sm min-w-[110px]">
                        <CreatedByCell row={row} />
                      </td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap text-sm min-w-[110px]"><CreatedAtCell value={row.createdAt} /></td>

                      {/* Action Dropdown matching sales-4.png */}
                      <td className="py-3 px-4 text-center action-column print:hidden" data-action-col="true">
                        <ActionDropdownPortal
                          isOpen={openActionId === row._id}
                          onToggle={() =>
                            setOpenActionId(openActionId === row._id ? null : row._id)
                          }
                          onClose={() => setOpenActionId(null)}
                          menuClassName="w-52"
                        >
                          {(close) => (
                            <div className="py-1">
                              {/* 1. View Invoice */}
                              <button
                                type="button"
                                onClick={() => {
                                  close();
                                  navigate(`/sales/view/${row._id}`);
                                }}
                                className="w-full text-left px-4 py-2 text-gray-700 hover:bg-gray-100 flex items-center space-x-2 text-xs font-medium cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5 text-blue-600" />
                                <span>View Invoice</span>
                              </button>

                              {/* 2. Print Memo */}
                              <button
                                type="button"
                                onClick={() => {
                                  close();
                                  window.open(`/sales/view/${row._id}?print=true`, "_blank");
                                }}
                                className="w-full text-left px-4 py-2 text-gray-700 hover:bg-gray-100 flex items-center space-x-2 text-xs font-medium cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5 text-gray-600" />
                                <span>Print Memo</span>
                              </button>

                              {/* 4. View Payments */}
                              <button
                                type="button"
                                onClick={() => {
                                  close();
                                  setViewingPaymentsSale(row);
                                }}
                                className="w-full text-left px-4 py-2 text-gray-700 hover:bg-gray-100 flex items-center space-x-2 text-xs font-medium cursor-pointer"
                              >
                                <CreditCard className="w-3.5 h-3.5 text-indigo-600" />
                                <span>View Payments</span>
                              </button>

                              {/* 5. Edit Sale */}
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    close();
                                    navigate(`/sales/edit/${row._id}`);
                                  }}
                                  className="w-full text-left px-4 py-2 text-gray-700 hover:bg-gray-100 flex items-center space-x-2 text-xs font-medium cursor-pointer"
                                >
                                  <Edit className="w-3.5 h-3.5 text-amber-600" />
                                  <span>Edit Sale</span>
                                </button>
                              )}



                              {/* 7. Delete Invoice (Only if canDelete) */}
                              {canDelete && (
                                <div className="border-t border-gray-100 pt-1 mt-1">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      close();
                                      handleDelete(row._id, row.salesCode);
                                    }}
                                    className="w-full text-left px-4 py-2 text-rose-600 hover:bg-rose-50 flex items-center space-x-2 text-xs font-medium cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                                    <span>Delete Invoice</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </ActionDropdownPortal>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {/* Footer Summary Row matching sales-4.png */}
            {sales.length > 0 && (
              <tfoot className="bg-gray-100 font-bold text-gray-900 border-t border-gray-300">
                <tr>
                  <td colSpan="5" className="py-3 px-3 text-right">
                    Total :
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {fmtQty(sales.reduce((sum, s) => sum + saleQuantity(s), 0))}
                  </td>
                  <td className="py-3 px-3 text-right">
                    ৳{sales.reduce((sum, s) => sum + (s.grandTotal || 0), 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-3 px-3 text-right text-emerald-700">
                    ৳{sales.reduce((sum, s) => sum + (s.paidAmount || 0), 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  {/* Due Amount */}
                  <td className="py-3 px-3 text-right text-rose-700">
                    ৳{sales.reduce((sum, s) => sum + saleDue(s), 0).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </td>
                  <td colSpan="5"></td>
                </tr>
              </tfoot>
            )}
          </table></TableScroll>
        </div>
      </div>

      {/* View Sales Payments Modal */}
      <ViewSalesPaymentsModal
        sale={viewingPaymentsSale}
        isOpen={Boolean(viewingPaymentsSale)}
        onClose={() => setViewingPaymentsSale(null)}
        onSuccess={loadData}
      />


    </div>
  );
}

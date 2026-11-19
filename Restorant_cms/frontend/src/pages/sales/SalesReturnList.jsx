import React, { useState, useEffect, useRef } from "react";
import { createdAtColumn } from "../../utils/createdAtColumn.jsx";
import TableScroll from "../../components/common/TableScroll.jsx";
import { returnCredit, returnSplitText } from "../../utils/returnDisplay.js";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import {
  fetchSalesReturns,
  deleteSalesReturn,
} from "../../store/slices/salesSlice.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import { fetchCustomers } from "../../store/slices/partySlice.js";
import PaySalesReturnModal from "./PaySalesReturnModal.jsx";
import ViewSalesReturnPaymentsModal from "./ViewSalesReturnPaymentsModal.jsx";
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
import { bdDateLabel, bdTime, bdDateTime } from "../../utils/bdTime.js";

// Item categories of the returned products, sent by the API as `categoryNames`
const returnCategoryText = (row) => (Array.isArray(row?.categoryNames) ? row.categoryNames : []).join(", ") || "-";
// Total returned quantity of all lines
const returnQuantity = (row) =>
  Number(row?.totalQuantity) || (row?.items || []).reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
const fmtQty = (n) => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
import {
  ShoppingBag,
  CreditCard,
  MinusCircle,
  Plus,
  Eye,
  Edit,
  Trash2,
  Printer,
  ChevronDown,
  FileText,
  Search,
  DollarSign,
  RotateCcw,
} from "lucide-react";

export default function SalesReturnList() {
  const dispatch = useDispatch();
  const navigate = useNavigate();

  const { activeBusiness } = useSelector((state) => state.business);
  const {
    salesReturns = [],
    salesReturnSummary = {},
    returnsLoading,
  } = useSelector((state) => state.sales);
  const { customers = [] } = useSelector((state) => state.party);

  // Filters
  const [warehouseId, setWarehouseId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearch = useDebouncedValue(searchTerm, 400);
  const { isLocked, lockedId, warehouses: scopedWarehouses } = useWarehouseScope();
  const effectiveWarehouseId = lockedId || warehouseId;

  // Permissions
  const { can, hasPermission, isAdmin, isSuperAdmin } = usePermissions();
  const canAdd = can("sales_returns", "add");
  const canEdit = can("sales_returns", "edit");
  const canDelete = can("sales_returns", "delete");
  const canPay = can("sales_returns", "edit") || can("sales_returns", "add") || can("accounts", "view") || isAdmin || isSuperAdmin;

  // Modals
  const [payingReturn, setPayingReturn] = useState(null);
  const [viewingPaymentsReturn, setViewingPaymentsReturn] = useState(null);
  const [openActionId, setOpenActionId] = useState(null);

  const loadData = () => {
    dispatch(
      fetchSalesReturns({
        businessType: activeBusiness,
        warehouseId: effectiveWarehouseId || undefined,
        customerId: customerId || undefined,
        paymentStatus: paymentStatus !== "all" ? paymentStatus : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        search: searchTerm.trim() || undefined,
      })
    );
  };

  useEffect(() => {
    dispatch(fetchWarehouses());
    dispatch(fetchCustomers({ businessType: activeBusiness, warehouseId: effectiveWarehouseId || undefined }));
  }, [dispatch, activeBusiness, effectiveWarehouseId]);

  useEffect(() => {
    loadData();
  }, [dispatch, activeBusiness, effectiveWarehouseId, customerId, paymentStatus, startDate, endDate, debouncedSearch]);

  const handleDelete = async (id, returnCode) => {
    setOpenActionId(null);
    if (!canDelete) {
      toast.error("You do not have permission to delete sales returns");
      return;
    }

    const result = await Swal.fire({
      title: "Are you sure?",
      html: `
        <div class="text-left text-sm text-gray-700">
          <p class="mb-2">Are you sure you want to delete sales return memo <span class="font-bold text-rose-600">${returnCode || id}</span>?</p>
          <div class="bg-amber-50 border border-amber-200 rounded p-2.5 text-xs text-amber-900 space-y-1">
            <p class="font-semibold text-amber-950">Safe Rollback:</p>
            <p>• Restores customer return due balance</p>
            <p>• Deducts returned quantities back out of inventory stock</p>
            <p>• Reverses refund payments from account records</p>
          </div>
        </div>
      `,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "Yes, delete it!",
      cancelButtonText: "Cancel",
      reverseButtons: true,
    });

    if (!result.isConfirmed) return;

    try {
      await dispatch(deleteSalesReturn(id)).unwrap();
      Swal.fire({
        icon: "success",
        title: "Deleted!",
        text: `Sales return ${returnCode} deleted and rolled back successfully.`,
        timer: 2000,
        showConfirmButton: false,
      });
      toast.success(`Sales return ${returnCode} deleted successfully`);
      loadData();
    } catch (err) {
      const errMsg = typeof err === "string" ? err : err?.message || "Failed to delete sales return";
      Swal.fire({
        icon: "error",
        title: "Error Deleting Return",
        text: errMsg,
      });
      toast.error(errMsg);
    }
  };

  const handleCopy = () => {
    if (salesReturns.length === 0) {
      toast.error("No data to copy");
      return;
    }
    const headers = ["Return Date", "Sales Code", "Return Code", "Status", "Customer", "Total", "Paid", "Created at"].join("\t");
    const rows = salesReturns
      .map((r) =>
        [
          r.returnDate ? new Date(r.returnDate).toLocaleDateString() : "",
          r.salesCode,
          r.returnCode,
          r.status,
          r.customerName || "",
          r.total || 0,
          r.paidAmount || 0,
          r.createdAt ? bdDateTime(r.createdAt) : "",
        ].join("\t")
      )
      .join("\n");
    navigator.clipboard.writeText(`${headers}\n${rows}`);
    toast.success("Sales returns copied to clipboard!");
  };

  const handleExportCSV = () => {
    if (salesReturns.length === 0) {
      toast.error("No data to export");
      return;
    }
    const headers = ["Return Date", "Sales Code", "Return Code", "Status", "Customer", "Total", "Paid", "Created at"];
    const rows = salesReturns.map((r) => [
      r.returnDate ? new Date(r.returnDate).toLocaleDateString() : "",
      r.salesCode,
      r.returnCode,
      r.status,
      r.customerName || "",
      r.total || 0,
      r.paidAmount || 0,
      r.createdAt ? bdDateTime(r.createdAt) : "",
    ]);
    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `sales_returns_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("CSV Export downloaded!");
  };

  const handlePrintClean = () => {
    const columns = [
      {
        header: "Return Date",
        accessor: "returnDate",
        render: (row) =>
          row.returnDate ? new Date(row.returnDate).toLocaleDateString("en-GB") : "-",
      },
      { header: "Sales Code", accessor: "salesCode" },
      { header: "Return Code", accessor: "returnCode" },
      { header: "Return Status", accessor: "returnStatus" },
      { header: "Category", accessor: "categoryNames", render: (row) => returnCategoryText(row) },
      { header: "Customer Name", accessor: "customerName" },
      { header: "Quantity", accessor: "totalQuantity", align: "right", render: (row) => fmtQty(returnQuantity(row)) },
      {
        header: "Total (৳)",
        accessor: "grandTotal",
        align: "right",
        render: (row) =>
          `৳ ${Number(row.grandTotal || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
      },
      {
        header: "Paid (৳)",
        accessor: "paidAmount",
        align: "right",
        render: (row) =>
          `৳ ${Number(row.paidAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
      },
      { header: "Payment Status", accessor: "paymentStatus" },
      {
        header: "Created by",
        accessor: "createdBy",
        render: (row) => row.createdBy?.name || "Admin",
      },
      createdAtColumn(),
    ];

    printCleanTable({
      title: "Sales Returns List (বিক্রয় ফেরত তালিকা)",
      subtitle: `Total: ${salesReturns.length} returns`,
      columns,
      data: salesReturns,
    });
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800">Sales Returns List</h1>
          <p className="text-xs text-gray-400 mt-0.5">Home &gt; Sales Returns List</p>
        </div>
      </div>

      {/* Top 4 Summary Cards matching sales-return-2.png */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 flex overflow-hidden">
          <div className="bg-[#337ab7] w-20 flex items-center justify-center text-white">
            <ShoppingBag className="w-8 h-8" />
          </div>
          <div className="p-4 flex-1">
            <div className="text-2xl font-bold text-[#337ab7]">
              {salesReturnSummary.totalInvoices || 0}
            </div>
            <div className="text-xs font-medium text-gray-500 uppercase mt-1">
              Total Invoices
            </div>
          </div>
        </div>

        <div className="bg-white rounded-lg shadow-sm border border-gray-200 flex overflow-hidden">
          <div className="bg-[#d9534f] w-20 flex items-center justify-center text-white">
            <span className="text-3xl font-bold">৳</span>
          </div>
          <div className="p-4 flex-1">
            <div className="text-xl font-bold text-[#d9534f]">
              ৳{(salesReturnSummary.totalInvoicesAmount || 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
            <div className="text-xs font-medium text-gray-500 uppercase mt-1">
              Total Invoices Amount
            </div>
          </div>
        </div>

        <div className="bg-white rounded-lg shadow-sm border border-gray-200 flex overflow-hidden">
          <div className="bg-[#5cb85c] w-20 flex items-center justify-center text-white">
            <CreditCard className="w-8 h-8" />
          </div>
          <div className="p-4 flex-1">
            <div className="text-xl font-bold text-[#5cb85c]">
              ৳{(salesReturnSummary.totalReturnedAmount || salesReturnSummary.totalPaidAmount || 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
            <div className="text-xs font-medium text-gray-500 uppercase mt-1">
              Total Refunded Amount
            </div>
          </div>
        </div>

        <div className="bg-white rounded-lg shadow-sm border border-gray-200 flex overflow-hidden">
          <div className="bg-[#f0ad4e] w-20 flex items-center justify-center text-white">
            <MinusCircle className="w-8 h-8" />
          </div>
          <div className="p-4 flex-1">
            <div className="text-xl font-bold text-[#f0ad4e]">
              ৳{(salesReturnSummary.totalSalesReturnDue || 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
            </div>
            <div className="text-xs font-medium text-gray-500 uppercase mt-1">
              Total Sales Return Due
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar with + Create New Button matching sales-return-2.png */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="w-48">
              <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                Warehouse *
              </label>
              <select
                value={effectiveWarehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                disabled={isLocked}
                title={isLocked ? "Locked to your assigned warehouse" : undefined}
                className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] outline-none bg-white disabled:bg-gray-100 disabled:cursor-not-allowed"
              >
                {!isLocked && <option value="">-All Warehouses-</option>}
                {scopedWarehouses.map((wh) => (
                  <option key={wh._id} value={wh._id}>
                    {wh.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="w-48">
              <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                Customer
              </label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] outline-none bg-white"
              >
                <option value="">-All Customers-</option>
                {customers.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name || c.customerName}
                  </option>
                ))}
              </select>
            </div>

            <div className="w-40">
              <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                Payment Status
              </label>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value)}
                className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] outline-none bg-white"
              >
                <option value="all">-All Statuses-</option>
                <option value="Paid">Paid</option>
                <option value="Partial">Partial</option>
                <option value="Unpaid">Unpaid</option>
              </select>
            </div>

            <DatePresetSelect
              className="w-36"
              startDate={startDate}
              endDate={endDate}
              onChange={(s, e) => { setStartDate(s); setEndDate(e); }}
            />

            <div className="w-36">
              <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                From Date
              </label>
              <DateFilterInput
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] outline-none"
              />
            </div>

            <div className="w-36">
              <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                To Date
              </label>
              <DateFilterInput
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] outline-none"
              />
            </div>

            {((!isLocked && warehouseId) || customerId || paymentStatus !== "all" || startDate || endDate || searchTerm) && (
              <button
                type="button"
                onClick={() => {
                  setWarehouseId("");
                  setCustomerId("");
                  setPaymentStatus("all");
                  setStartDate("");
                  setEndDate("");
                  setSearchTerm("");
                  dispatch(fetchSalesReturns({ businessType: activeBusiness, warehouseId: lockedId || undefined }));
                }}
                className="self-end inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-gray-300 rounded bg-white hover:bg-gray-100 text-gray-700"
              >
                <RotateCcw className="w-3 h-3" /> Clear Filters
              </button>
            )}
          </div>

          {canAdd && (
            <div>
              <button
                type="button"
                onClick={() => navigate("/sales/returns/create")}
                className="px-4 py-2 bg-[#00c0ef] hover:bg-[#00acd6] text-white font-medium rounded transition shadow-sm flex items-center space-x-1.5 text-xs"
              >
                <Plus className="w-4 h-4" />
                <span>+ Create New</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-gray-100 export-toolbar print:hidden">
          <div className="flex items-center flex-wrap gap-3">
            <div className="text-xs text-gray-500 font-medium">
              Showing <span className="font-bold text-gray-800">{salesReturns.length}</span> returns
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
                onKeyDown={(e) => e.key === "Enter" && loadData()}
                placeholder="Search return/invoice code, customer, mobile..."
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

      {/* Table matching sales-return-2.png */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto min-h-[300px]">
          <TableScroll><table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#337ab7] text-white">
                <th className="py-2.5 px-3 font-semibold">Return Date</th>
                <th className="py-2.5 px-3 font-semibold">Sales Code</th>
                <th className="py-2.5 px-3 font-semibold">Return Code</th>
                <th className="py-2.5 px-3 font-semibold">Return Status</th>
                <th className="py-2.5 px-3 font-semibold">Category</th>
                <th className="py-2.5 px-3 font-semibold">Customer Name</th>
                <th className="py-2.5 px-3 font-semibold text-right">Quantity</th>
                <th className="py-2.5 px-3 font-semibold text-right">Total (৳)</th>
                <th className="py-2.5 px-3 font-semibold text-right">Paid Payment (৳)</th>
                <th className="py-2.5 px-3 font-semibold text-center">Payment Status</th>
                <th className="py-2.5 px-3 font-semibold">Created by</th>
                <th className="py-2.5 px-3 font-semibold">Created at</th>
                <th className="py-2.5 px-3 font-semibold text-center w-28 action-column print:hidden" data-action-col="true">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {returnsLoading ? (
                <tr>
                  <td colSpan="13" className="text-center py-10 text-gray-400">
                    Loading sales returns...
                  </td>
                </tr>
              ) : salesReturns.length === 0 ? (
                <tr>
                  <td colSpan="13" className="text-center py-10 text-gray-400">
                    <FileText className="w-8 h-8 mx-auto text-gray-300 mb-1" />
                    <span>No sales returns recorded.</span>
                  </td>
                </tr>
              ) : (
                salesReturns.map((row) => (
                  <tr key={row._id} className="hover:bg-gray-50/70 transition">
                    <td className="py-2.5 px-3 text-gray-700">
                      <div className="whitespace-nowrap">{row.returnDate ? bdDateLabel(row.returnDate) : "-"}</div>
                      {row.returnDate && (
                        <div className="text-xs text-gray-500 tabular-nums whitespace-nowrap">{bdTime(row.returnDate)}</div>
                      )}
                    </td>

                    <td className="py-2.5 px-3 font-medium text-blue-600">
                      {row.originalSalesCode || row.saleId?.salesCode || "-"}
                    </td>

                    <td className="py-2.5 px-3 font-bold text-gray-900">{row.returnCode}</td>

                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded font-medium">
                        {row.returnStatus}
                      </span>
                    </td>

                    <td className="py-2.5 px-3 text-gray-700">{returnCategoryText(row)}</td>

                    <td className="py-2.5 px-3 font-medium text-gray-800">
                      {row.customerName || row.customerId?.name}
                    </td>

                    <td className="py-2.5 px-3 text-right font-semibold text-gray-800 tabular-nums">
                      {fmtQty(returnQuantity(row))}
                    </td>

                    <td className="py-2.5 px-3 text-right font-bold text-gray-900">
                      ৳{row.grandTotal?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>

                    <td className="py-2.5 px-3 text-right font-bold text-emerald-600">
                      ৳{row.paidAmount?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                    </td>

                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                          row.paymentStatus === "Paid"
                            ? "bg-emerald-100 text-emerald-800"
                            : row.paymentStatus === "Partial"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-rose-100 text-rose-800"
                        }`}
                      >
                        {row.paymentStatus === "Paid" && returnCredit(row) > 0 ? "Credited" : row.paymentStatus}
                      </span>
                      <div className="text-[10px] text-gray-500 mt-1 whitespace-nowrap">{returnSplitText(row)}</div>
                    </td>

                    <td className="py-2.5 px-3 text-gray-600 whitespace-nowrap">
                      <CreatedByCell row={row} />
                    </td>
                    <td className="py-2.5 px-3 text-gray-600 whitespace-nowrap"><CreatedAtCell value={row.createdAt} /></td>

                    <td className="py-2.5 px-3 text-center action-column print:hidden" data-action-col="true">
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
                              onClick={(e) => {
                                e.stopPropagation();
                                close();
                                navigate(`/sales/returns/view/${row._id}`);
                              }}
                              className="w-full text-left px-4 py-2 text-gray-700 hover:bg-gray-100 flex items-center space-x-2 text-xs font-medium cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 text-blue-600" />
                              <span>View Invoice</span>
                            </button>

                            {/* 2. Print Memo */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                close();
                                window.open(`/sales/returns/view/${row._id}?print=true`, "_blank");
                              }}
                              className="w-full text-left px-4 py-2 text-gray-700 hover:bg-gray-100 flex items-center space-x-2 text-xs font-medium cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5 text-gray-600" />
                              <span>Print Memo</span>
                            </button>

                            {/* 3. Receive/Pay Refund - Only if dueAmount > 0 and permitted */}
                            {row.dueAmount > 0 && canPay && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  close();
                                  setPayingReturn(row);
                                }}
                                className="w-full text-left px-4 py-2 text-emerald-700 font-semibold hover:bg-emerald-50 flex items-center space-x-2 text-xs cursor-pointer"
                              >
                                <DollarSign className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Pay Now (ফেরত পরিশোধ)</span>
                              </button>
                            )}

                            {/* 4. View Payments */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                close();
                                setViewingPaymentsReturn(row);
                              }}
                              className="w-full text-left px-4 py-2 text-gray-700 hover:bg-gray-100 flex items-center space-x-2 text-xs font-medium cursor-pointer"
                            >
                              <CreditCard className="w-3.5 h-3.5 text-indigo-600" />
                              <span>View Payments</span>
                            </button>

                            {/* 5. Edit Return */}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  close();
                                  navigate(`/sales/returns/edit/${row._id}`);
                                }}
                                className="w-full text-left px-4 py-2 text-gray-700 hover:bg-gray-100 flex items-center space-x-2 text-xs font-medium cursor-pointer"
                              >
                                <Edit className="w-3.5 h-3.5 text-amber-600" />
                                <span>Edit Return</span>
                              </button>
                            )}

                            {/* 6. Delete Return */}
                            {canDelete && (
                              <div className="border-t border-gray-100 pt-1 mt-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    close();
                                    handleDelete(row._id, row.returnCode);
                                  }}
                                  className="w-full text-left px-4 py-2 text-rose-600 hover:bg-rose-50 flex items-center space-x-2 text-xs font-medium cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                                  <span>Delete Return</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </ActionDropdownPortal>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {salesReturns.length > 0 && (
              <tfoot className="bg-gray-100 font-bold text-gray-900 border-t border-gray-300">
                <tr>
                  <td colSpan="6" className="py-3 px-3 text-right">
                    Total :
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums">
                    {fmtQty(salesReturns.reduce((sum, r) => sum + returnQuantity(r), 0))}
                  </td>
                  <td className="py-3 px-3 text-right">
                    ৳{salesReturns.reduce((sum, r) => sum + (r.grandTotal || 0), 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  <td className="py-3 px-3 text-right text-emerald-700">
                    ৳{salesReturns.reduce((sum, r) => sum + (r.paidAmount || 0), 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  <td colSpan="4"></td>
                </tr>
              </tfoot>
            )}
          </table></TableScroll>
        </div>
      </div>

      <PaySalesReturnModal
        salesReturn={payingReturn}
        isOpen={Boolean(payingReturn)}
        onClose={() => setPayingReturn(null)}
        onSuccess={loadData}
      />

      <ViewSalesReturnPaymentsModal
        salesReturn={viewingPaymentsReturn}
        isOpen={Boolean(viewingPaymentsReturn)}
        onClose={() => setViewingPaymentsReturn(null)}
        onSuccess={loadData}
      />
    </div>
  );
}

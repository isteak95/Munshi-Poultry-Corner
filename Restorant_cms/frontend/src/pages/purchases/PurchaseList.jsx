import React, { useState, useEffect, useMemo } from "react";
import { purchaseStatusLabel, ADJUSTED_BY_RETURN } from "../../utils/returnDisplay.js";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import {
  fetchPurchases,
  deletePurchase,
} from "../../store/slices/purchaseSlice.js";
import { fetchSuppliers } from "../../store/slices/partySlice.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import CreatedByCell from "../../components/common/CreatedByCell.jsx";
import PayPurchaseModal from "./PayPurchaseModal.jsx";
import ViewPurchasePaymentsModal from "./ViewPurchasePaymentsModal.jsx";
import usePermissions from "../../hooks/usePermissions.js";
import toast from "react-hot-toast";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import useDebouncedValue from "../../hooks/useDebouncedValue.js";
import Swal from "sweetalert2";
import {
  Home,
  Plus,
  Eye,
  Edit2,
  DollarSign,
  Receipt,
  Printer,
  RotateCcw,
  Trash2,
  Filter,
  FileSpreadsheet,
  CheckCircle,
  Clock,
  AlertCircle,
  Package,
} from "lucide-react";

// Status is always derived from the live amounts, so a memo settled through the supplier's
// balance / due payment can never keep showing a stale label.
// A memo settled by a purchase return's credit shows "Adjusted by return" (utils/returnDisplay.js).
const paymentStatusOf = (row) => purchaseStatusLabel(row);

export default function PurchaseList() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { can } = usePermissions();

  const { purchases, purchaseSummary, loading } = useSelector((state) => state.purchase);
  const { activeBusiness } = useSelector((state) => state.business);
  const { suppliers } = useSelector((state) => state.party);
  const { isLocked, lockedId, warehouses } = useWarehouseScope();

  // Filters State
  const [filters, setFilters] = useState({
    search: "",
    warehouseId: "",
    supplierId: "",
    purchaseStatus: "all",
    paymentStatus: "all",
    startDate: "",
    endDate: "",
  });

  // Modal State
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [isViewPaymentsOpen, setIsViewPaymentsOpen] = useState(false);

  const debouncedSearch = useDebouncedValue(filters.search, 400);
  const filterKey = JSON.stringify({ ...filters, search: "" });

  const loadData = () => {
    dispatch(
      fetchPurchases({
        businessType: activeBusiness,
        warehouseId: lockedId || filters.warehouseId || undefined,
        search: debouncedSearch.trim() || undefined,
        supplierId: filters.supplierId || undefined,
        purchaseStatus: filters.purchaseStatus !== "all" ? filters.purchaseStatus : undefined,
        paymentStatus: filters.paymentStatus !== "all" ? filters.paymentStatus : undefined,
        startDate: filters.startDate || undefined,
        endDate: filters.endDate || undefined,
      })
    );
  };

  useEffect(() => {
    dispatch(fetchSuppliers({ businessType: activeBusiness, warehouseId: lockedId || filters.warehouseId || undefined }));
    dispatch(fetchWarehouses({ businessType: activeBusiness }));
  }, [dispatch, activeBusiness, lockedId, filters.warehouseId]);

  useEffect(() => {
    loadData();
  }, [dispatch, activeBusiness, filterKey, debouncedSearch, lockedId]);

  // A memo that just became Paid leaves the Unpaid / Partial Paid views at once (the list in the
  // store is patched by the payment response before the server list is re-fetched).
  const visiblePurchases = useMemo(() => {
    const list = Array.isArray(purchases) ? purchases : [];
    if (filters.paymentStatus === "all") return list;
    const want = filters.paymentStatus === "Partial" ? "Partial Paid" : filters.paymentStatus;
    // "Paid" filter keeps memos settled by a return too
    return list.filter((p) => paymentStatusOf(p) === want || (want === "Paid" && paymentStatusOf(p) === ADJUSTED_BY_RETURN));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [purchases, filters.paymentStatus]);

  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    setFilters((prev) => ({ ...prev, [name]: value }));
  };

  const handleResetFilters = () => {
    setFilters({
      search: "",
      warehouseId: "",
      supplierId: "",
      purchaseStatus: "all",
      paymentStatus: "all",
      startDate: "",
      endDate: "",
    });
  };

  const handleDelete = async (id) => {
    const purchase = purchases.find((p) => p._id === id);
    if (!purchase) return;

    const result = await Swal.fire({
      title: "ক্রয় চালান ডিলিট করবেন?",
      html: `
        <div class="text-left text-sm text-gray-700">
          <p class="mb-2">আপনি কি নিশ্চিত যে ক্রয় মেমো <b>${purchase.purchaseCode}</b> ডিলিট করতে চান?</p>
          <div class="bg-amber-50 border border-amber-200 rounded p-2 text-xs text-amber-900 space-y-1">
            <p>• প্রাপ্ত পণ্যের স্টক স্বয়ংক্রিয়ভাবে ইনভেন্টরি থেকে হ্রাস করা হবে।</p>
            <p>• সরবরাহকারীর ক্রয় বকেয়া (Due) রিভার্স হবে।</p>
            <p>• পরিশোধিত ক্যাশ/ব্যাংক ব্যালেন্স অ্যাকাউন্টে ফেরত যাবে।</p>
          </div>
        </div>
      `,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "হ্যাঁ, ডিলিট করুন!",
      cancelButtonText: "বাতিল",
      reverseButtons: true,
    });

    if (!result.isConfirmed) return;

    try {
      await dispatch(deletePurchase(id)).unwrap();
      Swal.fire({
        icon: "success",
        title: "ডিলিট সফল!",
        text: `ক্রয় চালান ${purchase.purchaseCode} সফলভাবে ডিলিট ও রোলব্যাক হয়েছে।`,
        timer: 1500,
        showConfirmButton: false,
      });
      loadData();
    } catch (err) {
      Swal.fire({
        icon: "error",
        title: "ব্যর্থ হয়েছে!",
        text: typeof err === "string" ? err : err?.message || "Failed to delete purchase",
      });
    }
  };

  // Modals always work on the freshest copy of the memo (after a payment / delete)
  const liveSelectedPurchase = selectedPurchase
    ? (Array.isArray(purchases) ? purchases : []).find((p) => p._id === selectedPurchase._id) || selectedPurchase
    : null;

  const handleOpenPay = (purchase) => {
    if (purchase.dueAmount <= 0) {
      toast.error("This purchase is already fully paid!");
      return;
    }
    setSelectedPurchase(purchase);
    setIsPayModalOpen(true);
  };

  const handleOpenViewPayments = (purchase) => {
    setSelectedPurchase(purchase);
    setIsViewPaymentsOpen(true);
  };

  // Table Columns matching purchases-2.png
  const columns = [
    {
      header: "Purchase Date",
      accessor: "purchaseDate",
      render: (row) => (
        <span className="text-gray-700 whitespace-nowrap">
          {new Date(row.purchaseDate).toLocaleString("en-GB")}
        </span>
      ),
    },
    {
      header: "Purchase Code",
      accessor: "purchaseCode",
      render: (row) => (
        <Link
          to={`/purchases/view/${row._id}`}
          className="font-mono text-cyan-800 hover:text-cyan-900 font-bold hover:underline"
        >
          {row.purchaseCode}
        </Link>
      ),
    },
    {
      header: "Reference No",
      accessor: "referenceNo",
      render: (row) => <span className="text-gray-600">{row.referenceNo || "-"}</span>,
    },
    {
      header: "Purchase Status",
      accessor: "purchaseStatus",
      render: (row) => {
        const isReceived = row.purchaseStatus === "Received";
        const isPending = row.purchaseStatus === "Pending";
        return (
          <span
            className={`px-2 py-0.5 rounded text-xs font-semibold uppercase ${
              isReceived
                ? "bg-emerald-50 text-emerald-700 border border-emerald-300"
                : isPending
                ? "bg-amber-50 text-amber-700 border border-amber-300"
                : "bg-blue-50 text-blue-700 border border-blue-300"
            }`}
          >
            {row.purchaseStatus}
          </span>
        );
      },
    },
    {
      header: "Supplier Name",
      accessor: "supplierName",
      render: (row) => (
        <div className="min-w-[180px] sm:min-w-[220px]">
          <span className="font-semibold text-slate-800 whitespace-nowrap">{row.supplierName}</span>
          {row.businessType && (
            <span className="ml-1.5 text-xs px-1.5 py-0.5 bg-gray-100 text-slate-600 rounded whitespace-nowrap">
              {row.businessType}
            </span>
          )}
        </div>
      ),
    },
    {
      header: "Warehouse",
      accessor: "warehouseName",
      render: (row) => row.warehouseName || row.warehouseId?.name || "Main",
    },
    {
      header: "Product",
      accessor: "items",
      exportValue: (row) => (row.items || []).map((i) => i.itemName).join(" | "),
      render: (row) => (
        <div className="text-xs space-y-0.5">
          {(row.items || []).map((i, k) => (
            <div key={k} className="whitespace-nowrap">{i.itemName}</div>
          ))}
        </div>
      ),
    },
    {
      header: "Quantity",
      accessor: "totalQuantity",
      exportValue: (row) => (row.items || []).map((i) => i.quantity).join(" | "),
      render: (row) => (
        <div className="text-xs font-mono space-y-0.5">
          {(row.items || []).map((i, k) => (
            <div key={k}>{i.quantity}</div>
          ))}
        </div>
      ),
    },
    {
      header: "Expiry Date",
      accessor: "expiry",
      exportValue: (row) =>
        (row.items || []).map((i) => (i.expiryDate ? new Date(i.expiryDate).toLocaleDateString("en-GB") : "-")).join(" | "),
      render: (row) => (
        <div className="text-xs space-y-0.5 whitespace-nowrap">
          {(row.items || []).map((i, k) => (
            <div key={k}>{i.expiryDate ? new Date(i.expiryDate).toLocaleDateString("en-GB") : "-"}</div>
          ))}
        </div>
      ),
    },
    {
      header: "Grand Total",
      accessor: "grandTotal",
      align: "right",
      render: (row) => (
        <span className="font-semibold text-slate-900 tabular-nums">
          {(row.grandTotal || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      header: "Paid Amount",
      accessor: "paidAmount",
      align: "right",
      render: (row) => (
        <span className="font-semibold text-[#00a65a] tabular-nums">
          {(row.paidAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      header: "Due Amount",
      accessor: "dueAmount",
      align: "right",
      render: (row) => (
        <span
          className={`font-semibold tabular-nums ${
            (row.dueAmount || 0) > 0 ? "text-[#dd4b39]" : "text-gray-400"
          }`}
        >
          {(row.dueAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      header: "Payment Status",
      accessor: "paymentStatus",
      exportValue: (row) => paymentStatusOf(row),
      render: (row) => {
        const status = paymentStatusOf(row);
        const isPaid = status === "Paid" || status === ADJUSTED_BY_RETURN;
        const isPartial = status === "Partial Paid";
        const settledByBalance = Number(row.balanceAdjusted) > 0;
        return (
          <div>
          <span
            className={`px-2 py-0.5 rounded text-xs font-semibold uppercase ${
              isPaid
                ? "bg-emerald-50 text-emerald-700 border border-emerald-300"
                : isPartial
                ? "bg-amber-50 text-amber-700 border border-amber-300"
                : "bg-rose-50 text-rose-700 border border-rose-300"
            }`}
          >
            {status}
          </span>
          {settledByBalance && (
            <span
              className="block mt-0.5 text-[10px] text-slate-500 whitespace-nowrap"
              title="Settled from the supplier's balance (Pay Due / advance / return credit)"
            >
              ব্যালেন্স থেকে: ৳ {Number(row.balanceAdjusted).toLocaleString()}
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
  ];

  return (
    <div className="space-y-4">
      {/* Top Breadcrumb matching purchases-2.png */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800 tracking-tight flex items-center gap-2">
            <span>Purchases List</span>
            <span className="text-xs font-normal text-gray-500">View/Search Purchases</span>
          </h1>
        </div>

        <div className="flex items-center space-x-1.5 text-xs text-gray-500">
          <Link to="/" className="flex items-center hover:text-cyan-600">
            <Home className="w-3.5 h-3.5 mr-1" />
            Home
          </Link>
          <span>&gt;</span>
          <span className="text-gray-700 font-medium">Purchases List</span>
        </div>
      </div>

      {/* Top 4 Stat Summary Boxes matching screenshot purchases-2.png */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Box 1: Total Purchase Invoices */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 flex items-center justify-between border-l-4 border-l-cyan-600">
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold">Total Purchase Invoices</p>
            <h3 className="text-2xl font-black text-gray-800 mt-0.5">
              {purchaseSummary?.totalPurchaseInvoices || 0}
            </h3>
          </div>
          <div className="p-3 bg-cyan-50 rounded-full text-cyan-600">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
        </div>

        {/* Box 2: Total Paid Amount */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 flex items-center justify-between border-l-4 border-l-emerald-600">
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold">Total Paid Amount</p>
            <h3 className="text-2xl font-black text-emerald-600 mt-0.5">
              ৳ {(purchaseSummary?.totalPaidAmount || 0).toLocaleString()}
            </h3>
          </div>
          <div className="p-3 bg-emerald-50 rounded-full text-emerald-600">
            <CheckCircle className="w-6 h-6" />
          </div>
        </div>

        {/* Box 3: Total Purchase Due */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 flex items-center justify-between border-l-4 border-l-rose-600">
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold">Total Purchase Due</p>
            <h3 className="text-2xl font-black text-rose-600 mt-0.5">
              ৳ {(purchaseSummary?.totalPurchaseDue || 0).toLocaleString()}
            </h3>
          </div>
          <div className="p-3 bg-rose-50 rounded-full text-rose-600">
            <AlertCircle className="w-6 h-6" />
          </div>
        </div>

        {/* Box 4: Total Purchase Amount */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 flex items-center justify-between border-l-4 border-l-blue-600">
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold">Total Purchase Amount</p>
            <h3 className="text-2xl font-black text-blue-700 mt-0.5">
              ৳ {(purchaseSummary?.totalPurchaseAmount || 0).toLocaleString()}
            </h3>
          </div>
          <div className="p-3 bg-blue-50 rounded-full text-blue-600">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Filter Bar matching purchases-2.png */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3 text-xs">
          <div>
            <label className="block text-gray-600 font-semibold mb-1">Search</label>
            <input
              type="text"
              name="search"
              value={filters.search}
              onChange={handleFilterChange}
              placeholder="Purchase code or supplier..."
              className="w-full px-2.5 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 text-xs"
            />
          </div>

          <div>
            <label className="block text-gray-600 font-semibold mb-1">Warehouse</label>
            <select
              name="warehouseId"
              value={lockedId || filters.warehouseId}
              onChange={handleFilterChange}
              disabled={isLocked}
              title={isLocked ? "Locked to your assigned warehouse" : undefined}
              className="w-full px-2.5 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 text-xs disabled:bg-gray-100 disabled:cursor-not-allowed"
            >
              {!isLocked && <option value="">-All Warehouses-</option>}
              {warehouses?.map((w) => (
                <option key={w._id} value={w._id}>
                  {w.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-gray-600 font-semibold mb-1">Supplier</label>
            <select
              name="supplierId"
              value={filters.supplierId}
              onChange={handleFilterChange}
              className="w-full px-2.5 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 text-xs"
            >
              <option value="">-All Suppliers-</option>
              {suppliers?.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name || s.supplierName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-gray-600 font-semibold mb-1">Purchase Status</label>
            <select
              name="purchaseStatus"
              value={filters.purchaseStatus}
              onChange={handleFilterChange}
              className="w-full px-2.5 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 text-xs"
            >
              <option value="all">-All Status-</option>
              <option value="Received">Received</option>
              <option value="Pending">Pending</option>
              <option value="Ordered">Ordered</option>
            </select>
          </div>

          <div>
            <label className="block text-gray-600 font-semibold mb-1">Payment Status</label>
            <select
              name="paymentStatus"
              value={filters.paymentStatus}
              onChange={handleFilterChange}
              className="w-full px-2.5 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 text-xs"
            >
              <option value="all">-All Payments-</option>
              <option value="Paid">Paid</option>
              <option value="Partial">Partial Paid</option>
              <option value="Unpaid">Unpaid</option>
            </select>
          </div>

          <div>
            <label className="block text-gray-600 font-semibold mb-1">From Date</label>
            <DateFilterInput
              name="startDate"
              value={filters.startDate}
              onChange={handleFilterChange}
              className="w-full px-2.5 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 text-xs"
            />
          </div>

          <div className="flex items-end space-x-2">
            <div className="flex-1">
              <label className="block text-gray-600 font-semibold mb-1">To Date</label>
              <DateFilterInput
                name="endDate"
                value={filters.endDate}
                onChange={handleFilterChange}
                className="w-full px-2.5 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-3 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded font-medium text-xs h-[32px]"
              title="Reset Filters"
            >
              Clear Filters
            </button>
          </div>
        </div>
      </div>

      {/* Main ERPDataTable with Action Dropdown matching purchases-2.png */}
      <ERPDataTable
        title="Purchases List"
        addButtonLabel="New Purchase"
        addButtonLink="/purchases/create"
        permissionModule="purchases"
        columns={columns}
        data={visiblePurchases}
        loading={loading}
        actionDropdownWidth="w-56"
        renderCustomActions={(row, close) => (
          <div className="py-1">
            <button
              type="button"
              onClick={() => {
                close();
                navigate(`/purchases/view/${row._id}`);
              }}
              className="w-full flex items-center px-3.5 py-2 text-slate-700 hover:bg-gray-100 hover:text-cyan-700 text-xs font-medium cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 mr-2 text-cyan-600" />
              <span>চালান দেখুন (View Purchase)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                close();
                navigate(`/purchases/view/${row._id}?print=true`);
              }}
              className="w-full flex items-center px-3.5 py-2 text-slate-700 hover:bg-gray-100 text-xs font-medium cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 mr-2 text-slate-600" />
              <span>প্রিন্ট চালান (Print / PDF)</span>
            </button>

            {row.dueAmount > 0 && (
              <button
                type="button"
                onClick={() => {
                  close();
                  handleOpenPay(row);
                }}
                className="w-full flex items-center px-3.5 py-2 text-emerald-700 hover:bg-emerald-50 text-xs font-bold cursor-pointer"
              >
                <DollarSign className="w-3.5 h-3.5 mr-2 text-emerald-600" />
                <span>বকেয়া পরিশোধ (Pay Due)</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                close();
                handleOpenViewPayments(row);
              }}
              className="w-full flex items-center px-3.5 py-2 text-purple-700 hover:bg-purple-50 text-xs font-medium cursor-pointer"
            >
              <Receipt className="w-3.5 h-3.5 mr-2 text-purple-600" />
              <span>পেমেন্ট ইতিহাস (View Payments)</span>
            </button>

            {can("purchase_returns", "add") && (
              <button
                type="button"
                onClick={() => {
                  close();
                  navigate(`/purchases/returns/create?purchaseId=${row._id}`);
                }}
                className="w-full flex items-center px-3.5 py-2 text-amber-700 hover:bg-amber-50 text-xs font-medium border-t border-gray-100 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-2 text-amber-600" />
                <span>ক্রয় ফেরত (Purchase Return)</span>
              </button>
            )}

            {can("purchases", "edit") && (
              <button
                type="button"
                onClick={() => {
                  close();
                  navigate(`/purchases/edit/${row._id}`);
                }}
                className="w-full flex items-center px-3.5 py-2 text-slate-700 hover:bg-gray-100 hover:text-blue-700 text-xs font-medium cursor-pointer"
              >
                <Edit2 className="w-3.5 h-3.5 mr-2 text-blue-500" />
                <span>এডিট (Edit Purchase)</span>
              </button>
            )}

            {can("purchases", "delete") && (
              <button
                type="button"
                onClick={() => {
                  close();
                  handleDelete(row._id);
                }}
                className="w-full flex items-center px-3.5 py-2 text-rose-600 hover:bg-rose-50 text-xs font-medium border-t border-gray-100 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 mr-2 text-rose-500" />
                <span>ডিলিট (Delete Purchase)</span>
              </button>
            )}
          </div>
        )}
        renderFooter={(paginated, allSorted) => {
          const grandTotalSum = allSorted.reduce((sum, r) => sum + (r.grandTotal || 0), 0);
          const paidSum = allSorted.reduce((sum, r) => sum + (r.paidAmount || 0), 0);
          const dueSum = allSorted.reduce((sum, r) => sum + (r.dueAmount || 0), 0);

          return (
            <tr>
              <td colSpan={7} className="px-3.5 py-3 text-right font-bold text-gray-800 uppercase tracking-wider">
                Total
              </td>
              <td className="px-3.5 py-3 text-right font-black text-gray-900">
                {grandTotalSum.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </td>
              <td className="px-3.5 py-3 text-right font-black text-emerald-600">
                {paidSum.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </td>
              <td className="px-3.5 py-3 text-right font-black text-rose-600">
                {dueSum.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </td>
              <td colSpan={2} className="px-3.5 py-3"></td>
            </tr>
          );
        }}
      />

      {/* Pay Purchase Due Modal */}
      <PayPurchaseModal
        purchase={liveSelectedPurchase}
        isOpen={isPayModalOpen}
        onClose={() => setIsPayModalOpen(false)}
        onSuccess={loadData}
      />

      {/* View Payments Modal */}
      <ViewPurchasePaymentsModal
        purchase={liveSelectedPurchase}
        isOpen={isViewPaymentsOpen}
        onClose={() => setIsViewPaymentsOpen(false)}
        onSuccess={loadData}
      />
    </div>
  );
}

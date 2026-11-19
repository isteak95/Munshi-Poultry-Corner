import React, { useState, useEffect } from "react";
import { returnSplitText } from "../../utils/returnDisplay.js";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import {
  fetchPurchaseReturns,
  deletePurchaseReturn,
} from "../../store/slices/purchaseSlice.js";
import { fetchSuppliers } from "../../store/slices/partySlice.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import CreatedByCell from "../../components/common/CreatedByCell.jsx";
import PayPurchaseReturnModal from "./PayPurchaseReturnModal.jsx";
import ViewPurchaseReturnPaymentsModal from "./ViewPurchaseReturnPaymentsModal.jsx";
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
  Trash2,
  RotateCcw,
  CheckCircle,
  AlertCircle,
  FileSpreadsheet,
} from "lucide-react";

export default function PurchaseReturnList() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { can } = usePermissions();

  const { purchaseReturns, purchaseReturnSummary, loading } = useSelector(
    (state) => state.purchase
  );
  const { activeBusiness } = useSelector((state) => state.business);
  const { suppliers } = useSelector((state) => state.party);
  const { isLocked, lockedId, warehouses } = useWarehouseScope();

  const [filters, setFilters] = useState({
    search: "",
    warehouseId: "",
    supplierId: "",
    returnStatus: "all",
    paymentStatus: "all",
    startDate: "",
    endDate: "",
  });

  const [selectedReturn, setSelectedReturn] = useState(null);
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [isViewPaymentsOpen, setIsViewPaymentsOpen] = useState(false);

  const debouncedSearch = useDebouncedValue(filters.search, 400);
  const filterKey = JSON.stringify({ ...filters, search: "" });

  const loadData = () => {
    dispatch(
      fetchPurchaseReturns({
        businessType: activeBusiness,
        warehouseId: lockedId || filters.warehouseId || undefined,
        search: debouncedSearch.trim() || undefined,
        supplierId: filters.supplierId || undefined,
        returnStatus: filters.returnStatus !== "all" ? filters.returnStatus : undefined,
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

  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    setFilters((prev) => ({ ...prev, [name]: value }));
  };

  const handleResetFilters = () => {
    setFilters({
      search: "",
      warehouseId: "",
      supplierId: "",
      returnStatus: "all",
      paymentStatus: "all",
      startDate: "",
      endDate: "",
    });
  };

  const handleDelete = async (id) => {
    const ret = purchaseReturns.find((r) => r._id === id);
    if (!ret) return;

    const result = await Swal.fire({
      title: "ক্রয় ফেরত ভাউচার ডিলিট করবেন?",
      html: `
        <div class="text-left text-sm text-gray-700">
          <p class="mb-2">আপনি কি নিশ্চিত যে ফেরত ভাউচার <b>${ret.returnCode}</b> ডিলিট করতে চান?</p>
          <div class="bg-amber-50 border border-amber-200 rounded p-2 text-xs text-amber-900 space-y-1">
            <p>• ফেরত দেওয়া পণ্যের স্টক গুদামে পুনরায় যোগ করা হবে।</p>
            <p>• মহাজনের ফেরত বকেয়া সমন্বয় রিভার্স হবে।</p>
            <p>• প্রাপ্ত রিফান্ড ব্যালেন্স অ্যাকাউন্ট থেকে সমন্বয় করা হবে।</p>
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
      await dispatch(deletePurchaseReturn(id)).unwrap();
      Swal.fire({
        icon: "success",
        title: "ডিলিট সফল!",
        text: `ফেরত ভাউচার ${ret.returnCode} সফলভাবে ডিলিট ও স্টক পুনরুদ্ধার হয়েছে।`,
        timer: 1500,
        showConfirmButton: false,
      });
      loadData();
    } catch (err) {
      Swal.fire({
        icon: "error",
        title: "ব্যর্থ হয়েছে!",
        text: typeof err === "string" ? err : err?.message || "Failed to delete purchase return",
      });
    }
  };

  const handleOpenPay = (returnDoc) => {
    if (returnDoc.dueAmount <= 0) {
      toast.error("This return invoice is already fully refunded/settled!");
      return;
    }
    setSelectedReturn(returnDoc);
    setIsPayModalOpen(true);
  };

  const handleOpenViewPayments = (returnDoc) => {
    setSelectedReturn(returnDoc);
    setIsViewPaymentsOpen(true);
  };

  // Table Columns matching purchases-return-2.png
  const columns = [
    {
      header: "Return Date",
      accessor: "returnDate",
      render: (row) => (
        <span className="text-gray-700 whitespace-nowrap">
          {new Date(row.returnDate).toLocaleString("en-GB")}
        </span>
      ),
    },
    {
      header: "Return Code",
      accessor: "returnCode",
      render: (row) => (
        <Link
          to={`/purchases/returns/view/${row._id}`}
          className="font-mono text-blue-700 hover:text-blue-900 font-bold hover:underline"
        >
          {row.returnCode}
        </Link>
      ),
    },
    {
      header: "Purchase Ref",
      accessor: "originalPurchaseCode",
      render: (row) => (
        <span className="font-mono text-cyan-800 font-medium">
          {row.originalPurchaseCode || row.referenceNo || "-"}
        </span>
      ),
    },
    {
      header: "Return Status",
      accessor: "returnStatus",
      render: (row) => (
        <span
          className={`px-2 py-0.5 rounded text-xs font-bold uppercase tracking-wider ${
            row.returnStatus === "Return"
              ? "bg-blue-100 text-blue-800"
              : "bg-gray-100 text-gray-800"
          }`}
        >
          {row.returnStatus}
        </span>
      ),
    },
    {
      header: "Supplier Name",
      accessor: "supplierName",
      render: (row) => (
        <div>
          <span className="font-semibold text-gray-800">{row.supplierName}</span>
          {row.businessType && (
            <span className="ml-1.5 text-xs px-1 py-0.2 bg-gray-100 text-gray-600 rounded">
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
      header: "Return Reason (কারণ)",
      accessor: "returnReason",
      exportValue: (row) => [row.returnReason, ...(row.items || []).map((i) => i.reason)].filter(Boolean).join(" | "),
      render: (row) => (
        <span className="text-xs text-gray-700">
          {[row.returnReason, ...(row.items || []).map((i) => i.reason)].filter(Boolean).join(", ") || "-"}
        </span>
      ),
    },
    {
      header: "Grand Total",
      accessor: "grandTotal",
      align: "right",
      render: (row) => (
        <span className="font-bold text-gray-900">
          {(row.grandTotal || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      header: "Refund Received (ফেরত গ্রহণ)",
      accessor: "paidAmount",
      align: "right",
      render: (row) => (
        <span className="font-semibold text-emerald-600 font-mono">
          ৳ {(row.paidAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      header: "Return Due (ফেরত পাওনা)",
      accessor: "dueAmount",
      align: "right",
      render: (row) => (
        <span
          className={`font-bold font-mono ${
            (row.dueAmount || 0) > 0 ? "text-blue-700" : "text-gray-400"
          }`}
        >
          ৳ {(row.dueAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      header: "Payment Status",
      accessor: "paymentStatus",
      render: (row) => {
        const isPaid = row.paymentStatus === "Paid";
        const isPartial = row.paymentStatus === "Partial";
        return (
          <div>
          <button
            type="button"
            onClick={() => handleOpenPay(row)}
            title={
              isPaid
                ? "Settled (সম্পূর্ণ টাকা ফেরত প্রাপ্ত)"
                : "ক্লিক করে ফেরত টাকা রিসিভ করুন (Click to Receive Refund)"
            }
            className={`px-2.5 py-1 rounded text-xs font-bold uppercase tracking-wider inline-flex items-center gap-1 transition shadow-2xs cursor-pointer ${
              isPaid
                ? "bg-emerald-100 hover:bg-emerald-200 text-emerald-800 border border-emerald-300"
                : isPartial
                ? "bg-amber-100 hover:bg-amber-200 text-amber-800 border border-amber-300 animate-pulse"
                : "bg-blue-100 hover:bg-blue-200 text-blue-800 border border-blue-300 hover:border-blue-400"
            }`}
          >
            <span>{isPaid ? "Settled (পরিশোধিত)" : isPartial ? "Partial (রিসিভ করুন)" : "Unpaid (রিসিভ করুন)"}</span>
            {!isPaid && <DollarSign className="w-3 h-3 text-emerald-700" />}
          </button>
          <div className="text-[10px] text-gray-500 mt-1 whitespace-nowrap">{returnSplitText(row)}</div>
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
      {/* Top Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800 tracking-tight flex items-center gap-2">
            <span>Purchase Returns List</span>
            <span className="text-xs font-normal text-gray-500">View/Search Returns</span>
          </h1>
        </div>

        <div className="flex items-center space-x-1.5 text-xs text-gray-500">
          <Link to="/" className="flex items-center hover:text-cyan-600">
            <Home className="w-3.5 h-3.5 mr-1" />
            Home
          </Link>
          <span>&gt;</span>
          <span className="text-gray-700 font-medium">Purchase Return List</span>
        </div>
      </div>

      {/* Top 4 Stat Boxes matching purchases-return-2.png */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 flex items-center justify-between border-l-4 border-l-blue-600">
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold">Total Return Invoices</p>
            <h3 className="text-2xl font-black text-gray-800 mt-0.5">
              {purchaseReturnSummary?.totalReturnInvoices || 0}
            </h3>
          </div>
          <div className="p-3 bg-blue-50 rounded-full text-blue-600">
            <FileSpreadsheet className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 flex items-center justify-between border-l-4 border-l-emerald-600">
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold">Refund Received (Paid)</p>
            <h3 className="text-2xl font-black text-emerald-600 mt-0.5">
              ৳ {(purchaseReturnSummary?.totalPaidAmount || 0).toLocaleString()}
            </h3>
          </div>
          <div className="p-3 bg-emerald-50 rounded-full text-emerald-600">
            <CheckCircle className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 flex items-center justify-between border-l-4 border-l-sky-600">
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold">Total Return Due</p>
            <h3 className="text-2xl font-black text-sky-700 mt-0.5">
              ৳ {(purchaseReturnSummary?.totalReturnDue || 0).toLocaleString()}
            </h3>
          </div>
          <div className="p-3 bg-sky-50 rounded-full text-sky-600">
            <RotateCcw className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4 flex items-center justify-between border-l-4 border-l-purple-600">
          <div>
            <p className="text-xs text-gray-500 uppercase font-semibold">Total Return Amount</p>
            <h3 className="text-2xl font-black text-purple-700 mt-0.5">
              ৳ {(purchaseReturnSummary?.totalReturnAmount || 0).toLocaleString()}
            </h3>
          </div>
          <div className="p-3 bg-purple-50 rounded-full text-purple-600">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3 text-xs">
          <div>
            <label className="block text-gray-600 font-semibold mb-1">Search</label>
            <input
              type="text"
              name="search"
              value={filters.search}
              onChange={handleFilterChange}
              placeholder="Return/purchase code or supplier..."
              className="w-full px-2.5 py-1.5 border border-gray-300 rounded text-xs"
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
              className="w-full px-2.5 py-1.5 border border-gray-300 rounded text-xs disabled:bg-gray-100 disabled:cursor-not-allowed"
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
              className="w-full px-2.5 py-1.5 border border-gray-300 rounded text-xs"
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
            <label className="block text-gray-600 font-semibold mb-1">Return Status</label>
            <select
              name="returnStatus"
              value={filters.returnStatus}
              onChange={handleFilterChange}
              className="w-full px-2.5 py-1.5 border border-gray-300 rounded text-xs"
            >
              <option value="all">-All Status-</option>
              <option value="Return">Return</option>
              <option value="Cancel">Cancel</option>
            </select>
          </div>

          <div>
            <label className="block text-gray-600 font-semibold mb-1">Payment Status</label>
            <select
              name="paymentStatus"
              value={filters.paymentStatus}
              onChange={handleFilterChange}
              className="w-full px-2.5 py-1.5 border border-gray-300 rounded text-xs"
            >
              <option value="all">-All Payments-</option>
              <option value="Paid">Paid / Settled</option>
              <option value="Partial">Partial</option>
              <option value="Unpaid">Unpaid Return Due</option>
            </select>
          </div>

          <div>
            <label className="block text-gray-600 font-semibold mb-1">From Date</label>
            <DateFilterInput
              name="startDate"
              value={filters.startDate}
              onChange={handleFilterChange}
              className="w-full px-2.5 py-1.5 border border-gray-300 rounded text-xs"
            />
          </div>

          <div className="flex items-end space-x-2">
            <div className="flex-1">
              <label className="block text-gray-600 font-semibold mb-1">To Date</label>
              <DateFilterInput
                name="endDate"
                value={filters.endDate}
                onChange={handleFilterChange}
                className="w-full px-2.5 py-1.5 border border-gray-300 rounded text-xs"
              />
            </div>
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-3 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded font-medium text-xs h-[32px]"
            >
              Clear Filters
            </button>
          </div>
        </div>
      </div>

      {/* Main ERPDataTable with Action Dropdown matching purchases-return-2.png */}
      <ERPDataTable
        title="Purchase Returns List"
        addButtonLabel="New Purchase Return"
        addButtonLink="/purchases/returns/create"
        permissionModule="purchase_returns"
        columns={columns}
        data={purchaseReturns}
        loading={loading}
        actionDropdownWidth="w-56"
        renderCustomActions={(row, close) => (
          <div className="py-1">
            {/* 1. Receive Refund if due */}
            {row.dueAmount > 0 && (
              <button
                type="button"
                onClick={() => {
                  close();
                  handleOpenPay(row);
                }}
                className="w-full flex items-center px-3.5 py-2 text-emerald-700 hover:bg-emerald-50 text-xs font-semibold cursor-pointer border-b border-gray-100"
              >
                <DollarSign className="w-3.5 h-3.5 mr-2 text-emerald-600" />
                <span>টাকা ফেরত গ্রহণ (Receive Refund)</span>
              </button>
            )}

            {/* 2. Refund History */}
            <button
              type="button"
              onClick={() => {
                close();
                handleOpenViewPayments(row);
              }}
              className="w-full flex items-center px-3.5 py-2 text-slate-700 hover:bg-gray-100 text-xs font-medium cursor-pointer"
            >
              <Receipt className="w-3.5 h-3.5 mr-2 text-blue-600" />
              <span>ফেরত রসিদ বিবরণী (Refund History)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                close();
                navigate(`/purchases/returns/view/${row._id}`);
              }}
              className="w-full flex items-center px-3.5 py-2 text-slate-700 hover:bg-gray-100 hover:text-cyan-700 text-xs font-medium cursor-pointer"
            >
              <Eye className="w-3.5 h-3.5 mr-2 text-cyan-600" />
              <span>ভাউচার দেখুন (View Voucher)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                close();
                navigate(`/purchases/returns/view/${row._id}?print=true`);
              }}
              className="w-full flex items-center px-3.5 py-2 text-slate-700 hover:bg-gray-100 text-xs font-medium cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 mr-2 text-slate-600" />
              <span>প্রিন্ট ভাউচার (Print / PDF)</span>
            </button>

            {can("purchase_returns", "delete") && (
              <button
                type="button"
                onClick={() => {
                  close();
                  handleDelete(row._id);
                }}
                className="w-full flex items-center px-3.5 py-2 text-rose-600 hover:bg-rose-50 text-xs font-medium border-t border-gray-100 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 mr-2 text-rose-500" />
                <span>ডিলিট (Delete Return)</span>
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
              <td colSpan={6} className="px-3.5 py-3 text-right font-bold text-gray-800 uppercase tracking-wider">
                Total
              </td>
              <td className="px-3.5 py-3 text-right font-black text-gray-900">
                {grandTotalSum.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </td>
              <td className="px-3.5 py-3 text-right font-black text-emerald-600">
                {paidSum.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </td>
              <td className="px-3.5 py-3 text-right font-black text-blue-700">
                {dueSum.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </td>
              <td colSpan={2} className="px-3.5 py-3"></td>
            </tr>
          );
        }}
      />

      {/* Pay Return Due Modal */}
      <PayPurchaseReturnModal
        returnDoc={selectedReturn}
        isOpen={isPayModalOpen}
        onClose={() => setIsPayModalOpen(false)}
        onSuccess={loadData}
      />

      {/* View Return Payments Modal */}
      <ViewPurchaseReturnPaymentsModal
        returnDoc={selectedReturn}
        isOpen={isViewPaymentsOpen}
        onClose={() => setIsViewPaymentsOpen(false)}
        onSuccess={loadData}
      />
    </div>
  );
}

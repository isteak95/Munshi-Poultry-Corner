import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import { SlidersHorizontal, Plus, Trash2, Calendar, Warehouse, AlertCircle, Eye, Edit2 } from "lucide-react";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";
import { buildSelectFilter } from "../../components/common/tableFilters.js";
import CreatedByCell from "../../components/common/CreatedByCell.jsx";
import usePermissions from "../../hooks/usePermissions.js";
import {
  fetchStockAdjustments,
  deleteStockAdjustment,
} from "../../store/slices/inventorySlice.js";
import StockAdjustmentSlipModal from "./StockAdjustmentSlipModal.jsx";

export default function StockAdjustmentList() {
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { can } = usePermissions();

  const { adjustments, loading } = useSelector((state) => state.inventory);
  const { activeBusiness } = useSelector((state) => state.business);

  const [selectedSlipAdjustment, setSelectedSlipAdjustment] = useState(null);

  const loadData = () => {
    const params = {};
    if (activeBusiness && activeBusiness !== "all") {
      params.businessType = activeBusiness;
    }
    dispatch(fetchStockAdjustments(params));
  };

  useEffect(() => {
    loadData();
  }, [dispatch, activeBusiness]);

  const handleDelete = async (row) => {
    const res = await Swal.fire({
      title: "স্টক সমন্বয় মুছে ফেলতে চান?",
      html: `রেফারেন্স <b>${row.referenceNo}</b> মুছে ফেললে সংশ্লিষ্ট পণ্যের আগের স্টক পুনরায় স্বয়ংক্রিয়ভাবে সমন্বয় ও পুনরুদ্ধার (Restore) করা হবে।<br/><span class="text-xs text-gray-500 mt-1 block">Are you sure you want to delete and revert this stock adjustment?</span>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#dd4b39",
      cancelButtonColor: "#64748b",
      confirmButtonText: "হ্যাঁ, ডিলিট ও স্টক ফেরত দিন",
      cancelButtonText: "বাতিল (Cancel)",
    });

    if (res.isConfirmed) {
      try {
        await dispatch(deleteStockAdjustment(row._id)).unwrap();
        toast.success("Stock adjustment reversed and inventory restored successfully");
        loadData();
      } catch (err) {
        toast.error(err || "Failed to delete adjustment");
      }
    }
  };

  const columns = [
    {
      header: "Reference No",
      accessor: "referenceNo",
      sortable: true,
      render: (row) => (
        <span className="font-mono text-xs font-bold text-gray-900 bg-gray-100 px-2 py-0.5 rounded border border-gray-200">
          {row.referenceNo || "—"}
        </span>
      ),
    },
    {
      header: "Adjustment Date",
      accessor: "adjustmentDate",
      sortable: true,
      render: (row) => (row.adjustmentDate ? new Date(row.adjustmentDate).toLocaleDateString("en-GB") : "—"),
    },
    {
      header: "Warehouse",
      accessor: "warehouseId",
      sortable: true,
      render: (row) => (
        <span className="font-semibold text-gray-800">
          {row.warehouseId?.name || row.warehouseId?.warehouseName || row.warehouseName || "Main Warehouse"}
        </span>
      ),
    },
    {
      header: "Reason / Event",
      accessor: "reasonType",
      sortable: true,
      render: (row) => {
        const val = row.reasonType;
        let badgeStyle = "bg-gray-100 text-gray-800 border-gray-300";
        if (val?.includes("Mortality")) badgeStyle = "bg-red-50 text-red-800 border-red-200";
        else if (val?.includes("Expired")) badgeStyle = "bg-amber-50 text-amber-800 border-amber-200";
        else if (val?.includes("Weight Loss")) badgeStyle = "bg-orange-50 text-orange-800 border-orange-200";

        return (
          <span className={`inline-flex px-2 py-0.5 rounded text-xs font-bold border ${badgeStyle}`}>
            {val}
          </span>
        );
      },
    },
    {
      header: "Adjusted Items",
      accessor: "items",
      sortable: false,
      render: (row) => {
        if (!Array.isArray(row.items) || row.items.length === 0) return "—";
        return (
          <div className="space-y-0.5 text-xs">
            {row.items.slice(0, 2).map((item, idx) => (
              <div key={idx} className="text-gray-700">
                <span className={item.type === "Addition" ? "text-emerald-700 font-bold" : "text-red-700 font-bold"}>
                  {item.type === "Addition" ? "(+) " : "(-) "}
                </span>
                {item.itemName} — Qty: {item.quantity}{item.unit ? <span className="text-gray-400"> | Unit: {item.unit}</span> : null}
                {(() => {
                  const cat = item.categoryName || item.itemId?.categoryId?.name;
                  const brand = item.brandName || item.itemId?.brandId?.name;
                  return cat || brand ? (
                    <span className="block text-[11px] text-gray-500 pl-5">
                      {cat || "-"} • {brand || "-"}
                    </span>
                  ) : null;
                })()}
              </div>
            ))}
            {row.items.length > 2 && (
              <span className="text-xs text-gray-500 font-semibold italic">
                +{row.items.length - 2} more items...
              </span>
            )}
          </div>
        );
      },
    },
    {
      header: "Total Qty",
      accessor: "totalQuantity",
      sortable: true,
      render: (row) => (
        <span className="px-2.5 py-1 bg-gray-100 text-gray-800 rounded font-bold text-xs">
          {row.totalQuantity} Units
        </span>
      ),
    },
    {
      header: "Created By (তৈরি করেছেন)",
      accessor: "createdBy",
      sortable: true,
      render: (row) => <CreatedByCell row={row} />,
    },
    {
      header: "Note",
      accessor: "note",
      sortable: false,
      render: (row) => (
        <span className="text-gray-600 text-xs truncate max-w-xs block" title={row.note}>
          {row.note || "—"}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <ERPPageHeader
        title="Stock Adjustment List (স্টক সমন্বয় তালিকা)"
        breadcrumbs={[
          { label: "Dashboard", link: "/dashboard" },
          { label: "Stock Adjustment", link: "/stock/adjustment" },
          { label: "Adjustment List" },
        ]}
        actionButton={
          can("stock_adjustments", "add") ? (
            <Link
              to="/stock/adjustment/create"
              className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              <span>+ New Stock Adjustment</span>
            </Link>
          ) : null
        }
      />

      <ERPDataTable
        title="Audit Trail: Stock Adjustments"
        permissionModule="stock_adjustments"
        data={adjustments}
        filters={[
          { key: "date", label: "Date", type: "dateRange", getValue: (r) => r.adjustmentDate },
          buildSelectFilter("warehouse", "Warehouse", adjustments, (r) => r.warehouseId?.name || r.warehouseId?.warehouseName || r.warehouseName || "Main Warehouse"),
          buildSelectFilter("reason", "Reason", adjustments, (r) => r.reasonType),
        ]}
        columns={columns}
        loading={loading}
        renderCustomActions={(row, close) => (
          <div className="py-1">
            <button
              type="button"
              onClick={() => {
                close();
                setSelectedSlipAdjustment(row);
              }}
              className="w-full flex items-center px-3.5 py-2 text-xs text-gray-700 hover:bg-[#f4f6f9] hover:text-cyan-700 transition font-medium cursor-pointer"
            >
              <Eye className="w-4 h-4 mr-2.5 text-cyan-600" />
              <span>ভাউচার দেখুন / প্রিন্ট (View Slip)</span>
            </button>
            {can("stock_adjustments", "edit") && (
              <Link
                to={`/stock/adjustment/edit/${row._id}`}
                onClick={close}
                className="flex items-center px-3.5 py-2 text-xs text-gray-700 hover:bg-[#f4f6f9] hover:text-[#3c8dbc] transition font-medium cursor-pointer"
              >
                <Edit2 className="w-4 h-4 mr-2.5 text-[#3c8dbc]" />
                <span>এডিট (Edit)</span>
              </Link>
            )}
            {can("stock_adjustments", "delete") && (
              <>
                <div className="my-1 border-t border-gray-100" />
                <button
                  type="button"
                  onClick={() => {
                    close();
                    handleDelete(row);
                  }}
                  className="w-full flex items-center px-3.5 py-2 text-xs text-[#dd4b39] hover:bg-rose-50 transition font-medium cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 mr-2.5 text-[#dd4b39]" />
                  <span>ডিলিট (Delete)</span>
                </button>
              </>
            )}
          </div>
        )}
        exportFileName="stock_adjustments_audit"
      />

      {/* Slip Modal */}
      {selectedSlipAdjustment && (
        <StockAdjustmentSlipModal
          adjustment={selectedSlipAdjustment}
          onClose={() => setSelectedSlipAdjustment(null)}
        />
      )}
    </div>
  );
}

import React, { useState, useEffect, useRef } from "react";
import { createdAtColumn } from "../../utils/createdAtColumn.jsx";
import { bdDateTime } from "../../utils/bdTime.js";
import TableScroll from "../../components/common/TableScroll.jsx";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import { useDispatch, useSelector } from "react-redux";
import { useNavigate } from "react-router-dom";
import { fetchQuotations, deleteQuotation } from "../../store/slices/salesSlice.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import { fetchCustomers } from "../../store/slices/partySlice.js";
import ActionDropdownPortal from "../../components/common/ActionDropdownPortal.jsx";
import CreatedByCell from "../../components/common/CreatedByCell.jsx";
import { CreatedAtCell } from "../../utils/createdAtColumn.jsx";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import { printCleanTable } from "../../utils/exportUtils.js";
import usePermissions from "../../hooks/usePermissions.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import {
  Plus,
  Eye,
  Edit,
  Trash2,
  Printer,
  Zap,
  ChevronDown,
  FileText,
  Search,
  RotateCcw,
} from "lucide-react";

export default function QuotationList() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { can } = usePermissions();
  const { isBn } = useLanguage();

  const { activeBusiness } = useSelector((state) => state.business);
  const {
    quotations = [],
    quotationsSummary = {},
    quotationsLoading,
  } = useSelector((state) => state.sales);
  const { warehouses = [] } = useSelector((state) => state.catalog);
  const { customers = [] } = useSelector((state) => state.party);

  // Filters
  const [warehouseId, setWarehouseId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  const [openActionId, setOpenActionId] = useState(null);

  const loadData = () => {
    dispatch(
      fetchQuotations({
        businessType: activeBusiness,
        warehouseId: warehouseId || undefined,
        customerId: customerId || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        search: searchTerm.trim() || undefined,
      })
    );
  };

  useEffect(() => {
    dispatch(fetchWarehouses());
    dispatch(fetchCustomers({ businessType: activeBusiness, warehouseId: warehouseId || undefined }));
  }, [dispatch, activeBusiness, warehouseId]);

  useEffect(() => {
    loadData();
  }, [dispatch, activeBusiness, warehouseId, customerId, startDate, endDate]);

  const handleDelete = async (id, code) => {
    setOpenActionId(null);
    const result = await Swal.fire({
      title: "প্রাক্কলন ডিলিট করবেন?",
      text: `আপনি কি নিশ্চিত যে কোটেশন ${code} ডিলিট করতে চান?`,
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
      await dispatch(deleteQuotation(id)).unwrap();
      Swal.fire({
        icon: "success",
        title: "ডিলিট সফল!",
        text: `কোটেশন ${code} সফলভাবে ডিলিট হয়েছে।`,
        timer: 1500,
        showConfirmButton: false,
      });
      loadData();
    } catch (err) {
      Swal.fire({
        icon: "error",
        title: "ব্যর্থ হয়েছে!",
        text: typeof err === "string" ? err : err?.message || "Failed to delete quotation",
      });
    }
  };

  const handleCopy = () => {
    if (quotations.length === 0) {
      toast.error("No data to copy");
      return;
    }
    const headers = ["Quotation Date", "Expire Date", "Quotation Code", "Status", "Customer", "Total", "Created at"].join("\t");
    const rows = quotations
      .map((r) =>
        [
          r.quotationDate ? new Date(r.quotationDate).toLocaleDateString() : "",
          r.expireDate ? new Date(r.expireDate).toLocaleDateString() : "",
          r.quotationCode,
          r.status,
          r.customerName || "",
          r.total || 0,
          r.createdAt ? bdDateTime(r.createdAt) : "",
        ].join("\t")
      )
      .join("\n");
    navigator.clipboard.writeText(`${headers}\n${rows}`);
    toast.success("Quotations copied to clipboard!");
  };

  const handleExportCSV = () => {
    if (quotations.length === 0) {
      toast.error("No data to export");
      return;
    }
    const headers = ["Quotation Date", "Expire Date", "Quotation Code", "Status", "Customer", "Total", "Created at"];
    const rows = quotations.map((r) => [
      r.quotationDate ? new Date(r.quotationDate).toLocaleDateString() : "",
      r.expireDate ? new Date(r.expireDate).toLocaleDateString() : "",
      r.quotationCode,
      r.status,
      r.customerName || "",
      r.total || 0,
      r.createdAt ? bdDateTime(r.createdAt) : "",
    ]);
    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `quotations_list_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("CSV Export downloaded!");
  };

  const handlePrintClean = () => {
    const columns = [
      {
        header: "Quotation Date",
        accessor: "quotationDate",
        render: (row) =>
          row.quotationDate ? new Date(row.quotationDate).toLocaleDateString("en-GB") : "-",
      },
      {
        header: "Expire Date",
        accessor: "expireDate",
        render: (row) =>
          row.expireDate ? new Date(row.expireDate).toLocaleDateString("en-GB") : "-",
      },
      { header: "Quotation Code", accessor: "quotationCode" },
      { header: "Status", accessor: "status" },
      { header: "Customer Name", accessor: "customerName" },
      {
        header: "Total (৳)",
        accessor: "total",
        align: "right",
        render: (row) => `৳ ${Number(row.total || 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
      },
      { header: "Created by", accessor: "createdBy", render: (row) => row.createdBy?.name || "Admin" },
      createdAtColumn(),
    ];

    printCleanTable({
      title: "Quotations List (কোটেশন তালিকা)",
      subtitle: `Total: ${quotations.length} records | Period: ${startDate || "All Time"} to ${endDate || "Present"}`,
      columns,
      data: quotations,
    });
  };

  return (
    <div className="space-y-4">
      {/* Header matching quotations-2.png */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800">
            Quotation List{" "}
            <span className="text-xs font-normal text-gray-400">View/Search Sold Items</span>
          </h1>
          <p className="text-xs text-gray-400 mt-0.5">Home &gt; Quotation List</p>
        </div>
      </div>

      {/* Filter Row with + New Quotation Button matching quotations-2.png */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="w-48">
              <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                Warehouse *
              </label>
              <select
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                className="w-full text-xs px-2.5 py-1.5 border border-gray-300 rounded focus:ring-1 focus:ring-[#00a2d3] outline-none bg-white"
              >
                <option value="">-All Warehouses-</option>
                {warehouses.map((wh) => (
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

            {(warehouseId || customerId || startDate || endDate || searchTerm) && (
              <button
                type="button"
                onClick={() => {
                  setWarehouseId("");
                  setCustomerId("");
                  setStartDate("");
                  setEndDate("");
                  setSearchTerm("");
                  dispatch(fetchQuotations({ businessType: activeBusiness }));
                }}
                className="self-end inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-gray-300 rounded bg-white hover:bg-gray-100 text-gray-700 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> {isBn ? "রিসেট" : "Reset"}
              </button>
            )}
          </div>

          {can("quotations", "add") && (
            <div>
              <button
                type="button"
                onClick={() => navigate("/quotations/create")}
                className="px-4 py-2 bg-[#00c0ef] hover:bg-[#00acd6] text-white font-medium rounded transition shadow-sm flex items-center space-x-1.5 text-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{isBn ? "+ নতুন কোটেশন" : "+ New Quotation"}</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-3 border-t border-gray-100 export-toolbar print:hidden">
          <div className="flex items-center flex-wrap gap-3">
            <div className="text-xs text-gray-500 font-medium">
              Showing <span className="font-bold text-gray-800">{quotations.length}</span> quotations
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
                placeholder="Search code or customer..."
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

      {/* Quotation Table matching quotations-2.png */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        <div className="overflow-x-auto min-h-[300px]">
          <TableScroll><table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#337ab7] text-white">
                <th className="py-2.5 px-3 font-semibold">Quotation Date</th>
                <th className="py-2.5 px-3 font-semibold">Expire Date</th>
                <th className="py-2.5 px-3 font-semibold">Quotation Code</th>
                <th className="py-2.5 px-3 font-semibold">Status</th>
                <th className="py-2.5 px-3 font-semibold">Customer Name</th>
                <th className="py-2.5 px-3 font-semibold text-right">Total (৳)</th>
                <th className="py-2.5 px-3 font-semibold">Created by</th>
                <th className="py-2.5 px-3 font-semibold">Created at</th>
                <th className="py-2.5 px-3 font-semibold text-center w-28 action-column print:hidden" data-action-col="true">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {quotationsLoading ? (
                <tr>
                  <td colSpan="9" className="text-center py-10 text-gray-400">
                    Loading quotations...
                  </td>
                </tr>
              ) : quotations.length === 0 ? (
                <tr>
                  <td colSpan="9" className="text-center py-10 text-gray-400">
                    <FileText className="w-8 h-8 mx-auto text-gray-300 mb-1" />
                    <span>No quotations found.</span>
                  </td>
                </tr>
              ) : (
                quotations.map((row) => (
                  <tr key={row._id} className="hover:bg-gray-50/70 transition">
                    <td className="py-2.5 px-3 text-gray-700">
                      {row.quotationDate
                        ? new Date(row.quotationDate).toLocaleDateString()
                        : "-"}
                    </td>

                    <td className="py-2.5 px-3 text-gray-500">
                      {row.expireDate
                        ? new Date(row.expireDate).toLocaleDateString()
                        : "-"}
                    </td>

                    <td className="py-2.5 px-3 font-bold text-gray-900">
                      {row.quotationCode}
                    </td>

                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded text-xs font-bold ${
                          row.quotationStatus === "Converted"
                            ? "bg-purple-100 text-purple-800"
                            : row.quotationStatus === "Cancelled"
                            ? "bg-gray-100 text-gray-700"
                            : "bg-blue-100 text-blue-800"
                        }`}
                      >
                        {row.quotationStatus}
                      </span>
                    </td>

                    <td className="py-2.5 px-3 font-medium text-gray-800">
                      {row.customerName || row.customerId?.name}
                    </td>

                    <td className="py-2.5 px-3 text-right font-bold text-gray-900">
                      ৳{row.grandTotal?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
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
                        menuClassName="w-56"
                      >
                        {(close) => (
                          <>
                            <div className="py-1">
                              {/* Convert to Sales Invoice button */}
                              {row.quotationStatus !== "Converted" && can("sales", "add") && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    close();
                                    navigate(`/sales/create?quotationId=${row._id}`);
                                  }}
                                  className="w-full text-left px-3.5 py-1.5 text-emerald-700 font-semibold hover:bg-emerald-50 flex items-center space-x-2 text-xs cursor-pointer"
                                >
                                  <Zap className="w-3.5 h-3.5 text-emerald-600" />
                                  <span>বিক্রয় মেমোতে রূপান্তর (Convert)</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  close();
                                  navigate(`/quotations/view/${row._id}`);
                                }}
                                className="w-full text-left px-3.5 py-1.5 text-gray-700 hover:bg-gray-100 flex items-center space-x-2 text-xs font-medium cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5 text-blue-500" />
                                <span>প্রাক্কলন দেখুন (View Quotation)</span>
                              </button>

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  close();
                                  window.open(`/quotations/view/${row._id}?print=true`, "_blank");
                                }}
                                className="w-full text-left px-3.5 py-1.5 text-gray-700 hover:bg-gray-100 flex items-center space-x-2 text-xs font-medium cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5 text-slate-600" />
                                <span>প্রিন্ট (Print / PDF)</span>
                              </button>

                              {can("quotations", "edit") && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    close();
                                    navigate(`/quotations/edit/${row._id}`);
                                  }}
                                  className="w-full text-left px-3.5 py-1.5 text-gray-700 hover:bg-gray-100 flex items-center space-x-2 text-xs font-medium cursor-pointer"
                                >
                                  <Edit className="w-3.5 h-3.5 text-amber-500" />
                                  <span>এডিট (Edit Quotation)</span>
                                </button>
                              )}
                            </div>

                            {can("quotations", "delete") && (
                              <div className="py-1 border-t border-gray-100">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    close();
                                    handleDelete(row._id, row.quotationCode);
                                  }}
                                  className="w-full text-left px-3.5 py-1.5 text-rose-600 hover:bg-rose-50 flex items-center space-x-2 text-xs font-medium cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                                  <span>ডিলিট (Delete Quotation)</span>
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </ActionDropdownPortal>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {quotations.length > 0 && (
              <tfoot className="bg-gray-100 font-bold text-gray-900 border-t border-gray-300">
                <tr>
                  <td colSpan="5" className="py-3 px-3 text-right">
                    Total :
                  </td>
                  <td className="py-3 px-3 text-right text-[#00a2d3]">
                    ৳{quotations.reduce((sum, q) => sum + (q.grandTotal || 0), 0)?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  <td colSpan="3"></td>
                </tr>
              </tfoot>
            )}
          </table></TableScroll>
        </div>
      </div>
    </div>
  );
}

import React, { useState, useEffect, useRef } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import {
  X,
  Printer,
  Package,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
  FileText,
  Calendar,
  AlertCircle,
  Search,
  RotateCcw,
} from "lucide-react";
import api from "../../services/api.js";
import toast from "react-hot-toast";
import { printCleanTable } from "../../utils/exportUtils.js";
import usePermissions from "../../hooks/usePermissions.js";

export default function ItemStockHistoryModal({ item, isOpen, onClose }) {
  const { isAdmin } = usePermissions(); // purchase (cost) price is visible to Admin / Super Admin only
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const printRef = useRef(null);
  const [mvSearch, setMvSearch] = useState("");
  const [mvType, setMvType] = useState("all");
  const [mvFrom, setMvFrom] = useState("");
  const [mvTo, setMvTo] = useState("");

  useEffect(() => {
    if (isOpen && item?._id) {
      setLoading(true);
      api
        .get(`/items/${item._id}/stock-history`)
        .then((res) => {
          setData(res.data?.data);
        })
        .catch((err) => {
          toast.error(err.response?.data?.message || "Failed to load stock history");
        })
        .finally(() => {
          setLoading(false);
        });
    }
  }, [isOpen, item]);

  if (!isOpen || !item) return null;

  const itm = data?.item || item;
  // The API returns movements oldest-first (the running stock is computed chronologically).
  const allMovements = data?.movements || [];
  const movementTypes = [...new Set(allMovements.map((m) => m.type).filter(Boolean))].sort();
  const mvTerm = mvSearch.trim().toLowerCase();
  const movements = allMovements.filter((m) => {
    if (mvType !== "all" && m.type !== mvType) return false;
    if (mvFrom || mvTo) {
      if (!m.date) return false;
      const dt = new Date(m.date);
      if (isNaN(dt)) return false;
      const day = dt.toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
      if (mvFrom && day < mvFrom) return false;
      if (mvTo && day > mvTo) return false;
    }
    if (mvTerm) {
      const hay = `${m.code || ""} ${m.partyName || ""} ${m.type || ""}`.toLowerCase();
      if (!hay.includes(mvTerm)) return false;
    }
    return true;
  });
  const mvFiltersActive = !!mvTerm || mvType !== "all" || !!mvFrom || !!mvTo;
  const resetMvFilters = () => {
    setMvSearch("");
    setMvType("all");
    setMvFrom("");
    setMvTo("");
  };
  const batches = data?.batches || [];
  // DISPLAY ORDER ONLY: on screen the latest entry is on top (descending); Print / PDF keeps the
  // chronological order (ascending, the latest stock status is the last row).
  const screenMovements = [...movements].reverse();

  const handlePrint = () => {
    const columns = [
      {
        header: "Date (তারিখ)",
        accessor: "date",
        render: (row) =>
          row.date ? new Date(row.date).toLocaleString("en-GB", { hour12: true }) : "-",
      },
      { header: "Movement Type (বিবরণ)", accessor: "type" },
      { header: "Reference / Code (ভাউচার)", accessor: "code" },
      { header: "Party / Source (পক্ষ)", accessor: "partyName" },
      {
        header: "Inflow / আমদানি (+)",
        accessor: "qtyIn",
        align: "right",
        render: (row) => (row.qtyIn ? `+${row.qtyIn}` : "-"),
      },
      {
        header: "Outflow / খরচ (-)",
        accessor: "qtyOut",
        align: "right",
        render: (row) => (row.qtyOut ? `-${row.qtyOut}` : "-"),
      },
      {
        header: "Running Stock (মজুদ)",
        accessor: "runningBalance",
        align: "right",
        render: (row) => Number(row.runningBalance || 0),
      },
      { header: "Note (মন্তব্য)", accessor: "note" },
    ];

    printCleanTable({
      title: `Stock History: ${itm.name || itm.itemName || "Item"}`,
      subtitle: `Code: ${itm.itemCode || "-"} | Category: ${itm.categoryId?.name || itm.category || "-"} | Current Stock: ${itm.currentStock || 0} | Order: oldest first (latest status at the end)`,
      columns,
      data: movements, // ascending (chronological)
      orientation: "landscape",
    });
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between shrink-0 print:hidden">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-700">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">
                স্টক খতিয়ান ও হিসাব (Item Stock History)
              </h2>
              <p className="text-xs text-slate-500 font-mono">
                {itm.name || itm.itemName} • Code: {itm.itemCode || "-"}
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-700 hover:bg-slate-800 rounded transition shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>প্রিন্ট (Print)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div ref={printRef} className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* Item Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
              <span className="text-slate-400 block mb-0.5">Category & Brand</span>
              <span className="font-semibold text-slate-800">
                {itm.categoryId?.name || "General"} • {itm.brandId?.name || "N/A"}
              </span>
            </div>
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
              <span className="text-slate-400 block mb-0.5">Unit & Scope</span>
              <span className="font-semibold text-slate-800 capitalize">
                {itm.unitId?.name || "Unit"} • {itm.businessType || "Poultry"}
              </span>
            </div>
            <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
              <span className="text-slate-400 block mb-0.5">Price Structure</span>
              <span className="font-semibold text-slate-800">
                {isAdmin ? `Buy: ৳${Number(itm.purchasePrice || 0).toLocaleString()} | ` : ""}Sell: ৳{Number(itm.salesPrice || 0).toLocaleString()}
              </span>
            </div>
            <div className="bg-emerald-50 p-3 rounded-lg border border-emerald-200">
              <span className="text-emerald-700 block mb-0.5 font-medium">Current Stock (বর্তমান মজুদ)</span>
              <span className="text-base font-black text-emerald-900 font-mono">
                {Number(itm.currentStock || 0).toLocaleString()}
              </span>
            </div>
          </div>

          {/* Batch-wise Stock (FIFO) */}
          <div className="border border-slate-200 rounded-lg overflow-hidden mb-4">
            <div className="bg-emerald-50 px-4 py-2.5 border-b border-emerald-100 flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-800 uppercase tracking-wide">
                Batch-wise Stock (ব্যাচ অনুযায়ী স্টক)
              </span>
              <span className="text-xs text-emerald-700">Batches: {batches.length}</span>
            </div>
            <div className="overflow-x-auto">
              <TableScroll><table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200">
                    <th className="py-2.5 px-3">#</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Warehouse</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Purchase</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Create Date</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Expiry Date</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Added Qty</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Remaining Qty</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {batches.length === 0 ? (
                    <tr>
                      <td colSpan="8" className="text-center py-5 text-slate-400">
                        কোনো ব্যাচ নেই (No batches yet)
                      </td>
                    </tr>
                  ) : (
                    batches.map((b, i) => (
                      <tr key={b._id || i} className={b.status === "Finished" ? "opacity-60" : ""}>
                        <td className="py-2 px-3">{i + 1}</td>
                        <td className="py-2 px-3 whitespace-nowrap">{b.warehouseName || "-"}</td>
                        <td className="py-2 px-3 font-mono whitespace-nowrap">{b.purchaseCode || "-"}</td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          {b.createdDate ? new Date(b.createdDate).toLocaleString("en-GB") : "-"}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap font-semibold">
                          {b.expiryDate ? new Date(b.expiryDate).toLocaleDateString("en-GB") : "-"}
                        </td>
                        <td className="py-2 px-3 text-right font-mono">{b.addedQuantity}</td>
                        <td className="py-2 px-3 text-right font-mono font-bold">{b.remainingQuantity}</td>
                        <td className="py-2 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                              b.status === "Finished"
                                ? "bg-slate-100 text-slate-600"
                                : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            }`}
                          >
                            {b.status === "Finished" ? "শেষ (Finished)" : "চালু (Active)"}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table></TableScroll>
            </div>
          </div>

          {/* Movements Table */}
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <div className="bg-slate-100 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                Stock Movements Ledger (স্টক আদান-প্রদান খতিয়ান)
              </span>
              <span className="text-xs text-slate-500">
                {mvFiltersActive
                  ? `Showing ${movements.length} of ${allMovements.length}`
                  : `Total Transactions: ${movements.length}`}
              </span>
            </div>

            {/* Movement filters */}
            <div className="px-3 py-2.5 border-b border-slate-200 bg-white print:hidden">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 items-center">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={mvSearch}
                    onChange={(e) => setMvSearch(e.target.value)}
                    placeholder="Search code, party..."
                    className="w-full pl-8 pr-2 py-1.5 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-emerald-500 outline-none"
                  />
                </div>
                <select
                  value={mvType}
                  onChange={(e) => setMvType(e.target.value)}
                  className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded bg-white focus:ring-1 focus:ring-emerald-500 outline-none"
                >
                  <option value="all">All Types</option>
                  {movementTypes.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <div className="flex items-center gap-1 sm:col-span-2">
                  <DateFilterInput
                    value={mvFrom}
                    max={mvTo || undefined}
                    onChange={(e) => setMvFrom(e.target.value)}
                    aria-label="From date"
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-emerald-500 outline-none"
                  />
                  <span className="text-slate-400 text-xs">–</span>
                  <DateFilterInput
                    value={mvTo}
                    min={mvFrom || undefined}
                    onChange={(e) => setMvTo(e.target.value)}
                    aria-label="To date"
                    className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded focus:ring-1 focus:ring-emerald-500 outline-none"
                  />
                  {mvFiltersActive && (
                    <button
                      type="button"
                      onClick={resetMvFilters}
                      title="Reset filters"
                      className="shrink-0 p-1.5 border border-slate-300 rounded bg-white hover:bg-slate-100 text-slate-600"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <TableScroll><table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-700 font-semibold border-b border-slate-200">
                    <th className="py-2.5 px-3 whitespace-nowrap">Date</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Type (বিবরণ)</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Voucher / Code</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Party / Source</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap text-emerald-700">
                      In (+ জমা)
                    </th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap text-rose-700">
                      Out (- খরচ/বিক্রয়)
                    </th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap text-slate-900 font-bold">
                      Balance (মজুদ)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan="7" className="text-center py-8 text-slate-400">
                        <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                        Loading stock movements...
                      </td>
                    </tr>
                  ) : movements.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="text-center py-8 text-slate-400">
                        No transactions recorded for this item yet.
                      </td>
                    </tr>
                  ) : (
                    screenMovements.map((m, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/70 transition">
                        <td className="py-2.5 px-3 whitespace-nowrap text-slate-600">
                          {m.date ? new Date(m.date).toLocaleString("en-GB") : "-"}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-medium text-slate-800">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                              m.type === "Opening Stock"
                                ? "bg-slate-100 text-slate-700"
                                : m.type === "Purchase"
                                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                : m.type === "Sale"
                                ? "bg-blue-50 text-blue-800 border border-blue-200"
                                : m.type === "Sales Return"
                                ? "bg-amber-50 text-amber-800 border border-amber-200"
                                : "bg-purple-50 text-purple-800 border border-purple-200"
                            }`}
                          >
                            {m.type}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap font-mono text-slate-700">
                          {m.code || "-"}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 max-w-[180px] truncate" title={m.partyName}>
                          {m.partyName || "-"}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                          {m.qtyIn > 0 ? `+${m.qtyIn}` : "-"}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-rose-600 whitespace-nowrap">
                          {m.qtyOut > 0 ? `-${m.qtyOut}` : "-"}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-black text-slate-900 whitespace-nowrap">
                          {m.runningBalance}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table></TableScroll>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="bg-slate-50 px-6 py-3 border-t border-slate-200 flex items-center justify-between shrink-0 print:hidden">
          <span className="text-xs text-slate-500">
            Latest entry on top. Stock balance is calculated chronologically; Print / PDF lists oldest first.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}


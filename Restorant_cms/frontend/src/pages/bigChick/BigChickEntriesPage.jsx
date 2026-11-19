import { useState, useEffect, useMemo, useCallback } from "react";
import { CreatedAtCell, createdAtColumn } from "../../utils/createdAtColumn.jsx";
import TableScroll from "../../components/common/TableScroll.jsx";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import { Bird, Printer, Download, Search, Eraser, Edit2, Trash2, Home, ChevronRight, Scale, Hash, Wallet, ListChecks, Plus } from "lucide-react";
import api from "../../services/api.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import { fetchCustomers } from "../../store/slices/partySlice.js";
import usePermissions from "../../hooks/usePermissions.js";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import useDebouncedValue from "../../hooks/useDebouncedValue.js";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import DatePresetSelect from "../../components/common/DatePresetSelect.jsx";
import { todayBD, bdDateTime } from "../../utils/bdTime.js";
import { printCleanTable, formatBDDate, formatBDDateTime } from "../../utils/exportUtils.js";
import { money, fmtNum, esc, bdTime, shopMetaLines, downloadCSV, printBigChickVoucher } from "./bigChickShared.js";
import BigChickTabs from "./BigChickTabs.jsx";

/**
 * All Big Chick Entries (/big-chick/entries): every Big Chick voucher (customer side), moved out of
 * the entry page. Filters, Print / PDF / CSV with a Grand Total, Print voucher / Edit / Delete.
 * Edit opens the entry form with the voucher loaded (/big-chick?edit=<id>).
 */
const asList = (raw, key) => (Array.isArray(raw) ? raw : Array.isArray(raw?.[key]) ? raw[key] : []);
const inputCls =
  "w-full px-2 py-1.5 text-xs border border-gray-300 rounded bg-white focus:ring-1 focus:ring-amber-600 focus:border-amber-600 outline-none";
const buyersOf = (r) => [...new Set((r.rows || []).map((x) => x.supplierName).filter(Boolean))].join(", ");

export default function BigChickEntriesPage() {
  // Topbar business (Poultry / Medicine / All): the API filters by it, so re-fetch when it changes
  const { activeBusiness } = useSelector((state) => state.business);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { can } = usePermissions();
  const canEdit = can("big_chick", "edit");
  const canDelete = can("big_chick", "delete");
  const { isLocked, lockedId, warehouses } = useWarehouseScope();
  const { customers: rawCustomers } = useSelector((s) => s.party);
  const customers = useMemo(() => asList(rawCustomers, "customers"), [rawCustomers]);

  const [buyers, setBuyers] = useState([]);
  const [fSearch, setFSearch] = useState("");
  const [fWarehouse, setFWarehouse] = useState("");
  const [fCustomer, setFCustomer] = useState("");
  const [fBuyer, setFBuyer] = useState("");
  const [fStart, setFStart] = useState("");
  const [fEnd, setFEnd] = useState("");
  const [fSort, setFSort] = useState("newest");
  const debouncedSearch = useDebouncedValue(fSearch, 400);
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState({ totalEntries: 0, totalPieces: 0, totalKg: 0, totalAmount: 0 });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    dispatch(fetchWarehouses());
    dispatch(fetchCustomers({ businessType: "all", limit: 2000 }));
    api
      .get("/suppliers", { params: { supplierType: "big_chick", businessType: "all" } })
      .then((res) => setBuyers(res.data?.data?.suppliers || []))
      .catch(() => setBuyers([]));
  }, [dispatch]);

  const effectiveWarehouse = lockedId || fWarehouse;
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/big-chick", {
        params: {
          search: debouncedSearch.trim() || undefined,
          warehouseId: effectiveWarehouse || undefined,
          customerId: fCustomer || undefined,
          supplierId: fBuyer || undefined,
          startDate: fStart || undefined,
          endDate: fEnd || undefined,
          sort: fSort,
          businessType: activeBusiness, // Big Chick = poultry: empty under Medicine
        },
      });
      const d = res.data?.data || {};
      setRecords(d.records || []);
      setSummary(d.summary || { totalEntries: 0, totalPieces: 0, totalKg: 0, totalAmount: 0 });
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load Big Chick entries");
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, effectiveWarehouse, fCustomer, fBuyer, fStart, fEnd, fSort, activeBusiness]);
  useEffect(() => {
    load();
  }, [load]);

  const filtersActive = !!(fSearch || fWarehouse || fCustomer || fBuyer || fStart || fEnd || fSort !== "newest");
  const clearFilters = () => {
    setFSearch("");
    setFWarehouse("");
    setFCustomer("");
    setFBuyer("");
    setFStart("");
    setFEnd("");
    setFSort("newest");
  };

  const handleDelete = async (rec) => {
    const ok = await Swal.fire({
      title: `Delete ${rec.bigChickCode}?`,
      html: `<div class="text-left text-sm">${money(rec.grandTotal)} will be <b>removed from ${esc(rec.customerName)}'s balance</b> (linked sales memos re-opened) and the Big Chick Buyer debit is reversed. Cashbox and stock are not affected.</div>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      confirmButtonText: "Yes, delete",
    });
    if (!ok.isConfirmed) return;
    try {
      await api.delete(`/big-chick/${rec._id}`);
      toast.success("Deleted: customer & buyer balances reversed");
      load();
    } catch (err) {
      Swal.fire({ icon: "error", title: "Cannot delete", text: err.response?.data?.message || "Delete failed" });
    }
  };

  // ---- filter labels for Print / PDF / CSV ----
  const warehouseName = effectiveWarehouse
    ? warehouses.find((w) => String(w._id) === String(effectiveWarehouse))?.name ||
      warehouses.find((w) => String(w._id) === String(effectiveWarehouse))?.warehouseName ||
      "Selected warehouse"
    : "";
  const customerName = fCustomer ? customers.find((c) => String(c._id) === String(fCustomer))?.name || "Selected customer" : "All Customers";
  const buyerName = fBuyer ? buyers.find((b) => String(b._id) === String(fBuyer))?.name || "Selected buyer" : "All Buyers";
  const dateLabel = fStart || fEnd ? `${fStart || "…"} → ${fEnd || "…"}` : "All dates";

  const exportCSV = () => {
    if (!records.length) return toast.error("Nothing to export");
    const header = ["#", "Code", "Date", "Time (BD)", "Warehouse", "Customer", "Mobile", "Buyer(s)", "Birds / Description", "Pieces", "KG", "Amount Credited", "Note", "Created By", "Created at"];
    const rows = records.map((r, i) => [
      i + 1,
      r.bigChickCode,
      formatBDDate(r.bigChickDate),
      bdTime(r.bigChickDate),
      r.warehouseName,
      r.customerName,
      r.customerMobile,
      buyersOf(r),
      (r.rows || []).map((x) => x.description).filter(Boolean).join(" / "),
      r.totalPieces,
      r.totalKg,
      r.grandTotal,
      r.note,
      r.createdBy?.name || r.createdByName,
      r.createdAt ? bdDateTime(r.createdAt) : "",
    ]);
    rows.push([]);
    rows.push(["", "", "", "", "", "", "", "", "GRAND TOTAL", summary.totalPieces, summary.totalKg, summary.totalAmount, "", "", ""]);
    downloadCSV(`All_Big_Chick_Entries_${todayBD()}.csv`, header, rows);
  };

  const printList = () => {
    if (!records.length) return toast.error("Nothing to print");
    printCleanTable({
      title: "All Big Chick Entries (সকল বড় মুরগি জমা)",
      subtitle: `${records.length} entr${records.length === 1 ? "y" : "ies"}`,
      orientation: "landscape",
      metaLines: shopMetaLines({
        warehouseName,
        extra: [
          { label: "Customer", value: customerName },
          { label: "Buyer / ক্রেতা", value: buyerName },
          { label: "Date", value: dateLabel },
          ...(fSearch ? [{ label: "Search", value: fSearch }] : []),
        ],
      }),
      columns: [
        { header: "Code", accessor: "bigChickCode", render: (r) => esc(r.bigChickCode) },
        { header: "Date", accessor: "bigChickDate", render: (r) => esc(formatBDDate(r.bigChickDate)) },
        { header: "Time (BD)", accessor: "time", render: (r) => esc(bdTime(r.bigChickDate)) },
        { header: "Customer", accessor: "customerName", render: (r) => esc(r.customerName) },
        { header: "Buyer(s)", accessor: "buyers", render: (r) => esc(buyersOf(r)) },
        { header: "Warehouse", accessor: "warehouseName", render: (r) => esc(r.warehouseName) },
        { header: "Description", accessor: "rows", render: (r) => esc((r.rows || []).map((x) => x.description).filter(Boolean).join(", ")) },
        { header: "Pieces", accessor: "totalPieces", align: "right", render: (r) => fmtNum(r.totalPieces) },
        { header: "KG", accessor: "totalKg", align: "right", render: (r) => fmtNum(r.totalKg) },
        { header: "Amount (৳)", accessor: "grandTotal", align: "right", render: (r) => fmtNum(r.grandTotal) },
        { header: "Created at", accessor: "createdAt", render: (r) => esc(r.createdAt ? bdDateTime(r.createdAt) : "-") },
      ],
      data: records,
      totals: ["", "", "", "", "", "", "Grand Total", fmtNum(summary.totalPieces), fmtNum(summary.totalKg), fmtNum(summary.totalAmount), ""],
    });
  };

  const cards = [
    { label: "Total Entries", value: summary.totalEntries, icon: ListChecks, cls: "bg-amber-50 text-amber-700" },
    { label: "Total Pieces", value: fmtNum(summary.totalPieces), icon: Hash, cls: "bg-sky-50 text-sky-700" },
    { label: "Total KG", value: fmtNum(summary.totalKg), icon: Scale, cls: "bg-violet-50 text-violet-700" },
    { label: "Total Amount Credited", value: money(summary.totalAmount), icon: Wallet, cls: "bg-emerald-50 text-emerald-700" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-200 pb-3">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Bird className="w-5 h-5 text-amber-700" /> All Big Chick Entries (সকল বড় মুরগি জমা)
          </h1>
          <div className="flex items-center gap-1.5 text-xs text-gray-500 mt-1">
            <Link to="/dashboard" className="hover:text-amber-700 flex items-center gap-1">
              <Home className="w-3.5 h-3.5" /> Home
            </Link>
            <ChevronRight className="w-3 h-3 text-gray-400" />
            <Link to="/big-chick" className="hover:text-amber-700">Big Chick</Link>
            <ChevronRight className="w-3 h-3 text-gray-400" />
            <span className="text-gray-700 font-medium">All Entries</span>
          </div>
        </div>
        {can("big_chick", "add") && (
          <Link to="/big-chick" className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 rounded shadow-sm self-start">
            <Plus className="w-3.5 h-3.5" /> New Big Chick Entry
          </Link>
        )}
      </div>

      <BigChickTabs active="entries" />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-2xs flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold text-gray-500 block">{c.label}</span>
                <span className="text-base font-bold font-mono text-gray-900">{c.value}</span>
              </div>
              <div className={`w-9 h-9 rounded-lg flex items-center justify-center ${c.cls}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          );
        })}
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5 items-end">
          <div className="relative lg:col-span-2">
            <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">Search</label>
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-[1.85rem] text-gray-400" />
            <input type="text" value={fSearch} onChange={(e) => setFSearch(e.target.value)} placeholder="Voucher code, customer, mobile, note…" className={`${inputCls} pl-8`} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">Warehouse</label>
            <select value={lockedId || fWarehouse} onChange={(e) => setFWarehouse(e.target.value)} disabled={isLocked} className={`${inputCls} ${isLocked ? "bg-gray-100" : ""}`}>
              <option value="">All Warehouses</option>
              {warehouses.map((w) => (
                <option key={w._id} value={w._id}>
                  {w.warehouseName || w.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">Customer</label>
            <select value={fCustomer} onChange={(e) => setFCustomer(e.target.value)} className={inputCls}>
              <option value="">All Customers</option>
              {customers.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name || c.customerName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">Big Chick Buyer</label>
            <select value={fBuyer} onChange={(e) => setFBuyer(e.target.value)} className={inputCls}>
              <option value="">All Buyers</option>
              {buyers.map((x) => (
                <option key={x._id} value={x._id}>
                  {x.name || x.supplierName}
                </option>
              ))}
            </select>
          </div>
          <DatePresetSelect
            startDate={fStart}
            endDate={fEnd}
            onChange={(s, e) => {
              setFStart(s);
              setFEnd(e);
            }}
          />
          <div>
            <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">Sort</label>
            <select value={fSort} onChange={(e) => setFSort(e.target.value)} className={inputCls}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="amountHigh">Amount: High → Low</option>
              <option value="amountLow">Amount: Low → High</option>
              <option value="customer">Customer A → Z</option>
              <option value="code">Voucher code</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-gray-500 font-medium">Custom range (BD):</span>
            <DateFilterInput value={fStart} max={fEnd || undefined} onChange={(e) => setFStart(e.target.value)} className={`${inputCls.replace("w-full ", "")} w-36`} />
            <span className="text-gray-400">–</span>
            <DateFilterInput value={fEnd} min={fStart || undefined} onChange={(e) => setFEnd(e.target.value)} className={`${inputCls.replace("w-full ", "")} w-36`} />
            <button type="button" onClick={clearFilters} disabled={!filtersActive} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 font-medium disabled:opacity-40">
              <Eraser className="w-3.5 h-3.5" /> Clear Filters
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={printList} className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-gray-300 rounded text-gray-700 hover:bg-gray-50 font-medium">
              <Printer className="w-3.5 h-3.5" /> Print / PDF
            </button>
            <button type="button" onClick={exportCSV} className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-gray-300 rounded text-gray-700 hover:bg-gray-50 font-medium">
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <TableScroll><table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-gray-100/80 text-gray-700 font-semibold border-b border-gray-200 uppercase tracking-wider text-[11px]">
                <th className="py-2.5 px-3 w-10 text-center">#</th>
                <th className="py-2.5 px-3">Code</th>
                <th className="py-2.5 px-3">Date / Time (BD)</th>
                <th className="py-2.5 px-3">Customer</th>
                <th className="py-2.5 px-3">Big Chick Buyer(s)</th>
                <th className="py-2.5 px-3">Warehouse</th>
                <th className="py-2.5 px-3">Birds / Description</th>
                <th className="py-2.5 px-3 text-right">Pieces</th>
                <th className="py-2.5 px-3 text-right">KG</th>
                <th className="py-2.5 px-3 text-right">Amount Credited</th>
                <th className="py-2.5 px-3">Note</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Created at</th>
                <th className="py-2.5 px-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 text-gray-700">
              {loading ? (
                <tr>
                  <td colSpan={13} className="py-8 text-center text-gray-400">Loading…</td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={13} className="py-8 text-center text-gray-400">No Big Chick entries found.</td>
                </tr>
              ) : (
                records.map((r, idx) => (
                  <tr key={r._id} className="hover:bg-amber-50/30">
                    <td className="py-2 px-3 text-center font-mono text-gray-400">{idx + 1}</td>
                    <td className="py-2 px-3 font-mono font-bold text-amber-800 whitespace-nowrap">{r.bigChickCode}</td>
                    <td className="py-2 px-3 whitespace-nowrap text-gray-600">{formatBDDateTime(r.bigChickDate)}</td>
                    <td className="py-2 px-3 font-semibold text-gray-900">
                      {r.customerName}
                      {r.customerMobile && <span className="block text-[11px] font-normal text-gray-500">{r.customerMobile}</span>}
                    </td>
                    <td className="py-2 px-3 text-amber-900 font-medium">{buyersOf(r) || "—"}</td>
                    <td className="py-2 px-3 whitespace-nowrap">{r.warehouseName || "—"}</td>
                    <td className="py-2 px-3 max-w-[16rem]">
                      <span className="block truncate" title={(r.rows || []).map((x) => x.description).filter(Boolean).join(", ")}>
                        {(r.rows || []).map((x) => x.description).filter(Boolean).join(", ") || "—"}
                      </span>
                      <span className="text-[11px] text-gray-400">{(r.rows || []).length} row(s)</span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono">{fmtNum(r.totalPieces)}</td>
                    <td className="py-2 px-3 text-right font-mono">{fmtNum(r.totalKg)}</td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">{money(r.grandTotal)}</td>
                    <td className="py-2 px-3 text-gray-500 max-w-[12rem] truncate" title={r.note}>{r.note || "—"}</td>
                    <td className="py-2 px-3 whitespace-nowrap"><CreatedAtCell value={r.createdAt} /></td>
                    <td className="py-2 px-3">
                      <div className="flex items-center justify-center gap-1">
                        <button type="button" onClick={() => printBigChickVoucher(r)} title="Print A4 voucher" className="p-1.5 text-emerald-700 hover:bg-emerald-50 rounded">
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        {canEdit && (
                          <button type="button" onClick={() => navigate(`/big-chick?edit=${r._id}`)} title="Edit" className="p-1.5 text-blue-600 hover:bg-blue-50 rounded">
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button type="button" onClick={() => handleDelete(r)} title="Delete" className="p-1.5 text-rose-600 hover:bg-rose-50 rounded">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {records.length > 0 && (
              <tfoot className="bg-amber-50 font-bold border-t-2 border-amber-300">
                <tr>
                  <td colSpan={7} className="py-2.5 px-3 text-right uppercase text-amber-900">সর্বমোট (Grand Total)</td>
                  <td className="py-2.5 px-3 text-right font-mono">{fmtNum(summary.totalPieces)}</td>
                  <td className="py-2.5 px-3 text-right font-mono">{fmtNum(summary.totalKg)}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-emerald-700">{money(summary.totalAmount)}</td>
                  <td colSpan={3}></td>
                </tr>
              </tfoot>
            )}
          </table></TableScroll>
        </div>
      </div>
    </div>
  );
}

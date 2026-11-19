import React, { useCallback, useEffect, useState } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import { useSelector } from "react-redux";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import { Trash2, Eye, Search, RotateCcw, X, ShieldAlert, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import axiosInstance from "../../api/axiosInstance.js";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import { formatBDDateTime } from "../../utils/exportUtils.js";
import usePermissions from "../../hooks/usePermissions.js";

const PAGE_SIZE = 25;
const EMPTY_FILTERS = { search: "", module: "all", startDate: "", endDate: "" };

const money = (n) =>
  n === null || n === undefined || n === "" || isNaN(Number(n))
    ? "—"
    : `৳ ${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const errText = (err, fallback) => err?.response?.data?.message || err?.message || fallback;

// ---------- Generic snapshot rendering (works for any module's deleted record) ----------
const HIDDEN_KEYS = new Set(["_id", "__v", "id", "password"]);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const MONEY_KEY = /(amount|total|price|paid|due|balance|cost|charge|discount|fare|rate|limit|received)/i;

const humanize = (key) =>
  String(key)
    .replace(/^_+/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/^./, (c) => c.toUpperCase());

const isScalar = (v) => v === null || ["string", "number", "boolean"].includes(typeof v);
const isIdRef = (key, v) => typeof v === "string" && OBJECT_ID.test(v) && /(Id|By)$/.test(key);

const showValue = (key, v) => {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return MONEY_KEY.test(key) ? money(v) : v.toLocaleString();
  if (typeof v === "string" && ISO_DATE.test(v)) return formatBDDateTime(v);
  return String(v);
};

// Scalar fields of an object, without internal ids
const scalarEntries = (obj) =>
  Object.entries(obj || {}).filter(([k, v]) => !HIDDEN_KEYS.has(k) && isScalar(v) && !isIdRef(k, v));

function FieldGrid({ data }) {
  const entries = scalarEntries(data).filter(([, v]) => v !== null && v !== "");
  if (entries.length === 0) return null;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
      {entries.map(([k, v]) => (
        <div key={k} className="flex justify-between gap-3 border-b border-dashed border-slate-200 py-1">
          <span className="text-slate-500 shrink-0">{humanize(k)}</span>
          <span className="font-semibold text-slate-800 text-right break-all">{showValue(k, v)}</span>
        </div>
      ))}
    </div>
  );
}

function RowsTable({ rows }) {
  const objects = rows.filter((r) => r && typeof r === "object" && !Array.isArray(r));
  if (objects.length === 0) {
    return <div className="text-xs text-slate-700 break-all">{rows.map((r) => String(r)).join(", ")}</div>;
  }
  const cols = [];
  for (const r of objects) {
    for (const [k] of scalarEntries(r)) if (!cols.includes(k)) cols.push(k);
  }
  const shown = cols.slice(0, 8);
  if (shown.length === 0) return null;
  return (
    <div className="overflow-x-auto border border-slate-200 rounded">
      <TableScroll><table className="w-full text-left text-xs border-collapse">
        <thead className="bg-slate-100 text-slate-700">
          <tr>
            <th className="px-2 py-1.5 w-8 text-center">#</th>
            {shown.map((c) => (
              <th key={c} className="px-2 py-1.5 font-semibold whitespace-nowrap">{humanize(c)}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {objects.map((r, i) => (
            <tr key={i}>
              <td className="px-2 py-1.5 text-center text-slate-400">{i + 1}</td>
              {shown.map((c) => (
                <td key={c} className="px-2 py-1.5 text-slate-800">{showValue(c, r[c])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table></TableScroll>
    </div>
  );
}

function SnapshotView({ snapshot }) {
  const nested = Object.entries(snapshot || {}).filter(
    ([k, v]) => !HIDDEN_KEYS.has(k) && v && typeof v === "object" && (Array.isArray(v) ? v.length > 0 : Object.keys(v).length > 0)
  );
  return (
    <div className="space-y-4">
      <FieldGrid data={snapshot} />
      {nested.map(([k, v]) => (
        <div key={k}>
          <div className="text-xs font-bold text-[#3c8dbc] uppercase tracking-wide mb-1.5">
            {humanize(k)}
            {Array.isArray(v) ? ` (${v.length})` : ""}
          </div>
          {Array.isArray(v) ? <RowsTable rows={v} /> : <FieldGrid data={v} />}
        </div>
      ))}
    </div>
  );
}

// ---------- Details modal ----------
function TrashDetailModal({ entryId, onClose, onPermanentDelete, canDelete }) {
  const [entry, setEntry] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showRaw, setShowRaw] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    axiosInstance
      .get(`/trash/${entryId}`)
      .then((res) => active && setEntry(res.data?.data || null))
      .catch((err) => {
        toast.error(errText(err, "Failed to load deleted record"));
        onClose();
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [entryId, onClose]);

  const info = entry
    ? [
        ["Module (মডিউল)", entry.module],
        ["Code / Invoice", entry.code || "—"],
        ["Title", entry.title || "—"],
        ["Party (পার্টি)", entry.partyName || "—"],
        ["Amount (টাকা)", money(entry.amount)],
        ["Warehouse / Branch", entry.warehouseName || "—"],
        ["Business", entry.businessType || "—"],
        ["Deleted By (যিনি ডিলিট করেছেন)", entry.deletedByName || "—"],
        ["Role (পদবি)", entry.deletedByRole || "—"],
        ["Email", entry.deletedByEmail || "—"],
        ["Deleted At (সময়)", formatBDDateTime(entry.deletedAt)],
      ]
    : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4">
      <div className="bg-white rounded-md shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col border border-[#d2d6de]">
        <div className="bg-[#3c8dbc] text-white px-5 py-3 flex items-center justify-between shrink-0 rounded-t-md">
          <div className="flex items-center gap-2 font-semibold text-sm sm:text-base">
            <Eye className="w-4 h-4" />
            <span>Deleted Record Details (ডিলিট হওয়া রেকর্ডের বিবরণ)</span>
          </div>
          <button type="button" onClick={onClose} className="text-white/80 hover:text-white" title="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-5">
          {loading || !entry ? (
            <div className="flex items-center justify-center py-16 text-slate-500 text-sm gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading...</span>
            </div>
          ) : (
            <>
              <div className="bg-rose-50 border border-rose-200 rounded p-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
                {info.map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3">
                    <span className="text-slate-500 shrink-0">{label}</span>
                    <span className="font-bold text-slate-900 text-right break-all">{value}</span>
                  </div>
                ))}
              </div>

              <div>
                <div className="text-sm font-bold text-slate-800 border-b border-slate-200 pb-1 mb-3">
                  Full Record Snapshot (সম্পূর্ণ তথ্য)
                </div>
                <SnapshotView snapshot={entry.snapshot} />
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowRaw((v) => !v)}
                  className="text-xs font-semibold text-[#3c8dbc] hover:underline"
                >
                  {showRaw ? "Hide raw data" : "Show raw data (JSON)"}
                </button>
                {showRaw && (
                  <pre className="mt-2 p-3 bg-slate-900 text-slate-100 text-[11px] rounded overflow-x-auto max-h-72">
                    {JSON.stringify(entry.snapshot, null, 2)}
                  </pre>
                )}
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-3 border-t border-[#d2d6de] bg-[#f9fafc] flex items-center justify-between shrink-0 rounded-b-md">
          {canDelete ? (
            <button
              type="button"
              disabled={!entry}
              onClick={() => entry && onPermanentDelete(entry)}
              className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Permanent Delete (স্থায়ীভাবে মুছুন)</span>
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded"
          >
            Close (বন্ধ করুন)
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- Page ----------
export default function TrashBoxPage() {
  // Topbar business (Poultry / Medicine / All): the API filters by it, so re-fetch when it changes
  const { activeBusiness } = useSelector((state) => state.business);
  // trash_delete = permanently remove entries (row delete, modal delete, Clear All)
  const { can, isSuperAdmin } = usePermissions();
  const canDeleteTrash = can("trash", "delete");
  const [logs, setLogs] = useState([]);
  const [modules, setModules] = useState([]);
  const [total, setTotal] = useState(0);
  const [grandTotal, setGrandTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState(EMPTY_FILTERS); // what is typed in the filter bar
  const [filters, setFilters] = useState(EMPTY_FILTERS); // what is applied to the list
  const [detailId, setDetailId] = useState(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, limit: PAGE_SIZE, businessType: activeBusiness };
      if (filters.search.trim()) params.search = filters.search.trim();
      if (filters.module !== "all") params.module = filters.module;
      if (filters.startDate) params.startDate = filters.startDate;
      if (filters.endDate) params.endDate = filters.endDate;

      const res = await axiosInstance.get("/trash", { params });
      const data = res.data?.data || {};
      setLogs(data.logs || []);
      setModules(data.modules || []);
      setTotal(data.total || 0);
      setGrandTotal(data.grandTotal || 0);
      setTotalPages(data.totalPages || 1);
      // The last row of the last page was just removed -> step back one page
      if ((data.logs || []).length === 0 && page > 1 && (data.total || 0) > 0) setPage((p) => Math.max(1, p - 1));
    } catch (err) {
      toast.error(errText(err, "Failed to load Trash Box"));
    } finally {
      setLoading(false);
    }
  }, [page, filters, activeBusiness]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const closeDetail = useCallback(() => setDetailId(null), []);

  const applyFilters = (e) => {
    e?.preventDefault();
    setPage(1);
    setFilters(draft);
  };

  const resetFilters = () => {
    setDraft(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const handlePermanentDelete = async (entry) => {
    if (!canDeleteTrash) return;
    const result = await Swal.fire({
      title: "স্থায়ীভাবে মুছে ফেলবেন?",
      html: `<b>${entry.module}</b>${entry.code ? ` — ${entry.code}` : ""}<br/>এই রেকর্ডটি ট্র্যাশ বক্স থেকে চিরতরে মুছে যাবে এবং আর ফিরিয়ে আনা যাবে না।<br/><small>(This permanently removes the entry. It cannot be undone.)</small>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "হ্যাঁ, স্থায়ীভাবে মুছুন",
      cancelButtonText: "বাতিল",
    });
    if (!result.isConfirmed) return;

    try {
      await axiosInstance.delete(`/trash/${entry._id}`);
      toast.success("Trash entry permanently deleted");
      setDetailId(null);
      loadLogs();
    } catch (err) {
      toast.error(errText(err, "Failed to delete trash entry"));
    }
  };

  const handleClearAll = async () => {
    const result = await Swal.fire({
      title: "সম্পূর্ণ ট্র্যাশ বক্স খালি করবেন?",
      html: `ট্র্যাশ বক্সের <b>সকল ${grandTotal.toLocaleString()}টি</b> রেকর্ড চিরতরে মুছে যাবে।<br/><small>(Clear All permanently removes every entry in the Trash Box, including ones hidden by the current filter. It cannot be undone.)</small>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "হ্যাঁ, সব মুছে ফেলুন",
      cancelButtonText: "বাতিল",
    });
    if (!result.isConfirmed) return;

    try {
      const res = await axiosInstance.delete("/trash");
      toast.success(`Trash Box cleared (${res.data?.data?.deletedCount ?? 0} entries removed)`);
      setDetailId(null);
      setPage(1);
      loadLogs();
    } catch (err) {
      toast.error(errText(err, "Failed to clear Trash Box"));
    }
  };

  const inputClass =
    "w-full h-9 px-2.5 bg-white border border-[#d2d6de] rounded text-sm focus:border-[#3c8dbc] outline-none";

  return (
    <div className="space-y-4">
      <ERPPageHeader
        title="Deleted History"
        subtitle={isSuperAdmin ? "All companies" : "Your company"}
        breadcrumbs={[{ label: "Deleted History" }]}
      />

      <div className="flex items-start gap-2 p-3 bg-amber-50 border border-amber-200 rounded text-xs text-amber-900">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          সিস্টেমের যেকোনো ব্যবহারকারী কোনো রেকর্ড ডিলিট করলে তার একটি কপি এখানে জমা থাকে। এখান থেকে রেকর্ড ফিরিয়ে আনা (Restore) যায় না — শুধু
          দেখা এবং স্থায়ীভাবে মুছে ফেলা যায়। (Every record deleted by any user is logged here as a read-only snapshot. There is no restore.)
        </span>
      </div>

      <div className="bg-white rounded-md shadow-xs border border-[#d2d6de] border-t-[3px] border-t-rose-500 overflow-hidden">
        {/* Filter bar */}
        <form onSubmit={applyFilters} className="p-3 sm:p-4 border-b border-[#d2d6de] bg-[#f9fafc]">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 items-end">
            <div className="lg:col-span-4">
              <label className="block text-xs font-semibold text-slate-600 mb-1">Search (খুঁজুন)</label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={draft.search}
                  onChange={(e) => setDraft((d) => ({ ...d, search: e.target.value }))}
                  placeholder="Code, name, party, deleted by..."
                  className={`${inputClass} pl-8`}
                />
              </div>
            </div>
            <div className="lg:col-span-3">
              <label className="block text-xs font-semibold text-slate-600 mb-1">Module (মডিউল)</label>
              <select
                value={draft.module}
                onChange={(e) => setDraft((d) => ({ ...d, module: e.target.value }))}
                className={inputClass}
              >
                <option value="all">All Modules ({grandTotal})</option>
                {modules.map((m) => (
                  <option key={m.module} value={m.module}>
                    {m.module} ({m.count})
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1">From (শুরু)</label>
              <DateFilterInput
                value={draft.startDate}
                onChange={(e) => setDraft((d) => ({ ...d, startDate: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div className="lg:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1">To (শেষ)</label>
              <DateFilterInput
                value={draft.endDate}
                onChange={(e) => setDraft((d) => ({ ...d, endDate: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div className="lg:col-span-1 flex gap-1.5">
              <button
                type="submit"
                className="h-9 flex-1 px-3 bg-[#3c8dbc] hover:bg-[#367fa9] text-white rounded inline-flex items-center justify-center"
                title="Search"
              >
                <Search className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={resetFilters}
                className="h-9 flex-1 px-3 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded inline-flex items-center justify-center"
                title="Reset filters"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </form>

        {/* Toolbar */}
        <div className="px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#d2d6de]">
          <span className="text-xs text-slate-600 font-medium">
            মোট রেকর্ড: <b className="text-slate-900">{total.toLocaleString()}</b>
            {total !== grandTotal && <span className="text-slate-400"> (ফিল্টার ছাড়া {grandTotal.toLocaleString()})</span>}
          </span>
          {canDeleteTrash && (
          <button
            type="button"
            onClick={handleClearAll}
            disabled={grandTotal === 0}
            className="px-3 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear All (সব মুছে ফেলুন)</span>
          </button>
          )}
        </div>

        {/* List */}
        <div className="overflow-x-auto">
          <TableScroll><table className="w-full text-left text-sm border-collapse min-w-[980px]">
            <thead className="bg-[#e8ecf1] text-slate-700 font-semibold border-b border-[#d2d6de] text-xs">
              <tr>
                <th className="px-3 py-2.5 w-12 text-center">#</th>
                <th className="px-3 py-2.5">Deleted At (সময়)</th>
                <th className="px-3 py-2.5">Module</th>
                <th className="px-3 py-2.5">Code</th>
                <th className="px-3 py-2.5">Title / Party</th>
                <th className="px-3 py-2.5 text-right">Amount (৳)</th>
                <th className="px-3 py-2.5">Warehouse</th>
                <th className="px-3 py-2.5">Deleted By</th>
                <th className="px-3 py-2.5 text-center w-28">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#d2d6de]">
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                    Loading...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center font-medium text-slate-400">
                    ট্র্যাশ বক্স খালি (No deleted records found)
                  </td>
                </tr>
              ) : (
                logs.map((row, idx) => (
                  <tr key={row._id} className="hover:bg-slate-50 transition">
                    <td className="px-3 py-2 text-center text-slate-500">{(page - 1) * PAGE_SIZE + idx + 1}</td>
                    <td className="px-3 py-2 text-slate-700 whitespace-nowrap text-xs">{formatBDDateTime(row.deletedAt)}</td>
                    <td className="px-3 py-2">
                      <span className="inline-block px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold whitespace-nowrap">
                        {row.module}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono font-semibold text-cyan-800 text-xs">{row.code || "—"}</td>
                    <td className="px-3 py-2 text-slate-800">
                      <div className="font-medium">{row.title || row.partyName || "—"}</div>
                      {row.partyName && row.partyName !== row.title && (
                        <div className="text-xs text-slate-500">{row.partyName}</div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-slate-800 tabular-nums whitespace-nowrap">
                      {money(row.amount)}
                    </td>
                    <td className="px-3 py-2 text-slate-600 text-xs">{row.warehouseName || "—"}</td>
                    <td className="px-3 py-2">
                      <div className="font-medium text-slate-800">{row.deletedByName || "—"}</div>
                      <div className="text-xs text-slate-500">{row.deletedByRole || ""}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailId(row._id)}
                          className="p-1.5 text-cyan-700 hover:text-white hover:bg-cyan-600 border border-cyan-200 rounded transition"
                          title="View Details"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canDeleteTrash && (
                          <button
                            type="button"
                            onClick={() => handlePermanentDelete(row)}
                            className="p-1.5 text-rose-600 hover:text-white hover:bg-rose-600 border border-rose-200 rounded transition"
                            title="Permanent Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table></TableScroll>
        </div>

        {/* Pagination */}
        <div className="px-3 sm:px-4 py-2.5 flex items-center justify-between border-t border-[#d2d6de] bg-[#f9fafc] text-xs text-slate-600">
          <span>
            Page <b>{page}</b> of <b>{totalPages}</b>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-2.5 py-1.5 bg-white border border-[#d2d6de] rounded hover:bg-slate-100 disabled:opacity-40 inline-flex items-center gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
              className="px-2.5 py-1.5 bg-white border border-[#d2d6de] rounded hover:bg-slate-100 disabled:opacity-40 inline-flex items-center gap-1"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {detailId && (
        <TrashDetailModal entryId={detailId} onClose={closeDetail} onPermanentDelete={handlePermanentDelete} canDelete={canDeleteTrash} />
      )}
    </div>
  );
}

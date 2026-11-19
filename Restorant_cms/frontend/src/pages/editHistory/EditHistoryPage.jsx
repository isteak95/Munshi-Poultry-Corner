import { useCallback, useEffect, useState } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import { useSelector } from "react-redux";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import {
  Trash2,
  Eye,
  Search,
  RotateCcw,
  X,
  History,
  ChevronLeft,
  ChevronRight,
  Loader2,
  ArrowRight,
} from "lucide-react";
import axiosInstance from "../../api/axiosInstance.js";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import { formatBDDateTime } from "../../utils/exportUtils.js";
import usePermissions from "../../hooks/usePermissions.js";

// Edit History Section - mirrors the Deleted History / Trash Box page (TrashBoxPage.jsx)

const PAGE_SIZE = 25;
const EMPTY_FILTERS = { search: "", module: "all", startDate: "", endDate: "" };

const money = (n) =>
  n === null || n === undefined || n === "" || isNaN(Number(n))
    ? "—"
    : `৳ ${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const errText = (err, fallback) => err?.response?.data?.message || err?.message || fallback;

// ---------- Generic value rendering (works for any module's record) ----------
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

// "items › Broiler Feed.quantity" -> "Items › Broiler Feed › Quantity"; last field drives formatting
const fieldParts = (path) => {
  const out = [];
  String(path || "")
    .split(" › ")
    .forEach((seg, i) => {
      if (i === 0) {
        seg.split(".").forEach((p) => out.push(humanize(p)));
        return;
      }
      const dot = seg.lastIndexOf(".");
      const tail = dot > 0 ? seg.slice(dot + 1) : "";
      if (tail && /^[A-Za-z_]\w*$/.test(tail)) {
        out.push(seg.slice(0, dot), humanize(tail));
      } else {
        out.push(seg);
      }
    });
  return out;
};
const lastKeyOf = (path) => {
  const m = String(path || "").match(/([A-Za-z_]\w*)$/);
  return m ? m[1] : "";
};

// A changed value: scalars formatted, small objects as "label: value" pairs
function ChangeValue({ field, value }) {
  if (value === null || value === undefined || value === "") return <span className="text-slate-400">—</span>;
  if (isScalar(value)) return <span>{showValue(lastKeyOf(field), value)}</span>;
  if (Array.isArray(value)) {
    return <span className="text-slate-600">{value.length} entries</span>;
  }
  const entries = Object.entries(value).filter(([k, v]) => !HIDDEN_KEYS.has(k) && isScalar(v) && !isIdRef(k, v));
  if (entries.length === 0) return <span className="text-slate-500">(details)</span>;
  return (
    <div className="space-y-0.5">
      {entries.slice(0, 10).map(([k, v]) => (
        <div key={k} className="flex gap-1.5">
          <span className="text-slate-500">{humanize(k)}:</span>
          <span className="font-medium">{showValue(k, v)}</span>
        </div>
      ))}
    </div>
  );
}

const scalarEntries = (obj) =>
  Object.entries(obj || {}).filter(([k, v]) => !HIDDEN_KEYS.has(k) && isScalar(v) && !isIdRef(k, v));

function FieldGrid({ data }) {
  const entries = scalarEntries(data).filter(([, v]) => v !== null && v !== "");
  if (entries.length === 0) return null;
  return (
    <div className="grid grid-cols-1 gap-y-1 text-xs">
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
  const shown = cols.slice(0, 6);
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

// Amount before -> after, coloured by direction
function AmountChange({ before, after }) {
  const hasB = before !== null && before !== undefined;
  const hasA = after !== null && after !== undefined;
  if (!hasB && !hasA) return <span className="text-slate-400">—</span>;
  if (!hasB || !hasA || Number(before) === Number(after)) {
    return <span className="text-slate-800">{money(hasA ? after : before)}</span>;
  }
  const diff = Number(after) - Number(before);
  return (
    <div className="leading-tight">
      <div className="flex items-center justify-end gap-1 text-xs">
        <span className="text-slate-500 line-through">{money(before)}</span>
        <ArrowRight className="w-3 h-3 text-slate-400" />
        <span className="font-bold text-slate-900">{money(after)}</span>
      </div>
      <div className={`text-[11px] font-semibold ${diff > 0 ? "text-emerald-600" : "text-rose-600"}`}>
        {diff > 0 ? "+" : "−"}
        {money(Math.abs(diff))}
      </div>
    </div>
  );
}

const KIND_STYLE = {
  added: { row: "bg-emerald-50/60", badge: "bg-emerald-100 text-emerald-700", label: "Added" },
  removed: { row: "bg-rose-50/60", badge: "bg-rose-100 text-rose-700", label: "Removed" },
  changed: { row: "", badge: "bg-amber-100 text-amber-800", label: "Changed" },
};

// ---------- Details modal ----------
function EditDetailModal({ entryId, onClose, onPermanentDelete, canDelete }) {
  const [entry, setEntry] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showFull, setShowFull] = useState(false);
  const [showRaw, setShowRaw] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    axiosInstance
      .get(`/edit-history/${entryId}`)
      .then((res) => active && setEntry(res.data?.data || null))
      .catch((err) => {
        toast.error(errText(err, "Failed to load edit details"));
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
        ["Code / Ref", entry.code || "—"],
        ["Title", entry.title || "—"],
        ["Party (পার্টি)", entry.partyName || "—"],
        ["Warehouse / Branch", entry.warehouseName || "—"],
        ["Business", entry.businessType || "—"],
        ["Edited By (যিনি এডিট করেছেন)", entry.editedByName || "—"],
        ["Role (পদবি)", entry.editedByRole || "—"],
        ["Email", entry.editedByEmail || "—"],
        ["Edited At (সময়)", formatBDDateTime(entry.editedAt)],
      ]
    : [];
  const changes = Array.isArray(entry?.changes) ? entry.changes : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4">
      <div className="bg-white rounded-md shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col border border-[#d2d6de]">
        <div className="bg-[#3c8dbc] text-white px-5 py-3 flex items-center justify-between shrink-0 rounded-t-md">
          <div className="flex items-center gap-2 font-semibold text-sm sm:text-base">
            <Eye className="w-4 h-4" />
            <span>Edit Details — Before vs After (এডিটের বিবরণ)</span>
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
              <div className="bg-sky-50 border border-sky-200 rounded p-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
                {info.map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3">
                    <span className="text-slate-500 shrink-0">{label}</span>
                    <span className="font-bold text-slate-900 text-right break-all">{value}</span>
                  </div>
                ))}
                <div className="flex justify-between gap-3 sm:col-span-2 border-t border-sky-200 pt-1.5 mt-0.5">
                  <span className="text-slate-500 shrink-0">Amount (টাকা) Before → After</span>
                  <AmountChange before={entry.amountBefore} after={entry.amountAfter} />
                </div>
              </div>

              <div>
                <div className="text-sm font-bold text-slate-800 border-b border-slate-200 pb-1 mb-3">
                  What Changed (কী পরিবর্তন হয়েছে) — {changes.length} {changes.length === 1 ? "change" : "changes"}
                </div>
                {changes.length === 0 ? (
                  <div className="text-xs text-slate-500">No field-level changes were recorded.</div>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded">
                    <TableScroll><table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-100 text-slate-700">
                        <tr>
                          <th className="px-2.5 py-2 w-8 text-center">#</th>
                          <th className="px-2.5 py-2 font-semibold">Field (ঘর)</th>
                          <th className="px-2.5 py-2 font-semibold">Before (আগে)</th>
                          <th className="px-2.5 py-2 font-semibold">After (পরে)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 align-top">
                        {changes.map((c, i) => {
                          const style = KIND_STYLE[c.kind] || KIND_STYLE.changed;
                          return (
                            <tr key={i} className={style.row}>
                              <td className="px-2.5 py-2 text-center text-slate-400">{i + 1}</td>
                              <td className="px-2.5 py-2">
                                <div className="font-semibold text-slate-800">{fieldParts(c.field).join(" › ")}</div>
                                <span className={`inline-block mt-0.5 px-1.5 py-px rounded text-[10px] font-bold ${style.badge}`}>
                                  {style.label}
                                </span>
                              </td>
                              <td className="px-2.5 py-2 text-rose-700 break-all">
                                <ChangeValue field={c.field} value={c.before} />
                              </td>
                              <td className="px-2.5 py-2 text-emerald-700 break-all">
                                <ChangeValue field={c.field} value={c.after} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table></TableScroll>
                  </div>
                )}
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowFull((v) => !v)}
                  className="text-xs font-semibold text-[#3c8dbc] hover:underline"
                >
                  {showFull ? "Hide full records" : "Show full record — Before & After (সম্পূর্ণ তথ্য)"}
                </button>
                {showFull && (
                  <div className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="border border-rose-200 rounded p-3">
                      <div className="text-xs font-bold text-rose-700 uppercase tracking-wide mb-2">Before (আগে)</div>
                      <SnapshotView snapshot={entry.before} />
                    </div>
                    <div className="border border-emerald-200 rounded p-3">
                      <div className="text-xs font-bold text-emerald-700 uppercase tracking-wide mb-2">After (পরে)</div>
                      <SnapshotView snapshot={entry.after} />
                    </div>
                  </div>
                )}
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
                    {JSON.stringify({ changes: entry.changes, before: entry.before, after: entry.after }, null, 2)}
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
              <span>Delete Entry (মুছে ফেলুন)</span>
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
export default function EditHistoryPage() {
  // Topbar business (Poultry / Medicine / All): the API filters by it, so re-fetch when it changes
  const { activeBusiness } = useSelector((state) => state.business);
  // edit_history_delete = permanently remove an entry (row delete, modal delete)
  const { can, isSuperAdmin } = usePermissions();
  const canDeleteEdits = can("edit_history", "delete");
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

      const res = await axiosInstance.get("/edit-history", { params });
      const data = res.data?.data || {};
      setLogs(data.logs || []);
      setModules(data.modules || []);
      setTotal(data.total || 0);
      setGrandTotal(data.grandTotal || 0);
      setTotalPages(data.totalPages || 1);
      // The last row of the last page was just removed -> step back one page
      if ((data.logs || []).length === 0 && page > 1 && (data.total || 0) > 0) setPage((p) => Math.max(1, p - 1));
    } catch (err) {
      toast.error(errText(err, "Failed to load Edit History"));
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

  const handleDelete = async (entry) => {
    if (!canDeleteEdits) return;
    const result = await Swal.fire({
      title: "এডিট হিস্টোরি মুছে ফেলবেন?",
      html: `<b>${entry.module}</b>${entry.code ? ` — ${entry.code}` : ""}<br/>এই এডিটের রেকর্ডটি চিরতরে মুছে যাবে (মূল ডাটা পরিবর্তন হবে না)।<br/><small>(This permanently removes the history entry only - the record itself is not changed. It cannot be undone.)</small>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "হ্যাঁ, মুছে ফেলুন",
      cancelButtonText: "বাতিল",
    });
    if (!result.isConfirmed) return;

    try {
      await axiosInstance.delete(`/edit-history/${entry._id}`);
      toast.success("Edit history entry deleted");
      setDetailId(null);
      loadLogs();
    } catch (err) {
      toast.error(errText(err, "Failed to delete edit history entry"));
    }
  };

  const inputClass =
    "w-full h-9 px-2.5 bg-white border border-[#d2d6de] rounded text-sm focus:border-[#3c8dbc] outline-none";

  return (
    <div className="space-y-4">
      <ERPPageHeader
        title="Edit History"
        subtitle={isSuperAdmin ? "All companies" : "Your company"}
        breadcrumbs={[{ label: "Edit History" }]}
      />

      <div className="flex items-start gap-2 p-3 bg-sky-50 border border-sky-200 rounded text-xs text-sky-900">
        <History className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          কোনো বিক্রয়, ক্রয়, খরচ, ক্যাশবক্স লেনদেন, কাস্টমার, সাপ্লায়ার বা প্রোডাক্ট এডিট করলে আগের ও পরের তথ্য এখানে জমা থাকে। এখান থেকে
          কিছু ফিরিয়ে আনা হয় না — শুধু দেখা যায়। (Every saved edit is logged here with its before and after values. Read-only.)
        </span>
      </div>

      <div className="bg-white rounded-md shadow-xs border border-[#d2d6de] border-t-[3px] border-t-sky-500 overflow-hidden">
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
                  placeholder="Code, name, party, edited by..."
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
        </div>

        {/* List */}
        <div className="overflow-x-auto">
          <TableScroll><table className="w-full text-left text-sm border-collapse min-w-[1080px]">
            <thead className="bg-[#e8ecf1] text-slate-700 font-semibold border-b border-[#d2d6de] text-xs">
              <tr>
                <th className="px-3 py-2.5 w-12 text-center">#</th>
                <th className="px-3 py-2.5">Edited At (সময়)</th>
                <th className="px-3 py-2.5">Module</th>
                <th className="px-3 py-2.5">Code / Ref</th>
                <th className="px-3 py-2.5">Title / Party</th>
                <th className="px-3 py-2.5 text-right">Amount Change (৳)</th>
                <th className="px-3 py-2.5">Changed</th>
                <th className="px-3 py-2.5">Warehouse</th>
                <th className="px-3 py-2.5">Edited By</th>
                <th className="px-3 py-2.5 text-center w-28">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#d2d6de]">
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-slate-400">
                    Loading...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center font-medium text-slate-400">
                    কোনো এডিট হিস্টোরি নেই (No edits recorded yet)
                  </td>
                </tr>
              ) : (
                logs.map((row, idx) => {
                  const fields = Array.isArray(row.changedFields) ? row.changedFields : [];
                  const extra = (row.changeCount || 0) - fields.length;
                  return (
                    <tr key={row._id} className="hover:bg-slate-50 transition">
                      <td className="px-3 py-2 text-center text-slate-500">{(page - 1) * PAGE_SIZE + idx + 1}</td>
                      <td className="px-3 py-2 text-slate-700 whitespace-nowrap text-xs">{formatBDDateTime(row.editedAt)}</td>
                      <td className="px-3 py-2">
                        <span className="inline-block px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-700 text-xs font-semibold whitespace-nowrap">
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
                      <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                        <AmountChange before={row.amountBefore} after={row.amountAfter} />
                      </td>
                      <td className="px-3 py-2 text-xs text-slate-600 max-w-[220px]">
                        <div className="truncate" title={fields.map((f) => fieldParts(f).join(" › ")).join(", ")}>
                          {fields.map((f) => fieldParts(f).slice(-1)[0]).join(", ") || "—"}
                        </div>
                        {extra > 0 && <div className="text-[11px] text-slate-400">+{extra} more</div>}
                      </td>
                      <td className="px-3 py-2 text-slate-600 text-xs">{row.warehouseName || "—"}</td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-800">{row.editedByName || "—"}</div>
                        <div className="text-xs text-slate-500">{row.editedByRole || ""}</div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailId(row._id)}
                            className="p-1.5 text-cyan-700 hover:text-white hover:bg-cyan-600 border border-cyan-200 rounded transition"
                            title="View Changes / Details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canDeleteEdits && (
                            <button
                              type="button"
                              onClick={() => handleDelete(row)}
                              className="p-1.5 text-rose-600 hover:text-white hover:bg-rose-600 border border-rose-200 rounded transition"
                              title="Delete Entry"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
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
        <EditDetailModal
          entryId={detailId}
          onClose={closeDetail}
          onPermanentDelete={handleDelete}
          canDelete={canDeleteEdits}
        />
      )}
    </div>
  );
}

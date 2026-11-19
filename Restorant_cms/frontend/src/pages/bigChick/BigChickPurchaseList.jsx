import { useState, useEffect, useMemo, useCallback } from "react";
import { bdDateTime } from "../../utils/bdTime.js";
import { CreatedAtCell, createdAtColumn } from "../../utils/createdAtColumn.jsx";
import TableScroll from "../../components/common/TableScroll.jsx";
import { useDispatch, useSelector } from "react-redux";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { Bird, Home, ChevronRight, Search, Printer, Download, RefreshCw, BookOpen, Wallet, FileSpreadsheet } from "lucide-react";
import api from "../../services/api.js";
import useDebouncedValue from "../../hooks/useDebouncedValue.js";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import usePermissions from "../../hooks/usePermissions.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import PartyLedgerModal from "../suppliers/PartyLedgerModal.jsx";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import { formatBDDate, printCleanTable } from "../../utils/exportUtils.js";
import { todayBD } from "../../utils/bdTime.js";
import { money, fmtNum as num, esc, bdTime, shopMetaLines, downloadCSV, lineRateText } from "./bigChickShared.js";
import BigChickTabs from "./BigChickTabs.jsx";
import BigChickLinePayModal from "./BigChickLinePayModal.jsx";

/**
 * All Big Chick Sell List (সকল বড় মুরগি বিক্রয় তালিকা) - /big-chick/sales
 * One row per Big Chick line sold to a Big Chick Buyer. Paid / Partial / Unpaid comes from the API
 * (GET /big-chick/lines): memo-wise payments ("Pay" on a row) settle their own line first, all other
 * buyer payments are allocated automatically oldest-first - the same ledger "View Full Account" shows.
 */
const inputCls =
  "w-full px-2.5 py-2 text-xs border border-gray-300 rounded bg-white focus:ring-1 focus:ring-amber-600 focus:border-amber-600 outline-none";

const STATUS_STYLE = {
  Paid: "bg-emerald-50 text-emerald-700 border-emerald-300",
  Partial: "bg-amber-50 text-amber-700 border-amber-300",
  Unpaid: "bg-rose-50 text-rose-700 border-rose-300",
};
const STATUS_BN = { Paid: "পরিশোধিত", Partial: "আংশিক", Unpaid: "অপরিশোধিত" };

const emptySummary = { totalLines: 0, totalPieces: 0, totalKg: 0, totalAmount: 0, totalPaid: 0, totalDue: 0, paidCount: 0, partialCount: 0, unpaidCount: 0 };
// Memo time = when the Big Chick memo was created (a line's sell date carries no time of its own)
const memoTime = (l) => bdTime(l.memoCreatedAt || l.bigChickDate);

export default function BigChickPurchaseList() {
  // Topbar business (Poultry / Medicine / All): the API filters by it, so re-fetch when it changes
  const { activeBusiness } = useSelector((state) => state.business);
  const dispatch = useDispatch();
  const { can } = usePermissions();
  const canPay = can("big_chick", "add");
  const { isLocked, lockedId, warehouses } = useWarehouseScope();

  const [lines, setLines] = useState([]);
  const [summary, setSummary] = useState(emptySummary);
  const [loading, setLoading] = useState(false);
  const [buyers, setBuyers] = useState([]);

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 350);
  const [buyerId, setBuyerId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [status, setStatus] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [sort, setSort] = useState("newest");

  const [ledgerBuyer, setLedgerBuyer] = useState(null);
  const [payLine, setPayLine] = useState(null);

  useEffect(() => {
    dispatch(fetchWarehouses());
    api
      .get("/suppliers", { params: { supplierType: "big_chick", businessType: "all" } })
      .then((res) => setBuyers(res.data?.data?.suppliers || []))
      .catch(() => setBuyers([]));
  }, [dispatch]);

  const effectiveWarehouse = lockedId || warehouseId;
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/big-chick/lines", {
        params: {
          search: debouncedSearch.trim() || undefined,
          supplierId: buyerId || undefined,
          warehouseId: effectiveWarehouse || undefined,
          status: status !== "all" ? status : undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          sort,
          businessType: activeBusiness, // Big Chick = poultry: empty under Medicine
        },
      });
      setLines(res.data?.data?.lines || []);
      setSummary({ ...emptySummary, ...(res.data?.data?.summary || {}) });
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load Big Chick sell list");
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, buyerId, effectiveWarehouse, status, startDate, endDate, sort, activeBusiness]);

  useEffect(() => {
    load();
  }, [load]);

  const resetFilters = () => {
    setSearch("");
    setBuyerId("");
    setWarehouseId("");
    setStatus("all");
    setStartDate("");
    setEndDate("");
    setSort("newest");
  };

  const buyerName = useMemo(() => {
    const b = buyers.find((x) => String(x._id) === String(buyerId));
    return b ? `${b.name || b.supplierName}${b.supplierCode ? ` (${b.supplierCode})` : ""}` : "";
  }, [buyers, buyerId]);
  const warehouseName = effectiveWarehouse
    ? (() => {
        const w = warehouses.find((x) => String(x._id) === String(effectiveWarehouse));
        return w ? w.name || w.warehouseName : "Selected warehouse";
      })()
    : "";

  const openLedger = (line) => {
    const b = buyers.find((x) => String(x._id) === String(line.supplierId));
    setLedgerBuyer(b || { _id: line.supplierId, name: line.supplierName, supplierCode: line.supplierCode, supplierType: "big_chick" });
  };

  const filterMeta = () =>
    shopMetaLines({
      warehouseName,
      extra: [
        { label: "Buyer / ক্রেতা", value: buyerName || "All Buyers (সকল ক্রেতা)" },
        { label: "Status", value: status === "all" ? "All (Paid / Partial / Unpaid)" : status },
        { label: "Date", value: startDate || endDate ? `${startDate || "…"} → ${endDate || "…"}` : "All dates" },
        ...(search.trim() ? [{ label: "Search", value: search.trim() }] : []),
      ],
    });

  const printList = () => {
    if (!lines.length) return toast.error("Nothing to print");
    printCleanTable({
      title: buyerName ? `Big Chick Sell List — ${buyerName}` : "All Big Chick Sell List (সকল বড় মুরগি বিক্রয় তালিকা)",
      subtitle: `Lines: ${summary.totalLines} | Paid: ${summary.paidCount} | Partial: ${summary.partialCount} | Unpaid: ${summary.unpaidCount}`,
      metaLines: filterMeta(),
      orientation: "landscape",
      columns: [
        { header: "Date", accessor: "sellDate", render: (r) => esc(formatBDDate(r.sellDate)) },
        { header: "Time (BD)", accessor: "time", render: (r) => esc(memoTime(r)) },
        { header: "Memo No", accessor: "bigChickCode", render: (r) => esc(`${r.bigChickCode} #${r.line}`) },
        { header: "Buyer", accessor: "supplierName", render: (r) => esc(r.supplierName) },
        { header: "Customer", accessor: "customerName", render: (r) => esc(r.customerName) },
        { header: "Quality / Description", accessor: "description", render: (r) => esc(r.description || "-") },
        { header: "Pieces", accessor: "pieces", align: "right", render: (r) => esc(num(r.pieces)) },
        { header: "Weight (KG)", accessor: "weightKg", align: "right", render: (r) => esc(num(r.weightKg)) },
        { header: "Rate (Customer / Buyer)", accessor: "rate", align: "right", render: (r) => esc(lineRateText(r)) },
        { header: "Total (৳)", accessor: "total", align: "right", render: (r) => esc(num(r.total)) },
        { header: "Paid (৳)", accessor: "paidAmount", align: "right", render: (r) => esc(num(r.paidAmount)) },
        { header: "Due (৳)", accessor: "dueAmount", align: "right", render: (r) => esc(num(r.dueAmount)) },
        { header: "Status", accessor: "paymentStatus", render: (r) => esc(r.paymentStatus) },
        { header: "Created at", accessor: "memoCreatedAt", render: (r) => esc(r.memoCreatedAt ? bdDateTime(r.memoCreatedAt) : "-") },
      ],
      data: lines,
      totals: ["", "", "", "", "", "Grand Total", num(summary.totalPieces), num(summary.totalKg), "", num(summary.totalAmount), num(summary.totalPaid), num(summary.totalDue), "", ""],
    });
  };

  const exportCSV = () => {
    if (!lines.length) return toast.error("Nothing to export");
    const header = ["#", "Date", "Time (BD)", "Memo No", "Line", "Buyer", "Buyer Code", "Customer", "Warehouse", "Quality / Description", "Pieces", "Weight (KG)", "Rate", "Total", "Paid", "Paid memo-wise", "Due", "Status", "Created at"];
    const rows = lines.map((l, i) => [
      i + 1,
      formatBDDate(l.sellDate),
      memoTime(l),
      l.bigChickCode,
      l.line,
      l.supplierName,
      l.supplierCode,
      l.customerName,
      l.warehouseName,
      l.description,
      l.pieces,
      l.weightKg,
      lineRateText(l),
      l.total,
      l.paidAmount,
      l.memoPaidAmount || 0,
      l.dueAmount,
      l.paymentStatus,
      l.memoCreatedAt ? bdDateTime(l.memoCreatedAt) : "",
    ]);
    rows.push([]);
    rows.push(["", "", "", "", "", "", "", "", "", "GRAND TOTAL", summary.totalPieces, summary.totalKg, "", summary.totalAmount, summary.totalPaid, "", summary.totalDue, "", ""]);
    const meta = filterMeta().map((m) => [m.label, m.value]);
    downloadCSV(`Big_Chick_Sell_List_${todayBD()}.csv`, ["All Big Chick Sell List"], [...meta, [], header, ...rows]);
  };

  const cards = [
    { label: "মোট লাইন (Lines)", value: summary.totalLines, cls: "text-slate-900" },
    { label: "মোট পিস / কেজি", value: `${num(summary.totalPieces)} / ${num(summary.totalKg)} kg`, cls: "text-slate-900" },
    { label: "মোট বিক্রয় (Total)", value: money(summary.totalAmount), cls: "text-sky-800" },
    { label: "পরিশোধিত (Paid)", value: money(summary.totalPaid), cls: "text-emerald-700" },
    { label: "বাকি (Due)", value: money(summary.totalDue), cls: "text-rose-700" },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-200 pb-3">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Bird className="w-5 h-5 text-amber-700" /> All Big Chick Sell List (সকল বড় মুরগি বিক্রয় তালিকা)
          </h1>
          <div className="flex items-center gap-1.5 text-xs text-gray-500 mt-1">
            <Link to="/dashboard" className="hover:text-amber-700 flex items-center gap-1">
              <Home className="w-3.5 h-3.5" /> Home
            </Link>
            <ChevronRight className="w-3 h-3 text-gray-400" />
            <Link to="/big-chick" className="hover:text-amber-700">Big Chick</Link>
            <ChevronRight className="w-3 h-3 text-gray-400" />
            <span className="text-gray-700 font-medium">Sell List</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={printList} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-slate-700 hover:bg-slate-800 rounded shadow-sm">
            <Printer className="w-4 h-4" /> Print
          </button>
          <button type="button" onClick={printList} title="Choose 'Save as PDF' in the print dialog" className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded shadow-sm">
            <Download className="w-4 h-4" /> PDF
          </button>
          <button type="button" onClick={exportCSV} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded shadow-sm">
            <FileSpreadsheet className="w-4 h-4" /> CSV
          </button>
        </div>
      </div>

      <BigChickTabs active="sales" />

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {cards.map((c) => (
          <div key={c.label} className="bg-white border border-gray-200 rounded-lg px-3 py-2.5 shadow-xs">
            <div className="text-[11px] font-semibold text-gray-500">{c.label}</div>
            <div className={`text-base font-black tabular-nums ${c.cls}`}>{c.value}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { key: "all", label: `All (${summary.paidCount + summary.partialCount + summary.unpaidCount})`, cls: "border-slate-300 text-slate-700" },
          { key: "Paid", label: `Paid — পরিশোধিত (${summary.paidCount})`, cls: "border-emerald-300 text-emerald-700" },
          { key: "Partial", label: `Partial — আংশিক (${summary.partialCount})`, cls: "border-amber-300 text-amber-700" },
          { key: "Unpaid", label: `Unpaid — অপরিশোধিত (${summary.unpaidCount})`, cls: "border-rose-300 text-rose-700" },
        ].map((b) => (
          <button
            key={b.key}
            type="button"
            onClick={() => setStatus(b.key)}
            className={`px-3 py-1 text-xs font-bold rounded-full border ${b.cls} ${status === b.key ? "bg-gray-900 !text-white !border-gray-900" : "bg-white hover:bg-gray-50"}`}
          >
            {b.label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-gray-200 rounded-lg p-3 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 items-end">
        <div className="lg:col-span-2">
          <label className="block text-[11px] font-semibold text-gray-600 mb-1">Search (memo / customer / buyer / description)</label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…" className={`${inputCls} pl-8`} />
          </div>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-gray-600 mb-1">Buyer (ক্রেতা)</label>
          <select value={buyerId} onChange={(e) => setBuyerId(e.target.value)} className={inputCls}>
            <option value="">All Buyers</option>
            {buyers.map((b) => (
              <option key={b._id} value={b._id}>
                {b.name || b.supplierName} {b.supplierCode ? `(${b.supplierCode})` : ""}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-gray-600 mb-1">Warehouse</label>
          <select value={lockedId || warehouseId} onChange={(e) => setWarehouseId(e.target.value)} disabled={isLocked} className={`${inputCls} ${isLocked ? "bg-gray-100" : ""}`}>
            <option value="">All Warehouses</option>
            {warehouses.map((w) => (
              <option key={w._id} value={w._id}>
                {w.warehouseName || w.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-gray-600 mb-1">From (Sell Date)</label>
          <DateFilterInput value={startDate} max={endDate || undefined} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-gray-600 mb-1">To (Sell Date)</label>
          <DateFilterInput value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} className={inputCls} />
        </div>
        <div className="flex gap-2">
          <select value={sort} onChange={(e) => setSort(e.target.value)} className={inputCls} title="Sort">
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="supplier">By buyer</option>
            <option value="amountHigh">Amount (high → low)</option>
            <option value="dueHigh">Due (high → low)</option>
          </select>
          <button type="button" onClick={resetFilters} title="Reset filters" className="px-2.5 border border-gray-300 rounded bg-white hover:bg-gray-50">
            <RefreshCw className="w-3.5 h-3.5 text-gray-600" />
          </button>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <TableScroll><table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-amber-800 text-white">
                <th className="py-2.5 px-3 text-center w-10">#</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Date / Time</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Memo No</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Buyer</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Customer</th>
                <th className="py-2.5 px-3">Quality / Description</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Pieces</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Weight (KG)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Rate (৳)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Total (৳)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Paid (৳)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Due (৳)</th>
                <th className="py-2.5 px-3 text-center whitespace-nowrap">Status</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Created at</th>
                <th className="py-2.5 px-3 text-center whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan={15} className="py-10 text-center text-gray-400">লোড হচ্ছে… (Loading)</td>
                </tr>
              ) : lines.length === 0 ? (
                <tr>
                  <td colSpan={15} className="py-10 text-center text-gray-400">কোনো বড় মুরগি বিক্রয় পাওয়া যায়নি (No Big Chick sell lines found)</td>
                </tr>
              ) : (
                lines.map((l, idx) => (
                  <tr key={l._id} className="hover:bg-amber-50/40">
                    <td className="py-2 px-3 text-center text-gray-400 font-mono">{idx + 1}</td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <div className="font-medium text-gray-800">{formatBDDate(l.sellDate)}</div>
                      <div className="text-[11px] text-gray-500">{memoTime(l)}</div>
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <div className="font-mono font-bold text-indigo-800">{l.bigChickCode}</div>
                      <div className="text-[11px] text-gray-500">Line #{l.line}</div>
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <div className="font-semibold text-gray-900">{l.supplierName || "-"}</div>
                      {l.supplierCode && <div className="text-[11px] text-gray-500 font-mono">{l.supplierCode}</div>}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <div className="font-medium text-gray-800">{l.customerName || "-"}</div>
                      {l.customerMobile && <div className="text-[11px] text-gray-500">{l.customerMobile}</div>}
                    </td>
                    <td className="py-2 px-3 text-gray-700 min-w-[140px]">{l.description || "-"}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{num(l.pieces)}</td>
                    <td className="py-2 px-3 text-right tabular-nums">{num(l.weightKg)}</td>
                    <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                      {l.separateRate ? (
                        <span title="Customer rate / Buyer rate">
                          <span className="text-gray-600">{num(l.customerRate)}</span> / <b className="text-indigo-800">{num(l.buyerRate)}</b>
                          <div className="text-[10px] text-gray-500">কাস্টমার / ক্রেতা</div>
                        </span>
                      ) : (
                        num(l.rate)
                      )}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums font-bold text-gray-900">{num(l.total)}</td>
                    <td className="py-2 px-3 text-right tabular-nums font-semibold text-emerald-700">
                      {num(l.paidAmount)}
                      {Number(l.memoPaidAmount) > 0 && <div className="text-[10px] font-normal text-emerald-600">memo-wise {num(l.memoPaidAmount)}</div>}
                    </td>
                    <td className="py-2 px-3 text-right tabular-nums font-semibold text-rose-700">{num(l.dueAmount)}</td>
                    <td className="py-2 px-3 text-center whitespace-nowrap">
                      <span className={`inline-block px-2 py-0.5 rounded border text-[11px] font-bold ${STATUS_STYLE[l.paymentStatus] || ""}`}>
                        {l.paymentStatus} ({STATUS_BN[l.paymentStatus] || ""})
                      </span>
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap"><CreatedAtCell value={l.memoCreatedAt} /></td>
                    <td className="py-2 px-3 text-center">
                      <div className="inline-flex items-center gap-1">
                        {canPay && Number(l.dueAmount) > 0.004 && (
                          <button
                            type="button"
                            onClick={() => setPayLine(l)}
                            title="Memo-wise payment (pay this line)"
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-emerald-100 whitespace-nowrap"
                          >
                            <Wallet className="w-3 h-3" /> Pay
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openLedger(l)}
                          title="View Full Account"
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded border border-amber-300 text-amber-800 bg-amber-50 hover:bg-amber-100 whitespace-nowrap"
                        >
                          <BookOpen className="w-3 h-3" /> Ledger
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {lines.length > 0 && !loading && (
              <tfoot className="bg-amber-50 font-bold text-gray-900 border-t-2 border-amber-300">
                <tr>
                  <td colSpan={6} className="py-2.5 px-3 text-right text-amber-900">সর্বমোট (Grand Total)</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{num(summary.totalPieces)}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{num(summary.totalKg)}</td>
                  <td></td>
                  <td className="py-2.5 px-3 text-right tabular-nums">{num(summary.totalAmount)}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700">{num(summary.totalPaid)}</td>
                  <td className="py-2.5 px-3 text-right tabular-nums text-rose-700">{num(summary.totalDue)}</td>
                  <td colSpan={3}></td>
                </tr>
              </tfoot>
            )}
          </table></TableScroll>
        </div>
      </div>

      {payLine && <BigChickLinePayModal line={payLine} onClose={() => setPayLine(null)} onPaid={load} />}

      {ledgerBuyer && (
        <PartyLedgerModal isOpen={!!ledgerBuyer} onClose={() => setLedgerBuyer(null)} party={ledgerBuyer} partyType="BigChickSupplier" onRefresh={load} />
      )}
    </div>
  );
}

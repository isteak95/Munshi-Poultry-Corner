import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import { playAddItemSound } from "../../utils/addItemSound.js";
import { useDispatch, useSelector } from "react-redux";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import { Bird, Plus, Trash2, Save, X, Home, ChevronRight, Lock } from "lucide-react";
import api from "../../services/api.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import { fetchCustomers } from "../../store/slices/partySlice.js";
import usePermissions from "../../hooks/usePermissions.js";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import { todayBD } from "../../utils/bdTime.js";
import { partyBalanceParts } from "../../utils/balanceUtils.js";
import { printBigChickVoucher, balanceLabel } from "./bigChickShared.js";
import BigChickTabs from "./BigChickTabs.jsx";

// ───────────────────────── helpers ─────────────────────────
const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const money = (n) => `৳ ${r2(n).toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtNum = (n) => r2(n).toLocaleString("en-BD", { maximumFractionDigits: 2 });
// Amount = (KG if entered, otherwise Pieces) x Rate - optional charge/deduction
const rowQty = (r) => (num(r.weightKg) > 0 ? num(r.weightKg) : num(r.pieces));
// Customer amount (credited to the customer)
// Customer Deduction
const customerDeduction = (r) =>
  r.separateRate ? num(r.customerDeduction) : num(r.charge);

// Buyer Deduction
const buyerDeduction = (r) =>
  r.separateRate ? num(r.buyerDeduction) : num(r.charge);

// Customer Total
const rowTotal = (r) =>
  r2(rowQty(r) * num(r.rate) - customerDeduction(r));

// Buyer Total
const rowBuyerTotal = (r) =>
  r.separateRate
    ? r2(rowQty(r) * num(r.buyerRate) - buyerDeduction(r))
    : rowTotal(r);

// Profit
const rowProfit = (r) =>
  r.separateRate ? r2(rowBuyerTotal(r) - rowTotal(r)) : 0;

let rowSeq = 0;
const newRow = (supplierId = "", sellDate = "") => ({
  key: `r${++rowSeq}`, supplierId, sellDate, description: "", pieces: "", weightKg: "", rate: "", customerDeduction: "",
  buyerDeduction: "", separateRate: false, buyerRate: "", charge: "", note: ""
});
const isBlankRow = (r) =>
  !r.description &&
  !r.pieces &&
  !r.weightKg &&
  !r.rate &&
  !r.buyerRate &&
  !r.charge &&
  !r.customerDeduction &&
  !r.buyerDeduction &&
  !r.note;

const COLS = ["description", "pieces", "weightKg", "rate", "charge", "note"];

const asList = (raw, key) => (Array.isArray(raw) ? raw : Array.isArray(raw?.[key]) ? raw[key] : []);
const idOf = (v) => (v && typeof v === "object" ? v._id : v) || "";

const supplierBalance = (sup) => {
  if (!sup) return null;
  const { due, advance } = partyBalanceParts(sup, "big_chick_supplier");
  return due > 0.004
    ? { text: money(due), tag: "বাকি (Due)", cls: "text-rose-700" }
    : advance > 0.004
      ? { text: money(advance), tag: "ব্যালেন্স (Balance)", cls: "text-emerald-700" }
      : { text: money(0), tag: "পরিশোধিত (Settled)", cls: "text-slate-600" };
};

const inputCls =
  "w-full px-2 py-1.5 text-xs border border-gray-300 rounded bg-white focus:ring-1 focus:ring-amber-600 focus:border-amber-600 outline-none";

export default function BigChickPage() {
  const dispatch = useDispatch();
  const { can } = usePermissions();
  const canAdd = can("big_chick", "add");
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const { customers: rawCustomers } = useSelector((s) => s.party);
  const allCustomers = useMemo(() => asList(rawCustomers, "customers"), [rawCustomers]);
  const { isLocked, lockedId, soleWarehouseId } = useWarehouseScope();

  // ── entry form ──
  const [editing, setEditing] = useState(null); // record being edited
  const [date, setDate] = useState(todayBD());
  const [warehouseId, setWarehouseId] = useState(lockedId || "");
  const [customerId, setCustomerId] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [note, setNote] = useState("");
  const [rows, setRows] = useState([newRow(), newRow(), newRow()]);
  // Big Chick Buyers (who take the birds) + the top Buyer, filled into every row
  const [bcSuppliers, setBcSuppliers] = useState([]);
  const [defaultSupplierId, setDefaultSupplierId] = useState("");
  const [saving, setSaving] = useState(false);
  const [liveCustomer, setLiveCustomer] = useState(null);
  const [focusCell, setFocusCell] = useState(null);
  const tableRef = useRef(null);
  const formRef = useRef(null);

  // D3: the voucher's customer and every Buyer row belong to the voucher's warehouse
  const sameWh = (x) => String(idOf(x?.warehouseId)) === String(warehouseId);
  const customers = useMemo(
    () => (warehouseId ? allCustomers.filter((c) => sameWh(c) || String(c._id) === String(customerId)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allCustomers, warehouseId, customerId]
  );

  // ── reference data ──
  useEffect(() => {
    dispatch(fetchWarehouses());
  }, [dispatch]);
  useEffect(() => {
    if (warehouseId) dispatch(fetchCustomers({ businessType: "all", limit: 2000, warehouseId }));
  }, [dispatch, warehouseId]);

  const loadBcSuppliers = useCallback(async () => {
    try {
      const res = await api.get("/suppliers", { params: { supplierType: "big_chick", withLedger: true, businessType: "all" } });
      setBcSuppliers(res.data?.data?.suppliers || []);
    } catch {
      setBcSuppliers([]);
    }
  }, []);
  useEffect(() => {
    loadBcSuppliers();
  }, [loadBcSuppliers]);
  const supplierById = useMemo(() => new Map(bcSuppliers.map((x) => [String(x._id), x])), [bcSuppliers]);
  // Buyers offered on the rows: only those of the selected warehouse
  const whSuppliers = useMemo(
    () => (warehouseId ? bcSuppliers.filter((x) => String(idOf(x.warehouseId)) === String(warehouseId)) : []),
    [bcSuppliers, warehouseId]
  );
  const defaultSupplier = supplierById.get(String(defaultSupplierId)) || null;
  const applyDefaultSupplier = (id) => {
    setDefaultSupplierId(id);
    // fill EVERY row with this Buyer (a single row can still be changed afterwards)
    setRows((prev) => prev.map((r) => ({ ...r, supplierId: id })));
  };

  // Manager: warehouse locked. Admin / Super Admin: only the ONE warehouse is pre-selected.
  useEffect(() => {
    if (editing) return;
    if (lockedId) setWarehouseId(lockedId);
    else if (!warehouseId && soleWarehouseId) setWarehouseId(soleWarehouseId);
  }, [lockedId, soleWarehouseId, warehouseId, editing]);

  // A new warehouse starts the voucher again: customer and Buyers belong to the old one
  const changeWarehouse = (next) => {
    if (String(next || "") === String(warehouseId || "")) return;
    setWarehouseId(next);
    setCustomerId("");
    setDefaultSupplierId("");
    setRows((prev) => prev.map((r) => ({ ...r, supplierId: "" })));
  };

  // Live customer balance (fresh from the server whenever the customer changes)
  const refreshLiveCustomer = useCallback(async (id) => {
    if (!id) return setLiveCustomer(null);
    try {
      const res = await api.get(`/customers/${id}`);
      setLiveCustomer(res.data?.data?.customer || res.data?.data || null);
    } catch {
      setLiveCustomer(null);
    }
  }, []);
  useEffect(() => {
    refreshLiveCustomer(customerId);
  }, [customerId, refreshLiveCustomer]);

  const selectedCustomer = useMemo(() => {
    const fromList = customers.find((c) => String(c._id) === String(customerId));
    return liveCustomer && String(liveCustomer._id) === String(customerId) ? liveCustomer : fromList || null;
  }, [customers, customerId, liveCustomer]);

  const due = selectedCustomer ? r2((Number(selectedCustomer.openingBalance) || 0) + (Number(selectedCustomer.salesDue) || 0)) : 0;
  const advance = selectedCustomer ? r2(Number(selectedCustomer.advanceBalance) || 0) : 0;
  const currentNet = r2(due - advance);

  // ── totals ──
  const totals = useMemo(() => {
    const t = { rows: 0, pieces: 0, kg: 0, charge: 0, grand: 0, buyer: 0, profit: 0, separate: 0 };
    rows.forEach((r) => {
      if (isBlankRow(r)) return;
      t.rows += 1;
      t.pieces += num(r.pieces);
      t.kg += num(r.weightKg);
      t.charge += customerDeduction(r) + (r.separateRate ? buyerDeduction(r) : 0); t.grand += rowTotal(r);
      t.buyer += rowBuyerTotal(r);
      t.profit += rowProfit(r);
      if (r.separateRate) t.separate += 1;
    });
    return {
      rows: t.rows,
      pieces: r2(t.pieces),
      kg: r2(t.kg),
      charge: r2(t.charge),
      grand: r2(t.grand),
      buyer: r2(t.buyer),
      profit: r2(t.profit),
      separate: t.separate,
    };
  }, [rows]);

  // Projected balance after saving (edit mode first reverses this record's old credit)
  const oldCredit = editing && String(idOf(editing.customerId)) === String(customerId) ? Number(editing.grandTotal) || 0 : 0;
  const projectedNet = r2(currentNet + oldCredit - totals.grand);
  const nowBal = balanceLabel(currentNet);
  const afterBal = balanceLabel(projectedNet);

  // ── row handlers ──
  const updateRow = (key, field, value) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
  const addRow = (focusRowIdx = null) => {
    setRows((prev) => [...prev, newRow(defaultSupplierId)]);
    playAddItemSound();
    if (focusRowIdx !== null) setFocusCell({ r: focusRowIdx, c: 0 });
  };
  const removeRow = (key) =>
    setRows((prev) => (prev.length <= 1 ? [newRow(defaultSupplierId)] : prev.filter((r) => r.key !== key)));

  useEffect(() => {
    if (!focusCell || !tableRef.current) return;
    const el = tableRef.current.querySelector(`[data-cell="${focusCell.r}-${focusCell.c}"]`);
    if (el) {
      el.focus();
      if (el.select) el.select();
    }
    setFocusCell(null);
  }, [focusCell, rows.length]);

  const handleCellKey = (e, rIdx, cIdx) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (rIdx === rows.length - 1) addRow(rIdx + 1); // Enter on the last row -> new row
    else setFocusCell({ r: rIdx + 1, c: cIdx }); // otherwise jump to same column on the next row
  };

  const pickCustomer = (id) => setCustomerId(id);

  // ── form actions ──
  const resetForm = () => {
    setEditing(null);
    setDate(todayBD());
    setNote("");
    setRows([newRow(defaultSupplierId), newRow(defaultSupplierId), newRow(defaultSupplierId)]);
    if (!lockedId) setWarehouseId(soleWarehouseId || "");
  };

  const startEdit = (rec) => {
    setEditing(rec);
    setDate(new Date(rec.bigChickDate).toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" }));
    setWarehouseId(String(idOf(rec.warehouseId)));
    setCustomerId(String(idOf(rec.customerId)));
    setNote(rec.note || "");
    setRows(
      (rec.rows || []).map((r) => ({
        key: `r${++rowSeq}`,
        supplierId: r.supplierId ? String(idOf(r.supplierId)) : "",
        sellDate: r.sellDate ? new Date(r.sellDate).toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" }) : "",
        description: r.description || "",
        pieces: r.pieces || "",
        weightKg: r.weightKg || "",
        rate: r.rate || "",
        separateRate: Boolean(r.separateRate) && Number(r.buyerRate) > 0,
        buyerRate: r.separateRate && r.buyerRate ? r.buyerRate : "",
        charge: r.charge || "",
        customerDeduction: r.customerDeduction ?? r.charge ?? "",
        buyerDeduction: r.buyerDeduction ?? r.charge ?? "",
        note: r.note || "",
      }))
    );
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const printVoucher = printBigChickVoucher;

  // /big-chick?edit=<id> (from All Big Chick Entries) opens that voucher in the form
  const editId = searchParams.get("edit");
  useEffect(() => {
    if (!editId) return;
    let cancelled = false;
    api
      .get(`/big-chick/${editId}`)
      .then((res) => {
        if (!cancelled && res.data?.data) startEdit(res.data.data);
      })
      .catch((err) => toast.error(err.response?.data?.message || "Could not load the Big Chick entry"));
    return () => {
      cancelled = true;
    };
  }, [editId]);

  const finishEdit = () => {
    resetForm();
    if (editId) setSearchParams({}, { replace: true });
  };


const handleSave = async () => {
  if (!warehouseId) return toast.error("Please select a warehouse");
  if (!customerId) return toast.error("Please select a customer");
  if (totals.rows === 0) return toast.error("Add at least one Big Chick row");

  const noSup = rows.findIndex((r) => !isBlankRow(r) && !r.supplierId);
  if (noSup >= 0)
    return toast.error(`Row ${noSup + 1}: বড় মুরগি ক্রেতা নির্বাচন করুন`);

  const bad = rows.findIndex(
    (r) =>
      !isBlankRow(r) &&
      (rowTotal(r) <= 0 ||
        (!num(r.pieces) && !num(r.weightKg)) ||
        !num(r.rate))
  );
  if (bad >= 0)
    return toast.error(`Row ${bad + 1}: Please check Pieces, KG and Rate`);

  const badBuyer = rows.findIndex(
    (r) =>
      !isBlankRow(r) &&
      r.separateRate &&
      (!num(r.buyerRate) || rowBuyerTotal(r) <= 0)
  );
  if (badBuyer >= 0)
    return toast.error(`Row ${badBuyer + 1}: Buyer rate is required`);

  if (totals.grand <= 0)
    return toast.error("Grand total must be greater than 0");

  const payload = {
    bigChickDate: date,
    warehouseId,
    customerId,
    note,
    rows: rows.filter((r) => !isBlankRow(r)).map((r) => ({
      supplierId: r.supplierId || null,
      sellDate: r.sellDate || date,
      description: r.description,
      pieces: num(r.pieces),
      weightKg: num(r.weightKg),
      rate: num(r.rate),
      separateRate: Boolean(r.separateRate),
      buyerRate: r.separateRate ? num(r.buyerRate) : 0,
      charge: num(r.charge),
      customerDeduction: r.separateRate
        ? num(r.customerDeduction)
        : num(r.charge),
      buyerDeduction: r.separateRate
        ? num(r.buyerDeduction)
        : num(r.charge),
      note: r.note,
    })),
  };

  const wasEditing = Boolean(editing);
  let saved;

  setSaving(true);

  // STEP 1: Save / Update only
  try {
    const res = wasEditing
      ? await api.put(`/big-chick/${editing._id}`, payload)
      : await api.post("/big-chick", payload);

    saved = res.data?.data;

    if (!saved) {
      throw new Error("Saved record was not returned by the server");
    }
  } catch (err) {
    toast.error(
      err.response?.data?.message || err.message || "Failed to save Big Chick"
    );
    setSaving(false);
    return;
  }

  setSaving(false);

  // STEP 2: Refresh data
  dispatch(fetchCustomers({ businessType: "all", limit: 2000, warehouseId }));
  refreshLiveCustomer(customerId);
  loadBcSuppliers();

  finishEdit();

  // STEP 3: Ask whether to print
  const ask = await Swal.fire({
    icon: "success",
    title: wasEditing ? "Updated!" : "Saved!",
    html: `<b>${saved.bigChickCode || ""}</b> — ${money(saved.grandTotal)} কাস্টমারের ব্যালেন্সে জমা হয়েছে।`,
    showCancelButton: true,
    confirmButtonText: "🖨️ Print Voucher",
    cancelButtonText: "Close",
    confirmButtonColor: "#b45309",
  });

  // STEP 4: Print separately (must not be treated as Save)
  if (ask.isConfirmed) {
    try {
      printVoucher(saved);
    } catch (printError) {
      console.error("Big Chick voucher print error:", printError);
      toast.error("Voucher print failed. Please check the print settings.");
    }
  }

  if (wasEditing) navigate("/big-chick/entries");
};


  // customer dropdown (filtered by the small search box)
  const customerOptions = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    const list = q
      ? customers.filter((c) => `${c.name || ""} ${c.customerName || ""} ${c.mobile || ""} ${c.customerCode || ""}`.toLowerCase().includes(q))
      : customers;
    return list;
  }, [customers, customerSearch]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-200 pb-3">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Bird className="w-5 h-5 text-amber-700" /> Big Chick (বড় মুরগি জমা)
          </h1>
          <div className="flex items-center gap-1.5 text-xs text-gray-500 mt-1">
            <Link to="/dashboard" className="hover:text-amber-700 flex items-center gap-1">
              <Home className="w-3.5 h-3.5" /> Home
            </Link>
            <ChevronRight className="w-3 h-3 text-gray-400" />
            <span className="text-gray-700 font-medium">Big Chick</span>
          </div>
        </div>
        <p className="text-xs text-gray-500 max-w-md sm:text-right">
          মুরগি কিনে কাস্টমারের হিসাবে জমা — ক্যাশবক্স ও স্টকে কোনো প্রভাব নেই। আগে বাকি, তারপর পুরনো মেমো, বাকিটা অগ্রিম।
        </p>
      </div>

      <BigChickTabs active="entry" />

      {/* ───────────── ENTRY FORM ───────────── */}
      {(canAdd || editing) && (
        <div ref={formRef} className={`bg-white border rounded-xl shadow-2xs ${editing ? "border-amber-400" : "border-gray-200"}`}>
          <div className="px-4 py-2.5 border-b border-gray-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-800">
              {editing ? `✏️ Editing ${editing.bigChickCode}` : "➕ New Big Chick Entry"}
            </h2>
            {editing && (
              <button type="button" onClick={finishEdit} className="text-xs text-gray-600 hover:text-gray-900 inline-flex items-center gap-1">
                <X className="w-3.5 h-3.5" /> Cancel edit
              </button>
            )}
          </div>

          <div className="p-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">Date (BD)</label>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                  Warehouse {isLocked && <Lock className="inline w-3 h-3 text-gray-400" />}
                </label>
                <WarehouseSelect
                  value={warehouseId}
                  onChange={changeWarehouse}
                  autoSelect={false}
                  placeholder="-- Select Warehouse --"
                  className={inputCls}
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">
                  Customer <span className="text-rose-600">*</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Search name / mobile…"
                    className={`${inputCls} max-w-[11rem]`}
                  />
                  <select value={customerId} onChange={(e) => pickCustomer(e.target.value)} className={inputCls}>
                    <option value="">-- Select Customer --</option>
                    {customerOptions.map((c) => (
                      <option key={c._id} value={c._id}>
                        {(c.name || c.customerName)}
                        {c.mobile ? ` (${c.mobile})` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Live customer balance */}
            {selectedCustomer && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-xs">
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2">
                  <span className="text-rose-700 font-semibold block">বর্তমান বাকি (Due)</span>
                  <span className="font-mono font-bold text-rose-800">{money(due)}</span>
                </div>
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
                  <span className="text-emerald-700 font-semibold block">অগ্রিম / ব্যালেন্স (Advance)</span>
                  <span className="font-mono font-bold text-emerald-800">{money(advance)}</span>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
                  <span className="text-gray-600 font-semibold block">এখন নিট হিসাব</span>
                  <span className={`font-mono font-bold ${nowBal.cls}`}>
                    {nowBal.text} <span className="text-[11px] font-semibold">({nowBal.tag})</span>
                  </span>
                </div>
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2">
                  <span className="text-amber-800 font-semibold block">সেভের পর নিট হিসাব</span>
                  <span className={`font-mono font-bold ${afterBal.cls}`}>
                    {afterBal.text} <span className="text-[11px] font-semibold">({afterBal.tag})</span>
                  </span>
                </div>
              </div>
            )}

            {/* Big Chick Buyer (default for rows) + previous balance */}
            <div className="grid grid-cols-1 md:grid-cols-[2fr_1fr_1fr] gap-3 items-end rounded-lg border border-amber-200 bg-amber-50/40 p-3">
              <div>
                <label className="block text-xs font-semibold text-amber-900 uppercase mb-1">
                  Buyer <span className="text-rose-600">*</span> — Big Chick Buyer (বড় মুরগি ক্রেতা)
                </label>
                <div className="flex gap-2">
                  <select value={defaultSupplierId} onChange={(e) => applyDefaultSupplier(e.target.value)} className={inputCls}>
                    <option value="">-- Select Buyer (fills all rows) --</option>
                    {whSuppliers.map((x) => (
                      <option key={x._id} value={x._id}>
                        {x.name || x.supplierName} ({x.supplierCode}){x.mobile ? ` - ${x.mobile}` : ""}
                      </option>
                    ))}
                  </select>
                  <Link to="/big-chick/buyers?add=1" className="shrink-0 px-2.5 py-1.5 text-xs font-bold text-amber-800 bg-amber-100 border border-amber-300 rounded hover:bg-amber-200">
                    + New
                  </Link>
                </div>
                <span className="text-[11px] text-gray-500">নির্বাচিত ক্রেতা সব সারিতে বসে যাবে; প্রতিটি সারিতে ক্রেতা বাধ্যতামূলক, প্রয়োজনে আলাদা সারিতে বদলানো যাবে (fills every row; each row must have a Buyer).</span>
              </div>
              {defaultSupplier ? (
                <>
                  <div className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs">
                    <span className="text-gray-600 font-semibold block">সাপ্লায়ারের পূর্বের হিসাব (Previous)</span>
                    <span className={`font-mono font-bold ${supplierBalance(defaultSupplier).cls}`}>
                      {supplierBalance(defaultSupplier).text} <span className="text-[11px] font-semibold">({supplierBalance(defaultSupplier).tag})</span>
                    </span>
                  </div>
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs">
                    <span className="text-amber-800 font-semibold block">এই সাপ্লায়ারের সারি মোট (This entry)</span>
                    <span className="font-mono font-bold text-amber-900">
                      {money(rows.filter((r) => !isBlankRow(r) && String(r.supplierId) === String(defaultSupplierId)).reduce((sum, r) => sum + rowBuyerTotal(r), 0))}
                    </span>
                  </div>
                </>
              ) : (
                <div className="md:col-span-2 text-[11px] text-amber-900">
                  সাপ্লায়ার নির্বাচন করলে তার পূর্বের বাকি / ব্যালেন্স এখানে দেখা যাবে।
                </div>
              )}
            </div>

            {/* Multi-row table */}
            <div className="overflow-x-auto border border-gray-200 rounded-lg" ref={tableRef}>
              <TableScroll><table className="w-full text-xs border-collapse min-w-[1320px]">
                <thead className="bg-gray-100 text-gray-700 uppercase text-[11px]">
                  <tr>
                    <th className="px-2 py-2 w-8 text-center">#</th>
                    <th className="px-2 py-2 text-left min-w-[13rem]">Buyer *</th>
                    <th className="px-2 py-2 text-left w-36">Sell Date</th>
                    <th className="px-2 py-2 text-left">Description / Batch / Bird</th>
                    <th className="px-2 py-2 w-24 text-right">Pieces</th>
                    <th className="px-2 py-2 w-28 text-right">Weight (KG)</th>
                    <th className="px-2 py-2 w-32 text-right">Rate (৳)</th>
                    <th className="px-2 py-2 w-28 text-right">Charge / Deduct</th>
                    <th className="px-2 py-2 w-32 text-right">Row Total</th>
                    <th className="px-2 py-2 text-left">Note</th>
                    <th className="px-2 py-2 w-10"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {rows.map((r, i) => {
                    const t = rowTotal(r);
                    return (
                      <tr key={r.key} className="hover:bg-amber-50/30">
                        <td className="px-2 py-1.5 text-center text-gray-400 font-mono">{i + 1}</td>
                        <td className="px-1.5 py-1.5">
                          <select
                            value={r.supplierId}
                            onChange={(e) => updateRow(r.key, "supplierId", e.target.value)}
                            className={`${inputCls} ${!r.supplierId && !isBlankRow(r) ? "border-rose-400 bg-rose-50" : ""}`}
                          >
                            <option value="">-- Buyer * --</option>
                            {whSuppliers.map((x) => (
                              <option key={x._id} value={x._id}>
                                {x.name || x.supplierName} ({x.supplierCode})
                              </option>
                            ))}
                          </select>
                          {r.supplierId && supplierById.get(String(r.supplierId)) && (
                            <span className={`block text-[10px] font-semibold mt-0.5 ${supplierBalance(supplierById.get(String(r.supplierId))).cls}`}>
                              পূর্বের: {supplierBalance(supplierById.get(String(r.supplierId))).text} ({supplierBalance(supplierById.get(String(r.supplierId))).tag})
                            </span>
                          )}
                        </td>
                        <td className="px-1.5 py-1.5">
                          <input
                            type="date"
                            value={r.sellDate || date}
                            onChange={(e) => updateRow(r.key, "sellDate", e.target.value)}
                            className={inputCls}
                          />
                        </td>
                        {COLS.map((c, ci) => {
                          if (c === "description" || c === "note") {
                            return (
                              <React.Fragment key={c}>
                                {c === "note" && (
                                  <td className="px-2 py-1.5 text-right font-mono font-bold text-gray-900 whitespace-nowrap">
                                    {r.separateRate && <span className="block text-[10px] font-semibold text-gray-500 font-sans">কাস্টমার</span>}
                                    {t > 0 ? money(t) : t < 0 ? <span className="text-rose-600">{money(t)}</span> : "—"}
                                    {r.separateRate && (
                                      <>
                                        <span className="block text-[10px] font-semibold text-indigo-700 font-sans mt-0.5">ক্রেতা</span>
                                        <span className={rowBuyerTotal(r) < 0 ? "text-rose-600" : "text-indigo-800"}>{money(rowBuyerTotal(r))}</span>
                                        <span className={`block text-[10px] font-semibold font-sans ${rowProfit(r) < 0 ? "text-rose-600" : "text-emerald-700"}`}>
                                          লাভ: {money(rowProfit(r))}
                                        </span>
                                      </>
                                    )}
                                  </td>
                                )}
                                <td className="px-1.5 py-1.5">
                                  <input
                                    data-cell={`${i}-${ci}`}
                                    type="text"
                                    value={r[c]}
                                    onChange={(e) => updateRow(r.key, c, e.target.value)}
                                    onKeyDown={(e) => handleCellKey(e, i, ci)}
                                    placeholder={c === "description" ? "e.g. Broiler / Batch-12" : ""}
                                    className={inputCls}
                                  />
                                </td>
                              </React.Fragment>
                            );
                          }
                          if (c === "rate") {
                            return (
                              <td key={c} className="px-1.5 py-1.5 align-top">
                                <input
                                  data-cell={`${i}-${ci}`}
                                  type="number"
                                  min="0"
                                  step="any"
                                  inputMode="decimal"
                                  value={r.rate}
                                  onChange={(e) => updateRow(r.key, "rate", e.target.value)}
                                  onKeyDown={(e) => handleCellKey(e, i, ci)}
                                  placeholder={r.separateRate ? "কাস্টমার রেট" : ""}
                                  title={r.separateRate ? "Customer rate (credited to the customer)" : "Rate"}
                                  className={`${inputCls} text-right font-mono`}
                                />
                                <label className="flex items-center gap-1 mt-1 text-[11px] font-semibold text-indigo-800 cursor-pointer select-none whitespace-nowrap">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(r.separateRate)}
                                    onChange={(e) =>
                                      setRows((prev) =>
                                        prev.map((x) =>
                                          x.key === r.key ? { ...x, separateRate: e.target.checked, buyerRate: e.target.checked ? x.buyerRate : "" } : x
                                        )
                                      )
                                    }
                                    className="accent-indigo-700"
                                  />
                                  আলাদা রেট
                                </label>
                                {r.separateRate && (
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    inputMode="decimal"
                                    value={r.buyerRate}
                                    onChange={(e) => updateRow(r.key, "buyerRate", e.target.value)}
                                    onKeyDown={(e) => handleCellKey(e, i, ci)}
                                    placeholder="ক্রেতা রেট"
                                    title="Buyer rate (charged to the buyer)"
                                    className={`${inputCls} text-right font-mono mt-1 border-indigo-300 bg-indigo-50 ${!num(r.buyerRate) ? "border-rose-400 bg-rose-50" : ""}`}
                                  />
                                )}
                              </td>
                            );
                          }
                          if (c === "charge") {
                            return (
                              <td key={c} className="px-1.5 py-1.5">
                                {r.separateRate ? (
                                  <div className="space-y-1">
                                    {/* Customer Deduction */}
                                    <input
                                      type="number"
                                      min="0"
                                      step="any"
                                      inputMode="decimal"
                                      value={r.customerDeduction}
                                      onChange={(e) =>
                                        updateRow(r.key, "customerDeduction", e.target.value)
                                      }
                                      placeholder="Customer"
                                      title="Customer Deduction"
                                      className={`${inputCls} text-right font-mono border-amber-300`}
                                    />

                                    {/* Buyer Deduction */}
                                    <input
                                      type="number"
                                      min="0"
                                      step="any"
                                      inputMode="decimal"
                                      value={r.buyerDeduction}
                                      onChange={(e) =>
                                        updateRow(r.key, "buyerDeduction", e.target.value)
                                      }
                                      placeholder="Buyer"
                                      title="Buyer Deduction"
                                      className={`${inputCls} text-right font-mono border-indigo-300 bg-indigo-50`}
                                    />
                                  </div>
                                ) : (
                                  <input
                                    data-cell={`${i}-${ci}`}
                                    type="number"
                                    min="0"
                                    step="any"
                                    inputMode="decimal"
                                    value={r.charge}
                                    onChange={(e) => updateRow(r.key, "charge", e.target.value)}
                                    onKeyDown={(e) => handleCellKey(e, i, ci)}
                                    placeholder="Charge / Deduct"
                                    className={`${inputCls} text-right font-mono`}
                                  />
                                )}
                              </td>
                            );
                          }

                          return (
                            <td key={c} className="px-1.5 py-1.5">
                              <input
                                data-cell={`${i}-${ci}`}
                                type="number"
                                min="0"
                                step="any"
                                inputMode="decimal"
                                value={r[c]}
                                onChange={(e) => updateRow(r.key, c, e.target.value)}
                                onKeyDown={(e) => handleCellKey(e, i, ci)}
                                className={`${inputCls} text-right font-mono`}
                              />
                            </td>
                          );
                        })}
                        <td className="px-1.5 py-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => removeRow(r.key)}
                            title="Remove row"
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table></TableScroll>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => addRow(rows.length)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-amber-800 bg-amber-100 hover:bg-amber-200 rounded border border-amber-300"
              >
                <Plus className="w-4 h-4" /> Add Row
              </button>
              <span className="text-[11px] text-gray-500">
                Press <kbd className="px-1 border rounded bg-gray-50">Enter</kbd> in a cell to jump down / add a new row. Amount = KG × Rate (Pieces × Rate when KG is empty) − Charge.
              </span>
            </div>

            {/* Grand total bar */}
            <div className="rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-gray-700">
                <span>Rows: <b className="font-mono">{totals.rows}</b></span>
                <span>Pieces: <b className="font-mono">{fmtNum(totals.pieces)}</b></span>
                <span>KG: <b className="font-mono">{fmtNum(totals.kg)}</b></span>
                <span>Deductions: <b className="font-mono">{money(totals.charge)}</b></span>
                {totals.separate > 0 && (
                  <>
                    <span>ক্রেতার মোট (Buyers): <b className="font-mono text-indigo-800">{money(totals.buyer)}</b></span>
                    <span>
                      রেট পার্থক্যের লাভ:{" "}
                      <b className={`font-mono ${totals.profit < 0 ? "text-rose-600" : "text-emerald-700"}`}>{money(totals.profit)}</b>
                    </span>
                  </>
                )}
              </div>
              <div className="text-right">
                <span className="text-[11px] font-semibold text-amber-900 block">Net Grand Total (credited to customer)</span>
                <span className="text-2xl font-black font-mono text-amber-800">{money(totals.grand)}</span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-gray-600 uppercase mb-1">Note</label>
                <input type="text" value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="Optional note for this voucher" />
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={finishEdit} className="px-4 py-2 text-xs font-semibold bg-gray-100 hover:bg-gray-200 rounded border border-gray-300">
                  Reset
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 rounded shadow-sm disabled:opacity-60"
                >
                  <Save className="w-4 h-4" /> {saving ? "Saving…" : editing ? "Update Big Chick" : "Save Big Chick"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <p className="text-xs text-gray-500 print:hidden">
        সব এন্ট্রি দেখতে, প্রিন্ট / এডিট / ডিলিট করতে <Link to="/big-chick/entries" className="font-semibold text-amber-800 hover:underline">All Big Chick Entries</Link> খুলুন।
      </p>
    </div>
  );
}

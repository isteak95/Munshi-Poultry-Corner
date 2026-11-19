import React, { useState, useEffect, useMemo, useCallback } from "react";
import { bdDateTime } from "../../utils/bdTime.js";
import { CreatedAtCell, createdAtColumn } from "../../utils/createdAtColumn.jsx";
import TableScroll from "../../components/common/TableScroll.jsx";
import { useSelector } from "react-redux";
import { Link, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import {
  Bird,
  Home,
  ChevronRight,
  Plus,
  Search,
  BookOpen,
  ArrowDownLeft,
  ArrowUpRight,
  Receipt,
  Edit2,
  Trash2,
  X,
  Save,
  Printer,
  MoreVertical,
  Users,
  Wallet,
  Scale,
  FileSpreadsheet,
} from "lucide-react";
import api from "../../services/api.js";
import usePermissions from "../../hooks/usePermissions.js";
import useDebouncedValue from "../../hooks/useDebouncedValue.js";
import PartyLedgerModal from "../suppliers/PartyLedgerModal.jsx";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import { accountsForWarehouse, warehouseIdOf } from "../../utils/warehouseAccounts.js";
import { partyBalanceParts } from "../../utils/balanceUtils.js";
import { todayBD } from "../../utils/bdTime.js";
import { printA4Memo, printCleanTable } from "../../utils/exportUtils.js";
import { shopMetaLines, downloadCSV } from "./bigChickShared.js";
import BigChickTabs from "./BigChickTabs.jsx";

/**
 * Big Chick Buyer List (বড় মুরগি ক্রেতা)
 * Big Chick suppliers take the birds recorded on Big Chick vouchers and are accounted like customers:
 *   Due (বাকি)       = the supplier owes the shop (Big Chick lines, cash withdrawn)
 *   Balance (জমা)    = the shop owes the supplier (money paid in beyond their due)
 * "Current Due / Balance" is the closing balance of "View Full Account" (sent by the API).
 */

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const money = (n) => `৳ ${r2(n).toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const inputCls =
  "w-full px-2.5 py-2 text-xs border border-gray-300 rounded bg-white focus:ring-1 focus:ring-amber-600 focus:border-amber-600 outline-none";

const balanceOf = (row) => {
  const { due, advance, net } = partyBalanceParts(row, "big_chick_supplier");
  if (due > 0.004) return { text: money(due), tag: "বাকি (Due)", cls: "text-rose-700", net };
  if (advance > 0.004) return { text: money(advance), tag: "জমা (Balance)", cls: "text-emerald-700", net };
  return { text: money(0), tag: "পরিশোধিত (Settled)", cls: "text-slate-600", net };
};
// Same, from the supplier document returned after a transaction (supplier sign -> customer-like)
const balanceFromDoc = (doc) =>
  balanceOf({ openingBalance: doc?.openingBalance, purchaseDue: doc?.purchaseDue, advanceBalance: doc?.advanceBalance });

const emptyForm = { name: "", mobile: "", address: "", city: "", openingDue: "", openingBalanceOwed: "", status: "Active", warehouseId: "" };

export default function BigChickSupplierList() {
  // Topbar business (Poultry / Medicine / All): the API filters by it, so re-fetch when it changes
  const { activeBusiness } = useSelector((state) => state.business);
  const { can } = usePermissions();
  const canAdd = can("suppliers", "add");
  const canEdit = can("suppliers", "edit");
  const canDelete = can("suppliers", "delete");
  // Money entries use supplier_money_* keys: deposit posts to /withdraw, withdraw posts to /add-balance
  const canMoneyIn = can("supplier_money", "withdraw");
  const canMoneyOut = can("supplier_money", "add");
  const [searchParams, setSearchParams] = useSearchParams();

  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 350);
  const [onlyDue, setOnlyDue] = useState(false);
  const [openMenu, setOpenMenu] = useState(null);

  // modals
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [savingForm, setSavingForm] = useState(false);

  const [txn, setTxn] = useState(null); // { supplier, mode: "deposit" | "withdraw" }
  const [txnAmount, setTxnAmount] = useState("");
  const [txnAccount, setTxnAccount] = useState("");
  const [txnDate, setTxnDate] = useState(todayBD());
  const [txnNote, setTxnNote] = useState("");
  const [txnSaving, setTxnSaving] = useState(false);
  const [accounts, setAccounts] = useState([]);

  const [ledger, setLedger] = useState(null); // { supplier, tab }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/suppliers", {
        params: { supplierType: "big_chick", withLedger: true, businessType: activeBusiness, search: debouncedSearch.trim() || undefined },
      });
      setSuppliers(res.data?.data?.suppliers || []);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load Big Chick suppliers");
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, activeBusiness]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get("/accounts");
        const d = res.data?.data;
        const list = Array.isArray(d) ? d : d?.accounts || [];
        setAccounts(list);

      } catch {
        setAccounts([]);
      }
    })();
  }, []);

  // ?add=1 (from the Big Chick entry page "+ New") opens the create form
  useEffect(() => {
    if (searchParams.get("add") === "1" && canAdd) {
      openCreate();
      searchParams.delete("add");
      setSearchParams(searchParams, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const close = () => setOpenMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  const rows = useMemo(
    () => (onlyDue ? suppliers.filter((s) => partyBalanceParts(s, "big_chick_supplier").due > 0) : suppliers),
    [suppliers, onlyDue]
  );

  const totals = useMemo(() => {
    let due = 0;
    let bal = 0;
    for (const s of rows) {
      const p = partyBalanceParts(s, "big_chick_supplier");
      due += p.due;
      bal += p.advance;
    }
    return { count: rows.length, due: r2(due), bal: r2(bal), net: r2(due - bal) };
  }, [rows]);

  // ── create / edit ──
  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setFormOpen(true);
  };
  const openEdit = (s) => {
    setEditing(s);
    setForm({
      name: s.name || s.supplierName || "",
      mobile: s.mobile || "",
      address: s.address || "",
      city: s.city || "",
      openingDue: "",
      openingBalanceOwed: "",
      status: s.status || "Active",
      warehouseId: warehouseIdOf(s),
    });
    setFormOpen(true);
  };

  const saveForm = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.error("নাম দিন (Name is required)");
    if (!form.warehouseId) return toast.error("গুদাম নির্বাচন করুন (Please select a warehouse)");
    setSavingForm(true);
    try {
      if (editing) {
        await api.put(`/suppliers/${editing._id}`, {
          name: form.name.trim(),
          mobile: form.mobile.trim(),
          address: form.address.trim(),
          city: form.city.trim(),
          status: form.status,
          warehouseId: form.warehouseId,
        });
        toast.success("সাপ্লায়ার আপডেট হয়েছে (Supplier updated)");
      } else {
        await api.post("/suppliers", {
          name: form.name.trim(),
          mobile: form.mobile.trim(),
          address: form.address.trim(),
          city: form.city.trim(),
          status: form.status,
          supplierType: "big_chick",
          businessType: "poultry",
          warehouseId: form.warehouseId,
          openingDue: Number(form.openingDue) || 0,
          openingBalanceOwed: Number(form.openingBalanceOwed) || 0,
        });
        toast.success("বড় মুরগি ক্রেতা যোগ হয়েছে (Big Chick Buyer added)");
      }
      setFormOpen(false);
      load();
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to save supplier");
    } finally {
      setSavingForm(false);
    }
  };

  const handleDelete = async (s) => {
    const ok = await Swal.fire({
      title: `Delete ${s.name || s.supplierName}?`,
      text: "সাপ্লায়ার স্থায়ীভাবে মুছে যাবে। (Only possible when the account is settled and unused.)",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      confirmButtonText: "Yes, delete",
    });
    if (!ok.isConfirmed) return;
    try {
      await api.delete(`/suppliers/${s._id}`);
      toast.success("Deleted");
      load();
    } catch (err) {
      Swal.fire({ icon: "error", title: "Cannot delete", text: err.response?.data?.message || "Delete failed" });
    }
  };

  // ── money in / out (each creates its own voucher) ──
  const openTxn = (supplier, mode) => {
    setTxn({ supplier, mode });
    // only a cashbox of the Buyer's own warehouse (or a company-wide one) - one choice is pre-selected
    const usable = accountsForWarehouse(accounts, warehouseIdOf(supplier), supplier.adminId);
    setTxnAccount(usable.length === 1 ? usable[0]._id : "");
    setTxnAmount("");
    setTxnNote("");
    setTxnDate(todayBD());
  };

  const printTxnVoucher = (mode, payment, supplier, supplierDoc) => {
    const bal = supplierDoc ? balanceFromDoc(supplierDoc) : null;
    printA4Memo({
      type: mode === "deposit" ? "big_chick_supplier_deposit" : "big_chick_supplier_withdraw",
      code: payment?.paymentCode,
      date: payment?.paymentDate,
      amount: payment?.amount,
      amountLabel: mode === "deposit" ? "জমা গ্রহণ (Received from Buyer)" : "উত্তোলন / প্রদান (Paid to Buyer)",
      partyName: `${supplier?.name || supplier?.supplierName || payment?.partyName || ""}${supplier?.supplierCode ? ` (${supplier.supplierCode})` : ""}`,
      accountName: payment?.accountName,
      paymentType: payment?.paymentTypeName || (mode === "deposit" ? "Big Chick Buyer Deposit" : "Big Chick Buyer Withdraw"),
      note: [payment?.note, bal ? `লেনদেন শেষে: ${bal.text} ${bal.tag}` : ""].filter(Boolean).join(" | "),
    });
  };

  const submitTxn = async (e) => {
    e.preventDefault();
    const amount = Number(txnAmount);
    if (!amount || amount <= 0) return toast.error("সঠিক টাকার পরিমাণ দিন");
    if (!txnAccount) return toast.error("ক্যাশবক্স / অ্যাকাউন্ট নির্বাচন করুন");
    const { supplier, mode } = txn;
    setTxnSaving(true);
    try {
      // deposit  = supplier pays us  (Cash In)  -> supplier "withdraw" endpoint (direction In)
      // withdraw = supplier takes cash (Cash Out) -> supplier "add-balance" endpoint (direction Out)
      const url = mode === "deposit" ? `/suppliers/${supplier._id}/withdraw` : `/suppliers/${supplier._id}/add-balance`;
      const res = await api.post(url, {
        amount,
        accountId: txnAccount,
        paymentDate: txnDate,
        note: txnNote.trim(),
        paymentTypeName: mode === "deposit" ? "Big Chick Buyer Deposit" : "Big Chick Buyer Withdraw",
      });
      const data = res.data?.data || {};
      toast.success(mode === "deposit" ? "জমা গ্রহণ সম্পন্ন (Deposit recorded)" : "উত্তোলন সম্পন্ন (Withdraw recorded)");
      setTxn(null);
      load();
      printTxnVoucher(mode, data.paymentRecord, supplier, data.supplier);
    } catch (err) {
      toast.error(err.response?.data?.message || "Transaction failed");
    } finally {
      setTxnSaving(false);
    }
  };

  // Which shop's Buyer List it is + the active filters, on every Print / PDF / CSV
  const listMeta = () =>
    shopMetaLines({
      extra: [
        { label: "Buyers", value: `${totals.count}${onlyDue ? " (due buyers only)" : ""}` },
        ...(search.trim() ? [{ label: "Search", value: search.trim() }] : []),
      ],
    });

  const printList = () => {
    if (!rows.length) return toast.error("Nothing to print");
    printCleanTable({
      title: "Big Chick Buyer List (বড় মুরগি ক্রেতা তালিকা)",
      subtitle: `Total Due: ${money(totals.due)} | Total Balance: ${money(totals.bal)} | Net Receivable: ${money(totals.net)}`,
      metaLines: listMeta(),
      columns: [
        { header: "Code", accessor: "supplierCode", render: (r) => esc(r.supplierCode) },
        { header: "Buyer Name", accessor: "name", render: (r) => esc(r.name || r.supplierName) },
        { header: "Mobile", accessor: "mobile", render: (r) => esc(r.mobile || "-") },
        { header: "Address", accessor: "address", render: (r) => esc(r.address || r.city || "-") },
        { header: "Due (৳)", accessor: "due", align: "right", render: (r) => esc(money(partyBalanceParts(r, "big_chick_supplier").due)) },
        { header: "Balance (৳)", accessor: "bal", align: "right", render: (r) => esc(money(partyBalanceParts(r, "big_chick_supplier").advance)) },
        { header: "Status", accessor: "status", render: (r) => esc(r.status) },
        { header: "Created at", accessor: "createdAt", render: (r) => esc(r.createdAt ? bdDateTime(r.createdAt) : "-") },
      ],
      data: rows,
      totals: ["", `Grand Total (${totals.count})`, "", "", money(totals.due), money(totals.bal), `Net ${money(totals.net)}`, ""],
    });
  };

  const exportCSV = () => {
    if (!rows.length) return toast.error("Nothing to export");
    const header = ["#", "Code", "Buyer Name", "Mobile", "Address", "Due", "Balance", "Status"];
    const data = rows.map((r, i) => {
      const p = partyBalanceParts(r, "big_chick_supplier");
      return [i + 1, r.supplierCode, r.name || r.supplierName, r.mobile || "", r.address || r.city || "", r2(p.due), r2(p.advance), r.status];
    });
    data.push([]);
    data.push(["", "", `GRAND TOTAL (${totals.count} buyers)`, "", "", totals.due, totals.bal, `Net ${totals.net}`]);
    const meta = listMeta().map((m) => [m.label, m.value]);
    downloadCSV(`Big_Chick_Buyer_List_${todayBD()}.csv`, ["Big Chick Buyer List"], [...meta, [], header, ...data]);
  };

  const txnSupplierBal = txn ? balanceOf(txn.supplier) : null;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-200 pb-3">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Bird className="w-5 h-5 text-amber-700" /> Big Chick Buyer List (বড় মুরগি ক্রেতা)
          </h1>
          <div className="flex items-center gap-1.5 text-xs text-gray-500 mt-1">
            <Link to="/dashboard" className="hover:text-amber-700 flex items-center gap-1">
              <Home className="w-3.5 h-3.5" /> Home
            </Link>
            <ChevronRight className="w-3 h-3 text-gray-400" />
            <Link to="/big-chick" className="hover:text-amber-700">Big Chick</Link>
            <ChevronRight className="w-3 h-3 text-gray-400" />
            <span className="text-gray-700 font-medium">Buyers</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canAdd && (
            <button type="button" onClick={openCreate} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 rounded shadow-sm">
              <Plus className="w-4 h-4" /> Add Big Chick Buyer
            </button>
          )}
        </div>
      </div>

      <BigChickTabs active="buyers" />

      {/* Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Buyers", value: totals.count, icon: Users, cls: "bg-amber-50 text-amber-700" },
          { label: "Total Due (ক্রেতার বাকি)", value: money(totals.due), icon: ArrowUpRight, cls: "bg-rose-50 text-rose-700" },
          { label: "Total Balance (ক্রেতার জমা)", value: money(totals.bal), icon: Wallet, cls: "bg-emerald-50 text-emerald-700" },
          { label: "Net Receivable", value: money(totals.net), icon: Scale, cls: "bg-sky-50 text-sky-700" },
        ].map((c) => {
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

      {/* Filters */}
      <div className="bg-white border border-gray-200 rounded-xl p-3 shadow-2xs flex flex-wrap items-center gap-3 justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-gray-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, code, mobile…" className={`${inputCls} pl-8`} />
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
            <input type="checkbox" checked={onlyDue} onChange={(e) => setOnlyDue(e.target.checked)} />
            Show Due Buyers Only
          </label>
          <button type="button" onClick={printList} className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-gray-300 rounded text-gray-700 hover:bg-gray-50 text-xs font-medium">
            <Printer className="w-3.5 h-3.5" /> Print / PDF
          </button>
          <button type="button" onClick={exportCSV} className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-gray-300 rounded text-gray-700 hover:bg-gray-50 text-xs font-medium">
            <FileSpreadsheet className="w-3.5 h-3.5" /> CSV
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-gray-200 rounded-xl shadow-xs">
        <div className="overflow-x-auto">
          <TableScroll><table className="w-full text-left border-collapse text-xs min-w-[900px]">
            <thead>
              <tr className="bg-gray-100/80 text-gray-700 font-semibold border-b border-gray-200 uppercase tracking-wider text-[11px]">
                <th className="py-2.5 px-3 w-10 text-center">#</th>
                <th className="py-2.5 px-3">Code</th>
                <th className="py-2.5 px-3">Buyer</th>
                <th className="py-2.5 px-3">Mobile</th>
                <th className="py-2.5 px-3">Address</th>
                <th className="py-2.5 px-3 text-right">Current Due / Balance</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Created at</th>
                <th className="py-2.5 px-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 text-gray-700">
              {loading ? (
                <tr><td colSpan={9} className="py-8 text-center text-gray-400">Loading…</td></tr>
              ) : rows.length === 0 ? (
                <tr><td colSpan={9} className="py-8 text-center text-gray-400">No Big Chick buyers yet.</td></tr>
              ) : (
                rows.map((s, idx) => {
                  const bal = balanceOf(s);
                  return (
                    <tr key={s._id} className="hover:bg-amber-50/30">
                      <td className="py-2 px-3 text-center font-mono text-gray-400">{idx + 1}</td>
                      <td className="py-2 px-3 font-mono font-bold text-amber-800">{s.supplierCode}</td>
                      <td className="py-2 px-3 font-semibold text-gray-900">{s.name || s.supplierName}</td>
                      <td className="py-2 px-3">{s.mobile || "—"}</td>
                      <td className="py-2 px-3">{s.address || s.city || "—"}</td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <span className={`font-mono font-bold ${bal.cls}`}>{bal.text}</span>
                        <span className="block text-[10px] text-gray-500">({bal.tag})</span>
                      </td>
                      <td className="py-2 px-3">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${String(s.status).toLowerCase() === "active" ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-500"}`}>
                          {s.status}
                        </span>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap"><CreatedAtCell value={s.createdAt} /></td>
                      <td className="py-2 px-3 text-center relative">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenu(openMenu === s._id ? null : s._id);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold border border-gray-300 rounded bg-white hover:bg-gray-50"
                        >
                          Action <MoreVertical className="w-3.5 h-3.5" />
                        </button>
                        {openMenu === s._id && (
                          <div onClick={(e) => e.stopPropagation()} className="absolute right-3 top-9 z-30 w-60 bg-white border border-gray-200 rounded-lg shadow-lg py-1 text-left">
                            <MenuBtn icon={BookOpen} cls="text-indigo-700" onClick={() => { setOpenMenu(null); setLedger({ supplier: s, tab: "ledger" }); }}>
                              View Full Account (পুরো খতিয়ান)
                            </MenuBtn>
                            {canMoneyIn && (
                              <MenuBtn icon={ArrowDownLeft} cls="text-emerald-700" onClick={() => { setOpenMenu(null); openTxn(s, "deposit"); }}>
                                Pay Balance / Due (জমা গ্রহণ)
                              </MenuBtn>
                            )}
                            {canMoneyOut && (
                              <MenuBtn icon={ArrowUpRight} cls="text-rose-700" onClick={() => { setOpenMenu(null); openTxn(s, "withdraw"); }}>
                                Withdraw (টাকা উত্তোলন)
                              </MenuBtn>
                            )}
                            <MenuBtn icon={Receipt} cls="text-purple-700" onClick={() => { setOpenMenu(null); setLedger({ supplier: s, tab: "payments" }); }}>
                              Payment History / Vouchers
                            </MenuBtn>
                            {canEdit && (
                              <MenuBtn icon={Edit2} cls="text-blue-700 border-t border-gray-100" onClick={() => { setOpenMenu(null); openEdit(s); }}>
                                Edit Buyer
                              </MenuBtn>
                            )}
                            {canDelete && (
                              <MenuBtn icon={Trash2} cls="text-rose-600" onClick={() => { setOpenMenu(null); handleDelete(s); }}>
                                Delete Buyer
                              </MenuBtn>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {rows.length > 0 && !loading && (
              <tfoot className="bg-amber-50 font-bold text-gray-900 border-t-2 border-amber-300">
                <tr>
                  <td colSpan={5} className="py-2.5 px-3 text-right text-amber-900">
                    সর্বমোট (Grand Total) — {totals.count} buyer{totals.count === 1 ? "" : "s"}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <span className="block font-mono text-rose-700">Due {money(totals.due)}</span>
                    <span className="block font-mono text-emerald-700">Balance {money(totals.bal)}</span>
                    <span className="block font-mono text-sky-800 border-t border-amber-200 mt-0.5 pt-0.5">Net {money(totals.net)}</span>
                  </td>
                  <td colSpan={3}></td>
                </tr>
              </tfoot>
            )}
          </table></TableScroll>
        </div>
      </div>

      {/* Create / Edit modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3">
          <form onSubmit={saveForm} className="bg-white rounded-xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-4 py-3 bg-amber-700 text-white flex items-center justify-between">
              <h3 className="font-bold text-sm">{editing ? "Edit Big Chick Buyer" : "Add Big Chick Buyer (বড় মুরগি ক্রেতা)"}</h3>
              <button type="button" onClick={() => setFormOpen(false)}><X className="w-5 h-5" /></button>
            </div>
            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1">Name (নাম) *</label>
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} required />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1">Warehouse (গুদাম) *</label>
                <WarehouseSelect
                  value={form.warehouseId}
                  onChange={(v) => setForm((prev) => ({ ...prev, warehouseId: v }))}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Mobile (মোবাইল)</label>
                <input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} className={inputCls} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">City / Upazila</label>
                <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className={inputCls} />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-gray-700 mb-1">Address (ঠিকানা)</label>
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} />
              </div>
              {!editing ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-rose-700 mb-1">Opening Due (সাবেক বাকি) ৳</label>
                    <input type="number" min="0" step="any" value={form.openingDue} onChange={(e) => setForm({ ...form, openingDue: e.target.value })} className={inputCls} placeholder="Supplier owes us" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-emerald-700 mb-1">Opening Balance (সাবেক জমা) ৳</label>
                    <input type="number" min="0" step="any" value={form.openingBalanceOwed} onChange={(e) => setForm({ ...form, openingBalanceOwed: e.target.value })} className={inputCls} placeholder="We owe the supplier" />
                  </div>
                </>
              ) : (
                <p className="sm:col-span-2 text-[11px] text-gray-500">
                  সাবেক বাকি / জমা শুধু তৈরির সময় দেওয়া যায় — পরে সমন্বয়ের জন্য "জমা গ্রহণ" বা "উত্তোলন" ব্যবহার করুন।
                </p>
              )}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Status</label>
                <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className={inputCls}>
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>
            <div className="px-4 py-3 bg-gray-50 border-t flex justify-end gap-2">
              <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2 text-xs font-semibold bg-white border border-gray-300 rounded">Cancel</button>
              <button type="submit" disabled={savingForm} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 rounded disabled:opacity-60">
                <Save className="w-4 h-4" /> {savingForm ? "Saving…" : "Save"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Deposit / Withdraw modal */}
      {txn && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3">
          <form onSubmit={submitTxn} className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className={`px-4 py-3 text-white flex items-center justify-between ${txn.mode === "deposit" ? "bg-emerald-700" : "bg-rose-700"}`}>
              <h3 className="font-bold text-sm">
                {txn.mode === "deposit" ? "Pay Balance / Due — সাপ্লায়ার থেকে জমা গ্রহণ" : "Withdraw — সাপ্লায়ারকে টাকা প্রদান"}
              </h3>
              <button type="button" onClick={() => setTxn(null)}><X className="w-5 h-5" /></button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 flex justify-between">
                <span className="font-semibold text-gray-800">{txn.supplier.name || txn.supplier.supplierName} ({txn.supplier.supplierCode})</span>
                <span className={`font-mono font-bold ${txnSupplierBal.cls}`}>{txnSupplierBal.text} ({txnSupplierBal.tag})</span>
              </div>
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Amount (৳) *</label>
                <input type="number" min="0.01" step="any" value={txnAmount} onChange={(e) => setTxnAmount(e.target.value)} className={inputCls} required autoFocus />
              </div>
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  {txn.mode === "deposit" ? "যে ক্যাশবক্সে জমা হবে (Cash In to)" : "যে ক্যাশবক্স থেকে যাবে (Cash Out from)"} *
                </label>
                <select value={txnAccount} onChange={(e) => setTxnAccount(e.target.value)} className={inputCls} required>
                  <option value="">-- Select Account --</option>
                  {accountsForWarehouse(accounts, warehouseIdOf(txn.supplier), txn.supplier?.adminId).map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.accountName || a.name} {a.currentBalance !== undefined ? `— ৳${Number(a.currentBalance || 0).toLocaleString()}` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Date</label>
                  <input type="date" value={txnDate} onChange={(e) => setTxnDate(e.target.value)} className={inputCls} />
                </div>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Note</label>
                  <input value={txnNote} onChange={(e) => setTxnNote(e.target.value)} className={inputCls} />
                </div>
              </div>
              <p className={`rounded p-2 ${txn.mode === "deposit" ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>
                {txn.mode === "deposit"
                  ? "ক্যাশবক্সে টাকা ঢুকবে। প্রথমে ক্রেতার বাকি কমবে, অতিরিক্ত টাকা ক্রেতার জমা (Balance) হবে।"
                  : "ক্যাশবক্স থেকে টাকা যাবে। প্রথমে ক্রেতার জমা (Balance) কমবে, অতিরিক্ত টাকা ক্রেতার বাকিতে (Due) যোগ হবে।"}
                {" "}প্রতিটি লেনদেনের আলাদা ভাউচার তৈরি ও প্রিন্ট হবে।
              </p>
            </div>
            <div className="px-4 py-3 bg-gray-50 border-t flex justify-end gap-2">
              <button type="button" onClick={() => setTxn(null)} className="px-4 py-2 text-xs font-semibold bg-white border border-gray-300 rounded">Cancel</button>
              <button
                type="submit"
                disabled={txnSaving}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white rounded disabled:opacity-60 ${txn.mode === "deposit" ? "bg-emerald-700 hover:bg-emerald-800" : "bg-rose-700 hover:bg-rose-800"}`}
              >
                <Save className="w-4 h-4" /> {txnSaving ? "Saving…" : "Confirm & Print Voucher"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full account (customer-like Big Chick supplier ledger) */}
      <PartyLedgerModal
        party={ledger?.supplier}
        partyType="BigChickSupplier"
        initialTab={ledger?.tab || "ledger"}
        isOpen={!!ledger}
        onClose={() => setLedger(null)}
        onRefresh={load}
      />
    </div>
  );
}

function MenuBtn({ icon: Icon, cls = "", onClick, children }) {
  return (
    <button type="button" onClick={onClick} className={`w-full flex items-center px-3.5 py-2 hover:bg-gray-50 text-xs font-semibold cursor-pointer ${cls}`}>
      <Icon className="w-3.5 h-3.5 mr-2" />
      <span>{children}</span>
    </button>
  );
}

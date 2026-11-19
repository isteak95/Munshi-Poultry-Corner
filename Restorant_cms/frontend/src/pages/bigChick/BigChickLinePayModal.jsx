import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { X, Save, Loader2, Wallet } from "lucide-react";
import api from "../../services/api.js";
import { todayBD } from "../../utils/bdTime.js";
import { formatBDDate } from "../../utils/exportUtils.js";
import { money, r2 } from "./bigChickShared.js";
import { accountsForWarehouse } from "../../utils/warehouseAccounts.js";

/**
 * Memo-wise payment of one Sell List line (POST /big-chick/lines/pay).
 * The amount defaults to the line's remaining due. More than that is allowed: the extra flows into
 * the buyer's automatic oldest-first allocation. Cash comes into the chosen cashbox.
 */
export default function BigChickLinePayModal({ line, onClose, onPaid }) {
  const [amount, setAmount] = useState(String(r2(line?.dueAmount || 0) || ""));
  const [accountId, setAccountId] = useState("");
  const [paymentTypeId, setPaymentTypeId] = useState("");
  const [paymentTypeName, setPaymentTypeName] = useState("Cash");
  const [paymentDate, setPaymentDate] = useState(todayBD());
  const [note, setNote] = useState("");
  const [accounts, setAccounts] = useState([]);
  const [paymentTypes, setPaymentTypes] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .get("/accounts")
      .then((r) => {
        // Only the memo's own warehouse cashboxes (or a company-wide one); ONE choice is pre-selected
        const list = accountsForWarehouse(r.data?.data || [], line?.warehouseId, line?.adminId);
        setAccounts(list);
        if (list.length === 1) setAccountId((cur) => cur || String(list[0]._id));
      })
      .catch(() => setAccounts([]));
    api
      .get("/payment-types")
      .then((r) => setPaymentTypes(r.data?.data?.paymentTypes || r.data?.data || []))
      .catch(() => setPaymentTypes([]));
  }, [line?.warehouseId, line?.adminId]);

  if (!line) return null;
  const due = r2(line.dueAmount);
  const amt = r2(amount);
  const extra = amt > due ? r2(amt - due) : 0;

  const handleSave = async (e) => {
    e.preventDefault();
    if (!(amt > 0)) {
      toast.error("সঠিক পরিমাণ দিন (Enter an amount greater than zero)");
      return;
    }
    setSaving(true);
    try {
      await api.post("/big-chick/lines/pay", {
        bigChickId: line.bigChickId,
        line: line.line,
        amount: amt,
        accountId: accountId || undefined,
        paymentTypeId: paymentTypeId || null,
        paymentTypeName,
        paymentDate,
        note,
      });
      toast.success(`৳ ${amt} পরিশোধ হয়েছে — ${line.bigChickCode} (লাইন ${line.line})`);
      onPaid?.();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || "Payment failed");
    } finally {
      setSaving(false);
    }
  };

  const inputCls = "w-full h-9 px-2.5 bg-white border border-[#d2d6de] rounded text-sm focus:border-amber-600 outline-none";
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-3">
      <form onSubmit={handleSave} className="bg-white rounded-md shadow-2xl w-full max-w-lg border border-[#d2d6de] flex flex-col max-h-[92vh]">
        <div className="bg-amber-700 text-white px-4 py-3 flex items-center justify-between rounded-t-md">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Wallet className="w-4 h-4" />
            <span>মেমো-ভিত্তিক পরিশোধ (Memo-wise Payment)</span>
          </div>
          <button type="button" onClick={onClose} className="text-white/80 hover:text-white" title="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto text-sm">
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs bg-amber-50 border border-amber-200 rounded p-2.5">
            <span className="text-gray-500">Memo / লাইন</span>
            <b className="text-right font-mono">{line.bigChickCode} · #{line.line}</b>
            <span className="text-gray-500">Buyer / ক্রেতা</span>
            <b className="text-right">{line.supplierName || "-"}</b>
            <span className="text-gray-500">Sell Date</span>
            <b className="text-right">{formatBDDate(line.sellDate)}</b>
            <span className="text-gray-500">Line Total</span>
            <b className="text-right">{money(line.total)}</b>
            <span className="text-gray-500">Paid</span>
            <b className="text-right text-emerald-700">{money(line.paidAmount)}</b>
            <span className="text-gray-500">Due</span>
            <b className="text-right text-rose-700">{money(due)}</b>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">পরিমাণ (Amount ৳) *</label>
              <input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} required />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">তারিখ (Date)</label>
              <input type="date" value={paymentDate} onChange={(e) => setPaymentDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">ক্যাশবক্স (Cashbox)</label>
              <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={inputCls}>
                {accounts.length === 0 && <option value="">Memo warehouse cashbox</option>}
                {accounts.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.accountName}
                    {a.warehouseName ? ` — ${a.warehouseName}` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">পেমেন্ট মেথড (Method)</label>
              <select
                value={paymentTypeId || "name:Cash"}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v.startsWith("name:")) {
                    setPaymentTypeId("");
                    setPaymentTypeName(v.slice(5));
                  } else {
                    const pt = paymentTypes.find((x) => String(x._id) === v);
                    setPaymentTypeId(v);
                    setPaymentTypeName(pt?.name || "Cash");
                  }
                }}
                className={inputCls}
              >
                <option value="name:Cash">Cash</option>
                {paymentTypes.map((x) => (
                  <option key={x._id} value={x._id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">নোট (Note)</label>
            <input type="text" value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="Optional" />
          </div>

          {extra > 0 ? (
            <p className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded p-2">
              এই লাইনের বাকি {money(due)}। অতিরিক্ত {money(extra)} ক্রেতার পুরনো অপরিশোধিত মেমোতে স্বয়ংক্রিয়ভাবে সমন্বয় হবে। (The extra {money(extra)} flows
              to this buyer's oldest open lines automatically.)
            </p>
          ) : (
            <p className="text-[11px] text-slate-500">
              টাকা এই লাইনে আগে সমন্বয় হবে; ক্রেতার অন্য সাধারণ জমা আগের মতোই পুরনো মেমো থেকে স্বয়ংক্রিয়ভাবে সমন্বয় হতে থাকবে।
            </p>
          )}
        </div>

        <div className="px-4 py-3 border-t border-[#d2d6de] bg-[#f9fafc] flex justify-end gap-2 rounded-b-md">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded">
            বাতিল
          </button>
          <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded inline-flex items-center gap-1.5 disabled:opacity-50">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>পরিশোধ করুন (Pay)</span>
          </button>
        </div>
      </form>
    </div>
  );
}

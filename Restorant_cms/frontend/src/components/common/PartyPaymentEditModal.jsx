import { useEffect, useState } from "react";
import { accountsForWarehouse } from "../../utils/warehouseAccounts.js";
import toast from "react-hot-toast";
import { X, Save, Loader2, Pencil, ArrowLeftRight } from "lucide-react";
import api from "../../services/api.js";
import { partyCategoryLabel } from "../../utils/partyCategory.js";

/**
 * Edit one customer / supplier money entry (deposit / receipt, withdraw, transfer, overall
 * discount, return refund). The server reconciles the party balance, the memo statuses and the
 * cashbox, and writes the Edit History entry - this form only collects the new values.
 *
 * payment: a PartyPayment row (or a history item with the same fields: _id, paymentCategory,
 *          amount, paymentDate|date, paymentTypeId, paymentTypeName, accountId, accountName, note,
 *          referenceInvoiceNo, transfer, cash, partyName, code|paymentCode)
 */

const idOf = (v) => String(v?._id || v || "");
const toDateInput = (d) => {
  if (!d) return "";
  const dt = new Date(d);
  return isNaN(dt) ? "" : dt.toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
};
// Transfer notes carry "(Transferred to X)" - show only the user's own text in the form
const plainNote = (note) => String(note || "").replace(/\s*\(?Transferred (to|from) [^)]*\)?\s*$/i, "").trim();

export default function PartyPaymentEditModal({ isOpen, onClose, onSaved, payment, partyType = "Customer", isBn = true }) {
  const isTransfer = /Transfer(In|Out)$/.test(payment?.paymentCategory || "");
  const isDiscount = payment?.paymentCategory === "Discount";
  const isCash = payment ? payment.cash !== false && !isTransfer && !isDiscount : false;

  const [form, setForm] = useState({ amount: "", paymentDate: "", paymentTypeId: "", paymentTypeName: "", accountId: "", note: "", referenceInvoiceNo: "" });
  const [accounts, setAccounts] = useState([]);
  const [paymentTypes, setPaymentTypes] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen || !payment) return;
    setForm({
      amount: String(payment.amount ?? ""),
      paymentDate: toDateInput(payment.paymentDate || payment.date),
      paymentTypeId: idOf(payment.paymentTypeId),
      paymentTypeName: payment.paymentTypeName || payment.paymentTypeId?.name || "",
      accountId: idOf(payment.accountId),
      note: isTransfer ? plainNote(payment.note) : payment.note || "",
      referenceInvoiceNo: payment.referenceInvoiceNo || "",
    });
    if (isCash) {
      // Only the entry's own warehouse cashboxes (or a company-wide one) - the server enforces the same
      api
        .get("/accounts")
        .then((r) => {
          const active = (r.data?.data || []).filter((a) => String(a.status || "Active").toLowerCase() === "active");
          setAccounts(payment.warehouseId ? accountsForWarehouse(active, payment.warehouseId, payment.adminId) : active);
        })
        .catch(() => setAccounts([]));
      api
        .get("/payment-types")
        .then((r) => setPaymentTypes(r.data?.data?.paymentTypes || r.data?.data || []))
        .catch(() => setPaymentTypes([]));
    }
  }, [isOpen, payment, isCash, isTransfer]);

  if (!isOpen || !payment) return null;

  const base = partyType === "Customer" ? "customers" : "suppliers";
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const handleSave = async (e) => {
    e.preventDefault();
    const amount = Number(form.amount);
    if (!(amount > 0)) {
      toast.error(isBn ? "সঠিক পরিমাণ দিন (০ এর বেশি)" : "Enter an amount greater than zero");
      return;
    }
    const body = { amount, paymentDate: form.paymentDate || undefined, note: form.note };
    if (isCash) {
      body.accountId = form.accountId || undefined;
      body.paymentTypeId = form.paymentTypeId || null;
      body.paymentTypeName = form.paymentTypeName || undefined;
      if (payment.paymentCategory === "DuePayment") body.referenceInvoiceNo = form.referenceInvoiceNo;
    }
    setSaving(true);
    try {
      await api.put(`/${base}/payments/${payment._id}`, body);
      toast.success(isBn ? "এন্ট্রি আপডেট হয়েছে — ব্যালেন্স সমন্বয় সম্পন্ন" : "Entry updated and balances reconciled");
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || (isBn ? "আপডেট করা যায়নি" : "Update failed"));
    } finally {
      setSaving(false);
    }
  };

  const inputClass = "w-full h-9 px-2.5 bg-white border border-[#d2d6de] rounded text-sm focus:border-[#3c8dbc] outline-none";
  const label = (bn, en) => <label className="block text-xs font-semibold text-slate-600 mb-1">{isBn ? bn : en}</label>;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-3">
      <form onSubmit={handleSave} className="bg-white rounded-md shadow-2xl w-full max-w-lg border border-[#d2d6de] flex flex-col max-h-[92vh]">
        <div className="bg-[#3c8dbc] text-white px-4 py-3 flex items-center justify-between rounded-t-md">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Pencil className="w-4 h-4" />
            <span>{isBn ? "এন্ট্রি এডিট করুন" : "Edit Entry"} — {payment.code || payment.paymentCode || ""}</span>
          </div>
          <button type="button" onClick={onClose} className="text-white/80 hover:text-white" title="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto">
          <div className="text-xs bg-slate-50 border border-slate-200 rounded p-2.5 space-y-0.5">
            <div>
              <span className="text-slate-500">{isBn ? "ধরন: " : "Type: "}</span>
              <b>{partyCategoryLabel(payment.paymentCategory, isBn)}</b>
            </div>
            <div>
              <span className="text-slate-500">{isBn ? "পার্টি: " : "Party: "}</span>
              <b>{payment.partyName || "—"}</b>
              {payment.relatedPartyName ? <span className="text-slate-500"> ↔ {payment.relatedPartyName}</span> : null}
            </div>
          </div>

          {isTransfer && (
            <div className="flex items-start gap-2 text-xs bg-amber-50 border border-amber-200 text-amber-900 rounded p-2.5">
              <ArrowLeftRight className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {isBn
                  ? "ট্রান্সফারের পরিমাণ, তারিখ ও নোট পরিবর্তন করলে প্রেরক ও প্রাপক দুজনের ব্যালেন্সই সমন্বয় হবে। পার্টি পরিবর্তন করতে ট্রান্সফারটি ডিলিট করে নতুন করুন।"
                  : "Amount, date and note change on both sides (sender and receiver). To change a party, delete the transfer and create a new one."}
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              {label("পরিমাণ (৳) *", "Amount (৳) *")}
              <input type="number" min="0.01" step="0.01" value={form.amount} onChange={set("amount")} className={inputClass} required />
            </div>
            <div>
              {label("তারিখ", "Date")}
              <input type="date" value={form.paymentDate} onChange={set("paymentDate")} className={inputClass} />
            </div>
          </div>

          {isCash && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                {label("ক্যাশবক্স / অ্যাকাউন্ট", "Cashbox / Account")}
                <select value={form.accountId} onChange={set("accountId")} className={inputClass}>
                  {!form.accountId && <option value="">{payment.accountName || (isBn ? "-- নির্বাচন করুন --" : "-- Select --")}</option>}
                  {accounts.map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.accountName}
                      {a.warehouseName ? ` — ${a.warehouseName}` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                {label("পেমেন্ট মেথড", "Payment Method")}
                <select
                  value={form.paymentTypeId || `name:${form.paymentTypeName}`}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v.startsWith("name:")) setForm((f) => ({ ...f, paymentTypeId: "", paymentTypeName: v.slice(5) }));
                    else {
                      const pt = paymentTypes.find((p) => String(p._id) === v);
                      setForm((f) => ({ ...f, paymentTypeId: v, paymentTypeName: pt?.name || f.paymentTypeName }));
                    }
                  }}
                  className={inputClass}
                >
                  {!form.paymentTypeId && <option value={`name:${form.paymentTypeName}`}>{form.paymentTypeName || "Cash"}</option>}
                  {paymentTypes.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {isCash && payment.paymentCategory === "DuePayment" && (
            <div>
              {label("রেফারেন্স (ঐচ্ছিক)", "Reference (optional)")}
              <input type="text" value={form.referenceInvoiceNo} onChange={set("referenceInvoiceNo")} className={inputClass} />
            </div>
          )}

          <div>
            {label(isDiscount ? "কারণ / বিবরণ" : "নোট", isDiscount ? "Reason / Description" : "Note")}
            <textarea value={form.note} onChange={set("note")} rows={2} className="w-full px-2.5 py-2 bg-white border border-[#d2d6de] rounded text-sm focus:border-[#3c8dbc] outline-none" />
          </div>

          <p className="text-[11px] text-slate-500">
            {isBn
              ? "সেভ করলে পার্টির ব্যালেন্স, মেমোর পরিশোধ অবস্থা ও ক্যাশবক্স স্বয়ংক্রিয়ভাবে সমন্বয় হবে এবং পরিবর্তনটি Edit History তে জমা থাকবে।"
              : "Saving reconciles the party balance, memo payment status and cashbox automatically, and records the change in Edit History."}
          </p>
        </div>

        <div className="px-4 py-3 border-t border-[#d2d6de] bg-[#f9fafc] flex justify-end gap-2 rounded-b-md">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded">
            {isBn ? "বাতিল" : "Cancel"}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-xs font-bold text-white bg-[#00a65a] hover:bg-[#008d4c] rounded inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{isBn ? "সেভ করুন" : "Save"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

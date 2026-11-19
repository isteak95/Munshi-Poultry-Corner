import { useState } from "react";
import { Link } from "react-router-dom";
import Swal from "sweetalert2";
import toast from "react-hot-toast";
import { Pencil, Trash2, ExternalLink, Loader2 } from "lucide-react";
import api from "../../services/api.js";
import usePermissions from "../../hooks/usePermissions.js";
import PartyPaymentEditModal from "./PartyPaymentEditModal.jsx";
import { partyCategoryLabel } from "../../utils/partyCategory.js";

/**
 * Edit / Delete (+ memo / advance hand-off) for one customer or supplier money entry.
 * Works on PartyPayment rows and on All Customer / Supplier History items; the server sends the
 * flags: editable (managed here), link { kind, id, code } (owned by a memo or the Advance module).
 *
 * Permissions: Edit = customer_money_edit / supplier_money_edit, Delete = customer_money_delete /
 * supplier_money_delete (own money-entry keys, not customers_* / suppliers_*),
 * advance rows use the advances permissions, memo links the memo module's own guard.
 */
const MEMO_ROUTE = {
  Sale: (id) => `/sales/edit/${id}`,
  Purchase: (id) => `/purchases/edit/${id}`,
  SalesReturn: (id) => `/sales/returns/view/${id}`,
  PurchaseReturn: (id) => `/purchases/returns/view/${id}`,
};
const MEMO_LABEL = {
  Sale: { bn: "বিক্রয় মেমো", en: "Sale memo" },
  Purchase: { bn: "ক্রয় মেমো", en: "Purchase memo" },
  SalesReturn: { bn: "বিক্রয় ফেরত", en: "Sales return" },
  PurchaseReturn: { bn: "ক্রয় ফেরত", en: "Purchase return" },
};

const btn = "inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-white border rounded cursor-pointer disabled:opacity-50";

export default function PartyTxnRowActions({ item, partyType = "Customer", onChanged, isBn = true, compact = false }) {
  const { can } = usePermissions();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!item) return null;

  const mod = partyType === "Customer" ? "customer_money" : "supplier_money";
  const base = partyType === "Customer" ? "customers" : "suppliers";
  const link = item.link || null;
  const id = item.sourceId || item._id;
  const code = item.code || item.paymentCode || "";

  const confirmDelete = async (html) =>
    (
      await Swal.fire({
        title: isBn ? "এন্ট্রি মুছে ফেলবেন?" : "Delete this entry?",
        html,
        icon: "warning",
        showCancelButton: true,
        confirmButtonColor: "#d33",
        cancelButtonColor: "#3085d6",
        confirmButtonText: isBn ? "হ্যাঁ, ডিলিট করুন" : "Yes, delete",
        cancelButtonText: isBn ? "বাতিল" : "Cancel",
      })
    ).isConfirmed;

  const handleDelete = async () => {
    const transferNote = item.transfer
      ? isBn
        ? "<br/><small>ট্রান্সফারের দুই অংশই (প্রেরক ও প্রাপক) মুছে যাবে।</small>"
        : "<br/><small>Both sides of the transfer (sender and receiver) are removed.</small>"
      : "";
    const ok = await confirmDelete(
      `<b>${partyCategoryLabel(item.paymentCategory, isBn)}</b> ${code ? `— ${code}` : ""}<br/>${
        isBn
          ? "পার্টির ব্যালেন্স, মেমোর পরিশোধ অবস্থা ও ক্যাশবক্স আগের অবস্থায় ফিরে যাবে। রেকর্ডটি Trash Box এ জমা থাকবে।"
          : "The party balance, memo payment status and cashbox are restored. A copy is kept in the Trash Box."
      }${transferNote}`
    );
    if (!ok) return;
    setBusy(true);
    try {
      await api.delete(`/${base}/payments/${id}`);
      toast.success(isBn ? "এন্ট্রি মুছে ফেলা হয়েছে — ব্যালেন্স সমন্বয় সম্পন্ন" : "Entry deleted and balances restored");
      onChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || (isBn ? "ডিলিট করা যায়নি" : "Delete failed"));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAdvance = async () => {
    const ok = await confirmDelete(
      `<b>${isBn ? "অগ্রিম বুকিং" : "Advance booking"}</b> ${link?.code || code}<br/>${
        isBn ? "অগ্রিমটি Advance মডিউল থেকে মুছে যাবে এবং ব্যালেন্স সমন্বয় হবে।" : "The advance is deleted through the Advance module and balances are adjusted."
      }`
    );
    if (!ok) return;
    setBusy(true);
    try {
      await api.delete(`/advances/${link.id}`);
      toast.success(isBn ? "অগ্রিম মুছে ফেলা হয়েছে" : "Advance deleted");
      onChanged?.();
    } catch (err) {
      toast.error(err.response?.data?.message || (isBn ? "ডিলিট করা যায়নি" : "Delete failed"));
    } finally {
      setBusy(false);
    }
  };

  // ---- Advance booking rows: hand off to the Advance module ----
  if (link?.kind === "Advance") {
    return (
      <span className="inline-flex items-center gap-1">
        {can("advances", "edit") && (
          <Link to={`/advance/edit/${link.id}`} className={`${btn} text-indigo-700 border-indigo-200 hover:bg-indigo-50`} title={isBn ? "অগ্রিম এডিট করুন" : "Edit advance"}>
            <Pencil className="w-3 h-3" /> {compact ? "" : isBn ? "এডিট" : "Edit"}
          </Link>
        )}
        {can("advances", "delete") && (
          <button type="button" disabled={busy} onClick={handleDeleteAdvance} className={`${btn} text-rose-600 border-rose-200 hover:bg-rose-50`} title={isBn ? "অগ্রিম মুছুন" : "Delete advance"}>
            {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
          </button>
        )}
      </span>
    );
  }

  // ---- Entries owned by a memo: open the memo ----
  if (link && MEMO_ROUTE[link.kind]) {
    const l = MEMO_LABEL[link.kind];
    return (
      <Link
        to={MEMO_ROUTE[link.kind](link.id)}
        className={`${btn} text-slate-600 border-slate-300 hover:bg-slate-50`}
        title={isBn ? `এই পেমেন্টটি ${l.bn} ${link.code} এর অংশ — সেখান থেকে পরিবর্তন করুন` : `Part of ${l.en} ${link.code} — change it there`}
      >
        <ExternalLink className="w-3 h-3" /> {compact ? link.code : `${isBn ? l.bn : l.en} ${link.code}`}
      </Link>
    );
  }

  if (!item.editable) return null;
  const canEdit = can(mod, "edit");
  const canDelete = can(mod, "delete");
  if (!canEdit && !canDelete) return null;

  return (
    <span className="inline-flex items-center gap-1">
      {canEdit && (
        <button type="button" onClick={() => setEditing(true)} className={`${btn} text-amber-700 border-amber-200 hover:bg-amber-50`} title={isBn ? "এডিট করুন" : "Edit"}>
          <Pencil className="w-3 h-3" /> {compact ? "" : isBn ? "এডিট" : "Edit"}
        </button>
      )}
      {canDelete && (
        <button type="button" disabled={busy} onClick={handleDelete} className={`${btn} text-rose-600 border-rose-200 hover:bg-rose-50`} title={isBn ? "ডিলিট করুন" : "Delete"}>
          {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
          {compact ? "" : isBn ? " ডিলিট" : " Delete"}
        </button>
      )}
      {editing && (
        <PartyPaymentEditModal
          isOpen={editing}
          onClose={() => setEditing(false)}
          onSaved={onChanged}
          payment={{ ...item, _id: id, paymentDate: item.paymentDate || item.date, paymentCode: code }}
          partyType={partyType}
          isBn={isBn}
        />
      )}
    </span>
  );
}

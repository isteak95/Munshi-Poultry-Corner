import { useCallback, useEffect, useMemo, useState } from "react";
import { CreatedAtCell, createdAtColumn } from "../../utils/createdAtColumn.jsx";
import TableScroll from "../../components/common/TableScroll.jsx";
import { useDispatch, useSelector } from "react-redux";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { Search, RotateCcw, Printer, BadgePercent, Plus, Loader2 } from "lucide-react";
import api from "../../services/api.js";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import PartyTxnRowActions from "../../components/common/PartyTxnRowActions.jsx";
import CustomerDiscountModal from "./CustomerDiscountModal.jsx";
import { fetchCustomers } from "../../store/slices/partySlice.js";
import { printA4Memo, formatBDDateTime } from "../../utils/exportUtils.js";
import usePermissions from "../../hooks/usePermissions.js";
import { useLanguage } from "../../context/LanguageContext.jsx";

/**
 * Overall Discount list (সার্বিক ছাড়): every discount given to customers, each one individually
 * Editable / Printable / Deletable. Opened from the Customer List (top button and each customer's
 * Action menu -> pre-filtered with ?customerId=) and from the sidebar.
 * Edit / Delete reconcile the customer's due / advance and memo statuses on the server and are
 * logged to Edit History / Trash Box. No cashbox is ever involved.
 */
const money = (n) =>
  `৳ ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const printDiscount = (d) =>
  printA4Memo({
    type: "customer_adjustment",
    code: d.paymentCode || "",
    date: d.paymentDate,
    amount: d.amount,
    amountLabel: "ছাড়ের পরিমাণ (Discount Amount)",
    partyName: `${d.partyName || ""}${d.customerCode ? ` (${d.customerCode})` : ""}`,
    paymentType: "সার্বিক ছাড় (Overall Discount) — ক্যাশ বক্স প্রযোজ্য নয়",
    purpose: d.note || "",
    note: "",
  });

export default function CustomerDiscountsPage() {
  const dispatch = useDispatch();
  const { isBn } = useLanguage();
  const { can } = usePermissions();
  const [searchParams, setSearchParams] = useSearchParams();
  const { customers } = useSelector((state) => state.party);
  const { activeBusiness } = useSelector((state) => state.business);

  const [rows, setRows] = useState([]);
  const [totalAmount, setTotalAmount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [customerId, setCustomerId] = useState(searchParams.get("customerId") || "");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState({ search: "", startDate: "", endDate: "" });
  const [isNewOpen, setIsNewOpen] = useState(false);

  useEffect(() => {
    dispatch(fetchCustomers({ businessType: activeBusiness !== "all" ? activeBusiness : undefined, limit: 5000 }));
  }, [dispatch, activeBusiness]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = {};
      if (customerId) params.customerId = customerId;
      if (applied.search.trim()) params.search = applied.search.trim();
      if (applied.startDate) params.startDate = applied.startDate;
      if (applied.endDate) params.endDate = applied.endDate;
      const res = await api.get("/customers/discounts", { params });
      const data = res.data?.data || {};
      // Overall discounts are never part of a memo: always individually editable here
      setRows((data.discounts || []).map((d) => ({ ...d, editable: true, cash: false, transfer: false, code: d.paymentCode })));
      setTotalAmount(data.totalAmount || 0);
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load discounts");
    } finally {
      setLoading(false);
    }
  }, [customerId, applied]);

  useEffect(() => {
    load();
  }, [load]);

  // Keep ?customerId= in the URL so the Customer List link and a refresh show the same list
  const changeCustomer = (id) => {
    setCustomerId(id);
    const next = new URLSearchParams(searchParams);
    if (id) next.set("customerId", id);
    else next.delete("customerId");
    setSearchParams(next, { replace: true });
  };

  const applyFilters = (e) => {
    e?.preventDefault();
    setApplied({ search, startDate, endDate });
  };
  const resetFilters = () => {
    setSearch("");
    setStartDate("");
    setEndDate("");
    setApplied({ search: "", startDate: "", endDate: "" });
    changeCustomer("");
  };

  const customerList = useMemo(() => (Array.isArray(customers) ? customers : []), [customers]);
  const selectedCustomer = useMemo(
    () => customerList.find((c) => String(c._id) === String(customerId)) || null,
    [customerList, customerId]
  );

  const inputClass = "w-full h-9 px-2.5 bg-white border border-[#d2d6de] rounded text-sm focus:border-[#3c8dbc] outline-none";

  return (
    <div className="space-y-4">
      <ERPPageHeader
        title={isBn ? "সার্বিক ছাড়ের তালিকা" : "Overall Discounts"}
        subtitle={isBn ? "প্রতিটি ছাড় আলাদাভাবে এডিট / প্রিন্ট / ডিলিট" : "Edit, print or delete each discount individually"}
        breadcrumbs={[{ label: isBn ? "কাস্টমার" : "Customers", path: "/customers" }, { label: isBn ? "সার্বিক ছাড়" : "Overall Discounts" }]}
      />

      <div className="bg-white rounded-md shadow-xs border border-[#d2d6de] border-t-[3px] border-t-fuchsia-500 overflow-hidden">
        <form onSubmit={applyFilters} className="p-3 sm:p-4 border-b border-[#d2d6de] bg-[#f9fafc]">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 items-end">
            <div className="lg:col-span-3">
              <label className="block text-xs font-semibold text-slate-600 mb-1">{isBn ? "কাস্টমার" : "Customer"}</label>
              <select value={customerId} onChange={(e) => changeCustomer(e.target.value)} className={inputClass}>
                <option value="">{isBn ? "-- সকল কাস্টমার --" : "-- All customers --"}</option>
                {customerList.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name || c.customerName} {c.customerCode ? `(${c.customerCode})` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg:col-span-3">
              <label className="block text-xs font-semibold text-slate-600 mb-1">{isBn ? "খুঁজুন" : "Search"}</label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={isBn ? "কোড, নাম, কারণ..." : "Code, name, reason..."}
                  className={`${inputClass} pl-8`}
                />
              </div>
            </div>
            <div className="lg:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1">{isBn ? "শুরু" : "From"}</label>
              <DateFilterInput value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputClass} />
            </div>
            <div className="lg:col-span-2">
              <label className="block text-xs font-semibold text-slate-600 mb-1">{isBn ? "শেষ" : "To"}</label>
              <DateFilterInput value={endDate} onChange={(e) => setEndDate(e.target.value)} className={inputClass} />
            </div>
            <div className="lg:col-span-2 flex gap-1.5">
              <button type="submit" className="h-9 flex-1 px-3 bg-[#3c8dbc] hover:bg-[#367fa9] text-white rounded inline-flex items-center justify-center" title="Search">
                <Search className="w-4 h-4" />
              </button>
              <button type="button" onClick={resetFilters} className="h-9 flex-1 px-3 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded inline-flex items-center justify-center" title="Reset">
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </form>

        <div className="px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#d2d6de]">
          <span className="text-xs text-slate-600 font-medium">
            {isBn ? "মোট ছাড়" : "Discounts"}: <b className="text-slate-900">{rows.length}</b> · {isBn ? "মোট পরিমাণ" : "Total"}:{" "}
            <b className="text-fuchsia-700">{money(totalAmount)}</b>
          </span>
          {can("customer_money", "discount") && (
            <button
              type="button"
              disabled={!selectedCustomer}
              onClick={() => setIsNewOpen(true)}
              title={selectedCustomer ? "" : isBn ? "আগে একজন কাস্টমার নির্বাচন করুন" : "Select a customer first"}
              className="px-3 py-1.5 text-xs font-bold text-white bg-fuchsia-600 hover:bg-fuchsia-700 rounded inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isBn ? "নতুন সার্বিক ছাড়" : "New Overall Discount"}</span>
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <TableScroll><table className="w-full text-left text-sm border-collapse min-w-[880px]">
            <thead className="bg-[#e8ecf1] text-slate-700 font-semibold border-b border-[#d2d6de] text-xs">
              <tr>
                <th className="px-3 py-2.5 w-12 text-center">#</th>
                <th className="px-3 py-2.5">{isBn ? "তারিখ ও সময়" : "Date / Time"}</th>
                <th className="px-3 py-2.5">{isBn ? "কোড" : "Code"}</th>
                <th className="px-3 py-2.5">{isBn ? "কাস্টমার" : "Customer"}</th>
                <th className="px-3 py-2.5">{isBn ? "কারণ / বিবরণ" : "Reason"}</th>
                <th className="px-3 py-2.5 text-right">{isBn ? "ছাড় (৳)" : "Discount (৳)"}</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Created at</th>
                <th className="px-3 py-2.5 text-center w-40">{isBn ? "প্রিন্ট / এডিট / ডিলিট" : "Print / Edit / Delete"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#d2d6de]">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin inline mr-1" /> Loading...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center font-medium text-slate-400">
                    <BadgePercent className="w-5 h-5 inline mr-1" />
                    {isBn ? "কোনো সার্বিক ছাড় পাওয়া যায়নি" : "No overall discounts found"}
                  </td>
                </tr>
              ) : (
                rows.map((d, idx) => (
                  <tr key={d._id} className="hover:bg-slate-50 transition">
                    <td className="px-3 py-2 text-center text-slate-500">{idx + 1}</td>
                    <td className="px-3 py-2 text-slate-700 whitespace-nowrap text-xs">{formatBDDateTime(d.paymentDate)}</td>
                    <td className="px-3 py-2 font-mono font-semibold text-cyan-800 text-xs">{d.paymentCode || "—"}</td>
                    <td className="px-3 py-2 text-slate-800">
                      <div className="font-medium">{d.partyName || "—"}</div>
                      <div className="text-xs text-slate-500">
                        {d.customerCode}
                        {d.customerMobile ? ` · ${d.customerMobile}` : ""}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-slate-600 text-xs max-w-[280px] whitespace-normal break-words">{d.note || "—"}</td>
                    <td className="px-3 py-2 text-right font-bold text-fuchsia-700 tabular-nums whitespace-nowrap">{money(d.amount)}</td>
                    <td className="px-3 py-2 whitespace-nowrap"><CreatedAtCell value={d.createdAt} /></td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => printDiscount(d)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-cyan-700 bg-white border border-cyan-200 rounded hover:bg-cyan-50"
                          title={isBn ? "প্রিন্ট / PDF" : "Print / PDF"}
                        >
                          <Printer className="w-3 h-3" />
                        </button>
                        <PartyTxnRowActions item={d} partyType="Customer" onChanged={load} isBn={isBn} compact />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table></TableScroll>
        </div>
      </div>

      <CustomerDiscountModal
        customer={selectedCustomer}
        isOpen={isNewOpen}
        onClose={() => setIsNewOpen(false)}
        onSuccess={() => {
          load();
          dispatch(fetchCustomers({ businessType: activeBusiness !== "all" ? activeBusiness : undefined, limit: 5000 }));
        }}
      />
    </div>
  );
}

import React, { useState, useEffect } from "react";
import ScrollTabs from "../../components/common/ScrollTabs.jsx";
import { useDispatch, useSelector } from "react-redux";
import { Link, useSearchParams } from "react-router-dom";
import {
  fetchSuppliers,
  addSupplierBalance,
  withdrawSupplierBalance,
} from "../../store/slices/partySlice.js";
import { fetchAccounts } from "../../store/slices/accountSlice.js";
import toast from "react-hot-toast";
import usePermissions from "../../hooks/usePermissions.js";
import {
  Truck,
  PlusCircle,
  ArrowDownLeft,
  ArrowLeft,
  Calendar,
  Wallet,
  DollarSign,
  AlertCircle,
  CheckCircle,
  Clock,
  ArrowLeftRight,
} from "lucide-react";
import api from "../../services/api.js";
import { todayBD } from "../../utils/bdTime.js";
import { accountsForWarehouse, warehouseIdOf } from "../../utils/warehouseAccounts.js";
import { printA4Memo } from "../../utils/exportUtils.js";

export default function SupplierBalanceWithdrawPage() {
  const dispatch = useDispatch();
  const [searchParams] = useSearchParams();

  const { suppliers, loading: partyLoading } = useSelector((state) => state.party);
  const { accounts } = useSelector((state) => state.account);
  const { activeBusiness } = useSelector((state) => state.business);

  const [activeTab, setActiveTab] = useState("add"); // "add" | "withdraw" | "transfer"
  // Each tab needs its own money permission (supplier_money_add / _withdraw / _transfer)
  const { can } = usePermissions();
  const allowedTabs = ["add", "withdraw", "transfer"].filter((t) => can("supplier_money", t));
  const allowedTabsKey = allowedTabs.join(",");
  useEffect(() => {
    if (allowedTabs.length > 0 && !allowedTabs.includes(activeTab)) setActiveTab(allowedTabs[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, allowedTabsKey]);
  const [toSupplierId, setToSupplierId] = useState(""); // Transfer: receiving supplier

  // Form states
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [note, setNote] = useState("");
  const [transactionDate, setTransactionDate] = useState(
    todayBD()
  );
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    dispatch(fetchSuppliers({ businessType: activeBusiness !== "all" ? activeBusiness : undefined }));
    dispatch(fetchAccounts({ businessType: activeBusiness !== "all" ? activeBusiness : undefined }));
  }, [dispatch, activeBusiness]);

  useEffect(() => {
    const suppId = searchParams.get("supplierId");
    if (suppId) setSelectedSupplierId(suppId);
    const tab = searchParams.get("tab");
    if (tab && ["add", "withdraw", "transfer"].includes(tab)) setActiveTab(tab);
  }, [searchParams]);

  const supplierList = Array.isArray(suppliers) ? suppliers : suppliers?.suppliers || [];
  const accountList = Array.isArray(accounts) ? accounts : accounts?.accounts || [];

  const selectedSupplier = supplierList.find((s) => s._id === selectedSupplierId);

  // D5: the money belongs to the supplier's own warehouse - only that warehouse's cashboxes (or a
  // company-wide one); a transfer only to a supplier of the SAME warehouse
  const supplierWh = warehouseIdOf(selectedSupplier);
  const usableAccounts = accountsForWarehouse(accountList, supplierWh, selectedSupplier?.adminId);
  useEffect(() => {
    if (accountId && usableAccounts.some((a) => a._id === accountId)) return;
    setAccountId(usableAccounts.length === 1 ? usableAccounts[0]._id : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supplierWh, accountList]);
  useEffect(() => {
    if (toSupplierId && supplierList.find((s) => s._id === toSupplierId && warehouseIdOf(s) !== supplierWh)) setToSupplierId("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSupplierId]);
  // Supplier-to-Supplier transfer works between regular suppliers (Big Chick suppliers are separate)
  const regularSuppliers = supplierList.filter((s) => s.supplierType !== "big_chick");
  const toSupplier = supplierList.find((s) => s._id === toSupplierId);

  const resetForm = () => {
    setAmount("");
    setNote("");
  };

  const handleAddBalance = async (e) => {
    e.preventDefault();
    if (!selectedSupplierId) {
      toast.error("অনুগ্রহ করে সাপ্লায়ার নির্বাচন করুন");
      return;
    }
    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      toast.error("সঠিক টাকার পরিমাণ দিন (০ এর বেশি)");
      return;
    }

    setSubmitting(true);
    try {
      const res = await dispatch(
        addSupplierBalance({
          id: selectedSupplierId,
          data: {
            amount: numAmount,
            accountId,
            note: note.trim(),
            paymentDate: transactionDate,
          },
        })
      ).unwrap();

      toast.success("সাপ্লায়ারকে অগ্রিম/ব্যালেন্স সফলভাবে প্রদান করা হয়েছে!");
      printA4Memo({
        type: "supplier_payment",
        code: res?.paymentRecord?.paymentCode,
        date: res?.paymentRecord?.paymentDate,
        amount: numAmount,
        partyName: selectedSupplier?.name || selectedSupplier?.supplierName,
        accountName: res?.paymentRecord?.accountName,
        paymentType: "Advance / Balance Add",
        note: note.trim(),
        balanceAfter: res?.supplier?.advanceBalance ?? null,
      });
      resetForm();
      dispatch(fetchSuppliers({ businessType: activeBusiness !== "all" ? activeBusiness : undefined }));
      dispatch(fetchAccounts({ businessType: activeBusiness !== "all" ? activeBusiness : undefined }));
    } catch (err) {
      toast.error(err || "ব্যালেন্স যোগ করতে সমস্যা হয়েছে");
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async (e) => {
    e.preventDefault();
    if (!selectedSupplierId) {
      toast.error("অনুগ্রহ করে সাপ্লায়ার নির্বাচন করুন");
      return;
    }
    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      toast.error("সঠিক টাকার পরিমাণ দিন (০ এর বেশি)");
      return;
    }
    // Allowed at any balance: the part above our advance with the supplier becomes Supplier Due
    const availableAdv = Number(selectedSupplier?.advanceBalance) || 0;
    if (numAmount > availableAdv) {
      const extra = Math.round((numAmount - availableAdv) * 100) / 100;
      const ok = window.confirm(
        `অগ্রিম ব্যালেন্স ৳${availableAdv}। অতিরিক্ত ৳${extra} সাপ্লায়ারের পাওনায় (Due) যোগ হবে।\n` +
          `Advance with supplier is ৳${availableAdv}; the extra ৳${extra} will be ADDED to the Supplier Due. Continue?`
      );
      if (!ok) return;
    }

    setSubmitting(true);
    try {
      const res = await dispatch(
        withdrawSupplierBalance({
          id: selectedSupplierId,
          data: {
            amount: numAmount,
            accountId,
            note: note.trim(),
            paymentDate: transactionDate,
          },
        })
      ).unwrap();

      toast.success("কোম্পানি থেকে অগ্রিম টাকা সফলভাবে ক্যাশ/ব্যাংকে ফেরত নেওয়া হয়েছে!");
      printA4Memo({
        type: "supplier_receive",
        code: res?.paymentRecord?.paymentCode,
        date: res?.paymentRecord?.paymentDate,
        amount: numAmount,
        partyName: selectedSupplier?.name || selectedSupplier?.supplierName,
        accountName: res?.paymentRecord?.accountName,
        paymentType: "Supplier Refund / Withdraw",
        note: note.trim(),
        balanceAfter: res?.supplier?.advanceBalance ?? null,
      });
      resetForm();
      dispatch(fetchSuppliers({ businessType: activeBusiness !== "all" ? activeBusiness : undefined }));
      dispatch(fetchAccounts({ businessType: activeBusiness !== "all" ? activeBusiness : undefined }));
    } catch (err) {
      toast.error(err || "টাকা ফেরত নিতে সমস্যা হয়েছে");
    } finally {
      setSubmitting(false);
    }
  };

  // Supplier-to-Supplier balance transfer: moves our advance from one supplier to another
  const handleTransfer = async (e) => {
    e.preventDefault();
    if (!selectedSupplierId || !toSupplierId) {
      toast.error("প্রেরক ও প্রাপক দুই সাপ্লায়ারই নির্বাচন করুন (Select both suppliers)");
      return;
    }
    if (selectedSupplierId === toSupplierId) {
      toast.error("একই সাপ্লায়ারে ট্রান্সফার সম্ভব নয় (Choose a different receiver)");
      return;
    }
    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      toast.error("সঠিক টাকার পরিমাণ দিন (০ এর বেশি)");
      return;
    }
    const availableAdv = Number(selectedSupplier?.advanceBalance) || 0;
    if (numAmount > availableAdv) {
      toast.error(`প্রেরকের কাছে অগ্রিম মাত্র ৳${availableAdv} (Sender only holds ৳${availableAdv} advance)`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post("/suppliers/transfer", {
        fromSupplierId: selectedSupplierId,
        toSupplierId,
        amount: numAmount,
        note: note.trim(),
        transferDate: transactionDate,
      });
      const data = res.data?.data || {};
      toast.success("সাপ্লায়ার ব্যালেন্স সফলভাবে ট্রান্সফার হয়েছে! (Balance transferred)");
      printA4Memo({
        type: "supplier_adjustment",
        code: data.outPayment?.paymentCode || "",
        date: data.outPayment?.paymentDate,
        amount: numAmount,
        amountLabel: "ট্রান্সফারের পরিমাণ (Transferred Amount)",
        fromAccountName: `${selectedSupplier?.name || selectedSupplier?.supplierName || "-"} (Sender)`,
        toAccountName: `${toSupplier?.name || toSupplier?.supplierName || "-"} (Receiver)`,
        paymentType: "Internal Transfer",
        referenceNo: data.transferCode || "",
        note: note.trim(),
      });
      resetForm();
      setToSupplierId("");
      dispatch(fetchSuppliers({ businessType: activeBusiness !== "all" ? activeBusiness : undefined }));
    } catch (err) {
      toast.error(err.response?.data?.message || "ট্রান্সফার করা যায়নি (Transfer failed)");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Truck className="w-5 h-5 text-indigo-700" />
            সাপ্লায়ার অগ্রিম ব্যালেন্স ও উইথড্র (Supplier Balance & Withdraw)
          </h1>
          <p className="text-xs text-gray-500">
            ফিড বা মেডিসিন কোম্পানিকে অগ্রিম টাকা পাঠান অথবা কোম্পানির ঘরে জমে থাকা অতিরিক্ত জমা ক্যাশ/ব্যাংকে ফেরত আনুন
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/suppliers/history"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-indigo-800 bg-indigo-50 border border-indigo-200 rounded hover:bg-indigo-100 transition shadow-2xs"
          >
            <Clock className="w-3.5 h-3.5" /> All Supplier History
          </Link>
          <Link
            to="/suppliers"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition shadow-2xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> সাপ্লায়ার তালিকা
          </Link>
        </div>
      </div>

      {/* Tab Controls */}
      <ScrollTabs className="gap-2 border-b border-gray-200 pb-2">
        {allowedTabs.includes("add") && (
        <button
          type="button"
          data-active={activeTab === "add"}
          onClick={() => {
            setActiveTab("add");
            resetForm();
          }}
          className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
            activeTab === "add"
              ? "bg-indigo-600 text-white shadow-sm"
              : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-50"
          }`}
        >
          <PlusCircle className="w-4 h-4" />
          ১. কোম্পানিকে অগ্রিম জমা প্রদান (Add Advance to Supplier)
        </button>
        )}

        {allowedTabs.includes("withdraw") && (
        <button
          type="button"
          data-active={activeTab === "withdraw"}
          onClick={() => {
            setActiveTab("withdraw");
            resetForm();
          }}
          className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
            activeTab === "withdraw"
              ? "bg-rose-600 text-white shadow-sm"
              : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-50"
          }`}
        >
          <ArrowDownLeft className="w-4 h-4" />
          ২. কোম্পানি থেকে টাকা ফেরত আনা (Withdraw / Refund from Supplier)
        </button>
        )}
        {allowedTabs.includes("transfer") && (
        <button
          type="button"
          data-active={activeTab === "transfer"}
          onClick={() => {
            setActiveTab("transfer");
            resetForm();
          }}
          className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer ${
            activeTab === "transfer"
              ? "bg-amber-600 text-white shadow-sm"
              : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-50"
          }`}
        >
          <ArrowLeftRight className="w-4 h-4" />
          ৩. অন্য সাপ্লায়ারে ব্যালেন্স ট্রান্সফার (Transfer to another Supplier)
        </button>
        )}
      </ScrollTabs>

      {/* Main Container */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Form Container (Col Span 2) */}
        <div className="lg:col-span-2 bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
          <div className="p-4 border-b border-gray-100 bg-gray-50/70 flex items-center justify-between">
            <span className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
              {activeTab === "transfer" ? (
                <>
                  <ArrowLeftRight className="w-4 h-4 text-amber-600" />
                  এক সাপ্লায়ারের কাছে থাকা আমাদের অগ্রিম অন্য সাপ্লায়ারে ট্রান্সফার করুন
                </>
              ) : activeTab === "add" ? (
                <>
                  <PlusCircle className="w-4 h-4 text-indigo-600" />
                  কোম্পানিকে মাল কেনার জন্য অগ্রিম ব্যালেন্স প্রদান করুন
                </>
              ) : (
                <>
                  <ArrowDownLeft className="w-4 h-4 text-rose-600" />
                  কোম্পানির কাছে থাকা অতিরিক্ত অগ্রিম টাকা ক্যাশ/ব্যাংকে ফেরত নিন
                </>
              )}
            </span>
            <span className="text-[11px] text-gray-400 font-mono">Real-time Auto Ledger</span>
          </div>

          <form onSubmit={activeTab === "transfer" ? handleTransfer : activeTab === "add" ? handleAddBalance : handleWithdraw} className="p-5 space-y-4">
            {/* Supplier Select */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                সাপ্লায়ার / কোম্পানি নির্বাচন করুন <span className="text-red-500">*</span>
              </label>
              <select
                value={selectedSupplierId}
                onChange={(e) => setSelectedSupplierId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-indigo-600 focus:border-indigo-600 bg-white"
                required
              >
                <option value="">-- সাপ্লায়ার নির্বাচন করুন --</option>
                {(activeTab === "transfer" ? regularSuppliers : supplierList).map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name || s.supplierName} ({s.supplierCode || "No Code"}) — অগ্রিম: ৳
                    {s.advanceBalance || 0} | দেনা: ৳{s.totalDue || 0}
                  </option>
                ))}
              </select>
            </div>

            {/* Amount and Account */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  টাকার পরিমাণ (৳) <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-xs text-gray-400 font-bold">৳</span>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full pl-7 pr-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-indigo-600 focus:border-indigo-600"
                    required
                  />
                </div>
                {(activeTab === "withdraw" || activeTab === "transfer") && selectedSupplier && (
                  <button
                    type="button"
                    onClick={() => setAmount(selectedSupplier.advanceBalance || 0)}
                    className="text-[11px] text-rose-600 font-semibold hover:underline mt-1 cursor-pointer"
                  >
                    সর্বোচ্চ ফেরতযোগ্য জমা (৳{selectedSupplier.advanceBalance || 0}) সেট করুন
                  </button>
                )}
              </div>

              {activeTab === "transfer" ? (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    প্রাপক সাপ্লায়ার (Receiving Supplier) <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={toSupplierId}
                    onChange={(e) => setToSupplierId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-amber-600 focus:border-amber-600 bg-white"
                    required
                  >
                    <option value="">-- প্রাপক নির্বাচন করুন --</option>
                    {regularSuppliers
                      .filter((s) => s._id !== selectedSupplierId && supplierWh && warehouseIdOf(s) === supplierWh)
                      .map((s) => (
                        <option key={s._id} value={s._id}>
                          {s.name || s.supplierName} ({s.supplierCode || "No Code"}) — অগ্রিম: ৳{s.advanceBalance || 0} | দেনা: ৳{s.totalDue || 0}
                        </option>
                      ))}
                  </select>
                </div>
              ) : (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  {activeTab === "add" ? "যে অ্যাকাউন্ট থেকে টাকা প্রদান করবেন" : "যে অ্যাকাউন্টে টাকা জমা নিবেন"}{" "}
                  <span className="text-red-500">*</span>
                </label>
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-indigo-600 focus:border-indigo-600 bg-white"
                  required
                >
                  <option value="">{selectedSupplier ? "-- ক্যাশবক্স নির্বাচন করুন --" : "-- আগে সাপ্লায়ার নির্বাচন করুন --"}</option>
                  {usableAccounts.map((a) => (
                    <option key={a._id} value={a._id}>
                      {a.accountName} ({a.accountType}) — ব্যালেন্স: ৳{(a.currentBalance || 0).toLocaleString()}
                    </option>
                  ))}
                </select>
              </div>
              )}
            </div>

            {/* Date and Note */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  লেনদেনের তারিখ
                </label>
                <input
                  type="date"
                  value={transactionDate}
                  onChange={(e) => setTransactionDate(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-indigo-600 focus:border-indigo-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  মন্তব্য / রেফারেন্স নোট
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="যেমন: বাচ্চা বুকিং অগ্রিম, রিফান্ড ফেরত ইত্যাদি"
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-indigo-600 focus:border-indigo-600"
                />
              </div>
            </div>

            {/* Transfer explanation */}
            {activeTab === "transfer" && (
              <div className="p-3 rounded-lg text-xs flex items-start gap-2 bg-amber-50 text-amber-900 border border-amber-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <p>
                  <strong>অ্যাকাউন্টিং প্রভাব:</strong> কোনো ক্যাশ/ব্যাংক লেনদেন হবে না। প্রেরক সাপ্লায়ারের কাছে থাকা আমাদের অগ্রিম কমবে এবং
                  প্রাপক সাপ্লায়ারের হিসাবে জমা হবে — প্রাপকের কাছে বকেয়া থাকলে আগে তা পরিশোধ হবে। (No cash moves: the sender's advance goes
                  down and the receiver is credited, settling their due first.)
                </p>
              </div>
            )}

            {/* Explanatory Alert */}
            {activeTab !== "transfer" && (
            <div
              className={`p-3 rounded-lg text-xs flex items-start gap-2 ${
                activeTab === "add"
                  ? "bg-indigo-50 text-indigo-800 border border-indigo-200"
                  : "bg-rose-50 text-rose-800 border border-rose-200"
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                {activeTab === "add" ? (
                  <p>
                    <strong>অ্যাকাউন্টিং প্রভাব:</strong> দোকানের ক্যাশ/ব্যাংক অ্যাকাউন্ট থেকে টাকা প্রদান করা হবে। যদি পূর্বে কোম্পানির কোনো পারচেজ বিল বাকি থাকে, তবে স্বয়ংক্রিয়ভাবে বিল পরিশোধ হবে এবং অতিরিক্ত টাকা কোম্পানির ঘরে আমাদের অগ্রিম জমা হিসেবে থাকবে।
                  </p>
                ) : (
                  <p>
                    <strong>অ্যাকাউন্টিং প্রভাব:</strong> কোম্পানি থেকে অতিরিক্ত অগ্রিম টাকা দোকানে ফেরত আসবে (ক্যাশ/ব্যাংকে টাকা ঢুকবে) এবং কোম্পানির ঘরে আমাদের অগ্রিম ব্যালেন্স কমে যাবে।
                  </p>
                )}
              </div>
            </div>
            )}

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting}
                className={`w-full sm:w-auto px-6 py-2.5 text-xs font-bold text-white rounded-lg transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer ${
                  activeTab === "transfer"
                    ? "bg-amber-600 hover:bg-amber-700"
                    : activeTab === "add"
                    ? "bg-indigo-600 hover:bg-indigo-700"
                    : "bg-rose-600 hover:bg-rose-700"
                } ${submitting ? "opacity-60 cursor-not-allowed" : ""}`}
              >
                {submitting ? (
                  "প্রসেসিং হচ্ছে..."
                ) : activeTab === "transfer" ? (
                  <>
                    <ArrowLeftRight className="w-4 h-4" /> ব্যালেন্স ট্রান্সফার নিশ্চিত করুন (Confirm Transfer)
                  </>
                ) : activeTab === "add" ? (
                  <>
                    <PlusCircle className="w-4 h-4" /> অগ্রিম ব্যালেন্স প্রদান নিশ্চিত করুন
                  </>
                ) : (
                  <>
                    <ArrowDownLeft className="w-4 h-4" /> টাকা ফেরত গ্রহণ নিশ্চিত করুন
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Supplier Live Card (Col Span 1) */}
        <div className="space-y-4">
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
            <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-indigo-700" />
              সাপ্লায়ার ব্যালেন্স প্রিভিউ
            </h3>

            {selectedSupplier ? (
              <div className="space-y-3 text-xs">
                <div className="p-2.5 bg-gray-50 rounded border border-gray-100">
                  <span className="text-[11px] text-gray-400 block font-mono">
                    Code: {selectedSupplier.supplierCode || "—"}
                  </span>
                  <span className="text-sm font-bold text-gray-800 block">
                    {selectedSupplier.name || selectedSupplier.supplierName}
                  </span>
                  <span className="text-gray-500 block">{selectedSupplier.mobile || "মোবাইল নম্বর নেই"}</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2 bg-emerald-50 border border-emerald-200 rounded">
                    <span className="text-[10px] text-emerald-700 font-semibold block">আমাদের অগ্রিম জমা (Advance)</span>
                    <span className="text-sm font-bold text-emerald-800 font-mono">
                      ৳{(selectedSupplier.advanceBalance || 0).toLocaleString()}
                    </span>
                  </div>

                  <div className="p-2 bg-rose-50 border border-rose-200 rounded">
                    <span className="text-[10px] text-rose-700 font-semibold block">কোম্পানির পাওনা (Due)</span>
                    <span className="text-sm font-bold text-rose-800 font-mono">
                      ৳{(selectedSupplier.totalDue || 0).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-8 text-center text-gray-400 text-xs">
                উপরে সাপ্লায়ার সিলেক্ট করলে তার লাইভ দেনা ও অগ্রিম তথ্য এখানে প্রদর্শিত হবে।
              </div>
            )}
          </div>

          <div className="bg-gradient-to-br from-indigo-950 to-slate-900 text-white rounded-xl p-4 shadow-sm text-xs space-y-2">
            <h4 className="font-bold flex items-center gap-1.5 text-indigo-200">
              <CheckCircle className="w-3.5 h-3.5 text-indigo-400" /> টিপস
            </h4>
            <p className="text-[11px] text-gray-300 leading-relaxed">
              * কোম্পানিকে অগ্রিম টাকা দিলে পরবর্তীতে যখন মাল দোকানের গোডাউনে রিসিভ হবে, পারচেজ চালানের মোট বিল থেকে স্বয়ংক্রিয়ভাবে এই অগ্রিম টাকা বিয়োগ হয়ে যাবে।
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

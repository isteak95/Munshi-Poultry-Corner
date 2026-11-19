import React, { useState, useEffect } from "react";
import ScrollTabs from "../../components/common/ScrollTabs.jsx";
import { useDispatch, useSelector } from "react-redux";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  fetchCustomers,
  addCustomerBalance,
  withdrawCustomerBalance,
  transferCustomerBalance,
} from "../../store/slices/partySlice.js";
import { fetchAccounts } from "../../store/slices/accountSlice.js";
import toast from "react-hot-toast";
import usePermissions from "../../hooks/usePermissions.js";
import {
  Users,
  PlusCircle,
  ArrowDownLeft,
  ArrowRightLeft,
  ArrowLeft,
  Calendar,
  Wallet,
  DollarSign,
  AlertCircle,
  CheckCircle,
  FileText,
  Clock,
  Send,
} from "lucide-react";
import { todayBD } from "../../utils/bdTime.js";
import { printA4Memo } from "../../utils/exportUtils.js";
import { accountsForWarehouse, warehouseIdOf } from "../../utils/warehouseAccounts.js";

export default function CustomerBalanceTransferPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const { customers, loading: partyLoading } = useSelector((state) => state.party);
  const { accounts } = useSelector((state) => state.account);
  const { activeBusiness } = useSelector((state) => state.business);

  const [activeTab, setActiveTab] = useState("add"); // "add" | "withdraw" | "transfer"
  // Each tab needs its own money permission (customer_money_add / _withdraw / _transfer)
  const { can } = usePermissions();
  const allowedTabs = ["add", "withdraw", "transfer"].filter((t) => can("customer_money", t));
  const allowedTabsKey = allowedTabs.join(",");
  useEffect(() => {
    if (allowedTabs.length > 0 && !allowedTabs.includes(activeTab)) setActiveTab(allowedTabs[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, allowedTabsKey]);

  // Form states
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [toCustomerId, setToCustomerId] = useState("");
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [note, setNote] = useState("");
  const [transactionDate, setTransactionDate] = useState(
    todayBD()
  );
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    dispatch(fetchCustomers({ businessType: activeBusiness !== "all" ? activeBusiness : undefined }));
    dispatch(fetchAccounts({ businessType: activeBusiness !== "all" ? activeBusiness : undefined }));
  }, [dispatch, activeBusiness]);

  useEffect(() => {
    const custId = searchParams.get("customerId");
    if (custId) setSelectedCustomerId(custId);
    const tab = searchParams.get("tab");
    if (tab && ["add", "withdraw", "transfer"].includes(tab)) setActiveTab(tab);
  }, [searchParams]);

  const customerList = Array.isArray(customers) ? customers : customers?.customers || [];
  const accountList = Array.isArray(accounts) ? accounts : accounts?.accounts || [];

  const selectedCustomer = customerList.find((c) => c._id === selectedCustomerId);
  const selectedToCustomer = customerList.find((c) => c._id === toCustomerId);

  // D5: the money belongs to the customer's own warehouse - only that warehouse's cashboxes (or a
  // company-wide one) are offered; a transfer only to a customer of the SAME warehouse
  const customerWh = warehouseIdOf(selectedCustomer);
  const usableAccounts = accountsForWarehouse(accountList, customerWh, selectedCustomer?.adminId);
  const transferTargets = customerList.filter(
    (c) => c._id !== selectedCustomerId && customerWh && warehouseIdOf(c) === customerWh
  );
  const whLabel = (c) => (c?.warehouseName ? ` — ${c.warehouseName}` : "");

  // Cashbox: kept while still valid for the customer's warehouse; ONE choice is pre-selected
  useEffect(() => {
    if (accountId && usableAccounts.some((a) => a._id === accountId)) return;
    setAccountId(usableAccounts.length === 1 ? usableAccounts[0]._id : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerWh, accountList]);

  // Another sender = another warehouse possibly: the receiver must be chosen again
  useEffect(() => {
    if (toCustomerId && !transferTargets.some((c) => c._id === toCustomerId)) setToCustomerId("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCustomerId]);

  const resetForm = () => {
    setAmount("");
    setNote("");
  };

  // Handlers
  const handleAddBalance = async (e) => {
    e.preventDefault();
    if (!selectedCustomerId) {
      toast.error("অনুগ্রহ করে কাস্টমার নির্বাচন করুন");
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
        addCustomerBalance({
          id: selectedCustomerId,
          data: {
            amount: numAmount,
            accountId,
            note: note.trim(),
            paymentDate: transactionDate,
          },
        })
      ).unwrap();

      toast.success("কাস্টমার ব্যালেন্স সফলভাবে যোগ করা হয়েছে!");
      printA4Memo({
        type: "customer_payment",
        code: res?.paymentRecord?.paymentCode,
        date: res?.paymentRecord?.paymentDate,
        amount: numAmount,
        accountName: res?.paymentRecord?.accountName,
        partyName: res?.customer?.name || selectedCustomer?.name,
        paymentType: "Deposit / Add Balance",
        note: note.trim(),
        balanceAfter: res?.customer?.advanceBalance ?? null,
      });
      resetForm();
      dispatch(fetchCustomers({ businessType: activeBusiness !== "all" ? activeBusiness : undefined }));
      dispatch(fetchAccounts({ businessType: activeBusiness !== "all" ? activeBusiness : undefined }));
    } catch (err) {
      toast.error(err || "ব্যালেন্স যোগ করতে সমস্যা হয়েছে");
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async (e) => {
    e.preventDefault();
    if (!selectedCustomerId) {
      toast.error("অনুগ্রহ করে কাস্টমার নির্বাচন করুন");
      return;
    }
    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      toast.error("সঠিক টাকার পরিমাণ দিন (০ এর বেশি)");
      return;
    }
    // Withdrawal is allowed even at 0 / Due balance: the part above the customer's advance is added
    // to the customer's Due (confirmed first so it is never a surprise).
    const availableAdv = Number(selectedCustomer?.advanceBalance) || 0;
    if (numAmount > availableAdv) {
      const extra = Math.round((numAmount - availableAdv) * 100) / 100;
      const ok = window.confirm(
        `কাস্টমারের জমা ব্যালেন্স ৳${availableAdv}। অতিরিক্ত ৳${extra} কাস্টমারের বাকিতে (Due) যোগ হবে।\n` +
          `Customer balance is ৳${availableAdv}; the extra ৳${extra} will be ADDED to the customer's Due. Continue?`
      );
      if (!ok) return;
    }

    setSubmitting(true);
    try {
      const res = await dispatch(
        withdrawCustomerBalance({
          id: selectedCustomerId,
          data: {
            amount: numAmount,
            accountId,
            note: note.trim(),
            paymentDate: transactionDate,
          },
        })
      ).unwrap();

      toast.success("কাস্টমার ব্যালেন্স সফলভাবে উত্তোলন/ফেরত দেওয়া হয়েছে!");
      printA4Memo({
        type: "customer_refund",
        code: res?.paymentRecord?.paymentCode,
        date: res?.paymentRecord?.paymentDate,
        amount: numAmount,
        accountName: res?.paymentRecord?.accountName,
        partyName: res?.customer?.name || selectedCustomer?.name,
        paymentType: "Cash Refund / Withdraw",
        note: [note.trim(), Number(res?.addedToDue) > 0 ? `৳${res.addedToDue} বাকিতে যোগ (added to Due)` : ""].filter(Boolean).join(" — "),
        balanceAfter: res?.customer?.advanceBalance ?? null,
      });
      resetForm();
      dispatch(fetchCustomers({ businessType: activeBusiness !== "all" ? activeBusiness : undefined }));
      dispatch(fetchAccounts({ businessType: activeBusiness !== "all" ? activeBusiness : undefined }));
    } catch (err) {
      toast.error(err || "ব্যালেন্স উত্তোলন করতে সমস্যা হয়েছে");
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransfer = async (e) => {
    e.preventDefault();
    if (!selectedCustomerId) {
      toast.error("প্রেরক কাস্টমার নির্বাচন করুন");
      return;
    }
    if (!toCustomerId) {
      toast.error("প্রাপক কাস্টমার নির্বাচন করুন");
      return;
    }
    if (selectedCustomerId === toCustomerId) {
      toast.error("একই কাস্টমারের মধ্যে ট্রান্সফার করা যাবে না");
      return;
    }
    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      toast.error("সঠিক ট্রান্সফার পরিমাণ দিন (০ এর বেশি)");
      return;
    }
    const senderAdv = Number(selectedCustomer?.advanceBalance) || 0;
    if (numAmount > senderAdv) {
      toast.error(`প্রেরক কাস্টমারের জমার ব্যালেন্স কম রয়েছে (সর্বোচ্চ ৳${senderAdv})`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await dispatch(
        transferCustomerBalance({
          fromCustomerId: selectedCustomerId,
          toCustomerId,
          amount: numAmount,
          note: note.trim(),
          transferDate: transactionDate,
        })
      ).unwrap();

      toast.success("কাস্টমার টু কাস্টমার ব্যালেন্স ট্রান্সফার সফল হয়েছে!");
      printA4Memo({
        type: "customer_adjustment",
        code: res?.transferCode,
        date: res?.outPayment?.paymentDate,
        amount: numAmount,
        fromAccountName: `${res?.fromCustomer?.name || selectedCustomer?.name} (Sender)`,
        toAccountName: `${res?.toCustomer?.name || selectedToCustomer?.name} (Receiver)`,
        note: note.trim(),
        referenceNo: res?.transferCode,
      });
      resetForm();
      dispatch(fetchCustomers({ businessType: activeBusiness !== "all" ? activeBusiness : undefined }));
    } catch (err) {
      toast.error(err || "ট্রান্সফার সম্পন্ন করতে সমস্যা হয়েছে");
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
            <Users className="w-5 h-5 text-cyan-700" />
            কাস্টমার ব্যালেন্স সমন্বয় ও ট্রান্সফার (Customer Balance & Transfer)
          </h1>
          <p className="text-xs text-gray-500">
            কাস্টমারের অ্যাকাউন্টে ব্যালেন্স যোগ করুন, অতিরিক্ত জমা টাকা ফেরত দিন অথবা এক কাস্টমার থেকে অন্য কাস্টমারে ব্যালেন্স স্থানান্তর করুন
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/customers/history"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-cyan-800 bg-cyan-50 border border-cyan-200 rounded hover:bg-cyan-100 transition shadow-2xs"
          >
            <Clock className="w-3.5 h-3.5" /> All Customer History
          </Link>
          <Link
            to="/customers"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition shadow-2xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> কাস্টমার তালিকা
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
              ? "bg-emerald-600 text-white shadow-sm"
              : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-50"
          }`}
        >
          <PlusCircle className="w-4 h-4" />
          ১. ব্যালেন্স যোগ (Add Balance)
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
          ২. ব্যালেন্স উত্তোলন / ফেরত (Withdraw Money)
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
              ? "bg-cyan-700 text-white shadow-sm"
              : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-50"
          }`}
        >
          <ArrowRightLeft className="w-4 h-4" />
          ৩. কাস্টমার টু কাস্টমার ট্রান্সফার (Customer Transfer)
        </button>
        )}
      </ScrollTabs>

      {/* Main Form Box */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Form Container (Col Span 2) */}
        <div className="lg:col-span-2 bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
          <div className="p-4 border-b border-gray-100 bg-gray-50/70 flex items-center justify-between">
            <span className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
              {activeTab === "add" && (
                <>
                  <PlusCircle className="w-4 h-4 text-emerald-600" />
                  কাস্টমার অ্যাকাউন্টে টাকা জমা / ব্যালেন্স যোগ করুন
                </>
              )}
              {activeTab === "withdraw" && (
                <>
                  <ArrowDownLeft className="w-4 h-4 text-rose-600" />
                  কাস্টমারের জমা ব্যালেন্স থেকে টাকা ফেরত / উত্তোলন করুন
                </>
              )}
              {activeTab === "transfer" && (
                <>
                  <Send className="w-4 h-4 text-cyan-700" />
                  এক কাস্টমারের জমা ব্যালেন্স অন্য কাস্টমারে স্থানান্তর করুন
                </>
              )}
            </span>
            <span className="text-[11px] text-gray-400 font-mono">Real-time Auto Ledger</span>
          </div>

          <form
            onSubmit={
              activeTab === "add"
                ? handleAddBalance
                : activeTab === "withdraw"
                ? handleWithdraw
                : handleTransfer
            }
            className="p-5 space-y-4"
          >
            {/* Customer Select Fields */}
            {activeTab !== "transfer" ? (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  কাস্টমার নির্বাচন করুন <span className="text-red-500">*</span>
                </label>
                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-cyan-600 focus:border-cyan-600 bg-white"
                  required
                >
                  <option value="">-- কাস্টমার নির্বাচন করুন --</option>
                  {customerList.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name || c.customerName} ({c.customerCode || "No Code"}) — জমা: ৳
                      {c.advanceBalance || 0} | বাকি: ৳{c.totalDue || 0}
                      {whLabel(c)}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* From Customer */}
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    ১. প্রেরক কাস্টমার (From Customer) <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-cyan-600 focus:border-cyan-600 bg-white"
                    required
                  >
                    <option value="">-- প্রেরক কাস্টমার নির্বাচন --</option>
                    {customerList.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name || c.customerName} (জমা: ৳{c.advanceBalance || 0}){whLabel(c)}
                      </option>
                    ))}
                  </select>
                  {selectedCustomer && (
                    <p className="text-[11px] text-emerald-700 mt-1 font-semibold">
                      ট্রান্সফারযোগ্য জমা ব্যালেন্স: ৳{(selectedCustomer.advanceBalance || 0).toLocaleString()}
                    </p>
                  )}
                </div>

                {/* To Customer */}
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    ২. প্রাপক কাস্টমার (To Customer) <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={toCustomerId}
                    onChange={(e) => setToCustomerId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-cyan-600 focus:border-cyan-600 bg-white"
                    required
                  >
                    <option value="">-- প্রাপক কাস্টমার নির্বাচন --</option>
                    {transferTargets.map((c) => (
                        <option key={c._id} value={c._id}>
                          {c.name || c.customerName} (বর্তমান বাকি: ৳{c.totalDue || 0})
                        </option>
                    ))}
                  </select>
                  {selectedToCustomer && (
                    <p className="text-[11px] text-blue-700 mt-1 font-semibold">
                      বর্তমান মোট বাকি: ৳{(selectedToCustomer.totalDue || 0).toLocaleString()} | জমা: ৳
                      {(selectedToCustomer.advanceBalance || 0).toLocaleString()}
                    </p>
                  )}
                </div>
              </div>
            )}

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
                    className="w-full pl-7 pr-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-cyan-600 focus:border-cyan-600"
                    required
                  />
                </div>
                {activeTab === "withdraw" && selectedCustomer && (
                  <button
                    type="button"
                    onClick={() => setAmount(selectedCustomer.advanceBalance || 0)}
                    className="text-[11px] text-rose-600 font-semibold hover:underline mt-1 cursor-pointer"
                  >
                    সর্বোচ্চ জমা (৳{selectedCustomer.advanceBalance || 0}) সেট করুন
                  </button>
                )}
                {activeTab === "transfer" && selectedCustomer && (
                  <button
                    type="button"
                    onClick={() => setAmount(selectedCustomer.advanceBalance || 0)}
                    className="text-[11px] text-cyan-700 font-semibold hover:underline mt-1 cursor-pointer"
                  >
                    সর্বোচ্চ জমা (৳{selectedCustomer.advanceBalance || 0}) সেট করুন
                  </button>
                )}
              </div>

              {/* Account Dropdown (Not needed for internal transfer) */}
              {activeTab !== "transfer" ? (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    ক্যাশ / ব্যাংক অ্যাকাউন্ট <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-cyan-600 focus:border-cyan-600 bg-white"
                    required
                  >
                    <option value="">{selectedCustomer ? "-- ক্যাশবক্স নির্বাচন করুন --" : "-- আগে কাস্টমার নির্বাচন করুন --"}</option>
                    {usableAccounts.map((a) => (
                      <option key={a._id} value={a._id}>
                        {a.accountName} ({a.accountType}) — ব্যালেন্স: ৳{(a.currentBalance || 0).toLocaleString()}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    লেনদেনের তারিখ
                  </label>
                  <input
                    type="date"
                    value={transactionDate}
                    onChange={(e) => setTransactionDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-cyan-600 focus:border-cyan-600"
                  />
                </div>
              )}
            </div>

            {/* Date (for add/withdraw) */}
            {activeTab !== "transfer" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    লেনদেনের তারিখ
                  </label>
                  <input
                    type="date"
                    value={transactionDate}
                    onChange={(e) => setTransactionDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-cyan-600 focus:border-cyan-600"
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
                    placeholder="যেমন: আগাম বুকিং, অতিরিক্ত ক্যাশ ফেরত ইত্যাদি"
                    className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-cyan-600 focus:border-cyan-600"
                  />
                </div>
              </div>
            )}

            {activeTab === "transfer" && (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  ট্রান্সফার নোট / কারণ
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="যেমন: খামারি ভাইদের মধ্যে ব্যালেন্স সমন্বয়"
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-cyan-600 focus:border-cyan-600"
                />
              </div>
            )}

            {/* Explanatory Alert */}
            <div
              className={`p-3 rounded-lg text-xs flex items-start gap-2 ${
                activeTab === "add"
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : activeTab === "withdraw"
                  ? "bg-rose-50 text-rose-800 border border-rose-200"
                  : "bg-cyan-50 text-cyan-800 border border-cyan-200"
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                {activeTab === "add" && (
                  <p>
                    <strong>অ্যাকাউন্টিং প্রভাব:</strong> দোকানের ক্যাশ/ব্যাংক অ্যাকাউন্টে টাকা জমা হবে। কাস্টমারের যদি পূর্বে কোনো চালান বাকি থাকে, তবে স্বয়ংক্রিয়ভাবে প্রথমে বাকি পরিশোধ হবে এবং অতিরিক্ত টাকা কাস্টমারের জমার ব্যালেন্সে যুক্ত হবে।
                  </p>
                )}
                {activeTab === "withdraw" && (
                  <p>
                    <strong>অ্যাকাউন্টিং প্রভাব:</strong> দোকানের ক্যাশ/ব্যাংক অ্যাকাউন্ট থেকে টাকা কমে কাস্টমারকে দেওয়া হবে এবং প্রথমে কাস্টমারের জমার ব্যালেন্স থেকে কর্তন হবে। জমা ব্যালেন্স ০ বা বাকি (Due) থাকলেও উত্তোলন করা যাবে — অতিরিক্ত টাকা কাস্টমারের বাকিতে যোগ হবে (the excess is added to the customer’s Due).
                  </p>
                )}
                {activeTab === "transfer" && (
                  <p>
                    <strong>অ্যাকাউন্টিং প্রভাব:</strong> দোকানে কোনো নগদ টাকার লেনদেন হবে না। প্রেরক কাস্টমারের জমার টাকা থেকে কেটে প্রাপক কাস্টমারের বাকির সাথে সমন্বয় হবে অথবা তার অ্যাকাউন্টে জমা হিসেবে থাকবে।
                  </p>
                )}
              </div>
            </div>

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting}
                className={`w-full sm:w-auto px-6 py-2.5 text-xs font-bold text-white rounded-lg transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer ${
                  activeTab === "add"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : activeTab === "withdraw"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-cyan-700 hover:bg-cyan-800"
                } ${submitting ? "opacity-60 cursor-not-allowed" : ""}`}
              >
                {submitting ? (
                  "প্রসেসিং হচ্ছে..."
                ) : activeTab === "add" ? (
                  <>
                    <PlusCircle className="w-4 h-4" /> ব্যালেন্স যোগ নিশ্চিত করুন
                  </>
                ) : activeTab === "withdraw" ? (
                  <>
                    <ArrowDownLeft className="w-4 h-4" /> টাকা ফেরত প্রদান নিশ্চিত করুন
                  </>
                ) : (
                  <>
                    <Send className="w-4 h-4" /> ব্যালেন্স ট্রান্সফার সম্পন্ন করুন
                  </>
                )}
              </button>
            </div>
          </form>
        </div>

        {/* Customer Live Card (Col Span 1) */}
        <div className="space-y-4">
          <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
            <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <Wallet className="w-4 h-4 text-cyan-700" />
              কাস্টমার তথ্য ও ব্যালেন্স প্রিভিউ
            </h3>

            {selectedCustomer ? (
              <div className="space-y-3 text-xs">
                <div className="p-2.5 bg-gray-50 rounded border border-gray-100">
                  <span className="text-[11px] text-gray-400 block font-mono">
                    ID: {selectedCustomer.customerCode || "—"}
                  </span>
                  <span className="text-sm font-bold text-gray-800 block">
                    {selectedCustomer.name || selectedCustomer.customerName}
                  </span>
                  <span className="text-gray-500 block">{selectedCustomer.mobile || "মোবাইল নম্বর নেই"}</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="p-2 bg-emerald-50 border border-emerald-200 rounded">
                    <span className="text-[10px] text-emerald-700 font-semibold block">জমার ব্যালেন্স (Advance)</span>
                    <span className="text-sm font-bold text-emerald-800 font-mono">
                      ৳{(selectedCustomer.advanceBalance || 0).toLocaleString()}
                    </span>
                  </div>

                  <div className="p-2 bg-rose-50 border border-rose-200 rounded">
                    <span className="text-[10px] text-rose-700 font-semibold block">মোট বকেয়া (Due)</span>
                    <span className="text-sm font-bold text-rose-800 font-mono">
                      ৳{(selectedCustomer.totalDue || 0).toLocaleString()}
                    </span>
                  </div>
                </div>

                {activeTab === "transfer" && selectedToCustomer && (
                  <div className="mt-3 pt-3 border-t border-gray-200">
                    <span className="text-[10px] text-gray-500 font-bold uppercase block mb-1">
                      প্রাপক কাস্টমার প্রিভিউ
                    </span>
                    <div className="p-2 bg-blue-50 border border-blue-200 rounded">
                      <span className="font-bold text-blue-900 block">{selectedToCustomer.name}</span>
                      <span className="text-[11px] text-blue-700 block">
                        বর্তমান বাকি: ৳{(selectedToCustomer.totalDue || 0).toLocaleString()}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-8 text-center text-gray-400 text-xs">
                উপরে কাস্টমার সিলেক্ট করলে তার লাইভ ব্যালেন্স ও তথ্য এখানে প্রদর্শিত হবে।
              </div>
            )}
          </div>

          {/* Quick Help Card */}
          <div className="bg-gradient-to-br from-cyan-900 to-slate-900 text-white rounded-xl p-4 shadow-sm text-xs space-y-2">
            <h4 className="font-bold flex items-center gap-1.5 text-cyan-200">
              <CheckCircle className="w-3.5 h-3.5 text-cyan-400" /> টিপস ও অ্যাকাউন্টিং নিয়ম
            </h4>
            <p className="text-[11px] text-gray-300 leading-relaxed">
              * কাস্টমারের অ্যাকাউন্টে ব্যালেন্স থাকলে ভবিষ্যতে যেকোনো বিক্রয় মেমো কাটার সময় এই টাকা থেকে বিল স্বয়ংক্রিয়ভাবে সমন্বয় করা যাবে।
            </p>
            <p className="text-[11px] text-gray-300 leading-relaxed">
              * সমস্ত লেনদেনের হিস্টোরি ও রসিদ দেখতে পাশের <strong>All Customer History</strong> বাটনে ক্লিক করুন।
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

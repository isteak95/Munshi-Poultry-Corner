import React, { useState, useEffect, useRef } from "react";
import { useNavigate, useParams, Link, useSearchParams } from "react-router-dom";
import api from "../../services/api.js";
import toast from "react-hot-toast";
import useBusinessScope from "../../hooks/useBusinessScope.js";
import {
  Save,
  X,
  Plus,
  Calendar,
  User,
  DollarSign,
  CreditCard,
  Landmark,
  FileText,
  ChevronRight,
  Home,
  AlertCircle,
} from "lucide-react";
import QuickCustomerModal from "../sales/QuickCustomerModal.jsx";
import { todayBD, bdDate } from "../../utils/bdTime.js";
import { accountsForWarehouse, warehouseIdOf } from "../../utils/warehouseAccounts.js";

export default function AdvanceForm() {
  // Single-business users may only save their own business (backend refuses others)
  const bizScope = useBusinessScope();
  const navigate = useNavigate();
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const queryCustomerId = searchParams.get("customerId");
  const isEdit = Boolean(id);

  const [customers, setCustomers] = useState([]);
  const [paymentTypes, setPaymentTypes] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isQuickCustomerOpen, setIsQuickCustomerOpen] = useState(false);

  const [formData, setFormData] = useState({
    advanceDate: todayBD(),
    customerId: "",
    customerName: "",
    amount: "",
    paymentTypeId: "",
    paymentTypeName: "Cash",
    accountId: "",
    accountName: "",
    note: "",
    businessType: bizScope.clamp("both"),
  });

  // Fetch reference data: Customers, Payment Types, Accounts
  useEffect(() => {
    let isMounted = true;
    const fetchData = async () => {
      try {
        const [custRes, ptRes, accRes] = await Promise.all([
          api.get("/customers").catch((err) => {
            console.error("Customers fetch error:", err);
            return { data: { data: [] } };
          }),
          api.get("/payment-types").catch((err) => {
            console.error("Payment types fetch error:", err);
            return { data: { data: [] } };
          }),
          api.get("/accounts").catch((err) => {
            console.error("Accounts fetch error:", err);
            return { data: { data: [] } };
          }),
        ]);

        if (!isMounted) return;

        // Safely extract customer list
        const rawCust = custRes?.data?.data;
        const custList = Array.isArray(rawCust)
          ? rawCust
          : Array.isArray(rawCust?.customers)
          ? rawCust.customers
          : [];

        // Safely extract payment type list
        const rawPt = ptRes?.data?.data;
        const ptList = Array.isArray(rawPt)
          ? rawPt
          : Array.isArray(rawPt?.paymentTypes)
          ? rawPt.paymentTypes
          : [];

        // Safely extract account list
        const rawAcc = accRes?.data?.data;
        const accList = Array.isArray(rawAcc)
          ? rawAcc
          : Array.isArray(rawAcc?.accounts)
          ? rawAcc.accounts
          : [];

        setCustomers(custList);
        setPaymentTypes(ptList);
        setAccounts(accList);

        // Pre-select defaults if not in edit mode
        if (!isEdit) {
          if (custList.length > 0) {
            const targetCust = queryCustomerId
              ? custList.find((c) => String(c._id) === String(queryCustomerId))
              : null;
            const defaultCust = targetCust || null; // a customer must be chosen (no "first one" default)

            if (defaultCust) {
              const usable = accountsForWarehouse(accList, warehouseIdOf(defaultCust), defaultCust.adminId);
              setFormData((prev) => ({
                ...prev,
                customerId: defaultCust._id,
                customerName: defaultCust.name || defaultCust.customerName || "",
                accountId: usable.length === 1 ? usable[0]._id : "",
                accountName: usable.length === 1 ? usable[0].accountName : "",
              }));
            }
          }

          if (ptList.length > 0) {
            const cashPt =
              ptList.find((p) => p.name?.toLowerCase().includes("cash")) ||
              ptList[0];
            if (cashPt) {
              setFormData((prev) => ({
                ...prev,
                paymentTypeId: prev.paymentTypeId || cashPt._id,
                paymentTypeName: prev.paymentTypeName || cashPt.name,
              }));
            }
          }

        }
      } catch (err) {
        console.error("Error in AdvanceForm fetchData:", err);
      }
    };

    fetchData();

    return () => {
      isMounted = false;
    };
  }, [isEdit]);

  // If edit mode, fetch single advance record
  useEffect(() => {
    if (isEdit && id) {
      let isMounted = true;
      const fetchAdvance = async () => {
        try {
          setLoading(true);
          const res = await api.get(`/advances/${id}`);
          const adv = res.data?.data;
          if (adv && isMounted) {
            setFormData({
              advanceDate: adv.advanceDate
                ? bdDate(adv.advanceDate)
                : todayBD(),
              customerId: adv.customerId?._id || adv.customerId || "",
              customerName: adv.customerName || "",
              amount: adv.amount ?? "",
              paymentTypeId: adv.paymentTypeId?._id || adv.paymentTypeId || "",
              paymentTypeName: adv.paymentTypeName || "Cash",
              accountId: adv.accountId?._id || adv.accountId || "",
              accountName: adv.accountName || "",
              note: adv.note || "",
              businessType: bizScope.clamp(adv.businessType || "both"),
            });
          }
        } catch (err) {
          toast.error(
            err.response?.data?.message || "Failed to fetch advance details"
          );
        } finally {
          if (isMounted) setLoading(false);
        }
      };
      fetchAdvance();

      return () => {
        isMounted = false;
      };
    }
  }, [isEdit, id]);

  // Robust safe list guards
  const custList = Array.isArray(customers) ? customers : [];
  const ptList = Array.isArray(paymentTypes) ? paymentTypes : [];
  // D5: the advance belongs to the customer's own warehouse - only that warehouse's cashboxes
  // (or a company-wide one) are offered; ONE choice is pre-selected
  const selectedCustomer = custList.find((c) => String(c?._id) === String(formData.customerId));
  const customerWh = warehouseIdOf(selectedCustomer);
  const accList = accountsForWarehouse(Array.isArray(accounts) ? accounts : [], customerWh, selectedCustomer?.adminId);
  // The cashbox for a (newly chosen) customer: kept while valid, the ONE usable one pre-selected
  const accountFor = (cust, currentId, allAccounts = accounts) => {
    const usable = accountsForWarehouse(Array.isArray(allAccounts) ? allAccounts : [], warehouseIdOf(cust), cust?.adminId);
    if (currentId && usable.some((a) => String(a._id) === String(currentId))) return {};
    const only = usable.length === 1 ? usable[0] : null;
    return { accountId: only ? only._id : "", accountName: only ? only.accountName : "" };
  };

  const selectedCust = custList.find((c) => String(c?._id) === String(formData.customerId));

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const updated = { ...prev, [name]: value };

      if (name === "customerId") {
        const found = custList.find((c) => String(c?._id) === String(value));
        updated.customerName = found ? found.name || found.customerName || "" : "";
        Object.assign(updated, accountFor(found, prev.accountId));
      } else if (name === "paymentTypeId") {
        const found = ptList.find((p) => String(p?._id) === String(value));
        updated.paymentTypeName = found ? found.name || "Cash" : "Cash";
      } else if (name === "accountId") {
        const found = accList.find((a) => String(a?._id) === String(value));
        updated.accountName = found ? found.accountName || "" : "";
      }

      return updated;
    });
  };

  // Synchronous lock: blocks a second submit fired before React re-renders the disabled button
  const submitLockRef = useRef(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current) return; // a save is already in progress (double-click guard)

    if (!formData.customerId) {
      toast.error("Please select a Customer");
      return;
    }

    const numericAmount = Number(formData.amount);
    if (!numericAmount || numericAmount <= 0) {
      toast.error("Please enter a valid Amount greater than 0");
      return;
    }

    submitLockRef.current = true;
    try {
      setLoading(true);
      if (isEdit) {
        await api.put(`/advances/${id}`, formData);
        toast.success("Customer Advance updated successfully!");
      } else {
        await api.post("/advances", formData);
        toast.success("Customer Advance recorded successfully!");
      }
      navigate("/advance");
    } catch (err) {
      toast.error(
        err.response?.data?.message || "Failed to save Customer Advance"
      );
    } finally {
      submitLockRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & Breadcrumb (Matches Screenshot_7.png) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-200 pb-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800 flex items-center gap-2">
            <span>{isEdit ? "Edit Advance" : "New Advance"}</span>
            <span className="text-xs font-normal text-slate-400">
              Customer Advance Management
            </span>
          </h1>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-slate-500 flex-wrap">
          <Link
            to="/dashboard"
            className="hover:text-[#3c8dbc] flex items-center gap-1"
          >
            <Home className="w-3.5 h-3.5" />
            Home
          </Link>
          <ChevronRight className="w-3 h-3 text-slate-400" />
          <Link to="/contacts/customers" className="hover:text-[#3c8dbc]">
            Customers List
          </Link>
          <ChevronRight className="w-3 h-3 text-slate-400" />
          <Link to="/advance" className="hover:text-[#3c8dbc]">
            Advance Payments List
          </Link>
          <ChevronRight className="w-3 h-3 text-slate-400" />
          <span className="text-slate-700 font-semibold">
            {isEdit ? "Edit Advance" : "New Advance"}
          </span>
        </div>
      </div>

      {/* Main Form Card - AdminLTE Enterprise Style */}
      <div className="bg-white border border-[#d2d6de] border-t-[3px] border-t-[#00c0ef] rounded-md shadow-xs overflow-hidden">
        {/* Banner prompt (Screenshot_7.png: "Please Enter Valid Data") */}
        <div className="px-4 sm:px-6 py-2.5 bg-[#f9fafc] border-b border-[#d2d6de] text-xs text-slate-500 italic flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 text-[#00c0ef] shrink-0" />
          <span>Please Enter Valid Data (সঠিক তথ্য প্রদান করুন)</span>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-4 sm:p-6 md:p-8 space-y-5">
          {/* Date */}
          <div className="grid grid-cols-1 md:grid-cols-4 items-center gap-2 md:gap-4">
            <label className="text-sm font-semibold text-slate-700 md:text-right">
              Date (তারিখ) <span className="text-rose-500">*</span>
            </label>
            <div className="md:col-span-2">
              <input
                type="date"
                name="advanceDate"
                value={formData.advanceDate}
                onChange={handleChange}
                required
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium"
              />
            </div>
          </div>

          {/* Customer Name */}
          <div className="grid grid-cols-1 md:grid-cols-4 items-center gap-2 md:gap-4">
            <label className="text-sm font-semibold text-slate-700 md:text-right">
              Customer Name (গ্রাহকের নাম) <span className="text-rose-500">*</span>
            </label>
            <div className="md:col-span-2 flex items-center gap-2">
              <select
                name="customerId"
                value={formData.customerId}
                onChange={handleChange}
                required
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium"
              >
                <option value="">-Select Customer-</option>
                {custList.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name || c.customerName}{" "}
                    {c.mobile ? `(${c.mobile})` : ""}{" "}
                    {c.warehouseName ? `— ${c.warehouseName} ` : ""}
                    {c.advanceBalance
                      ? `[Current Advance: ৳${Number(c.advanceBalance).toLocaleString()}]`
                      : ""}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setIsQuickCustomerOpen(true)}
                title="Quick Add Customer"
                className="h-10 px-3 bg-[#00c0ef] hover:bg-[#00acd6] text-white rounded transition shadow-xs flex items-center justify-center shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            {selectedCust && (
              <div className="text-xs sm:text-sm text-slate-700 md:col-start-2 md:col-span-2 bg-[#f4f6f9] border border-[#d2d6de] rounded p-2.5 flex flex-wrap gap-3">
                <span className="text-emerald-700 font-semibold">
                  Available Advance (জমা অগ্রিম): ৳{" "}
                  {Number(selectedCust.advanceBalance || 0).toLocaleString()}
                </span>
                <span className="text-slate-300">|</span>
                <span className="text-rose-700 font-semibold">
                  Current Due (সাবেক বাকি): ৳{" "}
                  {Number(selectedCust.salesDue || 0).toLocaleString()}
                </span>
              </div>
            )}
          </div>

          {/* Amount */}
          <div className="grid grid-cols-1 md:grid-cols-4 items-center gap-2 md:gap-4">
            <label className="text-sm font-semibold text-slate-700 md:text-right">
              Amount (অগ্রিম পরিমাণ ৳) <span className="text-rose-500">*</span>
            </label>
            <div className="md:col-span-2">
              <input
                type="number"
                step="0.01"
                min="0.01"
                name="amount"
                value={formData.amount}
                onChange={handleChange}
                placeholder="0.00"
                required
                className="w-full h-10 px-3 text-base font-bold text-emerald-700 border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white tabular-nums"
              />
            </div>
          </div>

          {/* Payment Type */}
          <div className="grid grid-cols-1 md:grid-cols-4 items-center gap-2 md:gap-4">
            <label className="text-sm font-semibold text-slate-700 md:text-right">
              Payment Type (পেমেন্ট মাধ্যম) <span className="text-rose-500">*</span>
            </label>
            <div className="md:col-span-2">
              <select
                name="paymentTypeId"
                value={formData.paymentTypeId}
                onChange={handleChange}
                required
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium"
              >
                <option value="">-Select Payment Type-</option>
                {ptList.map((pt) => (
                  <option key={pt._id} value={pt._id}>
                    {pt.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Account Dropdown */}
          <div className="grid grid-cols-1 md:grid-cols-4 items-center gap-2 md:gap-4">
            <label className="text-sm font-semibold text-slate-700 md:text-right">
              Account (জমা ব্যাংক/হিসাব)
            </label>
            <div className="md:col-span-2">
              <select
                name="accountId"
                value={formData.accountId}
                onChange={handleChange}
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white font-medium"
              >
                <option value="">{selectedCustomer ? "-Select Account-" : "-আগে গ্রাহক নির্বাচন করুন (Select customer first)-"}</option>
                {accList.map((acc) => (
                  <option key={acc._id} value={acc._id}>
                    {acc.accountName} ({acc.accountNumber}) - ৳
                    {Number(acc.currentBalance || 0).toLocaleString()}
                  </option>
                ))}
              </select>
              <p className="text-xs text-slate-500 mt-1">
                Advance deposit will directly credit this cash/bank account balance.
              </p>
            </div>
          </div>

          {/* Note */}
          <div className="grid grid-cols-1 md:grid-cols-4 items-start gap-2 md:gap-4">
            <label className="text-sm font-semibold text-slate-700 md:text-right pt-2">
              Note (মন্তব্য)
            </label>
            <div className="md:col-span-2">
              <textarea
                name="note"
                rows="3"
                value={formData.note}
                onChange={handleChange}
                placeholder="Advance booking purpose, flock batch or delivery note..."
                className="w-full p-3 text-sm border border-[#d2d6de] rounded focus:border-[#3c8dbc] outline-none bg-white"
              />
            </div>
          </div>

          {/* Save & Close Buttons (Green Save, Orange Close - matching Screenshot_7.png) */}
          <div className="grid grid-cols-1 md:grid-cols-4 pt-4 border-t border-[#d2d6de]">
            <div className="md:col-start-2 md:col-span-3 flex items-center gap-3">
              <button
                type="submit"
                disabled={loading}
                className="px-8 py-2.5 bg-[#00a65a] hover:bg-[#008d4c] text-white text-sm font-semibold rounded shadow-xs transition disabled:opacity-50"
              >
                {loading ? "Saving..." : "Save"}
              </button>
              <button
                type="button"
                onClick={() => navigate("/advance")}
                className="px-8 py-2.5 bg-[#f39c12] hover:bg-[#e08e0b] text-white text-sm font-semibold rounded shadow-xs transition"
              >
                Close
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Quick Add Customer Modal */}
      <QuickCustomerModal
        isOpen={isQuickCustomerOpen}
        onClose={() => setIsQuickCustomerOpen(false)}
        onCreated={(newCust) => {
          if (!newCust) return;
          setCustomers((prev) => [newCust, ...(Array.isArray(prev) ? prev : [])]);
          setFormData((prev) => ({
            ...prev,
            customerId: newCust._id,
            customerName: newCust.name || newCust.customerName || "",
            ...accountFor(newCust, prev.accountId),
          }));
        }}
      />
    </div>
  );
}

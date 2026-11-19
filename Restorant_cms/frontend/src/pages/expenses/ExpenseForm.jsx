import React, { useState, useEffect } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  createExpense,
  updateExpense,
  fetchExpenseById,
  fetchExpenseCategories,
} from "../../store/slices/expenseSlice.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import { fetchPaymentTypes } from "../../store/slices/catalogSlice.js";
import { fetchAccounts } from "../../store/slices/accountSlice.js";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import { accountsForWarehouse } from "../../utils/warehouseAccounts.js";
import toast from "react-hot-toast";
import useBusinessScope from "../../hooks/useBusinessScope.js";
import { ArrowLeft, Save, X, DollarSign, Calendar } from "lucide-react";
import { todayBD, bdDate } from "../../utils/bdTime.js";

export default function ExpenseForm() {
  const bizScope = useBusinessScope();
  const { id } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const isEdit = Boolean(id);

  const { categories, selectedExpense } = useSelector((state) => state.expense);
  const { warehouses, paymentTypes } = useSelector((state) => state.catalog);
  const { accounts = [] } = useSelector((state) => state.account);
  const { activeBusiness } = useSelector((state) => state.business);

  const rawCategories = Array.isArray(categories) ? categories : [];
  const rawWarehouses = Array.isArray(warehouses) ? warehouses : [];
  const rawPaymentTypes = Array.isArray(paymentTypes) ? paymentTypes : [];
  const allAccounts = Array.isArray(accounts) ? accounts : [];
  // Manager: warehouse is pinned from the first render so submit never sends ""
  const { isLocked, lockedId, soleWarehouseId, companyOfWarehouse } = useWarehouseScope();

  const [formData, setFormData] = useState({
    expenseDate: todayBD(),
    categoryId: "",
    warehouseId: lockedId || "",
    expenseFor: "",
    paymentTypeId: "",
    paymentTypeName: "Cash",
    accountId: "",
    accountName: "",
    amount: "",
    referenceNo: "",
    note: "",
    businessType: bizScope.clamp(activeBusiness !== "all" ? activeBusiness : "poultry"),
  });
  const [loading, setLoading] = useState(false);
  // D1: an expense belongs to ONE warehouse - only its cashboxes (or a company-wide one) are offered
  const rawAccounts = React.useMemo(
    () => accountsForWarehouse(allAccounts, formData.warehouseId, companyOfWarehouse(formData.warehouseId)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [accounts, formData.warehouseId]
  );

  useEffect(() => {
    dispatch(fetchExpenseCategories({ businessType: activeBusiness }));
    dispatch(fetchWarehouses());
    dispatch(fetchPaymentTypes());
    dispatch(fetchAccounts({ businessType: activeBusiness }));
  }, [dispatch, activeBusiness]);

  // Manager: pinned to the assigned warehouse. Admin with exactly one warehouse: auto-select it.
  useEffect(() => {
    if (isLocked) {
      setFormData((prev) => (prev.warehouseId === lockedId ? prev : { ...prev, warehouseId: lockedId }));
    } else if (!isEdit && soleWarehouseId) {
      // only the ONE warehouse is pre-selected - with several the user must choose
      setFormData((prev) => (prev.warehouseId ? prev : { ...prev, warehouseId: soleWarehouseId }));
    }
  }, [isLocked, lockedId, isEdit, soleWarehouseId]);

  // Cashbox: kept while valid for the warehouse; ONE choice is pre-selected, otherwise the user picks
  useEffect(() => {
    if (formData.accountId && rawAccounts.some((a) => String(a._id) === String(formData.accountId))) return;
    if (isEdit && formData.accountId && !formData.warehouseId) return;
    const def = rawAccounts.length === 1 ? rawAccounts[0] : { _id: "", accountName: "" };
    setFormData((prev) => ({ ...prev, accountId: def._id, accountName: def.accountName }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawAccounts]);

  useEffect(() => {
    if (isEdit) {
      dispatch(fetchExpenseById(id));
    }
  }, [dispatch, isEdit, id]);

  useEffect(() => {
    if (isEdit && selectedExpense) {
      setFormData({
        expenseDate: selectedExpense.expenseDate
          ? bdDate(selectedExpense.expenseDate)
          : todayBD(),
        categoryId: selectedExpense.categoryId?._id || selectedExpense.categoryId || "",
        warehouseId: selectedExpense.warehouseId?._id || selectedExpense.warehouseId || "",
        expenseFor: selectedExpense.expenseFor || "",
        paymentTypeId: selectedExpense.paymentTypeId?._id || selectedExpense.paymentTypeId || "",
        paymentTypeName: selectedExpense.paymentTypeName || "Cash",
        accountId: selectedExpense.accountId || "",
        accountName: selectedExpense.accountName || "",
        amount: selectedExpense.amount || "",
        referenceNo: selectedExpense.referenceNo || "",
        note: selectedExpense.note || "",
        businessType: bizScope.clamp(selectedExpense.businessType || "poultry"),
      });
    }
  }, [isEdit, selectedExpense]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === "paymentTypeId") {
      const selected = rawPaymentTypes.find((p) => p._id === value);
      setFormData((prev) => ({
        ...prev,
        paymentTypeId: value,
        paymentTypeName: selected ? selected.name || selected.paymentTypeName : "Cash",
      }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.categoryId) {
      toast.error("Please select an expense category");
      return;
    }
    if (!formData.amount || Number(formData.amount) <= 0) {
      toast.error("Please enter a valid positive expense amount");
      return;
    }
    if (!formData.warehouseId) {
      toast.error("গুদাম নির্বাচন করুন (Please select a warehouse)");
      return;
    }

    setLoading(true);
    try {
      const payload = {
        ...formData,
        amount: Number(formData.amount),
      };

      if (isEdit) {
        await dispatch(updateExpense({ id, data: payload })).unwrap();
        toast.success("Expense updated successfully");
      } else {
        await dispatch(createExpense(payload)).unwrap();
        toast.success("Expense recorded successfully");
      }
      navigate("/expenses");
    } catch (err) {
      toast.error(err || "Failed to save expense");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <DollarSign className="w-5 h-5 text-blue-600" />
            {isEdit ? "Edit Expense" : "New Expense Entry"}
          </h1>
          <p className="text-xs text-gray-500">
            {isEdit
              ? "Update expense voucher record"
              : "Record operational daily expense, transportation, salary, or utilities"}
          </p>
        </div>
        <Link
          to="/expenses"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition-colors shadow-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Expenses
        </Link>
      </div>

      {/* Main Form Card (expenses-3.png) */}
      <div className="bg-white border border-gray-200 rounded shadow-sm">
        <div className="px-5 py-3 border-b border-gray-200 bg-gray-50/70 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-800">
            {isEdit ? "Update Expense Information" : "Expense Voucher Information"}
          </h2>
          <span className="text-xs text-gray-400">* Required fields</span>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-5 space-y-4 max-w-4xl">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Expense Date */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Expense Date <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="date"
                  name="expenseDate"
                  value={formData.expenseDate}
                  onChange={handleChange}
                  className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                  required
                />
              </div>
            </div>

            {/* Category Dropdown */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-gray-700">
                  Expense Category <span className="text-red-500">*</span>
                </label>
                <Link
                  to="/expenses/categories/create"
                  className="text-xs text-blue-600 hover:underline"
                >
                  + Add Category
                </Link>
              </div>
              <select
                name="categoryId"
                value={formData.categoryId}
                onChange={handleChange}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white"
                required
              >
                <option value="">-- Select Category --</option>
                {rawCategories.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name} ({c.categoryCode})
                  </option>
                ))}
              </select>
            </div>

            {/* Warehouse / Store */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Warehouse / Store <span className="text-red-500">*</span>
              </label>
              <WarehouseSelect
                value={isLocked ? lockedId : formData.warehouseId}
                autoSelect={false}
                onChange={(v) => setFormData((prev) => ({ ...prev, warehouseId: v }))}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Expense For */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Expense For / Recipient
              </label>
              <input
                type="text"
                name="expenseFor"
                value={formData.expenseFor}
                onChange={handleChange}
                placeholder="e.g. Delivery Van Driver, Electricity Bill, Office Tea"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>

            {/* Amount */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Amount (৳) <span className="text-red-500">*</span>
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                name="amount"
                value={formData.amount}
                onChange={handleChange}
                placeholder="0.00"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 font-semibold text-gray-900"
                required
              />
            </div>

            {/* Payment Type */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Payment Method
              </label>
              <select
                name="paymentTypeId"
                value={formData.paymentTypeId}
                onChange={handleChange}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white"
              >
                <option value="">Cash (Default)</option>
                {rawPaymentTypes.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name || p.paymentTypeName}
                  </option>
                ))}
              </select>
            </div>

            {/* Account */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Account (পরিশোধ একাউন্ট)
              </label>
              <select
                name="accountId"
                value={formData.accountId}
                onChange={(e) => {
                  const sel = rawAccounts.find((a) => a._id === e.target.value);
                  setFormData((prev) => ({
                    ...prev,
                    accountId: e.target.value,
                    accountName: sel ? sel.accountName : "",
                  }));
                }}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white"
              >
                <option value="">-Select Account-</option>
                {rawAccounts.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.accountName} ({a.accountNumber}) - ব্যালেন্স: ৳{Number(a.currentBalance || 0).toLocaleString()}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Reference No */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Reference No / Receipt No
              </label>
              <input
                type="text"
                name="referenceNo"
                value={formData.referenceNo}
                onChange={handleChange}
                placeholder="e.g. VOUCH-0091, BILL-98234"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 font-mono"
              />
            </div>

            {/* Business Unit */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Business Unit
              </label>
              <select
                name="businessType"
                value={formData.businessType}
                onChange={handleChange}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white"
              >
                {bizScope.isAllowed("poultry") && <option value="poultry">Poultry Business (মুরগির ব্যবসা)</option>}
                {bizScope.isAllowed("medicine") && <option value="medicine">Medicine Business (ওষুধের ব্যবসা)</option>}
                {bizScope.isAllowed("both") && <option value="both">Both Businesses (সবার জন্য)</option>}
              </select>
            </div>
          </div>

          {/* Note */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Note / Explanation
            </label>
            <textarea
              name="note"
              rows={3}
              value={formData.note}
              onChange={handleChange}
              placeholder="Any details or purpose for this expense..."
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>

          {/* Action Buttons */}
          <div className="pt-4 border-t border-gray-100 flex items-center gap-3">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-colors disabled:opacity-50 shadow-sm"
            >
              <Save className="w-4 h-4" />
              {loading ? "Saving..." : isEdit ? "Update Expense" : "Save Expense"}
            </button>
            <button
              type="button"
              onClick={() => navigate("/expenses")}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition-colors"
            >
              <X className="w-4 h-4" /> Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

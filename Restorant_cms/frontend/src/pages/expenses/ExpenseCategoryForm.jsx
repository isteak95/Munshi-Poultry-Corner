import React, { useState, useEffect } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  createExpenseCategory,
  updateExpenseCategory,
  fetchExpenseCategories,
} from "../../store/slices/expenseSlice.js";
import toast from "react-hot-toast";
import useBusinessScope from "../../hooks/useBusinessScope.js";
import CompanySelect from "../../components/common/CompanySelect.jsx";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import { ArrowLeft, Save, X, Tag } from "lucide-react";

export default function ExpenseCategoryForm() {
  const bizScope = useBusinessScope();
  const { id } = useParams();
  // Company of a NEW record: the Super Admin chooses it (one company = pre-selected); others: their own
  const { isSuperAdmin: chooseCompany } = useWarehouseScope();
  const [companyId, setCompanyId] = useState("");
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const isEdit = Boolean(id);

  const { categories, categoriesLoading } = useSelector((state) => state.expense);
  const { activeBusiness } = useSelector((state) => state.business);

  const [formData, setFormData] = useState({
    name: "",
    description: "",
    businessType: bizScope.clamp(activeBusiness !== "all" ? activeBusiness : "poultry"),
    status: "Active",
  });
  const [loading, setLoading] = useState(false);

  const rawCategories = Array.isArray(categories) ? categories : [];

  useEffect(() => {
    if (rawCategories.length === 0) {
      dispatch(fetchExpenseCategories());
    }
  }, [dispatch, rawCategories.length]);

  useEffect(() => {
    if (isEdit && rawCategories.length > 0) {
      const existing = rawCategories.find((c) => c._id === id);
      if (existing) {
        setFormData({
          name: existing.name || "",
          description: existing.description || "",
          businessType: bizScope.clamp(existing.businessType || "poultry"),
          status: existing.status || "Active",
        });
      }
    }
  }, [isEdit, id, rawCategories]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (chooseCompany && !id && !companyId) {
      toast.error("কোম্পানি নির্বাচন করুন (Please select a company)");
      return;
    }
    if (!formData.name.trim()) {
      toast.error("Category name is required");
      return;
    }

    setLoading(true);
    try {
      if (isEdit) {
        await dispatch(updateExpenseCategory({ id, data: formData })).unwrap();
        toast.success("Expense category updated successfully");
      } else {
        await dispatch(createExpenseCategory({ ...formData, adminId: companyId || undefined })).unwrap();
        toast.success("Expense category created successfully");
      }
      navigate("/expenses/categories");
    } catch (err) {
      toast.error(err || "Failed to save category");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Breadcrumb & Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Tag className="w-5 h-5 text-blue-600" />
            {isEdit ? "Edit Expense Category" : "New Expense Category"}
          </h1>
          <p className="text-xs text-gray-500">
            {isEdit
              ? "Update expense category details"
              : "Add a category to classify and organize operational business expenses"}
          </p>
        </div>
        <Link
          to="/expenses/categories"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition-colors shadow-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Categories
        </Link>
      </div>

      {/* Form Card (expenses-1.png) */}
      <div className="bg-white border border-gray-200 rounded shadow-sm">
        <div className="px-5 py-3 border-b border-gray-200 bg-gray-50/70 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-800">
            {isEdit ? "Update Category Information" : "Expense Category Entry"}
          </h2>
          <span className="text-xs text-gray-400">* Required fields</span>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-5 space-y-4 max-w-2xl">
            {!id && <CompanySelect value={companyId} onChange={setCompanyId} />}
          {/* Category Name */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Category Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              name="name"
              value={formData.name}
              onChange={handleChange}
              placeholder="e.g. Poultry Transport, Staff Salary, Electricity Bill"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition-colors"
              required
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Description
            </label>
            <textarea
              name="description"
              rows={3}
              value={formData.description}
              onChange={handleChange}
              placeholder="Optional notes or details about expenses filed under this category..."
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition-colors"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Business Unit */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Assigned Business Unit
              </label>
              <select
                name="businessType"
                value={formData.businessType}
                onChange={handleChange}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition-colors bg-white"
              >
                {bizScope.isAllowed("poultry") && <option value="poultry">Poultry Business (মুরগির ব্যবসা)</option>}
                {bizScope.isAllowed("medicine") && <option value="medicine">Medicine Business (ওষুধের ব্যবসা)</option>}
                {bizScope.isAllowed("both") && <option value="both">Both Businesses (সবার জন্য)</option>}
              </select>
            </div>

            {/* Status */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Status
              </label>
              <select
                name="status"
                value={formData.status}
                onChange={handleChange}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 transition-colors bg-white"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-4 border-t border-gray-100 flex items-center gap-3">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-colors disabled:opacity-50 shadow-sm"
            >
              <Save className="w-4 h-4" />
              {loading ? "Saving..." : isEdit ? "Update Category" : "Save Category"}
            </button>
            <button
              type="button"
              onClick={() => navigate("/expenses/categories")}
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

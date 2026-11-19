import React, { useState, useEffect } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import { Wrench, DollarSign, Layers, ArrowLeft, Save, Sparkles } from "lucide-react";
import toast from "react-hot-toast";
import useBusinessScope from "../../hooks/useBusinessScope.js";
import CompanySelect from "../../components/common/CompanySelect.jsx";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import api from "../../services/api.js";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import { fetchCategories } from "../../store/slices/catalogSlice.js";

export default function ServiceForm() {
  const bizScope = useBusinessScope();
  const { id } = useParams();
  // Company of a NEW record: the Super Admin chooses it (one company = pre-selected); others: their own
  const { isSuperAdmin: chooseCompany } = useWarehouseScope();
  const [companyId, setCompanyId] = useState("");
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const { activeBusiness } = useSelector((state) => state.business);
  const { categories } = useSelector((state) => state.catalog);

  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(isEdit);

  const [formData, setFormData] = useState({
    name: "",
    serviceCode: "",
    businessType: bizScope.clamp(activeBusiness === "all" ? "both" : activeBusiness),
    categoryId: "",
    salesPrice: "",
    description: "",
    status: "Active",
  });

  useEffect(() => {
    dispatch(fetchCategories());
  }, [dispatch]);

  useEffect(() => {
    if (isEdit) {
      const loadService = async () => {
        try {
          setFetching(true);
          const res = await api.get(`/services/${id}`);
          const s = res.data?.data;
          if (s) {
            setFormData({
              name: s.name || s.serviceName || "",
              serviceCode: s.serviceCode || "",
              businessType: bizScope.clamp(s.businessType || "both"),
              categoryId: s.categoryId?._id || s.categoryId || "",
              salesPrice: s.salesPrice ?? s.priceWithoutTax ?? 0,
              description: s.description || "",
              status: s.status || "Active",
            });
          }
        } catch (err) {
          toast.error("Failed to load service details");
          navigate("/services");
        } finally {
          setFetching(false);
        }
      };
      loadService();
    }
  }, [id, isEdit, navigate]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleAutoCode = () => {
    const random = Math.floor(1000 + Math.random() * 9000);
    setFormData((prev) => ({ ...prev, serviceCode: `SV${random}` }));
    toast.success("Generated Service Code");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (chooseCompany && !id && !companyId) {
      toast.error("কোম্পানি নির্বাচন করুন (Please select a company)");
      return;
    }
    if (!formData.name.trim()) {
      toast.error("Service Name is required");
      return;
    }

    try {
      setLoading(true);
      const charge = Number(formData.salesPrice) || 0;
      const payload = {
        ...formData,
        salesPrice: charge,
        priceWithoutTax: charge,
        taxType: "Inclusive",
      };

      if (isEdit) {
        await api.put(`/services/${id}`, payload);
        toast.success("Service updated successfully");
      } else {
        await api.post("/services", { ...payload, adminId: companyId || undefined });
        toast.success("Service created successfully");
      }
      navigate("/services");
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to save service");
    } finally {
      setLoading(false);
    }
  };

  if (fetching) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ERPPageHeader
        title={isEdit ? "Edit Service" : "New Service"}
        breadcrumbs={[
          { label: "Dashboard", link: "/dashboard" },
          { label: "Services", link: "/services" },
          { label: isEdit ? "Edit" : "New Service" },
        ]}
        actionButton={
          <Link
            to="/services"
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 text-xs font-semibold rounded transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Services</span>
          </Link>
        }
      />

      <form onSubmit={handleSubmit} noValidate className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
            {!id && <CompanySelect value={companyId} onChange={setCompanyId} />}
        <div className="px-6 py-4 bg-slate-50 border-b border-gray-200 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Wrench className="w-5 h-5 text-emerald-600" />
            <h2 className="text-sm font-bold text-gray-800 uppercase">
              Service Details
            </h2>
          </div>
          <span className="text-xs text-gray-500 italic">
            Enter Service details & charge
          </span>
        </div>

        <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Service Name */}
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Service Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              name="name"
              value={formData.name}
              onChange={handleChange}
              placeholder="e.g. Farm Veterinary Consultation, Vaccination, or Delivery"
              className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500"
              required
            />
          </div>

          {/* Service Code */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-gray-700">
                Service Code
              </label>
              <button
                type="button"
                onClick={handleAutoCode}
                className="text-xs text-emerald-600 hover:text-emerald-700 flex items-center space-x-0.5"
              >
                <Sparkles className="w-3 h-3" />
                <span>Auto</span>
              </button>
            </div>
            <input
              type="text"
              name="serviceCode"
              value={formData.serviceCode}
              onChange={handleChange}
              placeholder="e.g. SV0001"
              className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 font-mono"
            />
          </div>

          {/* Category */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Category
            </label>
            <select
              name="categoryId"
              value={formData.categoryId}
              onChange={handleChange}
              className="w-full text-xs px-3 py-2 border border-gray-300 rounded bg-white"
            >
              <option value="">-- Select Category --</option>
              {categories.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Business Type */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Business Scope
            </label>
            <select
              name="businessType"
              value={formData.businessType}
              onChange={handleChange}
              className="w-full text-xs px-3 py-2 border border-gray-300 rounded bg-white"
            >
              {bizScope.isAllowed("both") && <option value="both">🌐 Both / Universal</option>}
              {bizScope.isAllowed("poultry") && <option value="poultry">🐔 Poultry Only</option>}
              {bizScope.isAllowed("medicine") && <option value="medicine">💊 Medicine Only</option>}
            </select>
          </div>

          {/* Service Charge */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Service Charge (সার্ভিস ফি ৳) <span className="text-red-500">*</span>
            </label>
            <input
              type="number"
              name="salesPrice"
              value={formData.salesPrice}
              onChange={handleChange}
              min="0"
              step="0.01"
              placeholder="0.00"
              className="w-full text-xs px-3 py-2 border border-emerald-300 bg-emerald-50/40 rounded font-bold text-emerald-900"
              required
            />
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
              className="w-full text-xs px-3 py-2 border border-gray-300 rounded bg-white"
            >
              <option value="Active">Active (সক্রিয়)</option>
              <option value="Inactive">Inactive (নিষ্ক্রিয়)</option>
            </select>
          </div>

          {/* Description */}
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Description
            </label>
            <textarea
              name="description"
              rows="2"
              value={formData.description}
              onChange={handleChange}
              placeholder="Service details, instructions, or scope..."
              className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex items-center justify-end space-x-3">
          <button
            type="button"
            onClick={() => navigate("/services")}
            className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 text-xs font-semibold rounded"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center space-x-2 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded shadow transition disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{loading ? "Saving..." : isEdit ? "Update Service" : "Save Service"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

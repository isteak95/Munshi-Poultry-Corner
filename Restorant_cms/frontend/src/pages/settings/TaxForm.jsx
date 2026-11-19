import React, { useState, useEffect } from "react";
import { useNavigate, useParams, useLocation, Link } from "react-router-dom";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import axiosInstance from "../../api/axiosInstance.js";
import toast from "react-hot-toast";
import CompanySelect from "../../components/common/CompanySelect.jsx";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";

export default function TaxForm() {
  const { id } = useParams();
  // Company of a NEW record: the Super Admin chooses it (one company = pre-selected); others: their own
  const { isSuperAdmin: chooseCompany } = useWarehouseScope();
  const [companyId, setCompanyId] = useState("");
  const location = useLocation();
  const navigate = useNavigate();

  const isTaxGroupRoute = location.pathname.includes("tax-group");
  const [isGroup, setIsGroup] = useState(isTaxGroupRoute);
  const [name, setName] = useState("");
  const [taxPercentage, setTaxPercentage] = useState("");
  const [subTaxes, setSubTaxes] = useState([]);
  const [availableTaxes, setAvailableTaxes] = useState([]);
  const [status, setStatus] = useState("Active");
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);

  useEffect(() => {
    // Load available single taxes for tax group composition
    axiosInstance.get("/taxes?isGroup=false").then((res) => {
      if (res.data?.success) {
        setAvailableTaxes(res.data.data.filter((t) => t._id !== id));
      }
    });

    if (id) {
      setFetching(true);
      axiosInstance
        .get(`/taxes/${id}`)
        .then((res) => {
          if (res.data?.success) {
            const t = res.data.data;
            setName(t.name || "");
            setTaxPercentage(t.taxPercentage ?? 0);
            setIsGroup(!!t.isGroup);
            setSubTaxes(t.subTaxes ? t.subTaxes.map((st) => st._id || st) : []);
            setStatus(t.status || "Active");
          }
        })
        .catch(() => {
          toast.error("Failed to load tax details");
          navigate("/settings/tax");
        })
        .finally(() => setFetching(false));
    }
  }, [id, navigate]);

  // When subTaxes selection changes in Tax Group, auto-sum their percentages
  const handleToggleSubTax = (taxDoc) => {
    let updated;
    if (subTaxes.includes(taxDoc._id)) {
      updated = subTaxes.filter((sId) => sId !== taxDoc._id);
    } else {
      updated = [...subTaxes, taxDoc._id];
    }
    setSubTaxes(updated);

    // Sum up percentages
    const totalPct = availableTaxes
      .filter((t) => updated.includes(t._id))
      .reduce((sum, t) => sum + (Number(t.taxPercentage) || 0), 0);
    setTaxPercentage(totalPct);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (chooseCompany && !id && !companyId) {
      toast.error("কোম্পানি নির্বাচন করুন (Please select a company)");
      return;
    }
    if (!name.trim()) {
      toast.error("Please enter Tax Name");
      return;
    }
    if (isGroup && subTaxes.length === 0) {
      toast.error("Please select at least one Sub Tax for the group");
      return;
    }

    setLoading(true);
    try {
      const payload = {
        name,
        taxPercentage: Number(taxPercentage) || 0,
        isGroup,
        subTaxes: isGroup ? subTaxes : [],
        status,
      };

      if (id) {
        await axiosInstance.put(`/taxes/${id}`, payload);
        toast.success("Tax updated successfully");
      } else {
        await axiosInstance.post("/taxes", { ...payload, adminId: companyId || undefined });
        toast.success(isGroup ? "Tax Group created successfully" : "Tax created successfully");
      }
      navigate("/settings/tax");
    } catch (err) {
      toast.error(err.response?.data?.message || "Operation failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <ERPPageHeader
        title={isGroup ? "Tax Group" : "New Tax"}
        subtitle="Add/Update Tax"
        breadcrumbs={[
          { label: "Tax List", path: "/settings/tax" },
          { label: id ? "Update Tax" : isGroup ? "New Tax Group" : "New Tax" },
        ]}
      />

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 border-t-4 border-t-[#00a2d3] overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200">
          <h2 className="text-sm font-semibold text-gray-700">
            Please Enter Valid Data
          </h2>
        </div>

        {fetching ? (
          <div className="p-8 text-center text-gray-500">
            <div className="w-5 h-5 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin inline-block mr-2" />
            Loading details...
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-6 max-w-3xl">
            {!id && <CompanySelect value={companyId} onChange={setCompanyId} />}
            {/* Tax Name */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <label className="md:col-span-3 text-xs md:text-sm font-bold text-gray-700 text-left md:text-right">
                Tax Name<span className="text-rose-500">*</span>
              </label>
              <div className="md:col-span-8">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={isGroup ? "e.g. Tax 14% Group" : "e.g. VAT 5%, GST 10%"}
                  required
                  className="w-full px-3.5 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 outline-none transition"
                />
              </div>
            </div>

            {/* Sub Taxes (if Tax Group) matching settings-7.png */}
            {isGroup && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                <label className="md:col-span-3 text-xs md:text-sm font-bold text-gray-700 text-left md:text-right pt-2">
                  Sub Taxes<span className="text-rose-500">*</span>
                </label>
                <div className="md:col-span-8 p-3 border border-gray-200 rounded-lg bg-gray-50/50 space-y-2">
                  <div className="text-xs text-gray-500 mb-2">
                    Select the taxes included in this composite tax group:
                  </div>
                  {availableTaxes.length > 0 ? (
                    availableTaxes.map((tax) => (
                      <label
                        key={tax._id}
                        className="flex items-center space-x-2 text-xs text-gray-700 cursor-pointer p-1.5 rounded hover:bg-white border border-transparent hover:border-gray-200 transition"
                      >
                        <input
                          type="checkbox"
                          checked={subTaxes.includes(tax._id)}
                          onChange={() => handleToggleSubTax(tax)}
                          className="rounded border-gray-300 text-cyan-600 focus:ring-cyan-500"
                        />
                        <span className="font-medium">{tax.name}</span>
                        <span className="text-cyan-700 font-bold">({tax.taxPercentage}%)</span>
                      </label>
                    ))
                  ) : (
                    <p className="text-xs text-gray-400">No single taxes available to group</p>
                  )}
                </div>
              </div>
            )}

            {/* Tax Percentage */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <label className="md:col-span-3 text-xs md:text-sm font-bold text-gray-700 text-left md:text-right">
                Tax Percentage<span className="text-rose-500">*</span>
              </label>
              <div className="md:col-span-8">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={taxPercentage}
                  onChange={(e) => setTaxPercentage(e.target.value)}
                  readOnly={isGroup}
                  placeholder="e.g. 5.00"
                  required
                  className={`w-full px-3.5 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 outline-none transition ${
                    isGroup ? "bg-gray-100 text-gray-700 font-bold cursor-not-allowed" : ""
                  }`}
                />
                {isGroup && (
                  <span className="text-xs text-gray-500 mt-1 block">
                    Automatically calculated from selected sub-taxes.
                  </span>
                )}
              </div>
            </div>

            {/* Status */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <label className="md:col-span-3 text-xs md:text-sm font-bold text-gray-700 text-left md:text-right">
                Status
              </label>
              <div className="md:col-span-8">
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="px-3.5 py-1.5 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 outline-none"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>
            </div>

            {/* Action buttons matching screenshot */}
            <div className="pt-4 flex items-center justify-center space-x-3">
              <button
                type="submit"
                disabled={loading}
                className="px-8 py-2 bg-[#00a65a] hover:bg-[#008d4c] text-white font-medium text-xs md:text-sm rounded shadow-xs transition disabled:opacity-50"
              >
                {loading ? "Saving..." : "Save"}
              </button>
              <Link
                to="/settings/tax"
                className="px-8 py-2 bg-[#f39c12] hover:bg-[#e08e0b] text-white font-medium text-xs md:text-sm rounded shadow-xs transition text-center"
              >
                Close
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

import React, { useState, useEffect } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import axiosInstance from "../../api/axiosInstance.js";
import toast from "react-hot-toast";

export default function CurrencyForm() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [symbol, setSymbol] = useState("");
  const [status, setStatus] = useState("Active");
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);

  useEffect(() => {
    if (id) {
      setFetching(true);
      axiosInstance
        .get(`/currencies/${id}`)
        .then((res) => {
          if (res.data?.success) {
            const c = res.data.data;
            setName(c.name || "");
            setCode(c.code || "");
            setSymbol(c.symbol || "");
            setStatus(c.status || "Active");
          }
        })
        .catch(() => {
          toast.error("Failed to load currency details");
          navigate("/settings/currencies");
        })
        .finally(() => setFetching(false));
    }
  }, [id, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Please enter Currency Name");
      return;
    }
    if (!code.trim()) {
      toast.error("Please enter Currency Code (e.g. BDT, USD)");
      return;
    }
    if (!symbol.trim()) {
      toast.error("Please enter Currency Symbol (e.g. ৳, $)");
      return;
    }

    setLoading(true);
    try {
      if (id) {
        await axiosInstance.put(`/currencies/${id}`, {
          name,
          code,
          symbol,
          status,
        });
        toast.success("Currency updated successfully");
      } else {
        await axiosInstance.post("/currencies", {
          name,
          code,
          symbol,
          status,
        });
        toast.success("Currency created successfully");
      }
      navigate("/settings/currencies");
    } catch (err) {
      toast.error(err.response?.data?.message || "Operation failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <ERPPageHeader
        title="Currency"
        subtitle="Add/Update Currency"
        breadcrumbs={[
          { label: "Currencies List", path: "/settings/currencies" },
          { label: id ? "Update Currency" : "New Currency" },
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
            {/* Currency Name */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <label className="md:col-span-3 text-xs md:text-sm font-bold text-gray-700 text-left md:text-right">
                Currency Name<span className="text-rose-500">*</span>
              </label>
              <div className="md:col-span-8">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Bangladeshi Taka, US Dollar"
                  required
                  className="w-full px-3.5 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 outline-none transition"
                />
              </div>
            </div>

            {/* Currency Code */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <label className="md:col-span-3 text-xs md:text-sm font-bold text-gray-700 text-left md:text-right">
                Currency Code<span className="text-rose-500">*</span>
              </label>
              <div className="md:col-span-8">
                <input
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. BDT, USD, SAR"
                  required
                  className="w-full px-3.5 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 outline-none font-mono uppercase transition"
                />
              </div>
            </div>

            {/* Currency Symbol */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <label className="md:col-span-3 text-xs md:text-sm font-bold text-gray-700 text-left md:text-right">
                Currency Symbol<span className="text-rose-500">*</span>
              </label>
              <div className="md:col-span-8">
                <input
                  type="text"
                  value={symbol}
                  onChange={(e) => setSymbol(e.target.value)}
                  placeholder="e.g. ৳, $, ﷼, ₹"
                  required
                  className="w-full px-3.5 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 outline-none transition"
                />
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

            {/* Action buttons */}
            <div className="pt-4 flex items-center justify-center space-x-3">
              <button
                type="submit"
                disabled={loading}
                className="px-8 py-2 bg-[#00a65a] hover:bg-[#008d4c] text-white font-medium text-xs md:text-sm rounded shadow-xs transition disabled:opacity-50"
              >
                {loading ? "Saving..." : "Save"}
              </button>
              <Link
                to="/settings/currencies"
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

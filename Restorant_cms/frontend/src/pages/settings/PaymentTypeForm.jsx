import React, { useState, useEffect } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import axiosInstance from "../../api/axiosInstance.js";
import toast from "react-hot-toast";

export default function PaymentTypeForm() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [name, setName] = useState("");
  const [status, setStatus] = useState("Active");
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);

  useEffect(() => {
    if (id) {
      setFetching(true);
      axiosInstance
        .get(`/payment-types/${id}`)
        .then((res) => {
          if (res.data?.success) {
            const pt = res.data.data;
            setName(pt.name || "");
            setStatus(pt.status || "Active");
          }
        })
        .catch(() => {
          toast.error("পেমেন্ট মাধ্যমের তথ্য পাওয়া যায়নি");
          navigate("/settings/payment-types");
        })
        .finally(() => setFetching(false));
    }
  }, [id, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("পেমেন্ট মাধ্যমের নাম লিখুন (Payment type name is required)");
      return;
    }

    setLoading(true);
    try {
      if (id) {
        await axiosInstance.put(`/payment-types/${id}`, {
          name: name.trim(),
          status,
        });
        toast.success("পেমেন্ট মাধ্যম সফলভাবে আপডেট হয়েছে");
      } else {
        await axiosInstance.post("/payment-types", {
          name: name.trim(),
          status,
        });
        toast.success("নতুন পেমেন্ট মাধ্যম সফলভাবে যোগ হয়েছে");
      }
      navigate("/settings/payment-types");
    } catch (err) {
      toast.error(err.response?.data?.message || "সংরক্ষণ ব্যর্থ হয়েছে");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <ERPPageHeader
        title={id ? "পেমেন্ট মাধ্যম পরিবর্তন" : "নতুন পেমেন্ট মাধ্যম"}
        subtitle="সঠিক তথ্য পূরণ করুন"
        breadcrumbs={[
          { label: "পেমেন্ট মাধ্যম তালিকা", path: "/settings/payment-types" },
          { label: id ? "আপডেট" : "নতুন মাধ্যম" },
        ]}
      />

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 border-t-4 border-t-[#00a2d3] overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200">
          <h2 className="text-sm font-semibold text-gray-700">
            পেমেন্ট মাধ্যমের তথ্য লিখুন (Enter Valid Data)
          </h2>
        </div>

        {fetching ? (
          <div className="p-8 text-center text-gray-500">
            <div className="w-5 h-5 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin inline-block mr-2" />
            তথ্য লোড হচ্ছে...
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="p-6 space-y-6 max-w-3xl">
            {/* Payment Type Name */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <label className="md:col-span-3 text-xs md:text-sm font-bold text-gray-700 text-left md:text-right">
                পেমেন্ট মাধ্যমের নাম<span className="text-rose-500">*</span>
              </label>
              <div className="md:col-span-8">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="যেমন: নগদ টাকা, বিকাশ, রকেট, ব্যাংক ইত্যাদি"
                  className="w-full px-3.5 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 outline-none transition"
                />
              </div>
            </div>

            {/* Status */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <label className="md:col-span-3 text-xs md:text-sm font-bold text-gray-700 text-left md:text-right">
                স্ট্যাটাস (Status)
              </label>
              <div className="md:col-span-8">
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="px-3.5 py-1.5 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 outline-none"
                >
                  <option value="Active">সচল (Active)</option>
                  <option value="Inactive">নিষ্ক্রিয় (Inactive)</option>
                </select>
              </div>
            </div>

            {/* Buttons: Save (Green) Close (Orange) */}
            <div className="pt-4 flex items-center justify-center space-x-3">
              <button
                type="submit"
                disabled={loading}
                className="px-8 py-2 bg-[#00a65a] hover:bg-[#008d4c] text-white font-medium text-xs md:text-sm rounded shadow-xs transition disabled:opacity-50 cursor-pointer"
              >
                {loading ? "সংরক্ষণ হচ্ছে..." : "সংরক্ষণ করুন (Save)"}
              </button>
              <Link
                to="/settings/payment-types"
                className="px-8 py-2 bg-[#f39c12] hover:bg-[#e08e0b] text-white font-medium text-xs md:text-sm rounded shadow-xs transition text-center"
              >
                বন্ধ করুন (Close)
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

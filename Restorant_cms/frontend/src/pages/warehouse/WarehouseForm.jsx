import React, { useState, useEffect } from "react";
import { getUserBusinessScope } from "../../hooks/useBusinessScope.js";
import { useNavigate, useParams, Link } from "react-router-dom";
import { useSelector } from "react-redux";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import axiosInstance from "../../api/axiosInstance.js";
import toast from "react-hot-toast";
import { isSuperAdminUser } from "../../utils/roles.js";

export default function WarehouseForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { activeBusiness } = useSelector((state) => state.business);
  const { user: currentUser } = useSelector((state) => state.auth);
  const isSuperAdmin = isSuperAdminUser(currentUser); // role name only

  const userBusiness = getUserBusinessScope(currentUser); // Managers inherit their Admin's business
  const defaultBusiness = !isSuperAdmin && userBusiness !== "both"
    ? userBusiness
    : (activeBusiness === "all" ? "both" : activeBusiness);

  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [businessType, setBusinessType] = useState(defaultBusiness);
  const [status, setStatus] = useState("Active");
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);

  useEffect(() => {
    if (!id && isSuperAdmin) {
      toast.error("সুপার এডমিন নিজে গোডাউন তৈরি করেন না। প্রতিটি ক্লায়েন্ট এডমিন নিজস্ব ড্যাশবোর্ড থেকে গোডাউন তৈরি করবেন।");
      navigate("/warehouses");
    }
  }, [id, isSuperAdmin, navigate]);

  useEffect(() => {
    if (id) {
      setFetching(true);
      axiosInstance
        .get(`/warehouses/${id}`)
        .then((res) => {
          if (res.data?.success) {
            const wh = res.data.data;
            setName(wh.name || wh.warehouseName || "");
            setMobile(wh.mobile || "");
            setEmail(wh.email || "");
            setAddress(wh.address || "");
            setBusinessType(wh.businessType || "both");
            setStatus(wh.status || "Active");
          }
        })
        .catch(() => {
          toast.error("গুদামের তথ্য লোড করা যায়নি");
          navigate("/warehouses");
        })
        .finally(() => setFetching(false));
    }
  }, [id, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("অনুগ্রহ করে গুদামের নাম লিখুন (Warehouse Name is required)");
      return;
    }

    const finalBusiness = !isSuperAdmin && userBusiness !== "both" ? userBusiness : businessType;
    setLoading(true);
    try {
      if (id) {
        await axiosInstance.put(`/warehouses/${id}`, {
          name: name.trim(),
          warehouseName: name.trim(),
          mobile: mobile.trim(),
          email: email.trim(),
          address: address.trim(),
          businessType: finalBusiness,
          status,
        });
        toast.success("গুদাম সফলভাবে আপডেট করা হয়েছে");
      } else {
        await axiosInstance.post("/warehouses", {
          name: name.trim(),
          warehouseName: name.trim(),
          mobile: mobile.trim(),
          email: email.trim(),
          address: address.trim(),
          businessType: finalBusiness,
          status,
        });
        toast.success("নতুন গুদাম সফলভাবে তৈরি হয়েছে");
      }
      navigate("/warehouses");
    } catch (err) {
      toast.error(err.response?.data?.message || "গুদাম সংরক্ষণ ব্যর্থ হয়েছে");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <ERPPageHeader
        title={id ? "গুদাম এডিট (Update Warehouse)" : "নতুন গুদাম যোগ (New Warehouse)"}
        subtitle="গুদাম ও শাখা সংক্রান্ত সঠিক তথ্য পূরণ করুন"
        breadcrumbs={[
          { label: "গুদাম তালিকা", path: "/warehouses" },
          { label: id ? "গুদাম আপডেট" : "নতুন গুদাম" },
        ]}
      />

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 border-t-4 border-t-[#00a2d3] overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200">
          <h2 className="text-sm font-semibold text-gray-700">
            গুদামের তথ্য পূরণ করুন (Enter Valid Information)
          </h2>
        </div>

        {fetching ? (
          <div className="p-8 text-center text-gray-500">
            <div className="w-5 h-5 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin inline-block mr-2" />
            গুদামের তথ্য লোড হচ্ছে...
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="p-6 space-y-5 max-w-3xl">
            {/* Warehouse Name */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <label className="md:col-span-3 text-xs md:text-sm font-bold text-gray-700 text-left md:text-right">
                গুদামের নাম (Name)<span className="text-rose-500">*</span>
              </label>
              <div className="md:col-span-8">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="যেমন: প্রধান গুদাম, ফিড গোডাউন বা সাভার ডিপো"
                  className="w-full px-3.5 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 outline-none transition"
                />
              </div>
            </div>

            {/* Mobile */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <label className="md:col-span-3 text-xs md:text-sm font-bold text-gray-700 text-left md:text-right">
                মোবাইল নাম্বার (Mobile)
              </label>
              <div className="md:col-span-8">
                <input
                  type="text"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="যেমন: 017xxxxxxxx"
                  className="w-full px-3.5 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 outline-none transition"
                />
              </div>
            </div>

            {/* Email */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <label className="md:col-span-3 text-xs md:text-sm font-bold text-gray-700 text-left md:text-right">
                ইমেইল (Email)
              </label>
              <div className="md:col-span-8">
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ঐচ্ছিক (যেমন: warehouse@gmail.com)"
                  className="w-full px-3.5 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 outline-none transition"
                />
              </div>
            </div>

            {/* Address */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
              <label className="md:col-span-3 text-xs md:text-sm font-bold text-gray-700 text-left md:text-right pt-2">
                ঠিকানা (Address)
              </label>
              <div className="md:col-span-8">
                <textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="গুদামের ঠিকানা ও অবস্থান..."
                  className="w-full px-3.5 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 focus:border-cyan-500 outline-none transition"
                />
              </div>
            </div>

            {/* Business Assignment */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <label className="md:col-span-3 text-xs md:text-sm font-bold text-gray-700 text-left md:text-right">
                ব্যবসার ধরন
              </label>
              <div className="md:col-span-8 flex flex-wrap items-center gap-4 text-xs md:text-sm">
                {(isSuperAdmin || userBusiness === "both" || userBusiness === "poultry") && (
                  <label className="inline-flex items-center space-x-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="businessType"
                      value="poultry"
                      checked={businessType === "poultry"}
                      onChange={(e) => setBusinessType(e.target.value)}
                      disabled={!isSuperAdmin && userBusiness !== "both"}
                      className="text-amber-500 focus:ring-amber-400"
                    />
                    <span className="font-medium text-gray-700">🐔 Poultry (পোল্ট্রি)</span>
                  </label>
                )}
                {(isSuperAdmin || userBusiness === "both" || userBusiness === "medicine") && (
                  <label className="inline-flex items-center space-x-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="businessType"
                      value="medicine"
                      checked={businessType === "medicine"}
                      onChange={(e) => setBusinessType(e.target.value)}
                      disabled={!isSuperAdmin && userBusiness !== "both"}
                      className="text-sky-500 focus:ring-sky-400"
                    />
                    <span className="font-medium text-gray-700">💊 Medicine (ওষুধ)</span>
                  </label>
                )}
                {(isSuperAdmin || userBusiness === "both") && (
                  <label className="inline-flex items-center space-x-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="businessType"
                      value="both"
                      checked={businessType === "both"}
                      onChange={(e) => setBusinessType(e.target.value)}
                      className="text-emerald-500 focus:ring-emerald-400"
                    />
                    <span className="font-medium text-gray-700">🏢 Both (উভয় ব্যবসা)</span>
                  </label>
                )}
                {!isSuperAdmin && userBusiness !== "both" && (
                  <span className="text-[11px] text-amber-600 font-medium">
                    (🔒 আপনার কোম্পানি শুধুমাত্র {userBusiness === "poultry" ? "পোল্ট্রি" : "ওষুধ"} ব্যবসার জন্য নির্ধারিত)
                  </span>
                )}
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
                to="/warehouses"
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

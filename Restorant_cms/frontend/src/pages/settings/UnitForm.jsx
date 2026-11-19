import React, { useState, useEffect } from "react";
import { getUserBusinessScope } from "../../hooks/useBusinessScope.js";
import { useNavigate, useParams, Link } from "react-router-dom";
import { useSelector } from "react-redux";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import axiosInstance from "../../api/axiosInstance.js";
import toast from "react-hot-toast";
import CompanySelect from "../../components/common/CompanySelect.jsx";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import { isSuperAdminUser } from "../../utils/roles.js";

export default function UnitForm() {
  const { id } = useParams();
  // Company of a NEW record: the Super Admin chooses it (one company = pre-selected); others: their own
  const { isSuperAdmin: chooseCompany } = useWarehouseScope();
  const [companyId, setCompanyId] = useState("");
  const navigate = useNavigate();
  const { activeBusiness } = useSelector((state) => state.business);
  const { user: currentUser } = useSelector((state) => state.auth);

  const isSuperAdmin = isSuperAdminUser(currentUser); // role name only
  const userBusiness = getUserBusinessScope(currentUser); // Managers inherit their Admin's business
  const defaultBusiness = !isSuperAdmin && userBusiness !== "both"
    ? userBusiness
    : (activeBusiness === "all" ? "both" : activeBusiness);

  const [name, setName] = useState("");
  const [shortName, setShortName] = useState("");
  const [description, setDescription] = useState("");
  const [businessType, setBusinessType] = useState(defaultBusiness);
  const [status, setStatus] = useState("Active");
  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(false);

  useEffect(() => {
    if (id) {
      setFetching(true);
      axiosInstance
        .get(`/units/${id}`)
        .then((res) => {
          if (res.data?.success) {
            const u = res.data.data;
            setName(u.name || "");
            setShortName(u.shortName || "");
            setDescription(u.description || "");
            setBusinessType(u.businessType || "both");
            setStatus(u.status || "Active");
          }
        })
        .catch(() => {
          toast.error("পরিমাপ এককের তথ্য পাওয়া যায়নি");
          navigate("/settings/units");
        })
        .finally(() => setFetching(false));
    }
  }, [id, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (chooseCompany && !id && !companyId) {
      toast.error("কোম্পানি নির্বাচন করুন (Please select a company)");
      return;
    }
    if (!name.trim()) {
      toast.error("পরিমাপ এককের নাম লিখুন (Unit Name is required)");
      return;
    }

    const finalBusiness = !isSuperAdmin && userBusiness !== "both" ? userBusiness : businessType;
    const finalShortName = shortName.trim() || name.trim();
    setLoading(true);
    try {
      if (id) {
        await axiosInstance.put(`/units/${id}`, {
          name: name.trim(),
          shortName: finalShortName,
          description: description.trim(),
          businessType: finalBusiness,
          status,
        });
        toast.success("পরিমাপ একক সফলভাবে আপডেট হয়েছে");
      } else {
        await axiosInstance.post("/units", {
          adminId: companyId || undefined,
          name: name.trim(),
          shortName: finalShortName,
          description: description.trim(),
          businessType: finalBusiness,
          status,
        });
        toast.success("নতুন পরিমাপ একক সফলভাবে তৈরি হয়েছে");
      }
      navigate("/settings/units");
    } catch (err) {
      toast.error(err.response?.data?.message || "সংরক্ষণ ব্যর্থ হয়েছে");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <ERPPageHeader
        title={id ? "পরিমাপ একক এডিট" : "নতুন পরিমাপ একক"}
        subtitle="সঠিক তথ্য পূরণ করুন"
        breadcrumbs={[
          { label: "একক তালিকা", path: "/settings/units" },
          { label: id ? "আপডেট" : "নতুন একক" },
        ]}
      />

      <div className="bg-white rounded-lg shadow-sm border border-gray-200 border-t-4 border-t-[#00a2d3] overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200">
          <h2 className="text-sm font-semibold text-gray-700">
            পরিমাপ এককের তথ্য লিখুন (Enter Valid Data)
          </h2>
        </div>

        {fetching ? (
          <div className="p-8 text-center text-gray-500">
            <div className="w-5 h-5 border-2 border-cyan-500 border-t-transparent rounded-full animate-spin inline-block mr-2" />
            তথ্য লোড হচ্ছে...
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="p-6 space-y-6 max-w-3xl">
            {!id && <CompanySelect value={companyId} onChange={setCompanyId} />}
            {/* Unit Name */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              <label className="md:col-span-3 text-xs md:text-sm font-bold text-gray-700 text-left md:text-right">
                এককের নাম (Unit Name)<span className="text-rose-500">*</span>
              </label>
              <div className="md:col-span-8">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="যেমন: বস্তা, কেজি, পিস, লিটার, মিলিগ্রাম"
                  className="w-full px-3.5 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 outline-none transition"
                />
              </div>
            </div>

            {/* Description */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
              <label className="md:col-span-3 text-xs md:text-sm font-bold text-gray-700 text-left md:text-right pt-2">
                বিবরণ (Description)
              </label>
              <div className="md:col-span-8">
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="একক সংক্রান্ত অতিরিক্ত তথ্য..."
                  className="w-full px-3.5 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-cyan-500 outline-none transition"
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
                    <span>🐔 পোল্ট্রি (Poultry)</span>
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
                    <span>💊 ওষুধ (Medicine)</span>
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
                    <span>🏢 উভয় ব্যবসা (Both)</span>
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
                to="/settings/units"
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

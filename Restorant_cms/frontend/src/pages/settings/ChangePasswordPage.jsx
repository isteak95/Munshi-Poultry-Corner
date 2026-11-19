import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import { changePassword } from "../../store/slices/settingsSlice.js";
import toast from "react-hot-toast";
import { Lock, Save, KeyRound } from "lucide-react";

export default function ChangePasswordPage() {
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const [formData, setFormData] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.currentPassword) {
      toast.error("বর্তমান পাসওয়ার্ড প্রদান করুন (Current password is required)");
      return;
    }
    if (!formData.newPassword || formData.newPassword.length < 6) {
      toast.error("নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে (Minimum 6 characters)");
      return;
    }
    if (formData.newPassword !== formData.confirmPassword) {
      toast.error("নতুন পাসওয়ার্ড ও নিশ্চিতকরণ পাসওয়ার্ড মিলছে না (Passwords do not match)");
      return;
    }

    setLoading(true);
    try {
      await dispatch(changePassword(formData)).unwrap();
      toast.success("পাসওয়ার্ড সফলভাবে পরিবর্তন করা হয়েছে!");
      setFormData({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
      });
    } catch (err) {
      toast.error(err || "পাসওয়ার্ড পরিবর্তন ব্যর্থ হয়েছে");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 max-w-xl">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
          <KeyRound className="w-5 h-5 text-[#3c8dbc]" />
          পাসওয়ার্ড পরিবর্তন (Change Password)
        </h1>
        <p className="text-xs text-gray-500">
          আপনার একাউন্টের নিরাপত্তা নিশ্চিত করতে পাসওয়ার্ড পরিবর্তন করুন
        </p>
      </div>

      {/* Main Card */}
      <div className="bg-white border border-gray-200 rounded-lg shadow-xs overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-200 bg-gray-50/70 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-800">নিরাপত্তা ও ক্রেডেনশিয়াল</h2>
          <span className="text-xs text-gray-400">* আবশ্যক তথ্য</span>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
          {/* Current Password */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              বর্তমান পাসওয়ার্ড <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
              <input
                type="password"
                name="currentPassword"
                value={formData.currentPassword}
                onChange={handleChange}
                placeholder="বর্তমান পাসওয়ার্ড লিখুন"
                className="w-full pl-9 pr-3 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
              />
            </div>
          </div>

          {/* New Password */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর) <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
              <input
                type="password"
                name="newPassword"
                value={formData.newPassword}
                onChange={handleChange}
                placeholder="নতুন পাসওয়ার্ড লিখুন"
                className="w-full pl-9 pr-3 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
              />
            </div>
          </div>

          {/* Confirm New Password */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              নতুন পাসওয়ার্ড নিশ্চিত করুন <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
              <input
                type="password"
                name="confirmPassword"
                value={formData.confirmPassword}
                onChange={handleChange}
                placeholder="পুনরায় নতুন পাসওয়ার্ড লিখুন"
                className="w-full pl-9 pr-3 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-gray-200 flex justify-end">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-6 py-2 bg-[#00a65a] hover:bg-[#008d4c] text-white text-xs md:text-sm font-semibold rounded shadow-xs transition disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{loading ? "পরিবর্তন হচ্ছে..." : "পাসওয়ার্ড আপডেট করুন"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import { LogIn, Lock, Mail, Store, Eye, EyeOff } from "lucide-react";
import axiosInstance from "../../api/axiosInstance.js";
import { loginSuccess } from "../../store/slices/authSlice.js";
import toast from "react-hot-toast";
import { useAppBranding } from "../../utils/branding.js";

export default function Login() {
  const brand = useAppBranding();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const dispatch = useDispatch();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email || !password) {
      toast.error("ইমেইল এবং পাসওয়ার্ড পূরণ করুন");
      return;
    }

    setLoading(true);
    try {
      const response = await axiosInstance.post("/auth/login", {
        email,
        password,
      });

      if (response.data?.success) {
        dispatch(loginSuccess(response.data.data));
        toast.success("স্বাগতম! সফলভাবে লগইন হয়েছে");
        navigate("/dashboard");
      } else {
        toast.error(response.data?.message || "Login failed");
      }
    } catch (err) {
      toast.error(
        err.response?.data?.message || err.message || "লগইন ব্যর্থ হয়েছে! ক্রেডেনশিয়াল চেক করুন"
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#ecf0f5] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-md shadow-md overflow-hidden border border-[#d2d6de]">
        {/* Header Banner */}
        <div className="bg-[#3c8dbc] px-8 py-7 text-center text-white relative">
          {brand.logo ? (
            <div className="inline-flex p-1.5 bg-white rounded-lg mb-2 shadow-xs">
              <img src={brand.logo} alt="" className="h-14 w-auto max-w-[160px] object-contain" />
            </div>
          ) : (
            <div className="inline-flex p-3 bg-white/10 rounded-lg mb-2 shadow-xs">
              <Store className="w-8 h-8 text-white" />
            </div>
          )}
          <h1 className="text-2xl font-bold tracking-tight break-words">{brand.appName || "Billing Book ERP"}</h1>
          <p className="text-xs text-white/90 mt-1 font-medium break-words">
            {brand.appTagline || "Poultry & Medicine Business Management System"}
          </p>
        </div>

        {/* Login Form */}
        <div className="p-8">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Email Address
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                  <Mail className="w-4 h-4" />
                </div>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  autoComplete="username"
                  required
                  className="w-full pl-10 pr-4 py-2 text-sm bg-white border border-[#d2d6de] rounded focus:ring-1 focus:ring-[#3c8dbc] focus:border-[#3c8dbc] outline-none transition"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                  autoComplete="current-password"
                  required
                  className="w-full pl-10 pr-11 py-2 text-sm bg-white border border-[#d2d6de] rounded focus:ring-1 focus:ring-[#3c8dbc] focus:border-[#3c8dbc] outline-none transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  title={showPassword ? "Hide password" : "Show password"}
                  className="absolute inset-y-0 right-0 px-3 flex items-center text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-[#00a65a] hover:bg-[#008d4c] text-white font-semibold rounded shadow-xs transition-all flex items-center justify-center space-x-2 disabled:opacity-50 text-sm"
            >
              <LogIn className="w-4 h-4" />
              <span>{loading ? "লগইন হচ্ছে..." : "Sign In to ERP"}</span>
            </button>
          </form>

        </div>
      </div>
    </div>
  );
}

import { getUserBusinessScope } from "../../hooks/useBusinessScope.js";
import React, { useState, useEffect } from "react";
import { useSelector, useDispatch } from "react-redux";
import { Link, useNavigate } from "react-router-dom";
import {
  Menu,
  Plus,
  LogOut,
  User,
  Building2,
  Pill,
  ChevronDown,
  ShoppingCart,
  PackagePlus,
  UserPlus,
  Truck,
  Box,
  Globe,
} from "lucide-react";
import { setActiveBusiness } from "../../store/slices/businessSlice.js";
import { logoutUser } from "../../store/slices/authSlice.js";
import axiosInstance from "../../api/axiosInstance.js";
import toast from "react-hot-toast";
import { useLanguage } from "../../context/LanguageContext.jsx";
import usePermissions from "../../hooks/usePermissions.js";
import { isSuperAdminUser } from "../../utils/roles.js";

export default function Topbar({ sidebarOpen, setSidebarOpen }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { user } = useSelector((state) => state.auth);
  const { activeBusiness } = useSelector((state) => state.business);
  const { lang, setLang, toggleLang, t, isBn } = useLanguage();
  const { can } = usePermissions();

  const [userDropdown, setUserDropdown] = useState(false);
  const [quickAddDropdown, setQuickAddDropdown] = useState(false);

  const isSuperAdmin = isSuperAdminUser(user); // role name only
  const userBusiness = getUserBusinessScope(user); // Managers inherit their Admin's business
  const hasMultipleBusinesses = isSuperAdmin || userBusiness === "both";

  useEffect(() => {
    if (!hasMultipleBusinesses && userBusiness && activeBusiness !== userBusiness) {
      dispatch(setActiveBusiness(userBusiness));
    }
  }, [hasMultipleBusinesses, userBusiness, activeBusiness, dispatch]);

  const handleBusinessChange = (type) => {
    dispatch(setActiveBusiness(type));
    toast.success(
      type === "poultry"
        ? isBn
          ? "পোল্ট্রি ব্যবসা চালু হয়েছে"
          : "Poultry business mode active"
        : type === "medicine"
        ? isBn
          ? "ওষুধের ব্যবসা চালু হয়েছে"
          : "Medicine business mode active"
        : isBn
        ? "সব ব্যবসা এক নজরে"
        : "All businesses active",
      { icon: type === "poultry" ? "🐔" : type === "medicine" ? "💊" : "🏢" }
    );
  };

  const handleLogout = async () => {
    try {
      await axiosInstance.post("/auth/logout");
    } catch {
      // ignore
    } finally {
      dispatch(logoutUser());
      toast.success(isBn ? "সফলভাবে লগআউট হয়েছে" : "Logged out successfully");
      navigate("/login");
    }
  };

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-1.5 h-16 px-2 sm:px-4 bg-[#3c8dbc] text-white shadow-xs">
      {/* Left controls */}
      <div className="flex items-center space-x-2 sm:space-x-3">
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="p-2 rounded bg-black/10 hover:bg-black/20 text-white transition-colors cursor-pointer"
          title={t("nav.toggleSidebar")}
          aria-label="Toggle Sidebar"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Quick Add Dropdown */}
        {(can("sales", "add") || can("purchases", "add") || can("customers", "add") || can("suppliers", "add") || can("items", "add")) && (
          <div className="relative">
            <button
              onClick={() => setQuickAddDropdown(!quickAddDropdown)}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded bg-[#00a65a] hover:bg-[#008d4c] text-white font-medium shadow-xs transition-colors text-xs sm:text-sm cursor-pointer"
              title={t("nav.quickAction")}
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">
                {isBn ? "নতুন ভাউচার" : "New Voucher"}
              </span>
            </button>

            {quickAddDropdown && (
              <div
                className="absolute left-0 mt-2 w-56 bg-white rounded shadow-xl py-1 z-50 text-gray-800 border border-gray-200"
                onClick={() => setQuickAddDropdown(false)}
              >
                <div className="px-3 py-1.5 text-xs font-bold text-gray-500 uppercase tracking-wider border-b border-gray-100">
                  {isBn ? "দ্রুত তৈরি করুন" : "Quick Shortcuts"}
                </div>
                {can("sales", "add") && (
                  <Link
                    to="/sales/create"
                    className="flex items-center px-4 py-2 text-sm hover:bg-gray-50 text-gray-700 hover:text-[#3c8dbc]"
                  >
                    <ShoppingCart className="w-4 h-4 mr-2.5 text-[#00a65a]" />{" "}
                    {isBn ? "নতুন বিক্রির মেমো" : "New Sale Memo"}
                  </Link>
                )}
                {can("purchases", "add") && (
                  <Link
                    to="/purchases/create"
                    className="flex items-center px-4 py-2 text-sm hover:bg-gray-50 text-gray-700 hover:text-[#3c8dbc]"
                  >
                    <PackagePlus className="w-4 h-4 mr-2.5 text-[#00c0ef]" />{" "}
                    {isBn ? "নতুন কেনার চালান" : "New Purchase"}
                  </Link>
                )}
                {can("customers", "add") && (
                  <Link
                    to="/customers/create"
                    className="flex items-center px-4 py-2 text-sm hover:bg-gray-50 text-gray-700 hover:text-[#3c8dbc]"
                  >
                    <UserPlus className="w-4 h-4 mr-2.5 text-[#3c8dbc]" />{" "}
                    {isBn ? "নতুন কাস্টমার যোগ" : "Add New Customer"}
                  </Link>
                )}
                {can("suppliers", "add") && (
                  <Link
                    to="/suppliers/create"
                    className="flex items-center px-4 py-2 text-sm hover:bg-gray-50 text-gray-700 hover:text-[#3c8dbc]"
                  >
                    <Truck className="w-4 h-4 mr-2.5 text-[#f39c12]" />{" "}
                    {isBn ? "নতুন মহাজন যোগ" : "Add New Supplier"}
                  </Link>
                )}
                {can("items", "add") && (
                  <Link
                    to="/items/create"
                    className="flex items-center px-4 py-2 text-sm hover:bg-gray-50 text-gray-700 hover:text-[#3c8dbc]"
                  >
                    <Box className="w-4 h-4 mr-2.5 text-gray-600" />{" "}
                    {isBn ? "নতুন পণ্য যোগ" : "Add New Product"}
                  </Link>
                )}
              </div>
            )}
          </div>
        )}

        {/* Quick + Sales Button */}
        {can("sales", "add") && (
          <Link
            to="/sales/create"
            className="hidden md:flex items-center space-x-1 px-2.5 py-1.5 rounded bg-[#00a65a] hover:bg-[#008d4c] text-white text-xs font-semibold shadow-xs transition-colors"
            title={isBn ? "নতুন বিক্রির মেমো" : "Create New Sale"}
          >
            <ShoppingCart className="w-3.5 h-3.5 mr-1" />
            <span>{isBn ? "+ বিক্রি" : "+ Sale"}</span>
          </Link>
        )}

        {/* Quick + Purchase Button */}
        {can("purchases", "add") && (
          <Link
            to="/purchases/create"
            className="hidden lg:flex items-center space-x-1 px-2.5 py-1.5 rounded bg-black/20 hover:bg-black/30 text-white text-xs font-semibold shadow-xs transition-colors"
            title={isBn ? "নতুন কেনার চালান" : "Add Purchase"}
          >
            <PackagePlus className="w-3.5 h-3.5 mr-1" />
            <span>{isBn ? "+ ক্রয়" : "+ Buy"}</span>
          </Link>
        )}
      </div>

      {/* Center: Multi-Business Switcher or Fixed Business Badge */}
      {hasMultipleBusinesses ? (
        <div className="flex items-center bg-black/20 p-1 rounded border border-white/15 shadow-inner">
          <button
            type="button"
            onClick={() => handleBusinessChange("poultry")}
            className={`flex items-center space-x-1 px-2 sm:px-3 py-1 rounded text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
              activeBusiness === "poultry"
                ? "bg-white text-[#3c8dbc] shadow-xs font-bold"
                : "text-white/80 hover:text-white hover:bg-white/10"
            }`}
          >
            <span>🐔</span>
            <span className="hidden sm:inline">
              {isBn ? "পোল্ট্রি" : "Poultry"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleBusinessChange("medicine")}
            className={`flex items-center space-x-1 px-2 sm:px-3 py-1 rounded text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
              activeBusiness === "medicine"
                ? "bg-white text-[#3c8dbc] shadow-xs font-bold"
                : "text-white/80 hover:text-white hover:bg-white/10"
            }`}
          >
            <Pill className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {isBn ? "মেডিসিন" : "Medicine"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleBusinessChange("all")}
            className={`flex items-center space-x-1 px-2 sm:px-3 py-1 rounded text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
              activeBusiness === "all"
                ? "bg-white text-[#3c8dbc] shadow-xs font-bold"
                : "text-white/80 hover:text-white hover:bg-white/10"
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {isBn ? "সব ব্যবসা" : "All Business"}
            </span>
            <span className="sm:hidden">
              {isBn ? "সব" : "All"}
            </span>
          </button>
        </div>
      ) : (
        <div className="flex items-center space-x-1.5 px-2 sm:px-3 py-1.5 rounded bg-black/20 border border-white/15 text-white text-xs sm:text-sm font-bold shadow-inner">
          <span>{userBusiness === "poultry" ? "🐔" : "💊"}</span>
          <span className="hidden sm:inline">
            {userBusiness === "poultry"
              ? isBn
                ? "পোল্ট্রি ব্যবসা"
                : "Poultry Business"
              : isBn
              ? "ওষুধের ব্যবসা"
              : "Medicine Business"}
          </span>
        </div>
      )}

      {/* Right controls: Language Switcher & User Profile */}
      <div className="flex items-center space-x-1.5 sm:space-x-3 shrink-0">
        {/* Prominent High-Contrast Global Language Switcher Pill */}
        <div className="flex items-center bg-black/25 p-0.5 rounded-full border border-white/20 shadow-xs">
          <button
            type="button"
            onClick={() => setLang("bn")}
            className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
              isBn
                ? "bg-emerald-500 text-white shadow-xs"
                : "text-white/70 hover:text-white"
            }`}
            title="বাংলা ভাষায় পরিবর্তন করুন"
          >
            <span>🇧🇩</span>
            <span className="tracking-wide hidden sm:inline">বাংলা</span>
          </button>
          <button
            type="button"
            onClick={() => setLang("en")}
            className={`flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-full text-xs font-bold transition-all cursor-pointer ${
              !isBn
                ? "bg-emerald-500 text-white shadow-xs"
                : "text-white/70 hover:text-white"
            }`}
            title="Switch to English language"
          >
            <span>🇬🇧</span>
            <span className="tracking-wide hidden sm:inline">EN</span>
          </button>
        </div>

        {/* User profile dropdown */}
        <div className="relative">
          <button
            onClick={() => setUserDropdown(!userDropdown)}
            className="flex items-center space-x-2 p-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
          >
            <div className="w-8 h-8 rounded-full overflow-hidden bg-emerald-500 flex items-center justify-center text-white font-bold text-sm shadow ring-1 ring-white/30">
              {user?.profileImage || user?.avatar ? (
                <img
                  src={user.profileImage || user.avatar}
                  alt={user.name || "User"}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span>{user?.name ? user.name.charAt(0).toUpperCase() : "A"}</span>
              )}
            </div>
            <div className="hidden lg:flex flex-col text-left">
              <span className="text-xs font-semibold leading-tight text-white flex items-center gap-1.5">
                {user?.name || "Admin"}
                {user?.roleName === "Super Admin" && (
                  <span className="text-[9px] bg-amber-400 text-amber-950 font-bold px-1 py-0.2 rounded shadow-xs uppercase tracking-wider">
                    Super
                  </span>
                )}
              </span>
              <span className="text-[11px] text-white/80">
                {user?.roleName || "Admin"}
              </span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-white/70 hidden sm:block" />
          </button>

          {/* User Menu Dropdown */}
          {userDropdown && (
            <div className="fixed inset-0 z-40" onClick={() => setUserDropdown(false)} aria-hidden="true" />
          )}
          {userDropdown && (
            <div
              className="fixed right-2 top-[60px] w-56 max-w-[calc(100vw-1rem)] sm:absolute sm:right-0 sm:top-full sm:mt-2 bg-white rounded-lg shadow-xl py-1 z-50 text-gray-800 border border-gray-100"
              onClick={() => setUserDropdown(false)}
            >
              <div className="px-4 py-2 border-b border-gray-100">
                <p className="text-xs text-gray-400">
                  {isBn ? "লগইন আছেন:" : "Signed in as:"}
                </p>
                <p className="text-sm font-semibold text-gray-900 truncate">
                  {user?.email || ""}
                </p>
              </div>

              {isSuperAdminUser(user) ? (
                <Link
                  to="/settings/branding"
                  className="flex items-center px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                >
                  <User className="w-4 h-4 mr-2 text-gray-500" />{" "}
                  {isBn ? "মেমো ও ব্র্যান্ডিং সেটিংস" : "Memo & Branding"}
                </Link>
              ) : (
                <Link
                  to="/settings/password"
                  className="flex items-center px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                >
                  <User className="w-4 h-4 mr-2 text-gray-500" />{" "}
                  {isBn ? "পাসওয়ার্ড পরিবর্তন" : "Change Password"}
                </Link>
              )}

              <button
                onClick={handleLogout}
                className="w-full flex items-center px-4 py-2 text-sm text-rose-600 hover:bg-rose-50 font-medium cursor-pointer"
              >
                <LogOut className="w-4 h-4 mr-2" />{" "}
                {isBn ? "লগআউট" : "Log Out"}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

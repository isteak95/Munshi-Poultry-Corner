import React, { useState, useEffect } from "react";
import { Outlet, useLocation } from "react-router-dom";
import Sidebar from "./Sidebar.jsx";
import Topbar from "./Topbar.jsx";
import { useSelector } from "react-redux";
import { useAppBranding, loadMemoBrands } from "../../utils/branding.js";

export default function MasterLayout() {
  // Desktop default open, mobile default closed
  const [sidebarOpen, setSidebarOpen] = useState(
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );
  const location = useLocation();
  const brand = useAppBranding();
  const userId = useSelector((state) => state.auth?.user?._id);

  // Memo headers (own company; Super Admin: all) - needed before any memo is printed
  // refreshed on every page change and when the tab regains focus, so a header the Super Admin just
  // saved is used by the very next print (no stale copy)
  useEffect(() => {
    loadMemoBrands();
  }, [userId, location.pathname]);
  useEffect(() => {
    const onFocus = () => loadMemoBrands();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);

  // Auto-close drawer on route change on mobile/tablet screens (< 1024px)
  useEffect(() => {
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  }, [location.pathname]);

  // Adjust on window resize
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 1024) {
        setSidebarOpen(false);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  return (
    <div className="flex h-screen overflow-hidden bg-[#ecf0f5]">
      {/* Mobile Backdrop Overlay (< 1024px) */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-30 lg:hidden transition-opacity duration-300"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar overlay"
        />
      )}

      {/* Sidebar Drawer */}
      <Sidebar isOpen={sidebarOpen} setIsOpen={setSidebarOpen} />

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-300 ease-in-out pl-0 ${
          sidebarOpen ? "lg:pl-64" : "lg:pl-20"
        }`}
      >
        {/* Topbar */}
        <Topbar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} />

        {/* Dynamic Route Content */}
        <main className="flex-1 min-w-0 overflow-y-auto p-3 sm:p-4 bg-[#ecf0f5]">
          <Outlet />
        </main>

        {/* Classic Enterprise Footer matching reference */}
        <footer className="h-10 px-4 sm:px-6 bg-white border-t border-[#d2d6de] flex items-center justify-between text-xs text-gray-600 shrink-0">
          <div>
            <strong className="text-gray-800">{brand.appName || "Billing Book ERP"}</strong> &copy;{" "}
            {new Date().getFullYear()} All rights reserved.
          </div>
          <div className="text-gray-500 font-medium hidden sm:block">
            <b>Version</b> 3.0.0 (Enterprise)
          </div>
        </footer>
      </div>
    </div>
  );
}

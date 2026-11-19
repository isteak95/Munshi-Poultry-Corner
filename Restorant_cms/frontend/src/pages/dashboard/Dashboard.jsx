import React, { useState, useEffect } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import ScrollTabs from "../../components/common/ScrollTabs.jsx";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import Chart from "react-apexcharts";
import {
  Package,
  Calendar,
  FileText,
  CreditCard,
  Users,
  Truck,
  ShoppingBag,
  Receipt,
  Warehouse,
  TrendingUp,
  RefreshCw,
  Wallet,
  ShieldCheck,
  Building2,
  ArrowRight,
  Plus,
  Tag,
  Percent,
  Globe,
} from "lucide-react";
import axiosInstance from "../../api/axiosInstance.js";
import toast from "react-hot-toast";
import { useLanguage } from "../../context/LanguageContext.jsx";
import usePermissions from "../../hooks/usePermissions.js";

export default function Dashboard() {
  const { activeBusiness } = useSelector((state) => state.business);
  const { t, isBn } = useLanguage();
  const { can, user } = usePermissions();

  const [period, setPeriod] = useState("all");
  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState(null);

  // RBAC Permission checks
  const canViewSales = can("sales", "view");
  const canViewPurchases = can("purchases", "view");
  const canViewExpenses = can("expenses", "view");
  const canViewCustomers = can("customers", "view");
  const canViewSuppliers = can("suppliers", "view");
  const canViewItems = can("items", "view");
  const canViewWarehouses = can("warehouses", "view");
  const canViewAccounts = can("accounts", "view");
  const canViewCategories = can("categories", "view");
  const canViewRoles = can("roles", "view");
  const canViewTaxes = can("taxes", "view");
  // "Areas & Thanas" (Places) was removed from the menu: no dashboard shortcut either
  const canViewPlaces = false;

  const hasAnyPrimaryCards =
    canViewPurchases || canViewSales || canViewExpenses || canViewAccounts;

  const hasAnySecondary =
    canViewCustomers ||
    canViewSuppliers ||
    canViewPurchases ||
    canViewSales ||
    canViewWarehouses ||
    canViewAccounts ||
    canViewCategories ||
    canViewRoles ||
    canViewTaxes ||
    canViewPlaces;

  const hasAnyOperationalAccess =
    canViewSales ||
    canViewPurchases ||
    canViewExpenses ||
    canViewCustomers ||
    canViewSuppliers ||
    canViewItems ||
    canViewWarehouses ||
    canViewAccounts ||
    canViewCategories ||
    canViewRoles ||
    canViewTaxes ||
    canViewPlaces;

  const fetchDashboardStats = async () => {
    try {
      setLoading(true);
      const res = await axiosInstance.get("/dashboard/stats", {
        params: {
          businessType: activeBusiness,
          period,
        },
      });
      if (res.data?.success) {
        setDashboardData(res.data.data);
      }
    } catch (err) {
      toast.error(
        err.response?.data?.message ||
          (isBn
            ? "ড্যাশবোর্ড ডেটা লোড করতে সমস্যা হয়েছে"
            : "Failed to load dashboard data")
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardStats();
  }, [activeBusiness, period]);

  const formatCurrency = (val) => {
    return `৳ ${(Number(val) || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return "-";
    const d = new Date(dateStr);
    return `${d.getDate().toString().padStart(2, "0")}-${(d.getMonth() + 1)
      .toString()
      .padStart(2, "0")}-${d.getFullYear()}`;
  };

  // ApexCharts Config for Bar Chart
  const rawSeries = dashboardData?.charts?.barChart?.series || [];
  const barChartSeries = rawSeries
    .filter((s) => {
      const nameLower = (s.name || "").toLowerCase();
      if (nameLower.includes("purchase")) return canViewPurchases;
      if (nameLower.includes("sale")) return canViewSales;
      if (nameLower.includes("expense")) return canViewExpenses;
      return true;
    })
    .map((s) => ({
      ...s,
      originalName: s.name,
      name:
        s.name === "Purchase"
          ? isBn ? "ক্রয় (Purchase)" : "Purchase"
          : s.name === "Sales"
          ? isBn ? "বিক্রয় (Sales)" : "Sales"
          : isBn ? "খরচ (Expense)" : "Expense",
    }));

  const seriesColors = barChartSeries.map((s) => {
    const orig = (s.originalName || s.name || "").toLowerCase();
    if (orig.includes("purchase") || orig.includes("ক্রয়")) return "#00c0ef";
    if (orig.includes("sale") || orig.includes("বিক্রয়")) return "#00a65a";
    if (orig.includes("expense") || orig.includes("খরচ")) return "#dd4b39";
    return "#3c8dbc";
  });

  const barChartOptions = {
    chart: {
      type: "bar",
      height: 320,
      toolbar: { show: false },
      fontFamily: "inherit",
    },
    plotOptions: {
      bar: {
        horizontal: false,
        columnWidth: "45%",
        borderRadius: 3,
      },
    },
    dataLabels: { enabled: false },
    stroke: { show: true, width: 2, colors: ["transparent"] },
    xaxis: {
      categories: dashboardData?.charts?.barChart?.categories?.length
        ? dashboardData.charts.barChart.categories
        : ["Jan", "Feb", "Mar", "Apr", "May", "Jun"],
      labels: {
        style: { colors: "#6b7280", fontSize: "11px" },
      },
    },
    yaxis: {
      labels: {
        style: { colors: "#6b7280", fontSize: "11px" },
        formatter: (val) => `৳ ${Number(val).toLocaleString()}`,
      },
    },
    colors: seriesColors.length ? seriesColors : ["#00c0ef", "#00a65a", "#dd4b39"],
    fill: { opacity: 1 },
    tooltip: {
      y: {
        formatter: (val) => `৳ ${Number(val).toLocaleString()}`,
      },
    },
    grid: {
      borderColor: "#e9ecef",
      strokeDashArray: 3,
    },
  };

  const canShowBarChart =
    (canViewPurchases || canViewSales || canViewExpenses) &&
    barChartSeries.length > 0;

  // ApexCharts Config for Donut / Pie Chart
  const pieChartLabels = dashboardData?.charts?.pieChart?.labels || [];
  const pieChartSeries = dashboardData?.charts?.pieChart?.series || [];
  const canShowTrending =
    (canViewSales || canViewItems) &&
    pieChartSeries.length > 0 &&
    pieChartSeries.some((val) => Number(val) > 0);

  const pieChartOptions = {
    chart: {
      type: "donut",
      height: 320,
      fontFamily: "inherit",
    },
    labels: pieChartLabels.length
      ? pieChartLabels
      : [isBn ? "কোনো তথ্য নেই" : "No items yet"],
    colors: ["#38bdf8", "#818cf8", "#4ade80", "#fbbf24", "#f43f5e", "#a855f7"],
    legend: {
      position: "bottom",
      fontSize: "11px",
      labels: { colors: "#4b5563" },
      markers: { radius: 3 },
    },
    dataLabels: { enabled: true },
    plotOptions: {
      pie: {
        donut: {
          size: "60%",
          labels: {
            show: true,
            total: {
              show: true,
              label: isBn ? "সেরা পণ্য" : "Top Items",
              color: "#374151",
              formatter: () => (isBn ? "জনপ্রিয়" : "Trending"),
            },
          },
        },
      },
    },
    tooltip: {
      y: {
        formatter: (val) => `৳ ${Number(val).toLocaleString()}`,
      },
    },
  };

  const summary = dashboardData?.summaryCards || {};
  const accountsList = dashboardData?.accountSummary?.accounts || [];

  const periodLabels = {
    today: isBn ? "আজ" : "Today",
    weekly: isBn ? "সাপ্তাহিক" : "Weekly",
    monthly: isBn ? "মাসিক" : "Monthly",
    yearly: isBn ? "বাৎসরিক" : "Yearly",
    all: isBn ? "সর্বমোট" : "All Time",
  };

  return (
    <div className="space-y-6">
      {/* Dashboard Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-gray-200">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl font-bold text-gray-800 tracking-tight">
              {isBn ? "হিসাবের ড্যাশবোর্ড" : "Dashboard"}
            </h1>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider ${
                activeBusiness === "poultry"
                  ? "bg-amber-100 text-amber-800 border border-amber-300"
                  : activeBusiness === "medicine"
                  ? "bg-sky-100 text-sky-800 border border-sky-300"
                  : "bg-emerald-100 text-emerald-800 border border-emerald-300"
              }`}
            >
              {activeBusiness === "poultry"
                ? isBn ? "🐔 পোল্ট্রি ব্যবসা" : "🐔 Poultry Business"
                : activeBusiness === "medicine"
                ? isBn ? "💊 ওষুধের ব্যবসা" : "💊 Medicine Business"
                : isBn ? "🏢 যৌথ ব্যবসা" : "🏢 Combined Business Desk"}
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            {isBn
              ? "দোকানের সার্বিক কার্যক্রম, আর্থিক পরিসংখ্যান ও অনুমোদিত সেকশনের একনজর বিবরণ"
              : "Overview, authorized financial aggregates & live operations desk"}
          </p>
        </div>

        {/* Time Period Filter Buttons */}
        <ScrollTabs className="gap-1 bg-white p-1 rounded-lg border border-gray-200 shadow-xs self-start sm:self-auto">
          {["today", "weekly", "monthly", "yearly", "all"].map((p) => (
            <button
              key={p}
              type="button"
              data-active={period === p}
              onClick={() => setPeriod(p)}
              className={`px-3 py-1 rounded text-xs font-medium transition-all cursor-pointer ${
                period === p
                  ? "bg-[#3c8dbc] text-white font-semibold shadow-xs"
                  : "text-gray-600 hover:bg-gray-100"
              }`}
            >
              {periodLabels[p] || p}
            </button>
          ))}
          <button
            onClick={fetchDashboardStats}
            title={isBn ? "নতুন করে আনুন" : "Refresh Data"}
            className="p-1 text-gray-400 hover:text-gray-700 rounded transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </ScrollTabs>
      </div>

      {/* Row 1: Primary Metric Cards (Filtered strictly by permission) */}
      {hasAnyPrimaryCards && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* PURCHASE DUE */}
          {canViewPurchases && (
            <div className="bg-[#00c0ef] text-white rounded-md p-5 shadow-xs flex items-center justify-between relative overflow-hidden">
              <div className="space-y-1 z-10">
                <span className="text-xs font-bold uppercase tracking-wider text-cyan-100 block">
                  {isBn ? "মহাজন বাকি (দেনা)" : "Purchase Due"}
                </span>
                <h3 className="text-2xl font-bold tracking-tight tabular-nums">
                  {formatCurrency(summary.purchaseDue || 0)}
                </h3>
                <p className="text-xs text-cyan-100 font-medium">
                  {isBn ? "কোম্পানি ও মহাজনকে দেওয়ার বাকি" : "Pending payments to vendors"}
                </p>
              </div>
              <div className="w-14 h-14 bg-black/10 rounded-lg flex items-center justify-center shrink-0">
                <Package className="w-8 h-8 text-white" />
              </div>
            </div>
          )}

          {/* SALES DUE */}
          {canViewSales && (
            <div className="bg-[#f39c12] text-white rounded-md p-5 shadow-xs flex items-center justify-between relative overflow-hidden">
              <div className="space-y-1 z-10">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-100 block">
                  {isBn ? "কাস্টমার বাকি (পাওনা)" : "Sales Due"}
                </span>
                <h3 className="text-2xl font-bold tracking-tight tabular-nums">
                  {formatCurrency(summary.salesDue || 0)}
                </h3>
                <p className="text-xs text-amber-100 font-medium">
                  {isBn ? "কাস্টমারের কাছে মোট বাকি টাকা" : "Receivables from customers"}
                </p>
              </div>
              <div className="w-14 h-14 bg-black/10 rounded-lg flex items-center justify-center shrink-0">
                <Calendar className="w-8 h-8 text-white" />
              </div>
            </div>
          )}

          {/* TOTAL SALES */}
          {canViewSales && (
            <div className="bg-[#00a65a] text-white rounded-md p-5 shadow-xs flex items-center justify-between relative overflow-hidden">
              <div className="space-y-1 z-10">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-100 block">
                  {isBn ? "মোট বিক্রি" : "Total Sales"}
                </span>
                <h3 className="text-2xl font-bold tracking-tight tabular-nums">
                  {formatCurrency(summary.totalSales || 0)}
                </h3>
                <p className="text-xs text-emerald-100 font-medium">
                  {isBn ? "মোট বিক্রি মেমোর টাকার পরিমাণ" : "Total revenue generated"}
                </p>
              </div>
              <div className="w-14 h-14 bg-black/10 rounded-lg flex items-center justify-center shrink-0">
                <FileText className="w-8 h-8 text-white" />
              </div>
            </div>
          )}

          {/* TOTAL EXPENSE */}
          {canViewExpenses && (
            <div className="bg-[#dd4b39] text-white rounded-md p-5 shadow-xs flex items-center justify-between relative overflow-hidden">
              <div className="space-y-1 z-10">
                <span className="text-xs font-bold uppercase tracking-wider text-rose-100 block">
                  {isBn ? "দোকান খরচ" : "Total Expense"}
                </span>
                <h3 className="text-2xl font-bold tracking-tight tabular-nums">
                  {formatCurrency(summary.totalExpenses || 0)}
                </h3>
                <p className="text-xs text-rose-100 font-medium">
                  {isBn ? "দোকান ও ফার্ম পরিচালনার মোট খরচ" : "Operational & farm expenses"}
                </p>
              </div>
              <div className="w-14 h-14 bg-black/10 rounded-lg flex items-center justify-center shrink-0">
                <CreditCard className="w-8 h-8 text-white" />
              </div>
            </div>
          )}

          {/* CASHBOX / BANK BALANCE (For Cashiers & Account Managers) */}
          {canViewAccounts && (
            <div className="bg-[#3c8dbc] text-white rounded-md p-5 shadow-xs flex items-center justify-between relative overflow-hidden">
              <div className="space-y-1 z-10">
                <span className="text-xs font-bold uppercase tracking-wider text-sky-100 block">
                  {isBn ? "ক্যাশ ও ব্যাংক স্থিতি" : "Cash & Bank Balance"}
                </span>
                <h3 className="text-2xl font-bold tracking-tight tabular-nums">
                  {formatCurrency(
                    dashboardData?.accountSummary?.totalBalance ??
                      summary.totalAccountBalance ??
                      0
                  )}
                </h3>
                <p className="text-xs text-sky-100 font-medium">
                  {isBn
                    ? "সক্রিয় অ্যাকাউন্টে মোট মজুত নগদ"
                    : "Total active liquid funds"}
                </p>
              </div>
              <div className="w-14 h-14 bg-black/10 rounded-lg flex items-center justify-center shrink-0">
                <Wallet className="w-8 h-8 text-white" />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Row 2: Secondary Stat Boxes (Filtered strictly by permission) */}
      {hasAnySecondary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Customers */}
          {canViewCustomers && (
            <div className="bg-white rounded-md border border-[#d2d6de] p-4 shadow-xs flex items-center space-x-4">
              <div className="w-12 h-12 rounded bg-[#00c0ef] text-white flex items-center justify-center shrink-0 shadow-xs">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-bold text-slate-800 tabular-nums">
                  {summary.totalCustomers || 0}
                </div>
                <div className="text-sm font-medium text-slate-500">
                  {isBn ? "কাস্টমার" : "Customers"}
                </div>
              </div>
            </div>
          )}

          {/* Suppliers */}
          {canViewSuppliers && (
            <div className="bg-white rounded-md border border-[#d2d6de] p-4 shadow-xs flex items-center space-x-4">
              <div className="w-12 h-12 rounded bg-[#00a65a] text-white flex items-center justify-center shrink-0 shadow-xs">
                <Truck className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-bold text-slate-800 tabular-nums">
                  {summary.totalSuppliers || 0}
                </div>
                <div className="text-sm font-medium text-slate-500">
                  {isBn ? "মহাজন / কোম্পানি" : "Suppliers"}
                </div>
              </div>
            </div>
          )}

          {/* Purchases */}
          {canViewPurchases && (
            <div className="bg-white rounded-md border border-[#d2d6de] p-4 shadow-xs flex items-center space-x-4">
              <div className="w-12 h-12 rounded bg-[#f39c12] text-white flex items-center justify-center shrink-0 shadow-xs">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-bold text-slate-800 tabular-nums">
                  {summary.totalPurchases || 0}
                </div>
                <div className="text-sm font-medium text-slate-500">
                  {isBn ? "কেনার চালান" : "Purchases"}
                </div>
              </div>
            </div>
          )}

          {/* Sales Memos */}
          {canViewSales && (
            <div className="bg-white rounded-md border border-[#d2d6de] p-4 shadow-xs flex items-center space-x-4">
              <div className="w-12 h-12 rounded bg-[#dd4b39] text-white flex items-center justify-center shrink-0 shadow-xs">
                <Receipt className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-bold text-slate-800 tabular-nums">
                  {summary.totalInvoices || 0}
                </div>
                <div className="text-sm font-medium text-slate-500">
                  {isBn ? "বিক্রির মেমো" : "Sales Memos"}
                </div>
              </div>
            </div>
          )}

          {/* Warehouses Count (When visible) */}
          {canViewWarehouses && !canViewSales && (
            <div className="bg-white rounded-md border border-[#d2d6de] p-4 shadow-xs flex items-center space-x-4">
              <div className="w-12 h-12 rounded bg-[#3c8dbc] text-white flex items-center justify-center shrink-0 shadow-xs">
                <Warehouse className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-bold text-slate-800 tabular-nums">
                  {summary.totalWarehouses || dashboardData?.warehouses?.length || 0}
                </div>
                <div className="text-sm font-medium text-slate-500">
                  {isBn ? "গুদাম / স্টোর" : "Godowns / Stores"}
                </div>
              </div>
            </div>
          )}

          {/* Accounts Count (When visible) */}
          {canViewAccounts && !canViewPurchases && (
            <div className="bg-white rounded-md border border-[#d2d6de] p-4 shadow-xs flex items-center space-x-4">
              <div className="w-12 h-12 rounded bg-[#605ca8] text-white flex items-center justify-center shrink-0 shadow-xs">
                <Building2 className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-bold text-slate-800 tabular-nums">
                  {dashboardData?.accountSummary?.accountCount ||
                    summary.totalAccounts ||
                    0}
                </div>
                <div className="text-sm font-medium text-slate-500">
                  {isBn ? "সক্রিয় হিসাবসমূহ" : "Active Accounts"}
                </div>
              </div>
            </div>
          )}

          {/* Item Categories (When authorized) */}
          {canViewCategories && !canViewSales && (
            <Link
              to="/categories"
              className="bg-white rounded-md border border-[#d2d6de] p-4 shadow-xs flex items-center space-x-4 hover:border-emerald-500 transition-colors cursor-pointer"
            >
              <div className="w-12 h-12 rounded bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Tag className="w-6 h-6" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-800">
                  {isBn ? "পণ্য বিভাগ" : "Categories"}
                </div>
                <div className="text-xs text-slate-500">
                  {isBn ? "ক্যাটাগরি তালিকা" : "Item Categories"}
                </div>
              </div>
            </Link>
          )}

          {/* Roles & Permissions (When authorized) */}
          {canViewRoles && (
            <Link
              to="/users/roles"
              className="bg-white rounded-md border border-[#d2d6de] p-4 shadow-xs flex items-center space-x-4 hover:border-blue-500 transition-colors cursor-pointer"
            >
              <div className="w-12 h-12 rounded bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-800">
                  {isBn ? "ভূমিকা ও পারমিশন" : "Roles List"}
                </div>
                <div className="text-xs text-slate-500">
                  {isBn ? "রোল তালিকা ও এক্সেস" : "Roles & Access"}
                </div>
              </div>
            </Link>
          )}

          {/* Tax Rates (When authorized) */}
          {canViewTaxes && (
            <Link
              to="/settings/tax"
              className="bg-white rounded-md border border-[#d2d6de] p-4 shadow-xs flex items-center space-x-4 hover:border-amber-500 transition-colors cursor-pointer"
            >
              <div className="w-12 h-12 rounded bg-amber-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Percent className="w-6 h-6" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-800">
                  {isBn ? "কর ও ভ্যাট" : "Tax Rates"}
                </div>
                <div className="text-xs text-slate-500">
                  {isBn ? "ট্যাক্স রেট ও গ্রুপ" : "Tax Rates & Groups"}
                </div>
              </div>
            </Link>
          )}

          {/* Places (When authorized) */}
          {canViewPlaces && (
            <Link
              to="/places/countries"
              className="bg-white rounded-md border border-[#d2d6de] p-4 shadow-xs flex items-center space-x-4 hover:border-teal-500 transition-colors cursor-pointer"
            >
              <div className="w-12 h-12 rounded bg-teal-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Globe className="w-6 h-6" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-800">
                  {isBn ? "দেশ ও এলাকা" : "Places"}
                </div>
                <div className="text-xs text-slate-500">
                  {isBn ? "দেশ ও বিভাগ তালিকা" : "Countries & States"}
                </div>
              </div>
            </Link>
          )}
        </div>
      )}

      {/* Row 3: Bar Chart + Recently Added Items */}
      {(canShowBarChart || canViewItems) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Purchase, Sales & Expense Bar Chart */}
          {canShowBarChart && (
            <div
              className={`${
                canViewItems ? "lg:col-span-8" : "lg:col-span-12"
              } bg-white rounded-md border border-[#d2d6de] shadow-xs overflow-hidden flex flex-col`}
            >
              <div className="px-5 py-3 border-b border-[#f4f4f4] flex items-center justify-between bg-white">
                <h2 className="text-base font-bold text-slate-800">
                  {isBn
                    ? "বেচাকেনা ও খরচের তুলনামূলক গ্রাফ"
                    : "Purchase, Sales & Expense Bar Chart"}
                </h2>
                <span className="text-xs text-gray-500 font-medium">
                  {isBn ? "মাসিক পর্যালোচনা" : "Monthly Overview"}
                </span>
              </div>
              <div className="p-4 flex-1">
                <Chart
                  options={barChartOptions}
                  series={barChartSeries}
                  type="bar"
                  height={320}
                />
              </div>
            </div>
          )}

          {/* Recently Added Items */}
          {canViewItems && (
            <div
              className={`${
                canShowBarChart ? "lg:col-span-4" : "lg:col-span-12"
              } bg-white rounded-md border border-[#d2d6de] shadow-xs overflow-hidden flex flex-col`}
            >
              <div className="px-5 py-3 border-b border-[#f4f4f4] flex items-center justify-between bg-white">
                <h2 className="text-base font-bold text-slate-800">
                  {isBn ? "সম্প্রতি যোগ করা পণ্য" : "Recently Added Items"}
                </h2>
                <span className="text-xs text-gray-500 font-medium">
                  {isBn ? "মজুত তালিকা" : "Inventory"}
                </span>
              </div>
              <div className="p-0 overflow-x-auto flex-1 max-h-[360px]">
                <TableScroll><table className="w-full text-left text-sm text-slate-800">
                  <thead className="bg-[#f4f6f9] text-slate-700 font-semibold border-b border-[#d2d6de]">
                    <tr>
                      <th className="px-3.5 py-2.5">#</th>
                      <th className="px-3.5 py-2.5">
                        {isBn ? "পণ্যের নাম" : "Item Name"}
                      </th>
                      <th className="px-3.5 py-2.5 text-right">
                        {isBn ? "বিক্রির দর" : "Sales Price"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f4f4f4]">
                    {dashboardData?.recentItems?.length > 0 ? (
                      dashboardData.recentItems.map((item, idx) => (
                        <tr
                          key={item._id || idx}
                          className="hover:bg-[#f9fafc] transition-colors"
                        >
                          <td className="px-3.5 py-2.5 font-medium text-gray-500">
                            {idx + 1}
                          </td>
                          <td
                            className="px-3.5 py-2.5 font-medium text-slate-900 truncate max-w-[170px]"
                            title={item.itemName}
                          >
                            {item.itemName}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-semibold text-[#00a65a] tabular-nums">
                            {formatCurrency(item.salesPrice)}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td
                          colSpan="3"
                          className="px-4 py-8 text-center text-gray-400"
                        >
                          {isBn ? "কোনো পণ্য পাওয়া যায়নি" : "No items found"}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table></TableScroll>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Row 4: Trending Items Donut Chart + Recent Sales Invoices */}
      {(canShowTrending || canViewSales) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Top 10 Trending Items */}
          {canShowTrending && (
            <div
              className={`${
                canViewSales ? "lg:col-span-5" : "lg:col-span-12"
              } bg-white rounded-md border border-[#d2d6de] shadow-xs overflow-hidden flex flex-col`}
            >
              <div className="px-5 py-3 border-b border-[#f4f4f4] flex items-center justify-between bg-white">
                <h2 className="text-base font-bold text-slate-800">
                  {isBn ? "সবচেয়ে বেশি বিক্রি হওয়া মাল" : "Top Trending Items"}
                </h2>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="p-4 flex-1 flex items-center justify-center">
                <Chart
                  options={pieChartOptions}
                  series={pieChartSeries}
                  type="donut"
                  height={320}
                  width="100%"
                />
              </div>
            </div>
          )}

          {/* Recent Sales Invoices */}
          {canViewSales && (
            <div
              className={`${
                canShowTrending ? "lg:col-span-7" : "lg:col-span-12"
              } bg-white rounded-md border border-[#d2d6de] shadow-xs overflow-hidden flex flex-col`}
            >
              <div className="px-5 py-3 border-b border-[#f4f4f4] flex items-center justify-between bg-white">
                <h2 className="text-base font-bold text-slate-800">
                  {isBn ? "সর্বশেষ বিক্রির মেমো" : "Recent Sales Invoices"}
                </h2>
                <span className="text-xs text-gray-500 font-medium">
                  {isBn ? "লেনদেন" : "Transactions"}
                </span>
              </div>
              <div className="p-0 overflow-x-auto flex-1">
                <TableScroll><table className="w-full text-left text-sm text-slate-800">
                  <thead className="bg-[#f4f6f9] text-slate-700 font-semibold border-b border-[#d2d6de]">
                    <tr>
                      <th className="px-3 py-2.5">#</th>
                      <th className="px-3 py-2.5">{isBn ? "তারিখ" : "Date"}</th>
                      <th className="px-3 py-2.5">{isBn ? "মেমো নং" : "Invoice ID"}</th>
                      <th className="px-3 py-2.5">{isBn ? "কাস্টমার" : "Customer"}</th>
                      <th className="px-3 py-2.5 text-right">{isBn ? "মোট বিল" : "Total"}</th>
                      <th className="px-3 py-2.5 text-center">{isBn ? "স্ট্যাটাস" : "Status"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f4f4f4]">
                    {dashboardData?.recentSales?.length > 0 ? (
                      dashboardData.recentSales.map((sale, idx) => (
                        <tr
                          key={sale._id || idx}
                          className="hover:bg-[#f9fafc] transition-colors"
                        >
                          <td className="px-3 py-2.5 text-gray-500">{idx + 1}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {formatDate(sale.salesDate)}
                          </td>
                          <td className="px-3 py-2.5 font-bold text-slate-900">
                            {sale.salesCode}
                          </td>
                          <td className="px-3 py-2.5 truncate max-w-[120px]">
                            {sale.customerName}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                            {formatCurrency(sale.grandTotal)}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span
                              className={`px-2 py-0.5 rounded text-xs font-semibold ${
                                sale.paymentStatus === "Paid"
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-300"
                                  : sale.paymentStatus === "Partial"
                                  ? "bg-amber-50 text-amber-700 border border-amber-300"
                                  : "bg-rose-50 text-rose-700 border border-rose-300"
                              }`}
                            >
                              {sale.paymentStatus === "Paid"
                                ? isBn ? "পরিশোধ" : "Paid"
                                : sale.paymentStatus === "Partial"
                                ? isBn ? "আংশিক" : "Partial"
                                : isBn ? "বাকি" : "Due"}
                            </span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td
                          colSpan="6"
                          className="px-4 py-8 text-center text-gray-400"
                        >
                          {isBn
                            ? "কোনো বিক্রির মেমো পাওয়া যায়নি"
                            : "No sales invoices found"}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table></TableScroll>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Row 5: Store/Warehouse Info & Stock Levels */}
      {(canViewWarehouses || canViewItems) && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Store / Warehouse Information */}
          {canViewWarehouses && (
            <div
              className={`${
                canViewItems ? "lg:col-span-6" : "lg:col-span-12"
              } bg-white rounded-md border border-[#d2d6de] shadow-xs overflow-hidden`}
            >
              <div className="px-5 py-3 border-b border-[#f4f4f4] flex items-center justify-between bg-white">
                <div className="flex items-center space-x-2">
                  <Warehouse className="w-4 h-4 text-[#3c8dbc]" />
                  <h2 className="text-base font-bold text-slate-800">
                    {isBn
                      ? "দোকান ও গুদাম ঘরের তালিকা"
                      : "Store & Warehouse Information"}
                  </h2>
                </div>
                <span className="text-xs text-gray-500 font-medium">
                  {isBn ? "শাখা" : "Branches"}
                </span>
              </div>
              <div className="p-0 overflow-x-auto">
                <TableScroll><table className="w-full text-left text-sm text-slate-800">
                  <thead className="bg-[#f4f6f9] text-slate-700 font-semibold border-b border-[#d2d6de]">
                    <tr>
                      <th className="px-4 py-2.5">
                        {isBn ? "গুদামের নাম" : "Warehouse Name"}
                      </th>
                      <th className="px-4 py-2.5">{isBn ? "মোবাইল" : "Mobile"}</th>
                      <th className="px-4 py-2.5">{isBn ? "ব্যবসা" : "Type"}</th>
                      <th className="px-4 py-2.5 text-center">
                        {isBn ? "স্ট্যাটাস" : "Status"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f4f4f4]">
                    {dashboardData?.warehouses?.length > 0 ? (
                      dashboardData.warehouses.map((wh) => (
                        <tr key={wh._id} className="hover:bg-[#f9fafc]">
                          <td className="px-4 py-2.5 font-semibold text-slate-900">
                            {wh.warehouseName || wh.name}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">
                            {wh.mobile || "-"}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="capitalize px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-700">
                              {wh.businessType}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-center">
                            <span className="px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-300">
                              {wh.status === "Active" || wh.status === "active"
                                ? isBn ? "সচল" : "Active"
                                : isBn ? "বন্ধ" : "Inactive"}
                            </span>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td
                          colSpan="4"
                          className="px-4 py-6 text-center text-gray-400"
                        >
                          {isBn
                            ? "কোনো গুদাম বা দোকান পাওয়া যায়নি"
                            : "No warehouses found"}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table></TableScroll>
              </div>
            </div>
          )}

          {/* Inventory Stock Levels & Low Stock Status */}
          {canViewItems && (
            <div
              className={`${
                canViewWarehouses ? "lg:col-span-6" : "lg:col-span-12"
              } bg-white rounded-md border border-[#d2d6de] shadow-xs overflow-hidden`}
            >
              <div className="px-5 py-3 border-b border-[#f4f4f4] flex items-center justify-between bg-white">
                <div className="flex items-center space-x-2">
                  <Package className="w-4 h-4 text-[#00a65a]" />
                  <h2 className="text-base font-bold text-slate-800">
                    {isBn ? "মজুত পণ্য ও স্টক এলার্ট" : "Stock & Reorder Status"}
                  </h2>
                </div>
                <span className="text-xs text-gray-500 font-medium">
                  {isBn ? "বর্তমান মজুত" : "Dealer Inventory"}
                </span>
              </div>
              <div className="p-0 overflow-x-auto">
                <TableScroll><table className="w-full text-left text-sm text-slate-800">
                  <thead className="bg-[#f4f6f9] text-slate-700 font-semibold border-b border-[#d2d6de]">
                    <tr>
                      <th className="px-4 py-2.5">{isBn ? "পণ্যের নাম" : "Item Name"}</th>
                      <th className="px-4 py-2.5 text-center">
                        {isBn ? "বর্তমান মজুদ" : "Available Stock"}
                      </th>
                      <th className="px-4 py-2.5 text-right">
                        {isBn ? "বিক্রির দর" : "Sales Price"}
                      </th>
                      <th className="px-4 py-2.5 text-center">
                        {isBn ? "অবস্থা" : "Status"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f4f4f4]">
                    {dashboardData?.recentItems?.length > 0 ? (
                      dashboardData.recentItems.map((item) => {
                        const isLow =
                          (item.currentStock || 0) <= (item.alertQuantity || 10);
                        return (
                          <tr key={item._id} className="hover:bg-[#f9fafc]">
                            <td className="px-4 py-2.5 font-medium text-slate-900 truncate max-w-[180px]">
                              {item.itemName}
                            </td>
                            <td className="px-4 py-2.5 text-center font-bold text-slate-800 tabular-nums">
                              {item.currentStock || 0} {item.unit || ""}
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold text-[#00a65a] tabular-nums">
                              {formatCurrency(item.salesPrice)}
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <span
                                className={`px-2 py-0.5 rounded text-xs font-semibold ${
                                  isLow
                                    ? "bg-amber-50 text-amber-700 border border-amber-300"
                                    : "bg-emerald-50 text-emerald-700 border border-emerald-300"
                                }`}
                              >
                                {isLow
                                  ? isBn ? "কম মজুদ" : "Low Stock"
                                  : isBn ? "পর্যাপ্ত মজুদ" : "In Stock"}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td
                          colSpan="4"
                          className="px-4 py-6 text-center text-gray-400"
                        >
                          {isBn ? "কোনো পণ্য পাওয়া যায়নি" : "No items found"}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table></TableScroll>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Row 6: Accounts & Cashbox Details (Prominent when authorized) */}
      {canViewAccounts && accountsList.length > 0 && (
        <div className="bg-white rounded-md border border-[#d2d6de] shadow-xs overflow-hidden">
          <div className="px-5 py-3 border-b border-[#f4f4f4] flex items-center justify-between bg-white">
            <div className="flex items-center space-x-2">
              <Wallet className="w-4 h-4 text-[#3c8dbc]" />
              <h2 className="text-base font-bold text-slate-800">
                {isBn ? "ক্যাশ ও ব্যাংক একাউন্ট সারসংক্ষেপ" : "Cashbox & Bank Accounts Overview"}
              </h2>
            </div>
            <Link
              to="/accounts"
              className="text-xs font-semibold text-[#3c8dbc] hover:text-[#286090] flex items-center space-x-1"
            >
              <span>{isBn ? "সব একাউন্ট দেখুন" : "View All Accounts"}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="p-0 overflow-x-auto">
            <TableScroll><table className="w-full text-left text-sm text-slate-800">
              <thead className="bg-[#f4f6f9] text-slate-700 font-semibold border-b border-[#d2d6de]">
                <tr>
                  <th className="px-4 py-2.5">{isBn ? "হিসাবের নাম" : "Account Name"}</th>
                  <th className="px-4 py-2.5">{isBn ? "হিসাব নম্বর" : "Account Number"}</th>
                  <th className="px-4 py-2.5">{isBn ? "ধরন" : "Account Type"}</th>
                  <th className="px-4 py-2.5 text-right">{isBn ? "বর্তমান স্থিতি" : "Current Balance"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f4f4f4]">
                {accountsList.map((acc) => (
                  <tr key={acc._id} className="hover:bg-[#f9fafc]">
                    <td className="px-4 py-2.5 font-semibold text-slate-900">
                      {acc.accountName}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 font-mono text-xs">
                      {acc.accountNumber}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="capitalize px-2 py-0.5 rounded text-xs font-medium bg-sky-50 text-sky-700 border border-sky-200">
                        {acc.accountType}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-slate-900 tabular-nums">
                      {formatCurrency(acc.currentBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></TableScroll>
          </div>
        </div>
      )}

      {/* Clean Welcome Banner for Highly Restricted Roles */}
      {!hasAnyOperationalAccess && (
        <div className="bg-white rounded-lg border border-gray-200 p-8 text-center shadow-xs">
          <div className="w-16 h-16 bg-blue-50 text-[#3c8dbc] rounded-full flex items-center justify-center mx-auto mb-4">
            <ShieldCheck className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-gray-800">
            {isBn
              ? `স্বাগতম, ${user?.name || "ব্যবহারকারী"}!`
              : `Welcome, ${user?.name || "User"}!`}
          </h3>
          <p className="text-sm text-gray-500 mt-2 max-w-md mx-auto">
            {isBn
              ? "আপনার অ্যাকাউন্টে নির্ধারিত পারমিশন অনুযায়ী কাজ শুরু করতে বাম পাশের সাইডবার থেকে সংশ্লিষ্ট সেকশন বেছে নিন।"
              : "Please use the sidebar menu to navigate through your authorized modules and tasks."}
          </p>
        </div>
      )}
    </div>
  );
}

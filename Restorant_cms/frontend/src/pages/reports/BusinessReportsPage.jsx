import React, { useState, useEffect, useRef } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import ScrollTabs from "../../components/common/ScrollTabs.jsx";
import DateFilterInput from "../../components/common/DateFilterInput.jsx";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchBusinessSummaryReport,
  fetchPartiesDueReport,
  fetchStockHealthReport,
} from "../../store/slices/settingsSlice.js";
import toast from "react-hot-toast";
import {
  BarChart3,
  TrendingUp,
  DollarSign,
  Printer,
  Download,
  AlertTriangle,
  RotateCcw,
  AlertCircle,
  FileText,
  Calendar,
} from "lucide-react";
import { printCleanElement } from "../../utils/exportUtils.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import usePermissions from "../../hooks/usePermissions.js";
import { todayBD, bdDate } from "../../utils/bdTime.js";
import useBusinessScope from "../../hooks/useBusinessScope.js";

export default function BusinessReportsPage() {
  const bizScope = useBusinessScope();
  const dispatch = useDispatch();
  const { reportSummary, partiesDueReport, stockHealthReport, reportsLoading } =
    useSelector((state) => state.settings);
  const { activeBusiness } = useSelector((state) => state.business);
  const { warehouses } = useSelector((state) => state.catalog);
  const { isAdmin } = usePermissions();
  // Managers are locked to their warehouse by the server; admins may pick any warehouse
  const [selectedWarehouse, setSelectedWarehouse] = useState("");
  const [expiryFilter, setExpiryFilter] = useState("default");

  const [activeTab, setActiveTab] = useState("pnl"); // 'pnl' | 'due' | 'stock'
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedBusiness, setSelectedBusiness] = useState(activeBusiness || "all");
  const reportRef = useRef(null);

  const loadReports = () => {
    const params = {
      businessType: selectedBusiness,
    };
    if (startDate) params.startDate = startDate;
    if (endDate) params.endDate = endDate;

    dispatch(fetchBusinessSummaryReport(params));
    dispatch(fetchPartiesDueReport(params));
    dispatch(
      fetchStockHealthReport({ ...params, ...(selectedWarehouse ? { warehouseId: selectedWarehouse } : {}), expiryFilter })
    );
  };

  useEffect(() => {
    dispatch(fetchWarehouses());
  }, [dispatch]);

  useEffect(() => {
    setSelectedBusiness(activeBusiness);
  }, [activeBusiness]);

  useEffect(() => {
    loadReports();
  }, [dispatch, selectedBusiness, startDate, endDate, selectedWarehouse, expiryFilter]);

  const handlePresetDate = (type) => {
    const today = new Date();
    const todayStr = bdDate(today);

    if (type === "today") {
      setStartDate(todayStr);
      setEndDate(todayStr);
    } else if (type === "7days") {
      const past7 = new Date();
      past7.setDate(past7.getDate() - 7);
      setStartDate(bdDate(past7));
      setEndDate(todayStr);
    } else if (type === "month") {
      const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
      setStartDate(bdDate(firstDay));
      setEndDate(todayStr);
    } else if (type === "all") {
      setStartDate("");
      setEndDate("");
    }
  };

  const handleResetFilters = () => {
    setStartDate("");
    setEndDate("");
    setSelectedBusiness(activeBusiness);
  };

  const handlePrint = () => {
    const tabName =
      activeTab === "pnl"
        ? "লাভ-ক্ষতি ও আর্থিক বিবরণী (Profit & Loss Statement)"
        : activeTab === "due"
          ? "বকেয়া ও হালখাতা রিপোর্ট (Parties Dues Ledger)"
          : "মজুত ও মেয়াদোত্তীর্ণ পণ্য রিপোর্ট (Stock Health & Expiry)";

    printCleanElement(reportRef.current, {
      title: tabName,
      subtitle: `সময়কাল: ${startDate || "শুরু থেকে"} হতে ${endDate || "বর্তমান"} | ব্যবসার ধরন: ${selectedBusiness.toUpperCase()}`,
      orientation: "landscape",
    });
  };

  const handleExportCSV = () => {
    if (!reportSummary) return;

    let csvContent = "data:text/csv;charset=utf-8,";
    csvContent += "Smart Agro & Pharma ERP - Executive Business Report\n";
    csvContent += `Period: ${reportSummary.period?.startDate} to ${reportSummary.period?.endDate}\n\n`;

    if (activeTab === "pnl") {
      csvContent += "Metric,Amount (BDT)\n";
      const p = reportSummary.profitAndLoss || {};
      csvContent += `Gross Sales,${p.grossSales ?? reportSummary.salesSummary?.totalSales}\n`;
      csvContent += `Sales Returns,${p.salesReturns ?? reportSummary.salesSummary?.totalReturns}\n`;
      csvContent += `Overall Discounts,${p.overallDiscounts ?? 0}\n`;
      csvContent += `Net Sales Revenue,${p.netRevenue ?? reportSummary.salesSummary?.netSales}\n`;
      csvContent += `Cost of Goods Sold (purchase cost),${p.costOfGoodsSold ?? 0}\n`;
      csvContent += `Cost of Goods Returned,${p.costOfGoodsReturned ?? 0}\n`;
      csvContent += `Net Cost of Goods Sold,${p.netCostOfGoodsSold ?? 0}\n`;
      if (p.bigChickRateProfitApplies) csvContent += `Big Chick Rate Difference Profit (Poultry),${p.bigChickRateProfit ?? 0}\n`;
      csvContent += `Gross Profit,${p.grossProfit}\n`;
      csvContent += `Operating Expenses,${p.operatingExpenses ?? reportSummary.expenseSummary?.totalExpenses}\n`;
      csvContent += `Stock Written Off (at cost),${p.stockLoss ?? 0}\n`;
      csvContent += `Net Profit,${p.netProfit}\n`;
      csvContent += `Reference - Gross Purchases,${reportSummary.purchaseSummary?.totalPurchases}\n`;
      csvContent += `Reference - Purchase Returns,${reportSummary.purchaseSummary?.totalReturns}\n`;
    } else if (activeTab === "due") {
      csvContent += "Party Type,Code,Name,Mobile,Invoice Due,Opening Due,Total Due (BDT)\n";
      partiesDueReport?.receivableCustomers?.forEach((c) => {
        csvContent += `Customer,${c.customerCode || "-"},"${c.customerName || c.name}",${c.mobile || "-"},${c.salesDue || 0},${c.openingBalance || 0},${c.totalDue || 0}\n`;
      });
      partiesDueReport?.payableSuppliers?.forEach((s) => {
        csvContent += `Supplier,${s.supplierCode || "-"},"${s.supplierName || s.name}",${s.mobile || "-"},${s.purchaseDue || 0},${s.openingBalance || 0},${s.totalDue || 0}\n`;
      });
    } else {
      csvContent += "Item Name,Item Code,Current Stock,Unit,Alert Level\n";
      stockHealthReport?.lowStockItems?.forEach((i) => {
        csvContent += `"${i.name || i.itemName}",${i.itemCode || "-"},${i.currentStock || 0},"${i.unitName || "Unit"}",${i.alertQuantity || 5}\n`;
      });
    }

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Business_Report_${activeTab}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("CSV সফলভাবে ডাউনলোড হয়েছে");
  };

  const pnl = reportSummary?.profitAndLoss || {};
  const sales = reportSummary?.salesSummary || {};
  const purchases = reportSummary?.purchaseSummary || {};
  const expenses = reportSummary?.expenseSummary || {};
  const inventory = reportSummary?.inventoryOverview || {};

  return (
    <div className="space-y-4 print:space-y-2">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#3c8dbc]" />
            ব্যবসায়িক রিপোর্ট ও হিসাব বিবরণী (Business Reports & P&L)
          </h1>
          <p className="text-xs text-gray-500">
            রিয়েল-টাইম লাভ-ক্ষতি, বকেয়া হালখাতা এবং মজুদ পণ্য অডিট
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded shadow-xs hover:bg-gray-50 transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV Export
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-600 rounded shadow-xs hover:bg-teal-700 transition cursor-pointer"
            title="PDF ডাউনলোড / প্রিন্ট"
          >
            <FileText className="w-3.5 h-3.5" /> PDF
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#3c8dbc] rounded shadow-xs hover:bg-[#367fa9] transition cursor-pointer"
            title="ক্লিন প্রিন্ট ভিউ"
          >
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
        </div>
      </div>

      {/* Filter Ribbon */}
      <div className="bg-white border border-gray-200 rounded-lg p-3 shadow-xs flex flex-col lg:flex-row items-center justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          {/* Quick Preset Buttons */}
          <ScrollTabs className="rounded-md shadow-xs bg-gray-100 p-0.5 border border-gray-200 max-w-full">
            <button
              type="button"
              data-active={startDate === todayBD() && endDate === todayBD()}
              onClick={() => handlePresetDate("today")}
              className={`px-2.5 py-1 text-xs font-semibold rounded ${startDate === todayBD() &&
                endDate === todayBD()
                ? "bg-white text-blue-600 shadow-xs"
                : "text-gray-600 hover:text-gray-900"
                }`}
            >
              আজ (Today)
            </button>
            <button
              type="button"
              onClick={() => handlePresetDate("7days")}
              className="px-2.5 py-1 text-xs font-semibold rounded text-gray-600 hover:text-gray-900"
            >
              গত ৭ দিন
            </button>
            <button
              type="button"
              onClick={() => handlePresetDate("month")}
              className="px-2.5 py-1 text-xs font-semibold rounded text-gray-600 hover:text-gray-900"
            >
              চলতি মাস
            </button>
            <button
              type="button"
              data-active={!startDate && !endDate}
              onClick={() => handlePresetDate("all")}
              className={`px-2.5 py-1 text-xs font-semibold rounded ${!startDate && !endDate
                ? "bg-white text-blue-600 shadow-xs"
                : "text-gray-600 hover:text-gray-900"
                }`}
            >
              সর্বমোট (All Time)
            </button>
          </ScrollTabs>

          {/* Business Filter */}
          <select
            value={selectedBusiness}
            onChange={(e) => setSelectedBusiness(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] bg-white font-medium"
          >
            {!bizScope.isLocked && <option value="all">সব ব্যবসা (All Businesses)</option>}
            {bizScope.isAllowed("poultry") && <option value="poultry">পোল্ট্রি (Poultry Only)</option>}
            {bizScope.isAllowed("medicine") && <option value="medicine">ওষুধ (Medicine Only)</option>}
          </select>

          {/* Custom Date Range */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-600 bg-gray-50 px-2.5 py-1 border border-gray-200 rounded max-w-full">
            <span>হতে:</span>
            <DateFilterInput
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-1.5 py-0.5 text-xs border border-gray-300 rounded bg-white"
            />
            <span>পর্যন্ত:</span>
            <DateFilterInput
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-1.5 py-0.5 text-xs border border-gray-300 rounded bg-white"
            />
          </div>

          <button
            type="button"
            onClick={handleResetFilters}
            className="p-1.5 text-gray-500 hover:text-gray-800 bg-gray-50 border border-gray-200 rounded cursor-pointer"
            title="রিসেট ফিল্টার"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="text-xs text-gray-500 w-full lg:w-auto text-right">
          ফিল্টার: <span className="font-semibold text-gray-800">{startDate || "শুরু"} হতে {endDate || "বর্তমান"}</span>
        </div>
      </div>

      {/* Printable Report Container */}
      <div ref={reportRef} className="space-y-4">
        {/* Top 4 KPI Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white p-3.5 rounded-lg border border-gray-200 shadow-xs">
            <p className="text-xs font-semibold text-gray-500">মোট বিক্রয় (Net Sales)</p>
            <h3 className="text-xl font-bold text-blue-600 mt-1 font-mono">
              ৳{(sales.netSales || 0).toLocaleString()}
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">{sales.count || 0} টি বিক্রয় চালান</p>
          </div>

          <div className="bg-white p-3.5 rounded-lg border border-gray-200 shadow-xs">
            <p className="text-xs font-semibold text-gray-500">মোট লাভ (Gross Profit)</p>
            <h3 className="text-xl font-bold text-emerald-600 mt-1 font-mono">
              ৳{(pnl.grossProfit || 0).toLocaleString()}
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">নিট বিক্রয় − বিক্রিত পণ্যের ক্রয় মূল্য</p>
          </div>

          <div className="bg-white p-3.5 rounded-lg border border-gray-200 shadow-xs">
            <p className="text-xs font-semibold text-gray-500">দোকান খরচ (Expenses)</p>
            <h3 className="text-xl font-bold text-amber-600 mt-1 font-mono">
              ৳{(expenses.totalExpenses || 0).toLocaleString()}
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">{expenses.count || 0} টি খরচ ভাউচার</p>
          </div>

          <div className="bg-white p-3.5 rounded-lg border border-gray-200 shadow-xs">
            <p className="text-xs font-semibold text-gray-500">খাঁটি লাভ (Net Profit)</p>
            <h3
              className={`text-xl font-bold mt-1 font-mono ${(pnl.netProfit || 0) >= 0 ? "text-emerald-700" : "text-rose-600"
                }`}
            >
              ৳{(pnl.netProfit || 0).toLocaleString()}
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              মার্জিন: {pnl.netMarginPercentage || 0}%
            </p>
          </div>
        </div>

        {/* Tab Selection */}
        <div className="bg-white border border-gray-200 rounded-lg shadow-xs overflow-hidden">
          <ScrollTabs className="border-b border-gray-200 bg-gray-50 px-2 sm:px-4 print:hidden">
            <button
              type="button"
              data-active={activeTab === "pnl"}
              onClick={() => setActiveTab("pnl")}
              className={`py-3 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-colors cursor-pointer ${activeTab === "pnl"
                ? "border-[#3c8dbc] text-[#3c8dbc] bg-white"
                : "border-transparent text-gray-500 hover:text-gray-700"
                }`}
            >
              <TrendingUp className="w-4 h-4" />
              ১. লাভ-ক্ষতি হিসাব বিবরণী (Profit & Loss)
            </button>
            <button
              type="button"
              data-active={activeTab === "due"}
              onClick={() => setActiveTab("due")}
              className={`py-3 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-colors cursor-pointer ${activeTab === "due"
                ? "border-[#3c8dbc] text-[#3c8dbc] bg-white"
                : "border-transparent text-gray-500 hover:text-gray-700"
                }`}
            >
              <DollarSign className="w-4 h-4" />
              ২. গ্রাহক ও মহাজন বাকি খাতা (Dues Ledger)
            </button>
            <button
              type="button"
              data-active={activeTab === "stock"}
              onClick={() => setActiveTab("stock")}
              className={`py-3 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-colors cursor-pointer ${activeTab === "stock"
                ? "border-[#3c8dbc] text-[#3c8dbc] bg-white"
                : "border-transparent text-gray-500 hover:text-gray-700"
                }`}
            >
              <AlertTriangle className="w-4 h-4" />
              ৩. স্টক স্বাস্থ্য ও মেয়াদোত্তীর্ণ এলার্ট (Stock Health)
            </button>
          </ScrollTabs>

          {/* TAB 1: P&L Statement */}
          {activeTab === "pnl" && (
            <div className="p-5 space-y-4">
              <div className="border border-gray-200 rounded-lg overflow-hidden shadow-xs">
                <TableScroll><table className="w-full text-left text-xs min-w-[500px]">
                  <thead className="bg-[#f4f6f9] text-gray-700 font-semibold uppercase text-xs border-b border-gray-200">
                    <tr>
                      <th className="py-2.5 px-4">আর্থিক বিবরণী খাত (Financial Head)</th>
                      <th className="py-2.5 px-4 text-right">উপমোট (৳)</th>
                      <th className="py-2.5 px-4 text-right">নিট পরিমাণ (৳)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {/* 1. Revenue */}
                    <tr className="bg-blue-50/40 font-bold text-gray-900">
                      <td className="py-2 px-4" colSpan={3}>
                        ১. বিক্রয় ও আয় (Sales Revenue)
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-4 pl-8 text-gray-700">
                        মোট বিক্রয় চালান (Gross Sales)
                        <span className="block text-[11px] text-gray-400">
                          পণ্যের ছাড় ৳{(sales.lineDiscounts || 0).toLocaleString()} ও মেমো ছাড় ৳{(sales.invoiceDiscounts || 0).toLocaleString()} বাদ দেওয়ার পরের মূল্য (line + invoice discounts already deducted)
                        </span>
                      </td>
                      <td className="py-2 px-4 text-right font-mono">৳{(pnl.grossSales ?? sales.totalSales ?? 0).toLocaleString()}</td>
                      <td></td>
                    </tr>
                    <tr>
                      <td className="py-2 px-4 pl-8 text-gray-700">বাদ: বিক্রয় ফেরত (Sales Return)</td>
                      <td className="py-2 px-4 text-right font-mono text-rose-600">
                        −৳{(pnl.salesReturns ?? sales.totalReturns ?? 0).toLocaleString()}
                      </td>
                      <td></td>
                    </tr>
                    <tr>
                      <td className="py-2 px-4 pl-8 text-gray-700">বাদ: সার্বিক ছাড় (Overall Discount given to customers)</td>
                      <td className="py-2 px-4 text-right font-mono text-rose-600">
                        −৳{(pnl.overallDiscounts || 0).toLocaleString()}
                      </td>
                      <td></td>
                    </tr>
                    <tr className="bg-gray-50 font-bold">
                      <td className="py-2.5 px-4 pl-8 text-gray-800">নিট বিক্রয় (Net Sales Revenue) [ক]</td>
                      <td></td>
                      <td className="py-2.5 px-4 text-right font-mono text-blue-600 font-bold">
                        ৳{(pnl.netRevenue ?? sales.netSales ?? 0).toLocaleString()}
                      </td>
                    </tr>

                    {/* 2. Cost of goods sold (true purchase cost) */}
                    <tr className="bg-amber-50/40 font-bold text-gray-900">
                      <td className="py-2 px-4" colSpan={3}>
                        ২. বিক্রিত পণ্যের ক্রয় মূল্য (Cost of Goods Sold — purchase cost, not selling price)
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-4 pl-8 text-gray-700">বিক্রিত পণ্যের প্রকৃত ক্রয় মূল্য (Purchase cost of goods sold)</td>
                      <td className="py-2 px-4 text-right font-mono">৳{(pnl.costOfGoodsSold || 0).toLocaleString()}</td>
                      <td></td>
                    </tr>
                    <tr>
                      <td className="py-2 px-4 pl-8 text-gray-700">বাদ: ফেরত আসা পণ্যের ক্রয় মূল্য (Cost of goods returned by customers)</td>
                      <td className="py-2 px-4 text-right font-mono text-emerald-600">
                        −৳{(pnl.costOfGoodsReturned || 0).toLocaleString()}
                      </td>
                      <td></td>
                    </tr>
                    <tr className="bg-gray-50 font-bold">
                      <td className="py-2.5 px-4 pl-8 text-gray-800">নিট পণ্য খরচ (Net Cost of Goods Sold) [খ]</td>
                      <td></td>
                      <td className="py-2.5 px-4 text-right font-mono text-amber-700 font-bold">
                        ৳{(pnl.netCostOfGoodsSold || 0).toLocaleString()}
                      </td>
                    </tr>

                    {/* Poultry only: Big Chick "আলাদা রেট" profit = (buyer rate − customer rate) × KG / pieces */}
                    {pnl.bigChickRateProfitApplies && (
                      <tr className="bg-orange-50/50">
                        <td className="py-2.5 px-4 pl-8 text-gray-800 font-semibold">
                          বড় মুরগি রেট পার্থক্যের লাভ [গ]
                          <span className="block text-[11px] font-normal text-gray-500">
                            পোল্ট্রি — আলাদা রেটের সারি: (ক্রেতার রেট − কাস্টমারের রেট) × কেজি / পিস (Big Chick rate-difference profit)
                          </span>
                        </td>
                        <td></td>
                        <td
                          className={`py-2.5 px-4 text-right font-mono font-bold ${(pnl.bigChickRateProfit || 0) < 0 ? "text-rose-600" : "text-emerald-700"
                            }`}
                        >
                          {(pnl.bigChickRateProfit || 0) < 0 ? "−" : ""}৳{Math.abs(pnl.bigChickRateProfit || 0).toLocaleString()}
                        </td>
                      </tr>
                    )}
                    {Number(pnl?.smallChickSalesAmount || 0) > 0 && (
                      <tr className="bg-rose-50 border-y border-rose-200">
                        <td className="py-2.5 px-4 pl-8 text-rose-700 font-semibold">
                          বাদ:ছোট বাচ্চা বিক্রয় কর্তন (Less Small Chick Sales)
                          <span className="block text-[11px] font-normal text-rose-500">
                            সম্পূর্ণ বিক্রয়মূল্য বাদ (Full Selling Price Deduction)
                          </span>
                        </td>

                        <td></td>

                        <td className="py-2.5 px-4 text-right font-mono font-bold text-rose-700">
                          −৳{Number(pnl?.smallChickSalesAmount || 0).toLocaleString("en-BD")}
                        </td>
                      </tr>
                    )}

                    {/* Gross Profit */}
                    <tr className="bg-emerald-50 font-bold text-gray-900 text-sm">
                      <td className="py-3 px-4">মোট ব্যবসায়িক লাভ (Gross Profit) [ক − খ{pnl.bigChickRateProfitApplies ? " + গ" : ""}]</td>
                      <td className="py-3 px-4 text-right text-xs text-gray-600 font-medium">
                        মার্জিন: {pnl.grossMarginPercentage || 0}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-emerald-700 font-bold">
                        ৳{(pnl.grossProfit || 0).toLocaleString()}
                      </td>
                    </tr>

                    {/* 3. Expenses + stock loss */}
                    <tr className="bg-gray-50 font-bold text-gray-900">
                      <td className="py-2 px-4" colSpan={3}>
                        ৩. খরচ ও ক্ষতি (Operating Expenses &amp; Stock Loss)
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-4 pl-8 text-gray-700">দোকান ভাড়া, পরিবহন, বেতন, বিদ্যুৎ ও অন্যান্য খরচ (Operating Expenses)</td>
                      <td className="py-2 px-4 text-right font-mono">৳{(pnl.operatingExpenses ?? expenses.totalExpenses ?? 0).toLocaleString()}</td>
                      <td className="py-2 px-4 text-right font-mono text-rose-600 font-bold">
                        −৳{(pnl.operatingExpenses ?? expenses.totalExpenses ?? 0).toLocaleString()}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-4 pl-8 text-gray-700">
                        নষ্ট / মেয়াদোত্তীর্ণ / মৃত / ঘাটতি স্টক — ক্রয় মূল্যে (Stock written off, at purchase cost)
                      </td>
                      <td className="py-2 px-4 text-right font-mono">৳{(pnl.stockLoss || 0).toLocaleString()}</td>
                      <td className="py-2 px-4 text-right font-mono text-rose-600 font-bold">
                        −৳{(pnl.stockLoss || 0).toLocaleString()}
                      </td>
                    </tr>



                    {/* Net Profit */}
                    <tr className="bg-blue-100/80 font-bold text-gray-900 text-sm border-t-2 border-blue-400">
                      <td className="py-3.5 px-4 uppercase">খাঁটি নিট লাভ / ক্ষতি (Net Profit / Loss)</td>
                      <td className="py-3.5 px-4 text-right text-xs text-gray-600 font-medium">
                        প্রফিট মার্জিন: {pnl.netMarginPercentage || 0}%
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono font-bold text-base ${(pnl.netProfit || 0) >= 0 ? "text-emerald-800" : "text-rose-700"
                          }`}
                      >
                        ৳{(pnl.netProfit || 0).toLocaleString()}
                      </td>
                    </tr>

                    {/* Reference only: purchases are stock, not an expense of the period */}
                    <tr className="bg-slate-50 text-gray-600">
                      <td className="py-2 px-4 pl-8" colSpan={3}>
                        তথ্যের জন্য (for reference, not part of profit): এই সময়ে মোট ক্রয় ৳{(purchases.totalPurchases || 0).toLocaleString()},
                        ক্রয় ফেরত ৳{(purchases.totalReturns || 0).toLocaleString()}, নিট ক্রয় ৳{(purchases.netPurchases || 0).toLocaleString()}.
                        অবিক্রিত পণ্য স্টকে থাকে, তাই ক্রয়কে সরাসরি খরচ ধরা হয় না।
                      </td>
                    </tr>
                    {((pnl.estimatedCostLines || 0) > 0 || (pnl.uncostedSalesAmount || 0) > 0) && (
                      <tr className="bg-amber-50 text-amber-900">
                        <td className="py-2 px-4 pl-8 text-[11px]" colSpan={3}>
                          {(pnl.estimatedCostLines || 0) > 0 && (
                            <span className="block">
                              নোট: {pnl.estimatedCostLines} টি পুরোনো বিক্রয় লাইনের খরচ পণ্যের বর্তমান ক্রয় মূল্য দিয়ে হিসাব করা হয়েছে
                              (older sale lines are costed at the product&apos;s current purchase price).
                            </span>
                          )}
                          {(pnl.uncostedSalesAmount || 0) > 0 && (
                            <span className="block">
                              নোট: ৳{(pnl.uncostedSalesAmount || 0).toLocaleString()} বিক্রয়ের কোনো ক্রয় মূল্য নেই (যেমন নন-স্টক বাচ্চা),
                              তাই ওই অংশ পুরোটাই লাভ হিসেবে গণনা হয়েছে (sales with no recorded purchase cost count fully as profit).
                            </span>
                          )}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table></TableScroll>
              </div>
            </div>
          )}

          {/* TAB 2: Customer & Supplier Dues */}
          {activeTab === "due" && (
            <div className="p-5 space-y-6">
              {/* Customer Receivables */}
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-2.5">
                  <h3 className="text-sm font-bold text-gray-800 flex items-center gap-2">
                    <span className="w-2.5 h-2.5 bg-blue-600 rounded-full"></span>
                    গ্রাহকের বকেয়া ও বাকি খাতা (Customer Receivables)
                  </h3>
                  <span className="text-xs font-bold text-blue-800 bg-blue-50 px-3 py-1 rounded border border-blue-200">
                    মোট বকেয়া আদায়যোগ্য: ৳{(partiesDueReport?.totalReceivable || 0).toLocaleString()}
                  </span>
                </div>

                <div className="border border-gray-200 rounded-lg overflow-hidden shadow-xs">
                  <TableScroll><table className="w-full text-left text-xs min-w-[600px]">
                    <thead className="bg-[#f4f6f9] text-gray-700 font-semibold uppercase text-xs border-b border-gray-200">
                      <tr>
                        <th className="py-2 px-3 text-center w-10">#</th>
                        <th className="py-2 px-3">গ্রাহক কোড</th>
                        <th className="py-2 px-3">গ্রাহকের নাম</th>
                        <th className="py-2 px-3">মোবাইল নাম্বার</th>
                        <th className="py-2 px-3 text-right">চালান বকেয়া (৳)</th>
                        <th className="py-2 px-3 text-right">সাবেক বাকি (৳)</th>
                        <th className="py-2 px-3 text-right font-bold text-rose-600">মোট বকেয়া (৳)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {(!partiesDueReport?.receivableCustomers || partiesDueReport.receivableCustomers.length === 0) ? (
                        <tr>
                          <td colSpan={7} className="py-4 text-center text-gray-400">
                            কোনো গ্রাহকের বকেয়া নেই। সকল হিসাব পরিশোধিত!
                          </td>
                        </tr>
                      ) : (
                        partiesDueReport.receivableCustomers.map((c, i) => (
                          <tr key={c._id || i} className="hover:bg-blue-50/30 transition">
                            <td className="py-2 px-3 text-center text-gray-400 font-mono">{i + 1}</td>
                            <td className="py-2 px-3 font-mono font-semibold text-gray-600">{c.customerCode}</td>
                            <td className="py-2 px-3 font-semibold text-gray-800">{c.customerName || c.name}</td>
                            <td className="py-2 px-3 font-mono text-gray-600">{c.mobile || "—"}</td>
                            <td className="py-2 px-3 text-right font-mono text-gray-700">
                              ৳{(c.salesDue || 0).toLocaleString()}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-gray-500">
                              ৳{(c.openingBalance || 0).toLocaleString()}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-rose-600">
                              ৳{(c.totalDue || (c.salesDue || 0) + (c.openingBalance || 0)).toLocaleString()}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table></TableScroll>
                </div>
              </div>

              {/* Supplier Payables */}
              <div>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-2.5">
                  <h3 className="text-sm font-bold text-gray-800 flex items-center gap-2">
                    <span className="w-2.5 h-2.5 bg-amber-600 rounded-full"></span>
                    মহাজন / কোম্পানির দেনা খাতা (Supplier Payables)
                  </h3>
                  <span className="text-xs font-bold text-amber-800 bg-amber-50 px-3 py-1 rounded border border-amber-200">
                    মোট দেনা পরিশোধযোগ্য: ৳{(partiesDueReport?.totalPayable || 0).toLocaleString()}
                  </span>
                </div>

                <div className="border border-gray-200 rounded-lg overflow-hidden shadow-xs">
                  <TableScroll><table className="w-full text-left text-xs min-w-[600px]">
                    <thead className="bg-[#f4f6f9] text-gray-700 font-semibold uppercase text-xs border-b border-gray-200">
                      <tr>
                        <th className="py-2 px-3 text-center w-10">#</th>
                        <th className="py-2 px-3">মহাজন কোড</th>
                        <th className="py-2 px-3">মহাজন / কোম্পানির নাম</th>
                        <th className="py-2 px-3">মোবাইল নাম্বার</th>
                        <th className="py-2 px-3 text-right">বিল দেনা (৳)</th>
                        <th className="py-2 px-3 text-right">সাবেক দেনা (৳)</th>
                        <th className="py-2 px-3 text-right font-bold text-amber-800">মোট দেনা (৳)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {(!partiesDueReport?.payableSuppliers || partiesDueReport.payableSuppliers.length === 0) ? (
                        <tr>
                          <td colSpan={7} className="py-4 text-center text-gray-400">
                            কোনো কোম্পানির দেনা বাকি নেই। সকল বিল পরিশোধিত!
                          </td>
                        </tr>
                      ) : (
                        partiesDueReport.payableSuppliers.map((s, i) => (
                          <tr key={s._id || i} className="hover:bg-amber-50/30 transition">
                            <td className="py-2 px-3 text-center text-gray-400 font-mono">{i + 1}</td>
                            <td className="py-2 px-3 font-mono font-semibold text-gray-600">{s.supplierCode}</td>
                            <td className="py-2 px-3 font-semibold text-gray-800">{s.supplierName || s.name}</td>
                            <td className="py-2 px-3 font-mono text-gray-600">{s.mobile || "—"}</td>
                            <td className="py-2 px-3 text-right font-mono text-gray-700">
                              ৳{(s.purchaseDue || 0).toLocaleString()}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-gray-500">
                              ৳{(s.openingBalance || 0).toLocaleString()}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-amber-800">
                              ৳{(s.totalDue || (s.purchaseDue || 0) + (s.openingBalance || 0)).toLocaleString()}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table></TableScroll>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Stock Health */}
          {activeTab === "stock" && (
            <div className="p-5 space-y-6">
              {/* Warehouse filter (stock + expiry are reported per warehouse) */}
              <div className="flex flex-wrap items-center gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                <span className="text-xs font-bold text-slate-700">ওয়্যারহাউস (Warehouse):</span>
                {isAdmin ? (
                  <select
                    value={selectedWarehouse}
                    onChange={(e) => setSelectedWarehouse(e.target.value)}
                    className="text-xs px-3 py-1.5 border border-slate-300 rounded bg-white font-medium"
                  >
                    <option value="">সব ওয়্যারহাউস (All Warehouses)</option>
                    {(warehouses || []).map((w) => (
                      <option key={w._id} value={w._id}>
                        {w.name || w.warehouseName}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="text-xs font-semibold text-emerald-700">
                    {stockHealthReport?.warehouseName || "আপনার ওয়্যারহাউস"}
                  </span>
                )}
                <span className="text-xs font-bold text-slate-700 ml-2">মেয়াদ (Expiry):</span>
                <select
                  value={expiryFilter}
                  onChange={(e) => setExpiryFilter(e.target.value)}
                  className="text-xs px-3 py-1.5 border border-slate-300 rounded bg-white font-medium"
                >
                  <option value="default">Expiring Soon (60 days) + Expired</option>
                  <option value="soon7">Within 7 Days</option>
                  <option value="soon30">Within 30 Days</option>
                  <option value="expired">Already Expired</option>
                  <option value="none">Non-Expiry Products</option>
                </select>
                <span className="text-xs text-slate-500">
                  Showing: <strong>{stockHealthReport?.warehouseName || "All Warehouses"}</strong>
                </span>
              </div>

              {/* Valuation Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 bg-gray-50 border border-gray-200 rounded-lg">
                  <span className="text-xs font-semibold text-gray-500 block">মোট তালিকাভুক্ত পণ্য</span>
                  <p className="text-lg font-bold text-gray-800 mt-1">{inventory.totalItemsCount || 0} টি</p>
                  <span className="text-xs text-gray-400">মোট মজুদ পরিমাণ: {inventory.totalStockQuantity || 0}</span>
                </div>
                <div className="p-3.5 bg-blue-50/50 border border-blue-200 rounded-lg">
                  <span className="text-xs font-semibold text-blue-700 block">ক্রয় মূল্যে মজুদ পণ্যের মূল্য</span>
                  <p className="text-lg font-bold text-blue-900 mt-1 font-mono">
                    ৳{(inventory.stockValuationAtCost || 0).toLocaleString()}
                  </p>
                  <span className="text-xs text-blue-600">মজুদে সরাসরি বিনিয়োগকৃত অর্থ</span>
                </div>
                <div className="p-3.5 bg-purple-50/50 border border-purple-200 rounded-lg">
                  <span className="text-xs font-semibold text-purple-700 block">বিক্রয় মূল্যে আনুমানিক মূল্য</span>
                  <p className="text-lg font-bold text-purple-900 mt-1 font-mono">
                    ৳{(inventory.stockValuationAtSales || 0).toLocaleString()}
                  </p>
                  <span className="text-xs text-purple-600">বিক্রয় থেকে প্রত্যাশিত মোট রাজস্ব</span>
                </div>
              </div>

              {/* Low Stock Alerts */}
              <div>
                <h3 className="text-sm font-bold text-rose-600 flex items-center gap-1.5 mb-2.5">
                  <AlertCircle className="w-4 h-4" /> কম স্টকের সতর্কবার্তা (Low Stock Alert)
                </h3>
                <div className="border border-gray-200 rounded-lg overflow-hidden shadow-xs">
                  <TableScroll><table className="w-full text-left text-xs min-w-[500px]">
                    <thead className="bg-rose-50 text-rose-900 font-semibold uppercase text-xs border-b border-rose-200">
                      <tr>
                        <th className="py-2 px-3 text-center w-10">#</th>
                        <th className="py-2 px-3">পণ্যের নাম</th>
                        <th className="py-2 px-3">পণ্য কোড</th>
                        <th className="py-2 px-3">ব্যবসার ধরন</th>
                        <th className="py-2 px-3 text-right">বর্তমান মজুত</th>
                        <th className="py-2 px-3 text-right">ন্যূনতম অ্যালার্ট সীমা</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {(!stockHealthReport?.lowStockItems || stockHealthReport.lowStockItems.length === 0) ? (
                        <tr>
                          <td colSpan={6} className="py-4 text-center text-gray-400">
                            সকল পণ্যের পর্যাপ্ত মজুত রয়েছে। কোনো ঘাটতি নেই!
                          </td>
                        </tr>
                      ) : (
                        stockHealthReport.lowStockItems.map((item, idx) => (
                          <tr key={item._id || idx} className="hover:bg-rose-50/30 transition">
                            <td className="py-2 px-3 text-center text-gray-400">{idx + 1}</td>
                            <td className="py-2 px-3 font-semibold text-gray-800">{item.name || item.itemName}</td>
                            <td className="py-2 px-3 font-mono text-gray-500">{item.itemCode || "—"}</td>
                            <td className="py-2 px-3 capitalize">{item.businessType}</td>
                            <td className="py-2 px-3 text-right font-bold text-rose-600 font-mono">
                              {item.currentStock || 0} {item.unitName || ""}
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-gray-500">
                              {item.alertQuantity || item.minStockLevel || 5}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table></TableScroll>
                </div>
              </div>

              {/* Batch-wise Expiry Report (per warehouse, FEFO order) */}
              <div>
                <h3 className="text-sm font-bold text-amber-800 flex items-center gap-1.5 mb-2.5">
                  <AlertTriangle className="w-4 h-4" /> ব্যাচ অনুযায়ী মেয়াদ রিপোর্ট (Expiry Report — {stockHealthReport?.warehouseName || "All Warehouses"}, আসন্ন {stockHealthReport?.windowDays || 60} দিন)
                </h3>
                <div className="border border-gray-200 rounded-lg overflow-x-auto shadow-xs">
                  <TableScroll><table className="w-full text-left text-xs min-w-[820px]">
                    <thead className="bg-amber-50 text-amber-900 font-semibold uppercase text-xs border-b border-amber-200">
                      <tr>
                        <th className="py-2 px-3 text-center w-10">#</th>
                        <th className="py-2 px-3">পণ্য</th>
                        <th className="py-2 px-3">ওয়্যারহাউস</th>
                        <th className="py-2 px-3">ক্রয় / লট</th>
                        <th className="py-2 px-3">Create Date</th>
                        <th className="py-2 px-3">Expiry Date</th>
                        <th className="py-2 px-3 text-right">অবশিষ্ট</th>
                        <th className="py-2 px-3 text-center">অবস্থা</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {(!stockHealthReport?.expiryBatches || stockHealthReport.expiryBatches.length === 0) ? (
                        <tr>
                          <td colSpan={8} className="py-4 text-center text-gray-400">
                            নির্বাচিত সময়ের মধ্যে কোনো ব্যাচের মেয়াদ শেষ হচ্ছে না।
                          </td>
                        </tr>
                      ) : (
                        stockHealthReport.expiryBatches.map((b, idx) => (
                          <tr key={`${b.itemId}-${idx}`} className={b.status === "Expired" ? "bg-red-50/60" : "hover:bg-amber-50/30 transition"}>
                            <td className="py-2 px-3 text-center text-gray-400">{idx + 1}</td>
                            <td className="py-2 px-3">
                              <div className="font-semibold text-gray-800">{b.itemName}</div>
                              <div className="font-mono text-[10px] text-gray-400">{b.itemCode}</div>
                            </td>
                            <td className="py-2 px-3 text-gray-700">{b.warehouseName || "—"}</td>
                            <td className="py-2 px-3 font-mono text-gray-600">
                              {b.purchaseCode || "—"}{b.lotNumber ? ` / ${b.lotNumber}` : ""}
                            </td>
                            <td className="py-2 px-3 font-mono text-gray-600 whitespace-nowrap">
                              {b.createdDate ? new Date(b.createdDate).toLocaleDateString("en-GB") : "—"}
                            </td>
                            <td className="py-2 px-3 font-mono text-amber-700 font-bold whitespace-nowrap">
                              {b.expiryDate ? new Date(b.expiryDate).toLocaleDateString("en-GB") : "—"}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-semibold text-gray-800">
                              {b.remainingQuantity} {b.unitName}
                            </td>
                            <td className="py-2 px-3 text-center">
                              {b.status === "No Expiry" ? (
                                <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-600 border border-gray-300 font-bold">মেয়াদ নেই</span>
                              ) : b.status === "Expired" ? (
                                <span className="px-2 py-0.5 rounded bg-red-100 text-red-700 border border-red-300 font-bold">
                                  মেয়াদোত্তীর্ণ ({Math.abs(b.daysLeft)}d আগে)
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 font-bold">
                                  {b.daysLeft === 0 ? "আজই শেষ" : `${b.daysLeft} দিন বাকি`}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table></TableScroll>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

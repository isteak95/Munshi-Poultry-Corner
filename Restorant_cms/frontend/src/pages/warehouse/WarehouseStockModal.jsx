import React, { useState, useEffect, useMemo } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import { useSelector } from "react-redux";
import { X, Printer, Search, PackageCheck } from "lucide-react";
import axiosInstance from "../../api/axiosInstance.js";
import toast from "react-hot-toast";
import { printCleanTable } from "../../utils/exportUtils.js";

export default function WarehouseStockModal({ isOpen, onClose, warehouse }) {
  // Topbar business (Poultry / Medicine / All): the API filters by it, so re-fetch when it changes
  const { activeBusiness } = useSelector((state) => state.business);
  const [loading, setLoading] = useState(false);
  const [stockData, setStockData] = useState({
    warehouse: null,
    totalItems: 0,
    totalQuantity: 0,
    totalWorth: 0,
    items: [],
  });
  const [searchTerm, setSearchTerm] = useState("");

  useEffect(() => {
    if (isOpen && warehouse?._id) {
      fetchStock();
    } else {
      setStockData({
        warehouse: null,
        totalItems: 0,
        totalQuantity: 0,
        totalWorth: 0,
        items: [],
      });
      setSearchTerm("");
    }
  }, [isOpen, warehouse?._id, activeBusiness]);

  const fetchStock = async () => {
    try {
      setLoading(true);
      const res = await axiosInstance.get(`/warehouses/${warehouse._id}/stock`);
      if (res.data?.success) {
        setStockData(res.data.data);
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to load warehouse stock");
    } finally {
      setLoading(false);
    }
  };

  const filteredItems = useMemo(() => {
    if (!searchTerm.trim()) return stockData.items || [];
    const term = searchTerm.toLowerCase();
    return (stockData.items || []).filter(
      (item) =>
        item.itemName?.toLowerCase().includes(term) ||
        item.itemCode?.toLowerCase().includes(term) ||
        item.categoryName?.toLowerCase().includes(term) ||
        item.brandName?.toLowerCase().includes(term)
    );
  }, [stockData.items, searchTerm]);

  const formatCurrency = (val) => {
    return `৳ ${(Number(val) || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const handlePrint = () => {
    if (!stockData.items?.length) {
      toast.error("No items to print");
      return;
    }

    const printColumns = [
      {
        header: "#",
        render: (row, val, idx) => {
          const num = typeof val === "number" && !isNaN(val) ? val : (typeof idx === "number" && !isNaN(idx) ? idx : 0);
          return num + 1;
        },
      },
      { header: "আইটেম কোড", accessor: "itemCode" },
      { header: "পণ্যের নাম (Item Name)", accessor: "itemName" },
      { header: "ক্যাটাগরি", accessor: "categoryName" },
      { header: "ব্র্যান্ড", accessor: "brandName" },
      {
        header: "মজুত পরিমাণ (Quantity)",
        align: "right",
        // Number only: the unit is deliberately left out so it can never be misread as part of the quantity
        render: (row) => (Number(row.quantity) || 0).toLocaleString(),
      },
      {
        header: "ক্রয় মূল্য (৳)",
        render: (row) => (row.purchasePrice || 0).toFixed(2),
      },
      {
        header: "বিক্রয় মূল্য (৳)",
        render: (row) => (row.salesPrice || 0).toFixed(2),
      },
      {
        header: "মোট মূল্য (৳)",
        render: (row) => (row.totalWorth || 0).toFixed(2),
      },
    ];

    // One report per warehouse: the selected warehouse's name and its stock summary head the page,
    // and the rows are only this warehouse's stock (never mixed with another warehouse).
    const whName = stockData.warehouse?.name || stockData.warehouse?.warehouseName || warehouse?.name || warehouse?.warehouseName || "Warehouse";
    const printedQty = filteredItems.reduce((s, r) => s + (Number(r.quantity) || 0), 0);
    const printedWorth = filteredItems.reduce((s, r) => s + (Number(r.totalWorth) || 0), 0);
    printCleanTable({
      title: `Warehouse Stock Report — ${whName}`,
      subtitle: `Warehouse: ${whName}`,
      metaLines: [
        { label: "Warehouse (গুদাম)", value: whName },
        { label: "Address", value: warehouse?.address || "-" },
        { label: "Mobile", value: warehouse?.mobile || "-" },
        { label: "Total Products", value: stockData.totalItems },
        { label: "Total Stock Quantity", value: (Number(stockData.totalQuantity) || 0).toLocaleString() },
        { label: "Total Stock Value", value: formatCurrency(stockData.totalWorth) },
        ...(searchTerm.trim()
          ? [
              { label: "Search filter", value: searchTerm.trim() },
              { label: "Rows in this report", value: `${filteredItems.length} (Qty ${printedQty.toLocaleString()}, Value ${formatCurrency(printedWorth)})` },
            ]
          : []),
      ],
      columns: printColumns,
      data: filteredItems,
    });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl overflow-hidden border border-gray-100 flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="bg-[#3c8dbc] text-white px-5 py-3.5 flex items-center justify-between shrink-0">
          <div>
            <h3 className="font-bold text-base sm:text-lg flex items-center gap-2">
              <PackageCheck className="w-5 h-5" />
              <span>গুদাম স্টক বিবরণী: {warehouse?.name || warehouse?.warehouseName}</span>
            </h3>
            <p className="text-xs text-blue-100 mt-0.5">
              ঠিকানা: {warehouse?.address || "প্রধান গুদাম"} | যোগাযোগ: {warehouse?.mobile || "-"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary Badges & Search */}
        <div className="p-4 bg-gray-50 border-b border-gray-200 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
            <div className="bg-white p-3 rounded-lg border border-gray-200 shadow-xs flex justify-between items-center">
              <div>
                <span className="text-xs text-gray-500 font-medium block">মোট পণ্য আইটেম</span>
                <span className="text-lg font-bold text-gray-800">{stockData.totalItems} টি</span>
              </div>
              <span className="px-2.5 py-1 bg-blue-50 text-blue-700 text-xs font-semibold rounded">
                Items
              </span>
            </div>

            <div className="bg-white p-3 rounded-lg border border-gray-200 shadow-xs flex justify-between items-center">
              <div>
                <span className="text-xs text-gray-500 font-medium block">মোট মজুত পরিমাণ</span>
                <span className="text-lg font-bold text-gray-800">
                  {stockData.totalQuantity.toLocaleString()}
                </span>
              </div>
              <span className="px-2.5 py-1 bg-amber-50 text-amber-700 text-xs font-semibold rounded">
                Units
              </span>
            </div>

            <div className="bg-white p-3 rounded-lg border border-gray-200 shadow-xs flex justify-between items-center">
              <div>
                <span className="text-xs text-gray-500 font-medium block">মোট মজুত মূল্য</span>
                <span className="text-lg font-bold text-emerald-700">
                  {formatCurrency(stockData.totalWorth)}
                </span>
              </div>
              <span className="px-2.5 py-1 bg-emerald-50 text-emerald-700 text-xs font-semibold rounded">
                Total Worth
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 justify-between items-center">
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="নাম, কোড বা ক্যাটাগরি দিয়ে খুঁজুন..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-gray-300 rounded-md focus:ring-1 focus:ring-[#3c8dbc] outline-none"
              />
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
              <button
                type="button"
                onClick={handlePrint}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#3c8dbc] hover:bg-[#367fa9] text-white text-xs font-semibold rounded-md shadow-xs transition"
              >
                <Printer className="w-4 h-4" />
                <span>প্রিন্ট / PDF</span>
              </button>
            </div>
          </div>
        </div>

        {/* Items Table */}
        <div className="overflow-y-auto flex-1 p-4">
          {loading ? (
            <div className="py-16 text-center text-gray-500">
              <div className="w-6 h-6 border-2 border-[#3c8dbc] border-t-transparent rounded-full animate-spin inline-block mr-2" />
              স্টক তথ্য লোড হচ্ছে...
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-16 text-center text-gray-400 text-sm font-medium">
              এই গুদামে বর্তমানে কোনো পণ্য মজুত নেই।
            </div>
          ) : (
            <div className="border border-gray-200 rounded-lg overflow-hidden shadow-xs">
              <TableScroll><table className="w-full text-xs text-left">
                <thead className="bg-[#f4f6f9] text-gray-700 uppercase font-semibold border-b border-gray-200">
                  <tr>
                    <th className="px-3 py-2.5 text-center w-10">#</th>
                    <th className="px-3 py-2.5">পণ্য কোড</th>
                    <th className="px-3 py-2.5">পণ্যের নাম</th>
                    <th className="px-3 py-2.5">ক্যাটাগরি</th>
                    <th className="px-3 py-2.5">ব্র্যান্ড</th>
                    <th className="px-3 py-2.5 text-right">মজুত পরিমাণ</th>
                    <th className="px-3 py-2.5 text-right">ক্রয় মূল্য</th>
                    <th className="px-3 py-2.5 text-right">বিক্রয় মূল্য</th>
                    <th className="px-3 py-2.5 text-right">মোট মূল্য</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredItems.map((item, idx) => (
                    <tr key={item._id || idx} className="hover:bg-blue-50/30 transition">
                      <td className="px-3 py-2 text-center text-gray-500">{idx + 1}</td>
                      <td className="px-3 py-2 font-mono text-gray-600 font-semibold">{item.itemCode}</td>
                      <td className="px-3 py-2 font-medium text-gray-800">{item.itemName}</td>
                      <td className="px-3 py-2 text-gray-600">{item.categoryName}</td>
                      <td className="px-3 py-2 text-gray-600">{item.brandName}</td>
                      <td className="px-3 py-2 text-right font-bold text-gray-800">
                        {(Number(item.quantity) || 0).toLocaleString()}
                      </td>
                      <td className="px-3 py-2 text-right text-gray-600 font-medium">
                        ৳{item.purchasePrice.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right text-gray-600 font-medium">
                        ৳{item.salesPrice.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-emerald-700">
                        {formatCurrency(item.totalWorth)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></TableScroll>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="bg-gray-50 px-5 py-3 border-t border-gray-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 rounded-md text-xs font-semibold transition"
          >
            বন্ধ করুন (Close)
          </button>
        </div>
      </div>
    </div>
  );
}


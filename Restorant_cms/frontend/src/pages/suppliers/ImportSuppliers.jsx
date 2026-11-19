import React, { useState } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import { Link, useNavigate } from "react-router-dom";
import { Home, Upload, Download, X, Check, FileSpreadsheet } from "lucide-react";
import api from "../../services/api.js";
import toast from "react-hot-toast";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import CsvFileUploader from "../../components/common/CsvFileUploader.jsx";

export default function ImportSuppliers() {
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [parsedRows, setParsedRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [importWarehouseId, setImportWarehouseId] = useState("");

  const handleFileSelect = (selected) => {
    if (!selected) return;
    setFile(selected);
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target.result;
      parseCSV(text);
    };
    reader.readAsText(selected);
  };

  const handleClear = () => {
    setFile(null);
    setParsedRows([]);
  };

  const handleFileChange = (e) => {
    const selected = e.target.files[0];
    if (!selected) return;

    if (!selected.name.endsWith(".csv")) {
      toast.error("Please select a valid .csv file");
      return;
    }

    setFile(selected);
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target.result;
      parseCSV(text);
    };
    reader.readAsText(selected);
  };

  const parseCSV = (csvText) => {
    const lines = csvText.split(/\r?\n/).filter((line) => line.trim().length > 0);
    if (lines.length < 2) {
      toast.error("CSV file is empty or missing headers");
      return;
    }

    const headers = lines[0].split(",").map((h) => h.trim().replace(/^["']|["']$/g, ""));
    const rows = [];

    for (let i = 1; i < lines.length; i++) {
      // Split line accounting for simple commas
      const values = lines[i].split(",").map((v) => v.trim().replace(/^["']|["']$/g, ""));
      if (values.length === 0 || !values.some((v) => v)) continue;

      const rowObj = {};
      headers.forEach((h, idx) => {
        rowObj[h] = values[idx] || "";
      });
      rows.push(rowObj);
    }

    setParsedRows(rows);
    toast.success(`Loaded ${rows.length} rows from CSV`);
  };

  const handleDownloadSample = () => {
    const sampleHeaders = [
      "Supplier Name",
      "Mobile",
      "Alternative Phone",
      "City",
      "Address",
      "Opening Balance",
      "Business Type",
    ];

    const sampleRows = [
      [
        "Aftab Feed Mills Ltd",
        "01711223344",
        "02-9876543",
        "Gazipur",
        "Block C, BSCIC Industrial Area",
        "25000",
        "poultry",
      ],
      [
        "Acme Veterinary Laboratories",
        "01822334455",
        "02-5566778",
        "Kallayanpur",
        "Acme Square, Mirpur Road",
        "15000",
        "medicine",
      ],
    ];

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [sampleHeaders.join(","), ...sampleRows.map((e) => e.join(","))].join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "suppliers_sample_template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("নমুনা CSV ফাইল ডাউনলোড সফল হয়েছে");
  };

  const handleImport = async (e) => {
    e.preventDefault();
    if (!parsedRows || parsedRows.length === 0) {
      toast.error("Please choose a valid CSV file first");
      return;
    }
    if (!importWarehouseId) {
      toast.error("গুদাম নির্বাচন করুন (Please select a warehouse)");
      return;
    }

    try {
      setLoading(true);
      const res = await api.post("/suppliers/import", { suppliers: parsedRows, warehouseId: importWarehouseId });
      toast.success(res.data?.message || "মহাজনদের তথ্য সফলভাবে ইমপোর্ট সম্পন্ন হয়েছে!");
      navigate("/suppliers");
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to import suppliers");
    } finally {
      setLoading(false);
    }
  };

  const instructions = [
    { num: 1, name: "Supplier Name (মহাজনের নাম)", value: "আবশ্যক (Required)" },
    { num: 2, name: "Mobile (মোবাইল নম্বর)", value: "ঐচ্ছিক (Optional)" },
    { num: 3, name: "Alternative Phone (বিকল্প ফোন)", value: "ঐচ্ছিক (Optional)" },
    { num: 4, name: "City (শহর / জেলা)", value: "ঐচ্ছিক (Optional)" },
    { num: 5, name: "Address (ঠিকানা)", value: "ঐচ্ছিক (Optional)" },
    { num: 6, name: "Opening Balance (পূর্বের বকেয়া ৳)", value: "ঐচ্ছিক (ডিফল্ট 0)" },
    { num: 7, name: "Business Type (poultry / medicine / both)", value: "ঐচ্ছিক (ডিফল্ট poultry)" },
  ];

  return (
    <div className="space-y-4">
      {/* Top Header & Breadcrumb matching suppliers-5.png */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl font-bold text-gray-800 tracking-tight flex items-center gap-2">
            <span>Import Suppliers</span>
            <span className="text-xs font-normal text-gray-500">
              Bulk CSV Import
            </span>
          </h1>
        </div>

        <div className="flex items-center space-x-1.5 text-xs text-gray-500">
          <Link to="/" className="flex items-center hover:text-cyan-600">
            <Home className="w-3.5 h-3.5 mr-1" />
            Home
          </Link>
          <span>&gt;</span>
          <Link to="/suppliers" className="hover:text-cyan-600">
            Suppliers List
          </Link>
          <span>&gt;</span>
          <span className="text-gray-700 font-medium">Import Suppliers</span>
        </div>
      </div>

      {/* Upload Box matching "Please Enter Valid Data" */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 border-t-4 border-t-[#00a2d3] overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-200 bg-gray-50/50">
          <h2 className="text-sm font-semibold text-gray-800">
            Please Enter Valid Data
          </h2>
        </div>

        <form onSubmit={handleImport} className="p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 items-center gap-4 text-xs">
            <label className="md:text-right font-medium text-gray-700">
              Warehouse (গুদাম)<span className="text-red-500 font-bold">*</span>
            </label>
            <div className="md:col-span-2">
              <WarehouseSelect
                value={importWarehouseId}
                onChange={(v) => setImportWarehouseId(v)}
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded bg-white"
              />
              <p className="text-[11px] text-gray-500 mt-1">All imported suppliers belong to this warehouse.</p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 items-center gap-4 text-xs">
            <label className="md:text-right font-medium text-gray-700">
              Import Suppliers<span className="text-red-500 font-bold">*</span>
            </label>
            <div className="md:col-span-2">
              <CsvFileUploader
                onFileSelect={handleFileSelect}
                selectedFileName={file?.name}
                onClear={handleClear}
                rowCount={parsedRows.length}
                helperText="File must be in CSV format • Max 10MB"
              />
            </div>
          </div>

          {/* Buttons */}
          <div className="flex items-center justify-start md:pl-48 space-x-3 pt-2">
            <button
              type="submit"
              disabled={loading || parsedRows.length === 0}
              className="px-6 py-2 bg-[#00a65a] hover:bg-[#008d4c] text-white font-medium text-xs rounded shadow-xs transition inline-flex items-center space-x-1.5 disabled:opacity-40"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{loading ? "Importing..." : "Import"}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/suppliers")}
              className="px-6 py-2 bg-[#f39c12] hover:bg-[#e08e0b] text-white font-medium text-xs rounded shadow-xs transition inline-flex items-center space-x-1.5"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close</span>
            </button>
          </div>
        </form>
      </div>

      {/* CSV Rows Preview If Uploaded */}
      {parsedRows.length > 0 && (
        <div className="bg-white rounded-lg shadow-sm border border-cyan-200 p-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold text-cyan-800 flex items-center gap-1.5">
              <FileSpreadsheet className="w-4 h-4 text-cyan-600" />
              <span>CSV Preview: {parsedRows.length} Rows Ready for Import</span>
            </h3>
            <span className="text-xs text-emerald-600 font-medium">Valid CSV Format</span>
          </div>
          <div className="max-h-48 overflow-y-auto text-xs border border-gray-200 rounded">
            <TableScroll><table className="w-full text-left">
              <thead className="bg-gray-100 text-gray-700 font-semibold sticky top-0">
                <tr>
                  <th className="p-2">#</th>
                  <th className="p-2">Supplier Name</th>
                  <th className="p-2">Mobile</th>
                  <th className="p-2">City</th>
                  <th className="p-2">Opening Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {parsedRows.slice(0, 10).map((r, i) => (
                  <tr key={i} className="hover:bg-gray-50">
                    <td className="p-2 text-gray-500">{i + 1}</td>
                    <td className="p-2 font-medium">{r["Supplier Name"] || r.name}</td>
                    <td className="p-2">{r["Mobile"] || r.mobile || "-"}</td>
                    <td className="p-2">{r["City"] || r.city || "-"}</td>
                    <td className="p-2 font-semibold">
                      ৳ {r["Opening Balance"] || r.openingBalance || 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></TableScroll>
          </div>
        </div>
      )}

      {/* Import Instructions Box matching bottom of suppliers-5.png */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-200 flex items-center justify-between bg-gray-50/50">
          <h2 className="text-sm font-semibold text-gray-800">
            Import Instructions
          </h2>
          <button
            type="button"
            onClick={handleDownloadSample}
            className="px-3 py-1.5 bg-[#00a2d3] hover:bg-[#008cb6] text-white text-xs font-semibold rounded shadow-xs transition inline-flex items-center space-x-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Example Format</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <TableScroll><table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#e8ecf1] text-gray-700 font-semibold border-b border-gray-300">
              <tr>
                <th className="px-4 py-2.5 w-16">#</th>
                <th className="px-4 py-2.5">Column Name</th>
                <th className="px-4 py-2.5">Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {instructions.map((item) => (
                <tr key={item.num} className="hover:bg-gray-50">
                  <td className="px-4 py-2 font-medium text-gray-600">{item.num}</td>
                  <td className="px-4 py-2 font-semibold text-gray-800">{item.name}</td>
                  <td
                    className={`px-4 py-2 ${
                      item.value === "Required"
                        ? "text-emerald-600 font-bold"
                        : "text-gray-500 italic"
                    }`}
                  >
                    {item.value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table></TableScroll>
        </div>
      </div>
    </div>
  );
}

import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  FileSpreadsheet,
  Download,
  Upload,
  CheckCircle2,
  ArrowLeft,
  Info,
} from "lucide-react";
import toast from "react-hot-toast";
import CompanySelect from "../../components/common/CompanySelect.jsx";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import api from "../../services/api.js";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";

export default function ImportServices() {
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [parsedRows, setParsedRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [companyId, setCompanyId] = useState("");
  const { isSuperAdmin: chooseCompany } = useWarehouseScope();
  const [summary, setSummary] = useState(null);

  const handleDownloadSample = () => {
    const csvContent =
      "Service Name,Service Code,Category,Price Without Tax,Sales Price,SAC,Business Type,Description\n" +
      '"Veterinary Farm Visit & Consultation","SV1001","Veterinary Medicine",1200,1200,"9983","both","Expert flock disease diagnosis and prescription"\n' +
      '"Poultry Vaccination Administration","SV1002","Poultry Feed",600,600,"9983","poultry","Complete ND & Gumboro administration per 1000 birds"\n' +
      '"Custom Broiler Dressing Service","SV1003","Broiler Chicken",25,25,"9988","poultry","Defeathering and portioning per bird"\n';

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "billing_book_services_sample.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("Sample Services CSV template downloaded");
  };

  const handleFileChange = (e) => {
    const selected = e.target.files[0];
    if (!selected) return;

    if (!selected.name.endsWith(".csv")) {
      toast.error("Please upload a valid CSV file (.csv)");
      return;
    }

    setFile(selected);
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target.result;
        const lines = text.split(/\r\n|\n/).filter((l) => l.trim() !== "");
        if (lines.length < 2) {
          toast.error("CSV has no data rows");
          return;
        }

        const headers = lines[0].split(",").map((h) => h.replace(/^["']|["']$/g, "").trim());
        const rows = [];

        for (let i = 1; i < lines.length; i++) {
          const values = [];
          let cur = "";
          let insideQuotes = false;
          for (const char of lines[i]) {
            if (char === '"' || char === "'") insideQuotes = !insideQuotes;
            else if (char === "," && !insideQuotes) {
              values.push(cur.trim());
              cur = "";
            } else {
              cur += char;
            }
          }
          values.push(cur.trim());

          const rowObj = {};
          headers.forEach((h, idx) => {
            rowObj[h] = values[idx] || "";
          });
          rows.push(rowObj);
        }

        setParsedRows(rows);
        toast.success(`Parsed ${rows.length} services from CSV`);
      } catch (err) {
        toast.error("Failed to parse CSV: " + err.message);
      }
    };
    reader.readAsText(selected);
  };

  const handleUpload = async () => {
    if (parsedRows.length === 0) {
      toast.error("No service rows to import");
      return;
    }
    if (chooseCompany && !companyId) {
      toast.error("কোম্পানি নির্বাচন করুন (Please select a company)");
      return;
    }

    try {
      setLoading(true);
      const res = await api.post("/services/import", { services: parsedRows, adminId: companyId || undefined });
      setSummary(res.data?.data);
      toast.success(res.data?.message || "Services imported successfully!");
    } catch (err) {
      toast.error(err.response?.data?.message || "Import failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <ERPPageHeader
        title="Import Services"
        breadcrumbs={[
          { label: "Dashboard", link: "/dashboard" },
          { label: "Services", link: "/services" },
          { label: "Import Services" },
        ]}
        actionButton={
          <Link
            to="/services"
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 text-xs font-semibold rounded transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Services</span>
          </Link>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-2 bg-white rounded-lg shadow-sm border border-gray-200 p-6 space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-gray-200">
            <div className="flex items-center space-x-2">
              <FileSpreadsheet className="w-5 h-5 text-blue-600" />
              <h2 className="text-sm font-bold text-gray-800 uppercase">
                Upload Services CSV
              </h2>
            </div>
            <button
              type="button"
              onClick={handleDownloadSample}
              className="inline-flex items-center space-x-1 px-3 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-300 rounded text-xs font-semibold transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Sample Format</span>
            </button>
          </div>

          <CompanySelect value={companyId} onChange={setCompanyId} />

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-2">
              Choose CSV File <span className="text-red-500">*</span>
            </label>
            <div className="border-2 border-dashed border-gray-300 hover:border-emerald-500 rounded-lg p-6 text-center transition cursor-pointer bg-slate-50/50">
              <input
                type="file"
                accept=".csv"
                onChange={handleFileChange}
                className="hidden"
                id="service-csv-file"
              />
              <label htmlFor="service-csv-file" className="cursor-pointer space-y-2 block">
                <Upload className="w-8 h-8 text-emerald-600 mx-auto" />
                <div className="text-xs font-bold text-gray-700">
                  {file ? file.name : "Click to select CSV file"}
                </div>
                <div className="text-xs text-gray-500">
                  Recommended batch: Up to 500 services
                </div>
              </label>
            </div>
          </div>

          {summary && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg space-y-2 text-xs">
              <div className="flex items-center space-x-2 text-emerald-800 font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Imported: {summary.importedCount} services</span>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end space-x-3 pt-3 border-t border-gray-200">
            <button
              type="button"
              onClick={() => navigate("/services")}
              className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 text-xs font-semibold rounded"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleUpload}
              disabled={loading || parsedRows.length === 0}
              className="inline-flex items-center space-x-2 px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded shadow transition disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              <span>{loading ? "Importing..." : `Import ${parsedRows.length} Services`}</span>
            </button>
          </div>
        </div>

        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-5 space-y-4">
          <div className="flex items-center space-x-2 text-xs font-bold text-gray-800 uppercase border-b border-gray-200 pb-2">
            <Info className="w-4 h-4 text-blue-600" />
            <span>Instructions & Headers</span>
          </div>

          <div className="space-y-2 text-xs text-gray-600 text-xs">
            <p>Ensure your CSV headers match the sample template:</p>
            <ul className="list-disc pl-4 space-y-1 text-gray-700">
              <li><strong>Service Name</strong> (Required)</li>
              <li><strong>Price Without Tax</strong> or Sales Price</li>
              <li><strong>Category</strong> (Matches category name)</li>
              <li><strong>SAC Code</strong> (e.g. 9983)</li>
              <li><strong>Business Type</strong> (poultry, medicine, both)</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

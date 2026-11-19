import React, { useState } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import { Link, useNavigate } from "react-router-dom";
import {
  FileSpreadsheet,
  Download,
  Upload,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  Info,
} from "lucide-react";
import toast from "react-hot-toast";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import api from "../../services/api.js";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";

export default function ImportItems() {
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [parsedRows, setParsedRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [importWarehouseId, setImportWarehouseId] = useState("");
  const [importSummary, setImportSummary] = useState(null);

  // Clean Sample CSV generator for Poultry & Medicine
  const handleDownloadSample = () => {
    const csvContent =
      "ItemName,Category,Brand,Unit,PurchasePrice,SalesPrice,OpeningStock,AlertQty,BusinessScope,Warehouse,Description,LotNumber,ExpiryDate\n" +
      '"Broiler Feed Finisher (50KG)","Poultry Feed","Kazi Farms","Bag",3400,3740,50,10,"poultry","Main Warehouse","Finisher feed 50kg bag","LOT-F01","2027-06-30"\n' +
      '"Napa Extend 665mg Strip","Medicine","Square Pharmaceuticals","Strip",18,21,200,30,"medicine","Main Warehouse","Paracetamol strip","LOT-N22","2027-12-31"\n' +
      '"Sonali Parent DOC Day Old Chicks","Chicks","Nourish Poultry","Pcs",40,50,500,50,"poultry","Main Warehouse","Day old chicks","",""\n' +
      '"Renamycin Vet 100ml Injectable","Antibiotics","Renata Animal Health","Bottle",210,250,0,10,"medicine","Main Warehouse","Blank product - stock comes later via Purchase","",""\n';

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "billing_book_items_sample.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("Sample CSV template downloaded");
  };

  // Client-side CSV parser
  const handleFileChange = (e) => {
    const selectedFile = e.target.files[0];
    if (!selectedFile) return;

    if (!selectedFile.name.toLowerCase().endsWith(".csv")) {
      toast.error("Please upload a valid CSV file (.csv)");
      return;
    }

    setFile(selectedFile);
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        // Standards-compliant CSV reader. The old one treated an apostrophe as a quote, so a name
        // like "Farmer's Feed" swallowed the following commas and shifted every column; it also
        // kept Excel's UTF-8 BOM on the first header, which made "ItemName" unreadable.
        const text = String(event.target.result || "").replace(/^\uFEFF/, "");
        const table = [];
        let record = [];
        let cell = "";
        let inQuotes = false;
        for (let i = 0; i < text.length; i++) {
          const ch = text[i];
          if (inQuotes) {
            if (ch === '"') {
              if (text[i + 1] === '"') {
                cell += '"';
                i++;
              } else {
                inQuotes = false;
              }
            } else {
              cell += ch;
            }
          } else if (ch === '"') {
            inQuotes = true;
          } else if (ch === ",") {
            record.push(cell.trim());
            cell = "";
          } else if (ch === "\n" || ch === "\r") {
            if (ch === "\r" && text[i + 1] === "\n") i++;
            record.push(cell.trim());
            cell = "";
            table.push(record);
            record = [];
          } else {
            cell += ch;
          }
        }
        if (cell !== "" || record.length > 0) {
          record.push(cell.trim());
          table.push(record);
        }
        const lines = table.filter((r) => r.some((v) => v !== ""));
        if (lines.length < 2) {
          toast.error("CSV file is empty or missing data rows");
          return;
        }

        const headers = lines[0].map((h) => h.replace(/^\uFEFF/, "").trim());
        const rows = lines.slice(1).map((values) => {
          const rowObj = {};
          headers.forEach((header, idx) => {
            if (header) rowObj[header] = values[idx] || "";
          });
          return rowObj;
        });

        if (rows.length > 500) {
          toast.error(`এই ফাইলে ${rows.length} টি সারি আছে। একবারে সর্বোচ্চ ৫০০ টি পণ্য আপলোড করা যায় (Max 500 rows per upload).`);
          setParsedRows([]);
          return;
        }

        setImportSummary(null);
        setParsedRows(rows);
        toast.success(`Parsed ${rows.length} items from CSV`);
      } catch (err) {
        toast.error("Error parsing CSV: " + err.message);
      }
    };
    reader.readAsText(selectedFile);
  };

  const handleUpload = async () => {
    if (parsedRows.length === 0) {
      toast.error("No items found to import");
      return;
    }
    if (!importWarehouseId) {
      toast.error("গুদাম নির্বাচন করুন (Please select a warehouse)");
      return;
    }

    try {
      setLoading(true);
      const res = await api.post("/items/import", { items: parsedRows, warehouseId: importWarehouseId }, { timeout: 300000 });
      const summary = res.data?.data || {};
      setImportSummary(summary);
      const failed = summary.failedCount ?? summary.errorCount ?? 0;
      if (failed > 0) {
        toast.error(`${summary.importedCount || 0} imported, ${failed} row(s) failed - see the list below`);
      } else {
        toast.success(res.data?.message || "Import completed successfully!");
      }
      // A second click must not import the same rows again
      setParsedRows([]);
      setFile(null);
    } catch (err) {
      const status = err.response?.status;
      toast.error(
        status === 413
          ? "ফাইলটি অনেক বড় — কম সারি দিয়ে আবার চেষ্টা করুন (File too large)"
          : err.response?.data?.message || (err.code === "ECONNABORTED" ? "Import timed out - try fewer rows" : "Import failed")
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <ERPPageHeader
        title="Import Items (এক্সেল / সিএসভি পণ্য ইমপোর্ট)"
        subtitle="Bulk import items and opening stock from CSV"
        breadcrumbs={[
          { label: "Dashboard", link: "/dashboard" },
          { label: "Items List", link: "/items" },
          { label: "Import Items" },
        ]}
        actionButton={
          <Link
            to="/items"
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 text-xs font-semibold rounded transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Items</span>
          </Link>
        }
      />

      {/* Main Instructions & File Selection */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Left Column: File Upload Form */}
        <div className="md:col-span-2 bg-white rounded-lg shadow-sm border border-gray-200 p-6 space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-gray-200">
            <div className="flex items-center space-x-2">
              <FileSpreadsheet className="w-5 h-5 text-blue-600" />
              <h2 className="text-sm font-bold text-gray-800 uppercase">
                Upload CSV File (ফাইল আপলোড)
              </h2>
            </div>
            <button
              type="button"
              onClick={handleDownloadSample}
              className="inline-flex items-center space-x-1 px-3 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-300 rounded text-xs font-semibold transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Sample CSV (নমুনা ফাইল)</span>
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-2">
              Warehouse (গুদাম) <span className="text-red-500">*</span>
            </label>
            <WarehouseSelect
              value={importWarehouseId}
              onChange={(v) => setImportWarehouseId(v)}
              className="w-full px-3 py-2 text-xs border border-gray-300 rounded bg-white"
            />
            <p className="text-[11px] text-gray-500 mt-1">Rows without a Warehouse column go to this warehouse (and its company).</p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-2">
              Select CSV File to Upload <span className="text-red-500">*</span>
            </label>
            <div className="border-2 border-dashed border-gray-300 hover:border-emerald-500 rounded-lg p-6 text-center transition cursor-pointer bg-slate-50/50">
              <input
                type="file"
                accept=".csv"
                onChange={handleFileChange}
                className="hidden"
                id="csv-file-input"
              />
              <label
                htmlFor="csv-file-input"
                className="cursor-pointer space-y-2 block"
              >
                <Upload className="w-8 h-8 text-emerald-600 mx-auto" />
                <div className="text-xs font-bold text-gray-700">
                  {file ? file.name : "Click to choose CSV file or drag and drop"}
                </div>
                <div className="text-xs text-gray-500">
                  Supported format: CSV (Max recommended size: 500 records per upload)
                </div>
              </label>
            </div>
          </div>

          {/* Import Results Summary */}
          {importSummary && (
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg space-y-2">
              <div className="flex items-center space-x-2 text-emerald-800 font-bold text-xs">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Import Finished! Successfully imported: {importSummary.importedCount || 0} items</span>
              </div>
              {(importSummary.failedCount ?? importSummary.errorCount ?? 0) > 0 && (
                <div className="text-xs text-amber-700">
                  {importSummary.failedCount ?? importSummary.errorCount} row(s) had issues:
                  <ul className="list-disc list-inside mt-1 text-[11px] text-red-600">
                    {importSummary.errors?.slice(0, 50).map((e, idx) => (
                      <li key={idx}>{e}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => navigate("/items")}
                  className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-bold transition cursor-pointer"
                >
                  View Items List
                </button>
              </div>
            </div>
          )}

          {/* Action Button */}
          <div className="flex items-center justify-end space-x-3 pt-4 border-t border-gray-100">
            <Link
              to="/items"
              className="px-5 py-2 text-xs font-semibold text-gray-600 hover:text-gray-800 bg-gray-100 hover:bg-gray-200 rounded transition"
            >
              Cancel
            </Link>
            <button
              type="button"
              onClick={handleUpload}
              disabled={loading || parsedRows.length === 0}
              className="inline-flex items-center space-x-2 px-6 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded shadow-xs transition disabled:opacity-50 cursor-pointer"
            >
              {loading ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Importing {parsedRows.length} items...</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  <span>Start Import ({parsedRows.length} Items)</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right Column: Clean CSV Column Guide */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-5 space-y-4">
          <div className="flex items-center space-x-2 text-xs font-bold text-gray-800 uppercase border-b border-gray-200 pb-2">
            <Info className="w-4 h-4 text-emerald-600" />
            <span>CSV Column Guide (কলাম নির্দেশিকা)</span>
          </div>

          <div className="space-y-3 text-xs text-gray-600">
            <div className="p-2.5 bg-blue-50/60 rounded border border-blue-100 text-xs">
              <span className="font-bold text-blue-900 block mb-0.5">
                Note on Server Performance:
              </span>
              Recommended batch size is <strong>400 to 500 items</strong> per upload for smooth processing.
            </div>

            <div className="overflow-x-auto text-xs">
              <TableScroll><table className="w-full border-collapse">
                <thead>
                  <tr className="bg-gray-100 text-gray-700">
                    <th className="p-1.5 border text-left">Column Name</th>
                    <th className="p-1.5 border text-left">Required</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  <tr>
                    <td className="p-1.5 font-semibold text-gray-800">ItemName</td>
                    <td className="p-1.5 text-red-600 font-bold">Yes (আবশ্যক)</td>
                  </tr>
                  <tr>
                    <td className="p-1.5">Category</td>
                    <td className="p-1.5 text-gray-500">Optional</td>
                  </tr>
                  <tr>
                    <td className="p-1.5">Brand</td>
                    <td className="p-1.5 text-gray-500">Optional</td>
                  </tr>
                  <tr>
                    <td className="p-1.5">Unit</td>
                    <td className="p-1.5 text-gray-500">Optional (Bag/Pcs/KG)</td>
                  </tr>
                  <tr>
                    <td className="p-1.5">PurchasePrice</td>
                    <td className="p-1.5 text-gray-500">Optional (৳ ক্রয় মূল্য)</td>
                  </tr>
                  <tr>
                    <td className="p-1.5">SalesPrice</td>
                    <td className="p-1.5 text-gray-500">Optional (৳ বিক্রয় মূল্য)</td>
                  </tr>
                  <tr>
                    <td className="p-1.5">OpeningStock</td>
                    <td className="p-1.5 text-gray-500">Optional — 0 or blank = Blank Product (stock added later by Purchase)</td>
                  </tr>
                  <tr>
                    <td className="p-1.5">Warehouse</td>
                    <td className="p-1.5 text-gray-500">Exact warehouse name. Required when OpeningStock &gt; 0 and you have more than one warehouse (Managers: auto = own warehouse)</td>
                  </tr>
                  <tr>
                    <td className="p-1.5">Description</td>
                    <td className="p-1.5 text-gray-500">Optional (পণ্যের বিবরণ)</td>
                  </tr>
                  <tr>
                    <td className="p-1.5">LotNumber</td>
                    <td className="p-1.5 text-gray-500">Optional — batch/lot of the opening stock</td>
                  </tr>
                  <tr>
                    <td className="p-1.5">ExpiryDate</td>
                    <td className="p-1.5 text-gray-500">Optional — format YYYY-MM-DD; applies to the opening-stock batch (used by FEFO)</td>
                  </tr>
                  <tr>
                    <td className="p-1.5">AlertQty</td>
                    <td className="p-1.5 text-gray-500">Optional (কম স্টকের সতর্কবার্তা)</td>
                  </tr>
                  <tr>
                    <td className="p-1.5">BusinessScope</td>
                    <td className="p-1.5 text-gray-500">poultry / medicine / both</td>
                  </tr>
                </tbody>
              </table></TableScroll>
            </div>
          </div>
        </div>
      </div>

      {/* CSV Rows Live Preview */}
      {parsedRows.length > 0 && (
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wide">
              Preview Parsed Items ({parsedRows.length} total)
            </h3>
            <span className="text-xs text-gray-500">Showing first 5 rows</span>
          </div>

          <div className="overflow-x-auto">
            <TableScroll><table className="w-full text-xs text-left border border-gray-200">
              <thead className="bg-gray-100 text-gray-700 uppercase text-xs">
                <tr>
                  <th className="p-2 border">#</th>
                  <th className="p-2 border">Item Name</th>
                  <th className="p-2 border">Category</th>
                  <th className="p-2 border">Brand</th>
                  <th className="p-2 border">Unit</th>
                  <th className="p-2 border">Scope</th>
                  <th className="p-2 border">Purchase Price</th>
                  <th className="p-2 border">Sales Price</th>
                  <th className="p-2 border">Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {parsedRows.slice(0, 5).map((row, idx) => {
                  const name =
                    row.ItemName || row["Item Name"] || row.name || row.itemName;
                  const category =
                    row.Category || row["Category"] || row.category || "—";
                  const brand = row.Brand || row["Brand"] || row.brand || "—";
                  const unit = row.Unit || row["Unit"] || row.unit || "—";
                  const scope =
                    row.BusinessScope ||
                    row["Business Scope"] ||
                    row.businessType ||
                    "poultry";
                  const pPrice =
                    row.PurchasePrice ||
                    row["Purchase Price"] ||
                    row.priceWithoutTax ||
                    0;
                  const sPrice =
                    row.SalesPrice || row["Sales Price"] || row.salesPrice || 0;
                  const stock =
                    row.OpeningStock ||
                    row["Opening Stock"] ||
                    row.openingStock ||
                    0;

                  return (
                    <tr key={idx} className="hover:bg-gray-50">
                      <td className="p-2 border font-mono">{idx + 1}</td>
                      <td className="p-2 border font-bold text-gray-900">
                        {name}
                      </td>
                      <td className="p-2 border">{category}</td>
                      <td className="p-2 border">{brand}</td>
                      <td className="p-2 border">{unit}</td>
                      <td className="p-2 border capitalize">{scope}</td>
                      <td className="p-2 border">৳ {pPrice}</td>
                      <td className="p-2 border font-bold text-emerald-700">
                        ৳ {sPrice}
                      </td>
                      <td className="p-2 border">{stock}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table></TableScroll>
          </div>
        </div>
      )}
    </div>
  );
}

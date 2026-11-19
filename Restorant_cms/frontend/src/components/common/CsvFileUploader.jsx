import React, { useState, useRef } from "react";
import { FileSpreadsheet, Upload, CheckCircle2, Trash2, FolderOpen } from "lucide-react";
import toast from "react-hot-toast";

export default function CsvFileUploader({
  onFileSelect,
  selectedFileName = "",
  onClear,
  rowCount = 0,
  helperText = "File must be in CSV format • Max 10MB",
}) {
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef(null);

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const processFile = (file) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv")) {
      toast.error("শুধুমাত্র CSV ফাইল অনুমোদিত (Only .csv files are supported)");
      return;
    }
    if (onFileSelect) {
      onFileSelect(file);
    }
  };

  const handleInputChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      processFile(e.target.files[0]);
    }
  };

  return (
    <div className="space-y-1">
      <input
        type="file"
        ref={inputRef}
        accept=".csv"
        onChange={handleInputChange}
        className="hidden"
      />

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative rounded-lg border transition-all duration-200 p-3 flex items-center justify-between gap-3 ${
          isDragging
            ? "border-cyan-500 bg-cyan-50/70 ring-2 ring-cyan-200"
            : selectedFileName
            ? "border-emerald-300 bg-emerald-50/30"
            : "border-dashed border-gray-300 hover:border-cyan-500 bg-white hover:bg-cyan-50/20"
        }`}
      >
        {selectedFileName ? (
          <>
            <div className="flex items-center space-x-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-bold text-gray-800 truncate">
                    {selectedFileName}
                  </span>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                </div>
                <div className="text-xs text-emerald-700 font-medium">
                  {rowCount > 0
                    ? `✓ ${rowCount} টি রেকর্ড সফলভাবে লোড হয়েছে`
                    : "CSV ফাইল নির্বাচিত হয়েছে"}
                </div>
              </div>
            </div>

            <div className="flex items-center space-x-2 shrink-0">
              <button
                type="button"
                onClick={() => inputRef.current && inputRef.current.click()}
                className="px-2.5 py-1.5 bg-white hover:bg-gray-100 text-gray-700 border border-gray-200 rounded text-xs font-medium inline-flex items-center gap-1 transition shadow-xs"
              >
                <span>Change</span>
              </button>
              {onClear && (
                <button
                  type="button"
                  onClick={onClear}
                  className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded transition"
                  title="Remove file"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <div
              onClick={() => inputRef.current && inputRef.current.click()}
              className="flex items-center space-x-3 cursor-pointer flex-1 min-w-0"
            >
              <div className="w-9 h-9 rounded-lg bg-cyan-50 border border-cyan-100 flex items-center justify-center text-cyan-600 shrink-0">
                <Upload className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-semibold text-gray-800">
                    Choose CSV File
                  </span>
                  <span className="text-xs text-gray-500">
                    (No file selected)
                  </span>
                </div>
                <div className="text-xs text-gray-400">
                  {helperText}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => inputRef.current && inputRef.current.click()}
              className="px-3.5 py-1.5 bg-cyan-600 hover:bg-cyan-700 text-white rounded text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition shrink-0"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Browse...</span>
            </button>
          </>
        )}
      </div>
    </div>
  );
}


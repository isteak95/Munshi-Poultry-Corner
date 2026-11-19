import React, { useState, useRef } from "react";
import api from "../../services/api.js";
import toast from "react-hot-toast";
import {
  UploadCloud,
  Image as ImageIcon,
  FileText,
  Trash2,
  RefreshCw,
  Eye,
  Loader2,
  CheckCircle2,
  X,
  ExternalLink,
  FolderOpen,
} from "lucide-react";

export default function ImageUploader({
  label = "ছবি বা ফাইল (Image / Attachment)",
  value = "",
  onChange,
  className = "",
  previewHeight = "h-44",
  objectFit = "cover",
  helperText = "JPG, PNG, WEBP, PDF • Max 5MB",
  disabled = false,
  compact = false, // Set true for horizontal form-row layout (e.g. Customer/Supplier attachment)
  accept = "image/jpeg,image/png,image/webp,image/svg+xml,application/pdf",
}) {
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [previewError, setPreviewError] = useState(false);
  const [viewModalOpen, setViewModalOpen] = useState(false);
  const fileInputRef = useRef(null);

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled && !uploading) {
      setIsDragging(true);
    }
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
    if (disabled || uploading) return;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      uploadFile(file);
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      uploadFile(file);
    }
  };

  const uploadFile = async (file) => {
    // Validate file extension
    const validExtensions = /\.(jpg|jpeg|png|webp|svg|pdf)$/i;
    if (!validExtensions.test(file.name) && !file.type.match(/(image\/|application\/pdf)/)) {
      toast.error("শুধুমাত্র JPG, PNG, WEBP, SVG অথবা PDF ফরম্যাট সমর্থিত (Only images & PDF supported)");
      return;
    }

    // Validate size (5MB max)
    if (file.size > 5 * 1024 * 1024) {
      toast.error("ফাইলের সাইজ সর্বোচ্চ ৫ মেগাবাইট হতে পারবে (File exceeds 5MB limit)");
      return;
    }

    try {
      setUploading(true);
      setUploadProgress(15);
      setPreviewError(false);

      const formData = new FormData();
      formData.append("image", file);

      const progressInterval = setInterval(() => {
        setUploadProgress((prev) => (prev < 85 ? prev + 12 : prev));
      }, 120);

      const response = await api.post("/upload", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            const percent = Math.round(
              (progressEvent.loaded * 100) / progressEvent.total
            );
            setUploadProgress(Math.min(95, percent));
          }
        },
      });

      clearInterval(progressInterval);
      setUploadProgress(100);

      const uploadedUrl = response.data?.data?.url;
      if (uploadedUrl) {
        if (onChange) onChange(uploadedUrl);
        toast.success("ফাইল সফলভাবে আপলোড হয়েছে! (File uploaded successfully)");
      } else {
        throw new Error("Invalid response from upload server");
      }
    } catch (err) {
      console.error("Upload error:", err);
      toast.error(
        err.response?.data?.message ||
        "ফাইল আপলোড ব্যর্থ হয়েছে, আবার চেষ্টা করুন (Upload failed)"
      );
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleRemove = (e) => {
    e?.stopPropagation();
    if (onChange) onChange("");
    setPreviewError(false);
  };

  const triggerSelect = (e) => {
    e?.stopPropagation();
    if (!disabled && !uploading && fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const hasFile = Boolean(value && value.trim() && !previewError);
  const isPdf = typeof value === "string" && (value.toLowerCase().endsWith(".pdf") || value.includes(".pdf?"));

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <label className="block text-xs font-semibold text-gray-700 tracking-wide">
          {label}
        </label>
      )}

      {/* Hidden input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept={accept}
        className="hidden"
        disabled={disabled || uploading}
      />

      {/* ------------------------------------------------------------- */}
      {/* COMPACT / ROW VARIANT (For Customer/Supplier form attachments) */}
      {/* ------------------------------------------------------------- */}
      {compact ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`relative rounded-lg border transition-all duration-200 p-2.5 sm:p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${isDragging
              ? "border-[#3c8dbc] bg-sky-50 shadow-xs ring-2 ring-sky-200"
              : hasFile
                ? "border-slate-200 bg-slate-50/70"
                : "border-dashed border-[#d2d6de] hover:border-[#3c8dbc] bg-[#fdfdfd] hover:bg-sky-50/30"
            }`}
        >
          {uploading ? (
            <div className="flex items-center space-x-3 w-full py-1">
              <Loader2 className="w-5 h-5 text-[#3c8dbc] animate-spin shrink-0" />
              <div className="flex-1">
                <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1">
                  <span>ফাইল আপলোড হচ্ছে... (Uploading)</span>
                  <span className="font-bold text-[#3c8dbc]">{uploadProgress}%</span>
                </div>
                <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-[#3c8dbc] h-full rounded-full transition-all duration-200"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            </div>
          ) : hasFile ? (
            /* Uploaded State */
            <>
              <div className="flex items-center space-x-3 min-w-0">
                <div className="w-11 h-11 rounded border border-slate-300 overflow-hidden bg-white shrink-0 flex items-center justify-center shadow-xs">
                  {isPdf ? (
                    <FileText className="w-6 h-6 text-rose-500" />
                  ) : (
                    <img
                      src={value}
                      alt="Thumbnail"
                      onError={() => setPreviewError(true)}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center space-x-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#00a65a] shrink-0" />
                    <span className="text-xs sm:text-sm font-semibold text-slate-800 truncate">
                      ফাইল সংযুক্ত আছে (File Attached)
                    </span>
                  </div>
                  <div className="flex items-center space-x-2 mt-1">
                    <button
                      type="button"
                      onClick={() => setViewModalOpen(true)}
                      className="px-2.5 py-1 bg-[#00a65a] hover:bg-[#008d4c] text-white rounded text-xs font-semibold inline-flex items-center gap-1 shadow-xs transition cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>প্রিভিউ দেখুন (Click to view)</span>
                    </button>
                    <span className="text-xs text-slate-500">
                      {isPdf ? "PDF Document" : "Image File"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center space-x-2 shrink-0 self-end sm:self-center">
                <button
                  type="button"
                  onClick={triggerSelect}
                  className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 rounded text-xs font-semibold inline-flex items-center gap-1 transition shadow-xs cursor-pointer"
                  title="Change file"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#3c8dbc]" />
                  <span>পরিবর্তন</span>
                </button>
                <button
                  type="button"
                  onClick={handleRemove}
                  className="p-1.5 bg-rose-50 hover:bg-rose-100 text-[#dd4b39] border border-rose-200 rounded transition cursor-pointer"
                  title="Remove file"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </>
          ) : (
            /* Modern Enterprise Empty Dropzone Placeholder */
            <>
              <div
                onClick={triggerSelect}
                className="flex items-center space-x-3 cursor-pointer flex-1 min-w-0 group"
              >
                <div className="w-10 h-10 rounded-full bg-sky-100 border border-sky-200 flex items-center justify-center text-[#3c8dbc] group-hover:scale-105 group-hover:bg-[#3c8dbc] group-hover:text-white transition-all shrink-0 shadow-xs">
                  <UploadCloud className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-semibold text-slate-800 group-hover:text-[#3c8dbc] transition truncate">
                    ছবি বা ডকুমেন্ট নির্বাচন করুন (Attach File / Image)
                  </div>
                  <div className="flex items-center space-x-2 text-xs text-slate-500 mt-0.5">
                    <span className="font-semibold text-rose-600">সর্বোচ্চ ৫MB</span>
                    <span>•</span>
                    <span>ড্র্যাগ করুন বা ক্লিক করে ফাইল বাছুন</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={triggerSelect}
                className="px-3.5 py-1.5 bg-[#3c8dbc] hover:bg-[#367fa9] text-white rounded text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition shrink-0 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>ফাইল যুক্ত করুন</span>
              </button>
            </>
          )}
        </div>
      ) : (
        /* ------------------------------------------------------------- */
        /* FULL DROPZONE CARD VARIANT (For Items, Users, Company Profile) */
        /* ------------------------------------------------------------- */
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={!hasFile ? triggerSelect : undefined}
          className={`relative overflow-hidden rounded-xl border-2 transition-all duration-200 select-none ${previewHeight} ${hasFile
              ? "border-slate-200 bg-slate-900 group"
              : isDragging
                ? "border-[#3c8dbc] bg-sky-50/70 scale-[1.01] shadow-inner cursor-pointer"
                : "border-dashed border-slate-300 hover:border-[#3c8dbc] bg-gradient-to-b from-slate-50/80 to-white hover:from-sky-50/30 hover:to-white cursor-pointer shadow-xs hover:shadow-sm"
            }`}
        >
          {/* Uploaded Image or Document Preview */}
          {hasFile && !uploading && (
            <div className="relative w-full h-full flex items-center justify-center bg-slate-100">
              {isPdf ? (
                <div className="flex flex-col items-center justify-center p-4 text-center">
                  <FileText className="w-12 h-12 text-rose-500 mb-2" />
                  <span className="text-xs font-bold text-gray-700">PDF Document</span>
                  <span className="text-xs text-gray-400 mt-0.5">Click view to open</span>
                </div>
              ) : (
                <img
                  src={value}
                  alt="Uploaded Preview"
                  onError={() => setPreviewError(true)}
                  className={`w-full h-full ${objectFit === "contain"
                      ? "object-contain p-2"
                      : "object-cover"
                    }`}
                />
              )}

              {/* Hover Actions Overlay */}
              <div className="absolute inset-0 bg-slate-900/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2 p-3 backdrop-blur-[2px]">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setViewModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#00a65a] hover:bg-[#008d4c] text-white rounded-lg text-xs font-bold shadow transition"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>দেখুন (View)</span>
                </button>
                <button
                  type="button"
                  onClick={triggerSelect}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-white text-gray-800 hover:bg-gray-100 rounded-lg text-xs font-bold shadow transition"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#3c8dbc]" />
                  <span>Change</span>
                </button>
                <button
                  type="button"
                  onClick={handleRemove}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#dd4b39] hover:bg-rose-700 text-white rounded-lg text-xs font-bold shadow transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              </div>

              {/* Success Badge */}
              <div className="absolute top-2 right-2 bg-[#00a65a] text-white p-1 rounded-full shadow pointer-events-none">
                <CheckCircle2 className="w-3.5 h-3.5" />
              </div>
            </div>
          )}

          {/* Upload Progress Overlay */}
          {uploading && (
            <div className="absolute inset-0 bg-white/95 backdrop-blur-sm z-20 flex flex-col items-center justify-center p-4 text-center">
              <div className="relative mb-3">
                <Loader2 className="w-8 h-8 text-[#3c8dbc] animate-spin" />
              </div>
              <p className="text-xs font-bold text-gray-800 tracking-wide mb-1">
                ক্লাউডে আপলোড হচ্ছে... (Uploading...)
              </p>
              <div className="w-48 bg-gray-200 h-2 rounded-full overflow-hidden mt-1">
                <div
                  className="bg-[#3c8dbc] h-full rounded-full transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Empty Placeholder State */}
          {!hasFile && !uploading && (
            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center group">
              <div
                className={`w-14 h-14 rounded-full flex items-center justify-center mb-3 transition-all shadow-xs ${isDragging
                    ? "bg-sky-100 text-[#3c8dbc] scale-110"
                    : "bg-sky-50 text-[#3c8dbc] group-hover:scale-105 group-hover:bg-sky-100"
                  }`}
              >
                <UploadCloud className="w-7 h-7" />
              </div>

              <p className="text-xs sm:text-sm font-bold text-gray-800 mb-1 group-hover:text-[#3c8dbc] transition">
                ছবি বা ডকুমেন্ট নির্বাচন করুন বা ড্র্যাগ করে আনুন
              </p>
              <p className="text-xs text-gray-500 mb-3">
                (Drag & drop image here or click to browse)
              </p>

              <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#3c8dbc] hover:bg-[#367fa9] text-white text-xs font-semibold rounded-md shadow-xs transition mb-2">
                <FolderOpen className="w-3.5 h-3.5" />
                <span>ছবি বেছে নিন (Choose Image)</span>
              </div>

              <span className="inline-block text-xs font-medium text-gray-400">
                {helperText}
              </span>
            </div>
          )}
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* LIGHTBOX MODAL FOR "CLICK TO VIEW" */}
      {/* ------------------------------------------------------------- */}
      {viewModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setViewModalOpen(false)}
        >
          <div
            className="relative bg-white rounded-xl shadow-2xl max-w-3xl max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 bg-gray-50">
              <div className="flex items-center space-x-2">
                <Eye className="w-4 h-4 text-cyan-600" />
                <h3 className="text-xs font-bold text-gray-800">
                  ফাইল প্রিভিউ (Attachment Preview)
                </h3>
              </div>
              <div className="flex items-center space-x-2">
                <a
                  href={value}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-cyan-600 hover:text-cyan-700 inline-flex items-center gap-1 font-medium px-2 py-1 rounded hover:bg-cyan-50 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  নতুন ট্যাবে খুলুন (Open)
                </a>
                <button
                  type="button"
                  onClick={() => setViewModalOpen(false)}
                  className="p-1 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-4 flex items-center justify-center overflow-auto max-h-[75vh] bg-slate-900/5">
              {isPdf ? (
                <iframe
                  src={value}
                  title="PDF Preview"
                  className="w-full h-[600px] border-0 rounded"
                />
              ) : (
                <img
                  src={value}
                  alt="Full preview"
                  className="max-h-[70vh] max-w-full object-contain rounded shadow"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

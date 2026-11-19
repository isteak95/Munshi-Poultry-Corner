import React, { useState, useMemo, useRef } from "react";
import TableScroll from "./TableScroll.jsx";
import DateFilterInput from "./DateFilterInput.jsx";
import { Link } from "react-router-dom";
import {
  Plus,
  ArrowUpDown,
  ChevronDown,
  Edit2,
  Trash2,
  Copy,
  Printer,
  Download,
  Search,
  RefreshCw,
  Filter,
  RotateCcw,
} from "lucide-react";
import toast from "react-hot-toast";
import ActionDropdownPortal from "./ActionDropdownPortal.jsx";
import { printCleanTable } from "../../utils/exportUtils.js";
import { withCreatedAt } from "../../utils/createdAtColumn.jsx";
import { useLanguage } from "../../context/LanguageContext.jsx";
import usePermissions from "../../hooks/usePermissions.js";

// Defensive guard to ensure cell content is safely rendered in <td>.
// Prevents React from crashing when plain objects are accidentally returned.
function safeFormatCellContent(content, row, col) {
  if (content === null || content === undefined) {
    return "-";
  }

  // Valid React Elements (JSX, <span />, components, etc.)
  if (React.isValidElement(content)) {
    // Defensive check: if children contains an unrendered plain object, sanitize it to prevent React crash
    if (content.props && content.props.children !== undefined) {
      const ch = content.props.children;
      if (typeof ch === "object" && ch !== null && !React.isValidElement(ch)) {
        if (Array.isArray(ch)) {
          const hasInvalid = ch.some(
            (c) => typeof c === "object" && c !== null && !React.isValidElement(c)
          );
          if (hasInvalid) {
            const sanitized = ch.map((c) =>
              typeof c === "object" && c !== null && !React.isValidElement(c)
                ? safeFormatCellContent(c, row, col)
                : c
            );
            return React.cloneElement(content, {}, ...sanitized);
          }
        } else {
          const safeChild = safeFormatCellContent(ch, row, col);
          return React.cloneElement(content, {}, safeChild);
        }
      }
    }
    return content;
  }

  // Primitives
  if (typeof content === "string" || typeof content === "number" || typeof content === "boolean") {
    return content;
  }

  // Arrays
  if (Array.isArray(content)) {
    const allValid = content.every(
      (item) => React.isValidElement(item) || typeof item !== "object" || item === null
    );
    if (allValid) return content;
    return content.map((item, i) => (
      <React.Fragment key={i}>
        {safeFormatCellContent(item, row, col)}
        {i < content.length - 1 ? ", " : ""}
      </React.Fragment>
    ));
  }

  // Plain JavaScript Objects (NOT a valid React element)
  if (typeof content === "object") {
    // If content is the exact row object (e.g. from render: (val) => val || "—"), extract row[col.accessor]
    if (
      content === row &&
      col?.accessor &&
      row[col.accessor] !== undefined &&
      row[col.accessor] !== row
    ) {
      return safeFormatCellContent(row[col.accessor], row, col);
    }

    // Safely extract known label/name/title properties
    const safeString =
      content.name ||
      content.title ||
      content.fullName ||
      content.warehouseName ||
      content.shortName ||
      content.referenceNo ||
      content.transferCode ||
      content.expenseCode ||
      content.salesCode ||
      content.purchaseCode ||
      content.customerName ||
      content.supplierName ||
      content.accountName ||
      content.categoryName ||
      content.code ||
      null;

    if (safeString !== null && safeString !== undefined) return safeString;

    try {
      const json = JSON.stringify(content);
      return json === "{}" ? "-" : json;
    } catch {
      return "-";
    }
  }

  return String(content);
}

function renderCellContent(col, row, idx) {
  let rawContent;
  const hasAccessor = col.accessor && typeof col.accessor === "string";
  const cellValue = hasAccessor ? row[col.accessor] : undefined;

  if (typeof col.render === "function") {
    try {
      // If column has no accessor (e.g. Serial # column), pass idx as 2nd arg for (row, idx) callers
      // and as 3rd arg for (row, val, idx) callers to prevent NaN.
      const secondArg = hasAccessor ? cellValue : idx;
      rawContent = col.render(row, secondArg, idx);
    } catch (err) {
      console.error("Error in ERPDataTable col.render:", err);
      rawContent = cellValue;
    }
  } else if (cellValue !== undefined) {
    rawContent = cellValue;
  } else {
    rawContent = "-";
  }

  return safeFormatCellContent(rawContent, row, col);
}

export default function ERPDataTable({
  title,
  addButtonLabel,
  addButtonLink,
  permissionModule,
  columns: columnsProp = [],
  // every list shows the shared "Created at" column (BD date + time); only a table that is not a list of saved records opts out
  hideCreatedAt = false,
  data = [],
  loading = false,
  onToggleStatus,
  onEdit,
  onDelete,
  editLinkPrefix,
  keyField = "_id",
  renderCustomActions,
  renderFooter,
  extraHeaderControls,
  actionDropdownWidth = "w-52",
  hideActions = false,
  // filters: [{ key, label, type: "select" | "date" | "dateRange", options?: [{value,label}],
  //             allLabel?, getValue: (row) => value, match?: (row, selectedValue) => boolean }]
  filters = [],
  // Optional: (row) => string. When given, the search box matches ONLY against this text
  // (instead of guessing from rendered cells, which cannot see inside JSX cells).
  getSearchText,
}) {
  const { t, isBn } = useLanguage();
  const { can } = usePermissions();
  const canAdd = !permissionModule || can(permissionModule, "add");
  const canEdit = !permissionModule || can(permissionModule, "edit");
  const canDelete = !permissionModule || can(permissionModule, "delete");
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterValues, setFilterValues] = useState({});
  const [sortField, setSortField] = useState(null);
  const [sortDirection, setSortDirection] = useState("asc");
  const [selectedIds, setSelectedIds] = useState([]);
  const [activeActionDropdown, setActiveActionDropdown] = useState(null);
  const tableRef = useRef(null);

  const columns = useMemo(() => (hideCreatedAt ? columnsProp : withCreatedAt(columnsProp)), [columnsProp, hideCreatedAt]);

  // Check if columns already define an Action column to prevent duplicate action columns
  const hasCustomActionColumn = useMemo(
    () =>
      columns.some(
        (col) =>
          col.header?.toLowerCase() === "action" ||
          col.header?.includes("কাজ") ||
          col.header?.includes("অ্যাকশন") ||
          col.accessor === "actions"
      ),
    [columns]
  );
  const showBuiltinActionColumn =
    !hideActions &&
    !hasCustomActionColumn &&
    (renderCustomActions || canEdit || canDelete || onToggleStatus);

  // Search filtering
  const setFilterValue = (key, value) => {
    setFilterValues((prev) => ({ ...prev, [key]: value }));
    setCurrentPage(1);
  };

  const activeFilterCount = filters.filter((f) => {
    const v = filterValues[f.key];
    if (f.type === "dateRange") return !!(v?.from || v?.to);
    return v !== undefined && v !== "" && v !== "all";
  }).length;

  const resetFilters = () => {
    setFilterValues({});
    setSearchTerm("");
    setCurrentPage(1);
  };

  const toDay = (raw) => {
    if (!raw) return null;
    const d = new Date(raw);
    return isNaN(d) ? null : d.toISOString().slice(0, 10);
  };

  // Structured filters (select / date / date range)
  const prefilteredData = useMemo(() => {
    if (!filters.length) return data;
    return data.filter((row) =>
      filters.every((f) => {
        const v = filterValues[f.key];
        const rowVal = f.getValue ? f.getValue(row) : row[f.key];
        if (f.type === "dateRange") {
          if (!v?.from && !v?.to) return true;
          const day = toDay(rowVal);
          if (!day) return false;
          if (v.from && day < v.from) return false;
          if (v.to && day > v.to) return false;
          return true;
        }
        if (v === undefined || v === "" || v === "all") return true;
        if (typeof f.match === "function") return f.match(row, v);
        if (f.type === "date") return toDay(rowVal) === v;
        return String(rowVal ?? "") === String(v);
      })
    );
  }, [data, filters, filterValues]);

  const filteredData = useMemo(() => {
    if (!searchTerm.trim()) return prefilteredData;
    const term = searchTerm.trim().toLowerCase();

    if (typeof getSearchText === "function") {
      return prefilteredData.filter((row) => String(getSearchText(row) ?? "").toLowerCase().includes(term));
    }

    return prefilteredData.filter((row) => {
      return columns.some((col) => {
        let val;
        if (typeof col.render === "function") {
          try {
            val = col.render(row, col.accessor ? row[col.accessor] : undefined);
          } catch {
            val = col.accessor ? row[col.accessor] : "";
          }
        } else if (col.accessor) {
          val = row[col.accessor];
        } else {
          val = "";
        }

        if (val === null || val === undefined) return false;
        if (typeof val === "object") {
          if (React.isValidElement(val)) return false;
          val =
            val.name ||
            val.title ||
            val.fullName ||
            val.warehouseName ||
            val.referenceNo ||
            val.transferCode ||
            val.code ||
            "";
        }
        return String(val).toLowerCase().includes(term);
      });
    });
  }, [prefilteredData, searchTerm, columns, getSearchText]);

  // Sorting
  const sortedData = useMemo(() => {
    if (!sortField) return filteredData;
    return [...filteredData].sort((a, b) => {
      let aVal = a[sortField];
      let bVal = b[sortField];
      if (typeof aVal === "object" && aVal !== null) {
        aVal = aVal.name || aVal.title || aVal.warehouseName || aVal.referenceNo || "";
      }
      if (typeof bVal === "object" && bVal !== null) {
        bVal = bVal.name || bVal.title || bVal.warehouseName || bVal.referenceNo || "";
      }
      if (typeof aVal === "string") aVal = aVal.toLowerCase();
      if (typeof bVal === "string") bVal = bVal.toLowerCase();

      if (aVal < bVal) return sortDirection === "asc" ? -1 : 1;
      if (aVal > bVal) return sortDirection === "asc" ? 1 : -1;
      return 0;
    });
  }, [filteredData, sortField, sortDirection]);

  // Pagination
  const totalEntries = sortedData.length;
  const totalPages = Math.ceil(totalEntries / pageSize) || 1;
  const startIndex = (currentPage - 1) * pageSize;
  const paginatedData = sortedData.slice(startIndex, startIndex + pageSize);

  const handleSort = (accessor) => {
    if (!accessor) return;
    if (sortField === accessor) {
      setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(accessor);
      setSortDirection("asc");
    }
  };

  // Selection
  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedIds(paginatedData.map((d) => d[keyField]));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectRow = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // Export handlers
  const handleCopy = () => {
    if (sortedData.length === 0) {
      toast.error("No data to copy");
      return;
    }
    const headers = columns.map((c) => c.header).join("\t");
    const rows = sortedData
      .map((row) =>
        columns
          .map((c) => {
            const val = c.exportValue ? c.exportValue(row) : c.accessor ? row[c.accessor] : "";
            return val && typeof val === "object" ? JSON.stringify(val) : val;
          })
          .join("\t")
      )
      .join("\n");
    navigator.clipboard.writeText(`${headers}\n${rows}`);
    toast.success("Table data copied to clipboard!");
  };

  const handleExportCSV = () => {
    if (sortedData.length === 0) {
      toast.error("No data to export");
      return;
    }
    const headers = columns.map((c) => `"${c.header}"`).join(",");
    const rows = sortedData
      .map((row) =>
        columns
          .map((c) => {
            let val = c.exportValue ? c.exportValue(row) : c.accessor ? row[c.accessor] : "";
            if (val && typeof val === "object") val = val.name ?? val.warehouseName ?? val.shortName ?? "";
            return `"${String(val ?? "").replace(/"/g, '""')}"`;
          })
          .join(",")
      )
      .join("\n");
    const blob = new Blob(["﻿" + `${headers}\n${rows}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `${title || "export"}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("CSV Export downloaded!");
  };

  const handlePrint = () => {
    printCleanTable({
      title: title || "Records List",
      columns,
      data: sortedData,
      tableElement: tableRef.current,
    });
  };

  return (
    <div className="bg-white rounded-md border border-[#d2d6de] border-t-[3px] border-t-[#00c0ef] shadow-xs">
      {/* Table Card Header matching screenshot */}
      <div className="px-5 py-3.5 border-b border-[#f4f4f4] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white">
        <div className="flex items-center space-x-6">
          <h2 className="text-base sm:text-lg font-bold text-slate-800 tracking-tight">
            {t(title)}
          </h2>
          {extraHeaderControls && (
            <div className="flex items-center">{extraHeaderControls}</div>
          )}
        </div>
        {addButtonLabel && addButtonLink && canAdd && (
          <Link
            to={addButtonLink}
            className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 rounded bg-[#00c0ef] hover:bg-[#009abf] text-white text-sm font-semibold shadow-xs transition"
          >
            <Plus className="w-4 h-4" />
            <span>{t(addButtonLabel)}</span>
          </Link>
        )}
      </div>

      {/* Control Bar: Page Size, Export Buttons, Search */}
      <div className="p-3 sm:p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 text-sm border-b border-[#f4f4f4] bg-[#fafafa] export-toolbar print:hidden">
        {/* Page size */}
        <div className="flex items-center space-x-2 text-slate-700">
          <span>{isBn ? "দেখান" : "Show"}</span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setCurrentPage(1);
            }}
            className="px-2.5 py-1 bg-white border border-[#d2d6de] rounded text-sm focus:ring-1 focus:ring-[#3c8dbc] outline-none font-medium"
          >
            {[10, 25, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          <span>{isBn ? "টি রেকর্ড" : "entries"}</span>
        </div>

        {/* Export Buttons */}
        <div className="flex items-center flex-wrap gap-1">
          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs sm:text-sm shadow-xs transition"
            title="Copy to clipboard"
          >
            {isBn ? "কপি" : "Copy"}
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="px-3 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs sm:text-sm shadow-xs transition"
            title="Export Excel"
          >
            {isBn ? "এক্সেল" : "Excel"}
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="px-3 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs sm:text-sm shadow-xs transition"
            title="PDF preview / Print"
          >
            {isBn ? "পিডিএফ" : "PDF"}
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="px-3 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs sm:text-sm shadow-xs transition"
            title="Print"
          >
            {isBn ? "প্রিন্ট" : "Print"}
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="px-3 py-1 bg-white hover:bg-gray-100 text-slate-700 border border-[#d2d6de] font-medium rounded text-xs sm:text-sm shadow-xs transition"
            title="Export CSV"
          >
            {isBn ? "সিএসভি" : "CSV"}
          </button>
        </div>

        {/* Live Search Input */}
        <div className="flex items-center space-x-2">
          <span className="text-slate-700 font-medium">
            {isBn ? "খুঁজুন:" : "Search:"}
          </span>
          <div className="relative">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              placeholder={isBn ? "খুঁজুন..." : "Search..."}
              className="pl-3 pr-8 py-1 bg-white border border-[#d2d6de] rounded text-sm focus:ring-1 focus:ring-[#3c8dbc] focus:border-[#3c8dbc] outline-none w-36 sm:w-48"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm("")}
                className="absolute right-2 top-1 text-gray-400 hover:text-gray-600 font-bold"
              >
                ×
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Structured Filters */}
      {filters.length > 0 && (
        <div className="px-3 sm:px-4 py-3 border-b border-[#f4f4f4] bg-white print:hidden">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3 items-end">
            {filters.map((f) => {
              const v = filterValues[f.key];
              const inputCls =
                "w-full px-2.5 py-1.5 bg-white border border-[#d2d6de] rounded text-sm focus:ring-1 focus:ring-[#3c8dbc] focus:border-[#3c8dbc] outline-none";
              return (
                <div key={f.key} className="min-w-0">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    {f.label}
                  </label>
                  {f.type === "dateRange" ? (
                    <div className="flex items-center gap-1.5">
                      <DateFilterInput
                        value={v?.from || ""}
                        max={v?.to || undefined}
                        onChange={(e) => setFilterValue(f.key, { ...v, from: e.target.value })}
                        className={inputCls}
                        aria-label={`${f.label} from`}
                      />
                      <span className="text-gray-400 text-xs">–</span>
                      <DateFilterInput
                        value={v?.to || ""}
                        min={v?.from || undefined}
                        onChange={(e) => setFilterValue(f.key, { ...v, to: e.target.value })}
                        className={inputCls}
                        aria-label={`${f.label} to`}
                      />
                    </div>
                  ) : f.type === "date" ? (
                    <DateFilterInput
                      value={v || ""}
                      onChange={(e) => setFilterValue(f.key, e.target.value)}
                      className={inputCls}
                    />
                  ) : (
                    <select
                      value={v ?? "all"}
                      onChange={(e) => setFilterValue(f.key, e.target.value)}
                      className={inputCls}
                    >
                      <option value="all">{f.allLabel || `All ${f.label}`}</option>
                      {(f.options || []).map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              );
            })}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetFilters}
                disabled={!activeFilterCount && !searchTerm}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 border border-[#d2d6de] rounded text-sm font-medium shadow-xs transition"
                title="Reset all filters"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isBn ? "রিসেট" : "Reset"}</span>
              </button>
              {activeFilterCount > 0 && (
                <span className="inline-flex items-center gap-1 text-xs text-[#3c8dbc] font-semibold">
                  <Filter className="w-3 h-3" />
                  {activeFilterCount}
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Table Section */}
      <div className="min-h-[300px]">
        <TableScroll><table ref={tableRef} className="w-full text-left text-sm text-slate-800">
          <thead className="bg-[#f4f6f9] text-slate-700 font-semibold border-b border-[#d2d6de] select-none">
            <tr>
              <th className="w-10 px-3 py-2 text-center checkbox-col print:hidden" data-print-ignore="true">
                <input
                  type="checkbox"
                  onChange={handleSelectAll}
                  checked={
                    paginatedData.length > 0 &&
                    paginatedData.every((d) => selectedIds.includes(d[keyField]))
                  }
                  className="rounded border-gray-300 text-[#3c8dbc] focus:ring-[#3c8dbc] cursor-pointer"
                />
              </th>
              {columns.map((col, idx) => (
                <th
                  key={idx}
                  onClick={() => col.accessor && handleSort(col.accessor)}
                  className={`px-3 py-2 whitespace-nowrap text-sm font-semibold text-slate-700 ${col.accessor ? "cursor-pointer hover:bg-gray-200" : ""
                    } ${col.align === "right" ? "text-right" : col.align === "center" ? "text-center" : "text-left"}`}
                >
                  <div
                    className={`inline-flex items-center space-x-1.5 ${col.align === "right" ? "justify-end" : col.align === "center" ? "justify-center" : "justify-start"
                      }`}
                  >
                    <span>{t(col.header)}</span>
                    {col.accessor && (
                      <ArrowUpDown className="w-3.5 h-3.5 text-gray-500 opacity-60" />
                    )}
                  </div>
                </th>
              ))}
              {showBuiltinActionColumn && (
                <th className="px-3 py-2 text-center text-sm font-semibold text-slate-700 whitespace-nowrap min-w-[90px] action-column print:hidden" data-action-col="true">
                  {isBn ? "কাজ" : "Action"}
                </th>
              )}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#f4f4f4]">
            {loading ? (
              <tr>
                <td colSpan={columns.length + (showBuiltinActionColumn ? 2 : 1)} className="px-4 py-12 text-center text-gray-500">
                  <div className="inline-flex items-center space-x-2">
                    <div className="w-4 h-4 border-2 border-[#00c0ef] border-t-transparent rounded-full animate-spin" />
                    <span className="text-sm">Loading ERP records...</span>
                  </div>
                </td>
              </tr>
            ) : paginatedData.length > 0 ? (
              paginatedData.map((row, idx) => {
                const rowId = row[keyField];
                const isSelected = selectedIds.includes(rowId);
                const isActionOpen = activeActionDropdown === rowId;

                return (
                  <tr
                    key={rowId || idx}
                    className={`hover:bg-[#f9fafc] transition-colors ${isSelected ? "bg-blue-50/50" : ""
                      } ${isActionOpen ? "relative z-30" : ""}`}
                  >
                    {/* Checkbox */}
                    <td className="px-3 py-2 text-center checkbox-cell print:hidden" data-print-ignore="true">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleSelectRow(rowId)}
                        className="rounded border-gray-300 text-[#3c8dbc] focus:ring-[#3c8dbc] cursor-pointer"
                      />
                    </td>

                    {/* Dynamic Data Columns */}
                    {columns.map((col, cIdx) => {
                      if (col.accessor === "status" && !col.render) {
                        const statusVal = row.status;
                        const isActive = statusVal === "Active" || statusVal === "active";
                        return (
                          <td key={cIdx} className="px-3 py-2">
                            <button
                              type="button"
                              onClick={() => onToggleStatus && onToggleStatus(rowId)}
                              title="Click to toggle status"
                              className={`px-2.5 py-0.5 rounded text-xs font-semibold uppercase transition shadow-xs ${isActive
                                  ? "bg-[#00a65a] hover:bg-[#008d4c] text-white"
                                  : "bg-[#dd4b39] hover:bg-[#c23321] text-white"
                                }`}
                            >
                              {isActive ? (isBn ? "সচল" : "Active") : (isBn ? "বন্ধ" : "Inactive")}
                            </button>
                          </td>
                        );
                      }

                      return (
                        <td
                          key={col.key || (typeof col.accessor === "string" ? col.accessor : "") || cIdx}
                          className={`px-3 py-2 ${col.align === "right"
                              ? "text-right font-medium tabular-nums"
                              : col.align === "center"
                                ? "text-center"
                                : "text-left"
                            }`}
                        >
                          {renderCellContent(col, row, startIndex + idx)}
                        </td>
                      );
                    })}

                    {/* Action Dropdown Button (Action ▾) */}
                    {showBuiltinActionColumn && (
                      <td className="px-3 py-2 text-center action-column print:hidden" data-action-col="true">
                        {!renderCustomActions && !canEdit && !canDelete && !onToggleStatus ? (
                          <span className="text-gray-400 text-xs italic">—</span>
                        ) : (
                          <ActionDropdownPortal
                            isOpen={isActionOpen}
                            onToggle={() =>
                              setActiveActionDropdown(isActionOpen ? null : rowId)
                            }
                            onClose={() => setActiveActionDropdown(null)}
                            menuClassName={actionDropdownWidth}
                          >
                            {(close) =>
                              renderCustomActions ? (
                                renderCustomActions(row, close)
                              ) : (
                                <div className="py-1">
                                  {canEdit && (editLinkPrefix ? (
                                    <Link
                                      to={`${editLinkPrefix}/${rowId}`}
                                      onClick={close}
                                      className="flex items-center px-3.5 py-2 text-xs sm:text-sm text-gray-700 hover:bg-[#f4f6f9] hover:text-[#3c8dbc] transition font-medium"
                                    >
                                      <Edit2 className="w-4 h-4 mr-2.5 text-[#3c8dbc]" />
                                      <span>{isBn ? "সংশোধন" : "Edit"}</span>
                                    </Link>
                                  ) : onEdit ? (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        close();
                                        onEdit(row);
                                      }}
                                      className="w-full flex items-center px-3.5 py-2 text-xs sm:text-sm text-gray-700 hover:bg-[#f4f6f9] hover:text-[#3c8dbc] transition font-medium cursor-pointer"
                                    >
                                      <Edit2 className="w-4 h-4 mr-2.5 text-[#3c8dbc]" />
                                      <span>{isBn ? "সংশোধন" : "Edit"}</span>
                                    </button>
                                  ) : null)}

                                  {onToggleStatus && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        close();
                                        onToggleStatus(rowId, row);
                                      }}
                                      className="w-full flex items-center px-3.5 py-2 text-xs sm:text-sm text-gray-700 hover:bg-[#f4f6f9] hover:text-[#3c8dbc] transition font-medium cursor-pointer"
                                    >
                                      <RefreshCw className="w-4 h-4 mr-2.5 text-[#00a65a]" />
                                      <span>{isBn ? "স্ট্যাটাস পরিবর্তন" : "Toggle Status"}</span>
                                    </button>
                                  )}

                                  {canDelete && onDelete && (
                                    <>
                                      <div className="my-1 border-t border-gray-100" />
                                      <button
                                        type="button"
                                        onClick={() => {
                                          close();
                                          onDelete(rowId);
                                        }}
                                        className="w-full flex items-center px-3.5 py-2 text-xs sm:text-sm text-[#dd4b39] hover:bg-rose-50 transition font-medium cursor-pointer"
                                      >
                                        <Trash2 className="w-4 h-4 mr-2.5 text-[#dd4b39]" />
                                        <span>{isBn ? "মুছে ফেলুন" : "Delete"}</span>
                                      </button>
                                    </>
                                  )}
                                </div>
                              )
                            }
                          </ActionDropdownPortal>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={columns.length + (showBuiltinActionColumn ? 2 : 1)} className="px-4 py-8 text-center text-gray-400 text-sm">
                  {isBn ? "কোনো তথ্য পাওয়া যায়নি" : "No records found in this category"}
                </td>
              </tr>
            )}
          </tbody>
          {renderFooter && (
            <tfoot className="bg-[#f4f6f9] font-bold border-t-2 border-[#d2d6de] text-slate-800 text-sm">
              {renderFooter(paginatedData, sortedData)}
            </tfoot>
          )}
        </table></TableScroll>
      </div>

      {/* Pagination Footer */}
      <div className="px-4 py-3 border-t border-[#d2d6de] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-sm text-slate-600 bg-[#fafafa] pagination-bar print:hidden">
        <div>
          {isBn ? "প্রদর্শন হচ্ছে" : "Showing"} {totalEntries === 0 ? 0 : startIndex + 1}{" "}
          {isBn ? "হতে" : "to"} {Math.min(startIndex + pageSize, totalEntries)}{" "}
          {isBn ? "মোট" : "of"} {totalEntries} {isBn ? "টি রেকর্ড" : "entries"}
        </div>

        <div className="flex items-center space-x-1 self-center sm:self-auto">
          <button
            type="button"
            disabled={currentPage === 1}
            onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
            className="px-3 py-1 bg-white border border-[#d2d6de] rounded hover:bg-gray-100 disabled:opacity-40 transition font-medium text-xs sm:text-sm"
          >
            {isBn ? "আগের পাতা" : "Previous"}
          </button>

          {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
            <button
              key={page}
              type="button"
              onClick={() => setCurrentPage(page)}
              className={`px-3 py-1 rounded border font-medium transition text-xs sm:text-sm ${currentPage === page
                  ? "bg-[#3c8dbc] text-white border-[#3c8dbc]"
                  : "bg-white text-slate-700 border-[#d2d6de] hover:bg-gray-100"
                }`}
            >
              {page}
            </button>
          ))}

          <button
            type="button"
            disabled={currentPage === totalPages}
            onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
            className="px-3 py-1 bg-white border border-[#d2d6de] rounded hover:bg-gray-100 disabled:opacity-40 transition font-medium text-xs sm:text-sm"
          >
            {isBn ? "পরের পাতা" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}

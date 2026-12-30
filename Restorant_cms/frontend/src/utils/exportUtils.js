import React from "react";
import { PRINT_BRAND, PRINT_DOC_CSS, buildBrandHeaderHtml, buildDocHeaderHtml, buildDocFooterHtml, getDocType } from "./printBrand.js";
import { printHtmlDocument } from "./printEngine.js";
import { PRINT_FONT_STACK } from "./printFonts.js";

// ─── Bangladesh Time (UTC+6) Helpers ───────────────────────────────────────
export const BD_TIMEZONE = "Asia/Dhaka";

/**
 * Format a date/timestamp to Bangladesh local date string
 * e.g. "08/11/2026"
 */
export function formatBDDate(dateVal) {
  if (!dateVal) return "-";
  try {
    return new Date(dateVal).toLocaleDateString("en-GB", {
      timeZone: BD_TIMEZONE,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return String(dateVal).slice(0, 10);
  }
}

/**
 * Format a date/timestamp to Bangladesh date+time string
 * e.g. "08/11/2026, 07:30 AM"
 */
export function formatBDDateTime(dateVal) {
  if (!dateVal) return "-";
  try {
    return new Date(dateVal).toLocaleString("en-GB", {
      timeZone: BD_TIMEZONE,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return String(dateVal);
  }
}

/**
 * Returns today's date in YYYY-MM-DD format in Bangladesh Time
 * (for <input type="date"> default values)
 */
export function getTodayBD() {
  return new Date().toLocaleDateString("en-CA", { timeZone: BD_TIMEZONE });
}
// ───────────────────────────────────────────────────────────────────────────

/**
 * Recursively extracts plain text from React nodes / JSX elements.
 * Handles nested elements, arrays, and primitive values.
 */
export function extractTextFromReact(node) {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (typeof node === "string" || typeof node === "number") {
    return String(node).trim();
  }
  if (Array.isArray(node)) {
    return node
      .map(extractTextFromReact)
      .filter(Boolean)
      .join(" ")
      .trim();
  }
  if (React.isValidElement(node) || (typeof node === "object" && node.props)) {
    return extractTextFromReact(node.props.children);
  }
  if (typeof node === "object") {
    return (
      node.name ||
      node.title ||
      node.fullName ||
      node.warehouseName ||
      node.customerName ||
      node.supplierName ||
      node.code ||
      ""
    );
  }
  return String(node).trim();
}

/**
 * Escapes unsafe HTML characters while preserving Bengali & Unicode symbols.
 */
function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Determines whether a column is non-printable (Checkbox, Action, Thumbnail).
 */
function isIgnoredColumn(header = "", accessor = "") {
  const h = String(header).toLowerCase().trim();
  const a = String(accessor).toLowerCase().trim();

  // Checkbox column
  if (h === "" && (a === "" || a.includes("checkbox") || a.includes("select"))) {
    return true;
  }
  if (h.includes("checkbox") || h.includes("select")) {
    return true;
  }

  // Action column
  if (
    h === "action" ||
    h === "actions" ||
    h === "অ্যাকশন" ||
    h === "action ▾" ||
    a === "action" ||
    a === "actions"
  ) {
    return true;
  }

  // Image / Thumbnail column (omit to maximize table column width)
  if (
    h === "image" ||
    h === "photo" ||
    h === "thumbnail" ||
    h === "ছবি" ||
    a === "image" ||
    a === "thumbnail" ||
    a === "avatar"
  ) {
    return true;
  }

  return false;
}

/**
 * Determines cell text alignment based on column config or content.
 */
function detectAlignment(col, sampleVal = "") {
  if (col.align === "right") return "text-right";
  if (col.align === "center") return "text-center";

  const header = String(col.header || "").toLowerCase();
  const strVal = String(sampleVal || "").trim();

  // Currency, Price, Quantities, Numbers, Due, Balance -> Right-align
  if (
    header.includes("price") ||
    header.includes("rate") ||
    header.includes("total") ||
    header.includes("amount") ||
    header.includes("due") ||
    header.includes("balance") ||
    header.includes("stock") ||
    header.includes("qty") ||
    header.includes("quantity") ||
    header.includes("৳") ||
    header.includes("tk") ||
    header.includes("bdt") ||
    header.includes("মূল্য") ||
    header.includes("বকেয়া") ||
    header.includes("মোট") ||
    header.includes("পেমেন্ট") ||
    strVal.startsWith("৳") ||
    /^-?[\d,.]+(\s*(৳|kg|pcs|bag|gm|strip|box|bottle))?$/i.test(strVal)
  ) {
    return "text-right tabular-nums";
  }

  // Status, Date, Code, SL / ID -> Center-align
  if (
    header.includes("status") ||
    header.includes("date") ||
    header.includes("তারিখ") ||
    header.includes("code") ||
    header.includes("স্ট্যাটাস") ||
    header === "#" ||
    header === "sl"
  ) {
    return "text-center";
  }

  return "text-left";
}

/**
 * Generates clean HTML table string from structured columns & data.
 */
function buildHtmlFromData(columns, data, totals = null) {
  // Filter out Checkbox, Image, Action columns
  const printableCols = columns.filter(
    (c) => !isIgnoredColumn(c.header, c.accessor) && !c.isAction
  );

  let html = '<table class="clean-table">\n<thead>\n<tr>\n';
  html += '<th class="text-center" style="width: 40px;">#</th>\n';

  printableCols.forEach((col) => {
    const alignClass = detectAlignment(col);
    html += `<th class="${alignClass}">${escapeHtml(col.header || "")}</th>\n`;
  });
  html += "</tr>\n</thead>\n<tbody>\n";

  if (!data || data.length === 0) {
    html += `<tr><td colspan="${printableCols.length + 1}" class="text-center text-muted" style="padding: 24px;">কোনো তথ্য পাওয়া যায়নি (No records found)</td></tr>\n`;
  } else {
    data.forEach((row, rowIdx) => {
      html += "<tr>\n";
      html += `<td class="text-center text-muted font-mono">${rowIdx + 1}</td>\n`;

      printableCols.forEach((col) => {
        let cellText = "";

        if (col.accessor === "status") {
          const rawStatus = row.status || (row.isActive ? "Active" : "Inactive");
          const isAct = String(rawStatus).toLowerCase() === "active";
          cellText = `<span class="badge ${isAct ? "badge-success" : "badge-danger"}">${escapeHtml(rawStatus)}</span>`;
        } else if (typeof col.render === "function") {
          try {
            const rawVal = col.render(row, row[col.accessor], rowIdx);
            cellText = extractTextFromReact(rawVal);
          } catch {
            cellText = row[col.accessor] !== undefined ? String(row[col.accessor]) : "";
          }
        } else if (col.accessor) {
          const val = row[col.accessor];
          if (val === null || val === undefined) {
            cellText = "-";
          } else if (typeof val === "object") {
            cellText = val.name || val.title || val.code || "-";
          } else {
            cellText = String(val);
          }
        }

        const alignClass = detectAlignment(col, cellText);
        html += `<td class="${alignClass}">${cellText || "-"}</td>\n`;
      });

      html += "</tr>\n";
    });
  }

  html += "</tbody>\n";

  // Optional Footer Totals
  if (totals && Array.isArray(totals) && totals.length > 0) {
    html += "<tfoot>\n<tr>\n";
    html += '<td class="text-center font-bold">Total</td>\n';
    printableCols.forEach((col, idx) => {
      const tot = totals[idx];
      const alignClass = detectAlignment(col);
      html += `<td class="${alignClass} font-bold">${tot !== undefined && tot !== null ? escapeHtml(tot) : ""}</td>\n`;
    });
    html += "</tr>\n</tfoot>\n";
  }

  html += "</table>\n";
  return html;
}

/**
 * Extracts and cleans HTML table from an existing DOM <table> element.
 */
function buildHtmlFromDom(tableEl) {
  const clone = tableEl.cloneNode(true);

  // Find column indices to remove (Checkbox, Action)
  const headerCells = Array.from(clone.querySelectorAll("thead th"));
  const ignoredIndices = new Set();

  headerCells.forEach((th, idx) => {
    const text = th.innerText || th.textContent || "";
    const hasCheckbox = Boolean(th.querySelector('input[type="checkbox"]'));
    if (hasCheckbox || isIgnoredColumn(text)) {
      ignoredIndices.add(idx);
    }
  });

  // Remove ignored header cells
  headerCells.forEach((th, idx) => {
    if (ignoredIndices.has(idx)) {
      th.remove();
    } else {
      // Remove sort icons and clean up
      th.querySelectorAll("svg, button, .sort-icon").forEach((el) => el.remove());
      th.className = th.className.includes("text-right")
        ? "text-right"
        : th.className.includes("text-center")
          ? "text-center"
          : "text-left";
    }
  });

  // Remove corresponding cells in each row of tbody
  clone.querySelectorAll("tbody tr").forEach((tr) => {
    const cells = Array.from(tr.children);
    cells.forEach((td, idx) => {
      if (ignoredIndices.has(idx)) {
        td.remove();
      } else {
        // Remove ActionDropdownPortal and action buttons
        td.querySelectorAll("button, svg, .action-dropdown, .portal-menu").forEach(
          (el) => el.remove()
        );
        td.className = td.className.includes("text-right")
          ? "text-right tabular-nums"
          : td.className.includes("text-center")
            ? "text-center"
            : "text-left";
      }
    });
  });

  clone.className = "clean-table";
  return clone.outerHTML;
}

/**
 * Dedicated Clean Print & PDF Engine.
 * Opens an isolated print iframe containing ONLY the shop header, report title,
 * timestamp, and full-width border-collapsed data table.
 */
// The ONE global memo header (logo + shop name + lines + mobiles) for every list / statement / report print.
const reportBrandHtml = () =>
  `<div class="pd-sheet" style="display:block;width:100%;background:transparent">${buildBrandHeaderHtml()}</div>`;

export function printCleanTable({
  title = "Report",
  subtitle = "",
  businessName = "Billing Book — Poultry & Medicine ERP",
  columns = null,
  data = null,
  tableElement = null,
  totals = null,
  orientation = "landscape", // "landscape" | "portrait"
  // Optional statement header: [{ label, value }] shown above the table (shop, warehouse, filters ...)
  metaLines = null,
}) {
  const metaHtml =
    Array.isArray(metaLines) && metaLines.length > 0
      ? `<div class="report-filters">${metaLines
        .filter((m) => m && m.label)
        .map(
          (m) =>
            `<div class="report-filter"><span class="rf-label">${escapeHtml(m.label)}:</span> <span class="rf-value">${escapeHtml(
              m.value === undefined || m.value === null || m.value === "" ? "-" : String(m.value)
            )}</span></div>`
        )
        .join("")}</div>`
      : "";

  let tableHtml = "";

  if (columns && Array.isArray(columns) && data && Array.isArray(data)) {
    tableHtml = buildHtmlFromData(columns, data, totals);
  } else if (tableElement && tableElement.querySelector("table")) {
    tableHtml = buildHtmlFromDom(tableElement.querySelector("table"));
  } else if (tableElement && tableElement.tagName === "TABLE") {
    tableHtml = buildHtmlFromDom(tableElement);
  } else {
    // Fallback: look for table in active document
    const foundTable = document.querySelector(".erp-data-table table, table");
    if (foundTable) {
      tableHtml = buildHtmlFromDom(foundTable);
    } else {
      console.warn("printCleanTable: No table data or element found.");
      window.print();
      return;
    }
  }

  const isBn = (localStorage.getItem("erp_lang") || "bn") === "bn";
  const currentDate = new Date().toLocaleString(isBn ? "bn-BD" : "en-GB", {
    timeZone: "Asia/Dhaka",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  const headerHtml = `
    <div class="report-header">
      <div style="flex:1;min-width:0">${reportBrandHtml()}</div>
      <div class="report-meta">
        <h2 class="report-title">${escapeHtml(title)}</h2>
        ${subtitle ? `<div class="report-subtitle">${escapeHtml(subtitle)}</div>` : ""}
        <div class="print-date">${isBn ? "প্রিন্টের সময় ও তারিখ:" : "Printed on:"} ${escapeHtml(currentDate)}</div>
      </div>
    </div>
`;
  // Multi-page statements: the header (+ filters) is the first row of <thead>, which the browser
  // repeats at the top of every printed page.
  const theadAt = tableHtml.search(/<thead[^>]*>/i);
  const repeatedHeader = theadAt >= 0;
  let tableWithHeader = tableHtml;
  if (repeatedHeader) {
    const pos = theadAt + tableHtml.slice(theadAt).match(/<thead[^>]*>/i)[0].length;
    tableWithHeader =
      tableHtml.slice(0, pos) + '<tr class="rep-head-row"><th colspan="100">' + headerHtml + metaHtml + '</th></tr>' + tableHtml.slice(pos);
  }

  const fullHtml = `<!DOCTYPE html>
<html lang="${isBn ? "bn" : "en"}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)} - ${escapeHtml(businessName)}</title>
  <style>
  ${type === "big_chick" ? `
  .pd-items thead th,
  .pd-items tbody td,
  .pd-items tfoot td {
    color: #000000 !important;
    font-weight: 700 !important;
    -webkit-text-fill-color: #000000 !important;
  }
` : ""}
    ${PRINT_DOC_CSS}
    /* Fonts: bundled @font-face rules are injected by printHtmlDocument (no internet needed). */

    /* Multi-page reports: a real 8mm page margin on EVERY page so nothing is cut at the
       top / bottom / left / right edge of page 2, 3 ... */
    @page {
      size: A4 ${orientation === "portrait" ? "portrait" : "landscape"};
      margin: 8mm !important;
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff;
      color: #0f172a;
      font-family: ${PRINT_FONT_STACK};
      font-size: 12px;
      line-height: 1.35;
    }

    .report-container {
      width: 100% !important;
      padding: 2mm 3mm !important;
      box-sizing: border-box !important;
    }

    .report-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      padding-bottom: 8px;
      margin-bottom: 10px;
      border-bottom: 2px solid #0284c7;
    }

    .store-brand {
      font-size: 16px;
      font-weight: 800;
      color: #0f172a;
      letter-spacing: -0.2px;
      margin: 0;
    }

    .store-tagline {
      font-size: 11px;
      color: #64748b;
      margin-top: 1px;
    }

    .report-meta {
      text-align: right;
    }

    .report-title {
      font-size: 13px;
      font-weight: 700;
      color: #0369a1;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      margin: 0;
    }

.report-subtitle {
  font-size: 12px !important;
  font-weight: 800 !important;
  color: #0f172a !important;
  margin-top: 2px;
}

.print-date {
  font-size: 12px !important;
  font-weight: 800 !important;
  color: #0f172a !important;
  margin-top: 3px;
  margin-left: 3px;
}

    /* Statement header: shop / warehouse / applied filters */
    .report-filters {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 2px 14px;
      margin: 0 0 8px 0;
      padding: 6px 8px;
      border: 1px solid #cbd5e1;
      border-radius: 3px;
      background: #f8fafc;
      font-size: 11px;
    }
    .report-filter .rf-label { color: #64748b; font-weight: 600; }
    .report-filter .rf-value { color: #0f172a; font-weight: 700; }

    /* Clean full-width data table */
    table.clean-table {
      width: 100% !important;
      border-collapse: collapse !important;
      page-break-inside: auto;
      margin-top: 4px;
      table-layout: auto;
    }

    table.clean-table thead {
      display: table-header-group;
    }

 table.clean-table tfoot {
  display: table-row-group !important;
}

table.clean-table tfoot tr {
  page-break-inside: avoid !important;
  break-inside: avoid !important;
}

   table.clean-table tr {
  page-break-inside: avoid !important;
  break-inside: avoid !important;
  page-break-after: auto;
}

table.clean-table tbody tr {
  page-break-inside: avoid !important;
  break-inside: avoid !important;
}

    table.clean-table th {
      background-color: #f1f5f9 !important;
      color: #334155 !important;
      font-weight: 700 !important;
      font-size: 11.5px !important;
      padding: 6px 7px !important;
      border: 1px solid #cbd5e1 !important;
      white-space: normal;
      overflow-wrap: anywhere;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }

    table.clean-table td {
      overflow-wrap: anywhere;
      padding: 4.5px 7px !important;
      border: 1px solid #e2e8f0 !important;
      font-size: 11px !important;
      font-weight: 700 !important;
      color: #1e293b !important;
      vertical-align: middle !important;
    }

    table.clean-table tbody tr:nth-child(even) {
      background-color: #f8fafc !important;
    }

    table.clean-table tfoot td {
      background-color: #f1f5f9 !important;
      border-top: 2px solid #94a3b8 !important;
      border-bottom: 2px solid #94a3b8 !important;
      font-weight: 700 !important;
      padding: 6px 7px !important;
    }

    .text-left { text-align: left !important; }
    .text-center { text-align: center !important; }
    .text-right { text-align: right !important; }
    .font-bold { font-weight: 700 !important; }
    .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace !important; }
    .text-muted { color: #64748b !important; }
    .tabular-nums {
      font-variant-numeric: tabular-nums;
      font-feature-settings: "tnum" 1;
    }

    .badge {
      display: inline-block;
      padding: 1px 5px;
      border-radius: 3px;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #334155;
    }
    .badge-success {
      border-color: #86efac;
      color: #166534;
      background: #f0fdf4;
    }
    .badge-danger {
      border-color: #fca5a5;
      color: #991b1b;
      background: #fef2f2;
    }

    .report-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 14px;
      padding-top: 6px;
      border-top: 1px solid #cbd5e1;
      font-size: 11px;
      color: #94a3b8;
    }

    /* Report header repeated at the top of EVERY page (it is the first row of the table head) */
    table.clean-table thead tr.rep-head-row th {
      background: #ffffff !important;
      border: 0 !important;
      padding: 0 0 6px 0 !important;
      text-align: left !important;
      text-transform: none !important;
      letter-spacing: 0 !important;
      font-weight: 400 !important;
      color: #0f172a !important;
    }
    table.clean-table thead tr.rep-head-row .report-header { margin-bottom: 6px; }
    table.clean-table thead tr.rep-head-row .report-filters { margin-bottom: 0; }
  </style>
</head>
<body>
${tableWithHeader}
</body>
</html>`;

  // Waits for the bundled fonts, then prints (multi-page: the header row repeats on every page)
  printHtmlDocument(fullHtml, { landscape: orientation !== "portrait" });
}

/**
 * Clean Print for custom report dashboard elements (e.g. BusinessReportsPage).
 */
export function printCleanElement(element, options = {}) {
  if (!element) {
    window.print();
    return;
  }

  const {
    title = "Business Report",
    subtitle = "",
    businessName = "Billing Book — Poultry & Medicine ERP",
    orientation = "landscape",
  } = options;

  const clone = element.cloneNode(true);

  // Remove elements that should not appear in print
  clone
    .querySelectorAll(
      "button, input, select, .print\\:hidden, [role='tablist'], .filter-ribbon"
    )
    .forEach((el) => el.remove());

  const isBn = (localStorage.getItem("erp_lang") || "bn") === "bn";
  const currentDate = new Date().toLocaleString(isBn ? "bn-BD" : "en-GB", {
    timeZone: "Asia/Dhaka",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  const fullHtml = `<!DOCTYPE html>
<html lang="${isBn ? "bn" : "en"}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)} - ${escapeHtml(businessName)}</title>
  <style>
    ${PRINT_DOC_CSS}
    /* Fonts: bundled @font-face rules are injected by printHtmlDocument (no internet needed). */

    /* Multi-page reports: a real 8mm page margin on EVERY page so nothing is cut at the
       top / bottom / left / right edge of page 2, 3 ... */
    @page {
      size: A4;
      margin: 8mm !important;
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: ${PRINT_FONT_STACK};
      font-size: 12px;
      line-height: 1.35;
    }

    .report-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      padding-bottom: 8px;
      margin-bottom: 10px;
      border-bottom: 2px solid #0284c7;
    }

    .store-brand {
      font-size: 16px;
      font-weight: 800;
      color: #0f172a;
      margin: 0;
    }

    .store-tagline {
      font-size: 10px;
      color: #64748b;
      margin-top: 1px;
    }

    .report-meta {
      text-align: right;
    }

.report-title {
  font-size: 14px !important;
  font-weight: 900 !important;
  color: #0369a1 !important;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  margin: 0;
}

    .print-date {
      font-size: 9.5px;
      color: #94a3b8;
      margin-top: 2px;
    }

    table {
      width: 100% !important;
      border-collapse: collapse !important;
      margin-top: 6px;
      page-break-inside: auto;
    }

    tr {
      page-break-inside: avoid;
    }

    th {
      background-color: #f1f5f9 !important;
      color: #334155 !important;
      font-weight: 700 !important;
      font-size: 10.5px !important;
      padding: 5px 7px !important;
      border: 1px solid #cbd5e1 !important;
    }

    td {
      overflow-wrap: anywhere;
      padding: 4.5px 7px !important;
      border: 1px solid #e2e8f0 !important;
      font-size: 10px !important;
      color: #1e293b !important;
    }

    .grid {
      display: grid !important;
      grid-template-columns: repeat(4, 1fr) !important;
      gap: 8px !important;
      margin-bottom: 10px !important;
    }

    .grid > div {
      border: 1px solid #cbd5e1 !important;
      padding: 8px !important;
      border-radius: 4px !important;
    }

    .text-right { text-align: right !important; }
    .text-center { text-align: center !important; }
    .text-left { text-align: left !important; }
    .font-bold { font-weight: 700 !important; }
    .font-mono { font-family: ui-monospace, monospace !important; }
    .tabular-nums { font-variant-numeric: tabular-nums; }
  </style>
</head>
<body>
  <div style="width: 100%; padding: 2mm 3mm; box-sizing: border-box;">
    <div class="report-header">
      <div style="flex:1;min-width:0">${reportBrandHtml()}</div>
      <div class="report-meta">
        <h2 class="report-title">${escapeHtml(title)}</h2>
        ${subtitle ? `<div style="font-size:10px; color:#475569;">${escapeHtml(subtitle)}</div>` : ""}
        <div class="print-date">${isBn ? "প্রিন্টের সময় ও তারিখ:" : "Printed on:"} ${escapeHtml(currentDate)}</div>
      </div>
    </div>

    ${clone.innerHTML}

    <div style="margin-top: 14px; padding-top: 6px; border-top: 1px solid #cbd5e1; display:flex; justify-content:space-between; font-size:9px; color:#94a3b8;">
      <span>${escapeHtml(PRINT_BRAND.system)} • ${escapeHtml(title)}</span>
      <span>${isBn ? "প্রিন্ট:" : "Printed:"} ${escapeHtml(currentDate)}</span>
    </div>
  </div>
</body>
</html>`;

  // Waits for the bundled fonts, then prints
  printHtmlDocument(fullHtml, { landscape: orientation !== "portrait" });
}

// ─────────────────────────────────────────────────────────────────────────────
// printA4Memo() — Universal A4 Memo / Voucher Printer (Bangladesh UTC+6)
// Use for Deposit, Withdrawal, Transfer cash memos.
// ─────────────────────────────────────────────────────────────────────────────
/**
 * @param {Object} options
 * @param {'deposit'|'withdrawal'|'transfer'} options.type
 * @param {string} options.code          - Voucher / receipt code
 * @param {string} options.date          - ISO date string
 * @param {string} options.businessName  - Shop name
 * @param {number} options.amount        - Transaction amount
 * @param {string} [options.accountName]        - For deposit / withdrawal
 * @param {string} [options.sourceName]         - Deposit: কার কাছ থেকে এসেছে
 * @param {string} [options.recipientName]      - Withdrawal: কাকে দেওয়া হয়েছে
 * @param {string} [options.paymentType]        - Cash / bKash / Bank etc.
 * @param {string} [options.fromAccountName]    - Transfer debit account
 * @param {string} [options.toAccountName]      - Transfer credit account
 * @param {string} [options.fromWarehouseName]  - Transfer from warehouse
 * @param {string} [options.toWarehouseName]    - Transfer to warehouse
 * @param {string} [options.purpose]            - Withdrawal purpose
 * @param {string} [options.referenceNo]        - Reference / Slip No.
 * @param {string} [options.note]               - Additional note
 * @param {string} [options.createdBy]          - Operator / Cashier name
 */
export function printA4Memo({
  type = "deposit",
  code = "",
  date = "",
  businessName = "Billing Book ERP",
  amount = 0,
  accountName = "",
  sourceName = "",
  recipientName = "",
  paymentType = "Cash",
  fromAccountName = "",
  toAccountName = "",
  fromWarehouseName = "",
  toWarehouseName = "",
  purpose = "",
  referenceNo = "",
  note = "",
  createdBy = "", // resolved to "Name — Role" (never a raw ObjectId) by buildDocFooterHtml
  partyName = "",
  warehouseName = "",
  dueDate = "",
  balanceAfter = null,
  lines = [],
  hideAmount = false,
  amountLabel = "",
  lineColumns = null, // [{ label, key, align }] -> custom multi-row table (e.g. Big Chick)
  lineTotals = null, // optional footer cells aligned with lineColumns
}) {

  const isBn = (localStorage.getItem("erp_lang") || "bn") === "bn";

  const amtStr = Number(amount || 0).toLocaleString("en-BD", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const label = getDocType(type);
  const accentColor = label.color;

  // Build detail rows
  const rows = [];
  if (type === "deposit") {
    rows.push(["অ্যাকাউন্ট (Account)", accountName || "-"]);
    if (sourceName) rows.push(["কার কাছ থেকে (Source / From)", sourceName]);
    rows.push(["পেমেন্ট পদ্ধতি (Payment Type)", paymentType || "Cash"]);
  } else if (type === "withdrawal") {
    rows.push(["অ্যাকাউন্ট (Account)", accountName || "-"]);
    if (recipientName) rows.push(["কাকে দেওয়া হয়েছে (Recipient)", recipientName]);
    rows.push(["পেমেন্ট পদ্ধতি (Payment Type)", paymentType || "Cash"]);
    if (purpose) rows.push(["উদ্দেশ্য (Purpose)", purpose]);
  } else if (type === "transfer") {
    rows.push(["উৎস একাউন্ট (From Account)", fromAccountName || "-"]);
    rows.push(["গন্তব্য একাউন্ট (To Account)", toAccountName || "-"]);
    if (fromWarehouseName) rows.push(["উৎস ওয়্যারহাউস (From Warehouse)", fromWarehouseName]);
    if (toWarehouseName) rows.push(["গন্তব্য ওয়্যারহাউস (To Warehouse)", toWarehouseName]);
  }
  if (!["deposit", "withdrawal", "transfer"].includes(type)) {
    if (partyName) rows.push(["পক্ষ (Party)", partyName]);
    if (fromAccountName) rows.push(["প্রেরক (From)", fromAccountName]);
    if (toAccountName) rows.push(["প্রাপক (To)", toAccountName]);
    if (accountName) rows.push(["অ্যাকাউন্ট / ক্যাশবক্স (Account)", accountName]);
    if (paymentType) rows.push(["পেমেন্ট পদ্ধতি (Payment Type)", paymentType]);
    if (purpose) rows.push(["কারণ (Reason)", purpose]);
  }
  if (warehouseName) rows.push(["ওয়্যারহাউস (Warehouse)", warehouseName]);
  if (dueDate) rows.push(["পরিশোধের তারিখ (Due Date)", new Date(dueDate).toLocaleDateString("en-GB", { timeZone: "Asia/Dhaka" })]);
  if (balanceAfter !== null && balanceAfter !== undefined && balanceAfter !== "")
    rows.push(["লেনদেন শেষে ব্যালেন্স (Balance After)", `৳ ${Number(balanceAfter).toLocaleString("en-BD", { minimumFractionDigits: 2 })}`]);
  if (referenceNo) rows.push(["রেফারেন্স (Ref / Slip No.)", referenceNo]);
  if (note) rows.push(["বিবরণ (Note)", note]);

  // Shared typography (PRINT_DOC_CSS): labels + values semi-bold, item name + rate semi-bold, the
  // same font family / sizes as the Sale memo. Colors stay as they were.
  const rowsHtml = rows
    .map(
      ([lbl, val]) => `
      <tr>
        <td class="pd-dl" style="color:#475569; border-bottom:1px solid #f1f5f9;">${escapeHtml(lbl)}</td>
        <td class="pd-dv" style="color:#0f172a; border-bottom:1px solid #f1f5f9;">${escapeHtml(String(val))}</td>
      </tr>`
    )
    .join("");

  const ITEM_KEYS = ["name", "itemName", "product"];
  const RATE_KEYS = ["rate", "price", "unitPrice"];
  const colClass = (c) =>
    [ITEM_KEYS.includes(c.key) ? "pd-item-name" : RATE_KEYS.includes(c.key) ? "pd-sb" : "", c.align === "right" || c.align === "center" ? "pd-num" : ""]
      .filter(Boolean)
      .join(" ");
  const cellStyle = (align) => `padding:5px 8px;border-bottom:1px solid #f1f5f9;text-align:${align || "left"};`;
 const customLinesHtml =
  lineColumns && lines.length
    ? `<table class="pd-items" style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;margin-bottom:12px;">
      <thead>
        <tr style="background:#f1f5f9;">
          ${lineColumns
            .map((c) => `<th class="${c.align === "right" || c.align === "center" ? "pd-num" : ""}" style="padding:5px 8px;text-align:${c.align || "left"};${type === "big_chick" ? "color:#000!important;font-weight:700!important;-webkit-text-fill-color:#000!important;" : ""}">${escapeHtml(c.label)}</th>`)
            .join("")}
        </tr>
      </thead>
      <tbody>
        ${lines
          .map(
            (l, i) =>
              `<tr>${lineColumns
                .map((c) => `<td class="${colClass(c)}" style="${cellStyle(c.align)}${type === "big_chick" ? "color:#000!important;font-weight:700!important;-webkit-text-fill-color:#000!important;" : ""}">${escapeHtml(c.key === "#" ? i + 1 : l[c.key] ?? "")}</td>`)
                .join("")}</tr>`
          )
          .join("")}
      </tbody>
      ${lineTotals
        ? `<tfoot>
            <tr style="background:#f8fafc;font-weight:700;">
              ${lineColumns
                .map(
                  (c, i) =>
                    `<td style="padding:6px 8px;border-top:2px solid #cbd5e1;text-align:${c.align || "left"};${type === "big_chick" ? "color:#000!important;font-weight:700!important;-webkit-text-fill-color:#000!important;" : ""}">${escapeHtml(lineTotals[i] ?? "")}</td>`
                )
                .join("")}
            </tr>
          </tfoot>`
        : ""
      }</table>`
    : "";
  const linesHtml = customLinesHtml
    ? customLinesHtml
    : lines.length
      ? `<table class="pd-items" style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;margin-bottom:12px;">
      <thead><tr style="background:#f1f5f9;">
        <th style="padding:5px 8px;text-align:left;">পণ্য (Product)</th>
        <th style="padding:5px 8px;text-align:right;">পরিমাণ</th>
        <th style="padding:5px 8px;text-align:right;">দর</th>
        <th style="padding:5px 8px;text-align:right;">মোট</th>
        <th style="padding:5px 8px;text-align:left;">কারণ / মেয়াদ</th>
      </tr></thead><tbody>${lines
        .map(
          (l) => `<tr>
        <td class="pd-item-name" style="padding:5px 8px;border-bottom:1px solid #f1f5f9;">${escapeHtml(l.name || "")}</td>
        <td style="padding:5px 8px;border-bottom:1px solid #f1f5f9;text-align:right;">${escapeHtml(String(l.qty ?? ""))}</td>
        <td class="pd-sb" style="padding:5px 8px;border-bottom:1px solid #f1f5f9;text-align:right;">${escapeHtml(String(l.price ?? ""))}</td>
        <td style="padding:5px 8px;border-bottom:1px solid #f1f5f9;text-align:right;">${escapeHtml(String(l.total ?? ""))}</td>
        <td style="padding:5px 8px;border-bottom:1px solid #f1f5f9;">${escapeHtml(l.note || "")}</td></tr>`
        )
        .join("")}</tbody></table>`
      : "";

  const fullHtml = `<!DOCTYPE html>
<html lang="${isBn ? "bn" : "en"}">
<head>
  <meta charset="utf-8" />
<title></title>
  <style>
    /* A4, margin 0 = no browser date / URL header & footer; .pd-standalone pads the sheet.
       Fonts: bundled @font-face rules are injected by printHtmlDocument (no internet needed). */
    @page { size: A4 portrait; margin: 0; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body { margin: 0; padding: 0; background: #fff; }
    .pd-sheet { --pd-accent: ${accentColor}; }
    .amount-box { background: ${accentColor}18; border: 2px solid ${accentColor}; border-radius: 8px; padding: 10px 16px; display: flex; justify-content: space-between; align-items: center; margin: 4px 0 12px; }
    .amount-box .pd-amount-label { color: #334155; }
    .amount-box .pd-amount { color: ${accentColor}; }
    .pd-detail { margin-bottom: 12px; }
    .pd-sheet[data-fit] .amount-box { padding: 6px 12px; margin: 2px 0 6px; }
    .pd-sheet[data-fit] .pd-detail td { padding-top: 2px; padding-bottom: 2px; }
        .pd-customer-refund .pd-foot {
      display: block;
      width: 100%;
      text-align: center;
    }

    .pd-customer-refund .pd-sigs {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      width: 100%;
      text-align: center;
    }

    .pd-customer-refund .pd-thanks {
      display: block;
      width: 100%;
      text-align: center;
    }

    .pd-customer-refund .pd-strip {
      display: flex;
      width: 100%;
      justify-content: space-between;
      align-items: center;
    }
    ${PRINT_DOC_CSS}
  </style>
</head>
<body>
<div class="pd-sheet pd-standalone ${type === "customer_refund" ? "pd-customer-refund" : ""}">    ${buildDocHeaderHtml({ type, code, date, isBn })}
    <div class="pd-body">
      ${hideAmount ? "" : `<div class="amount-box">
        <span class="pd-amount-label">${amountLabel ? escapeHtml(amountLabel) : isBn ? "মোট পরিমাণ (Total Amount)" : "Total Amount"}</span>
        <span class="pd-amount">৳ ${amtStr}</span>
      </div>`}
      <table class="pd-detail">
        <tbody>${rowsHtml}</tbody>
      </table>
      ${linesHtml}
    </div>
    ${buildDocFooterHtml({ type, code, createdBy, isBn })}
  </div>
</body>
</html>`;

  // Waits for the bundled fonts, fits the voucher onto ONE A4 page, then prints
  printHtmlDocument(fullHtml, { fitOnePage: true });
}

// ─────────────────────────────────────────────────────────────
// Sales Memo List — Dedicated Multi-page Print / PDF
// ─────────────────────────────────────────────────────────────
export function printSalesMemoReport({
  title = "Sales Memo Report",
  subtitle = "",
  businessName = "Munshi Poultry Corner",
  columns = [],
  data = [],
  totals = [],
  metaLines = [],
}) {
  if (!Array.isArray(data) || data.length === 0) {
    console.warn("printSalesMemoReport: No sales data.");
    return;
  }

  const isBn = (localStorage.getItem("erp_lang") || "bn") === "bn";

  const currentDate = new Date().toLocaleString(
    isBn ? "bn-BD" : "en-GB",
    {
      timeZone: "Asia/Dhaka",
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }
  );

  // Oldest memo first, newest memo last.
  const sortedRows = data
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const dateA = new Date(
        a.row.salesDate || a.row.createdAt || 0
      ).getTime();

      const dateB = new Date(
        b.row.salesDate || b.row.createdAt || 0
      ).getTime();

      return (dateA - dateB) || (a.index - b.index);
    })
    .map((item) => item.row);

  // Original columns:
  // Date, Time, Sales Code, Category, Customer, Products,
  // Quantity, Total, Paid, Due, Payment Type, Payment Status.
  // Date + Time become one column.
  const printableCols = columns.filter(
    (c) => !isIgnoredColumn(c.header, c.accessor) && !c.isAction
  );

  const dateCol = printableCols.find(
    (c) => c.accessor === "salesDate"
  );

  const timeCol = printableCols.find(
    (c) => c.accessor === "salesTime"
  );

  const reportCols = printableCols.filter(
    (c) => c.accessor !== "salesTime"
  );

  const getCellValue = (col, row, index) => {
    if (typeof col.render === "function") {
      try {
        return extractTextFromReact(
          col.render(row, row[col.accessor], index)
        );
      } catch {
        return row[col.accessor] ?? "-";
      }
    }

    const value = col.accessor ? row[col.accessor] : "";

    if (value === null || value === undefined) return "-";

    if (typeof value === "object") {
      return value.name || value.title || value.code || "-";
    }

    return String(value);
  };

  const getNumber = (value) => {
    const number = Number(
      String(value ?? 0).replace(/,/g, "")
    );

    return Number.isFinite(number) ? number : 0;
  };

  const money = (value) =>
    getNumber(value).toLocaleString("en-BD", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const quantity = (value) =>
    getNumber(value).toLocaleString("en-BD", {
      maximumFractionDigits: 2,
    });

  const sumRows = (rows, getter) =>
    rows.reduce((sum, row) => sum + getter(row), 0);

  const getQuantity = (row) => {
    if (row.totalQuantity !== undefined && row.totalQuantity !== null) {
      return getNumber(row.totalQuantity);
    }

    return Array.isArray(row.items)
      ? row.items.reduce(
        (sum, item) =>
          sum + getNumber(item.quantity ?? item.qty),
        0
      )
      : 0;
  };

  const getDue = (row) =>
    getNumber(
      row.dueAmount ??
      (getNumber(row.grandTotal) - getNumber(row.paidAmount))
    );

  const makeTotalRow = (rows, label, grand = false) => {
    const values = [
      label,
      "",
      `${rows.length} memo(s)`,
      "",
      "",
      "",
      quantity(sumRows(rows, getQuantity)),
      money(sumRows(rows, (r) => getNumber(r.grandTotal))),
      money(sumRows(rows, (r) => getNumber(r.paidAmount))),
      money(sumRows(rows, getDue)),
      "",
      "",
    ];

    return `
      <tr class="${grand ? "grand-total-row" : "page-total-row"}">
        ${values
        .map(
          (value, index) =>
            `<td class="${index >= 6 && index <= 9 ? "text-right tabular-nums" : ""}">${escapeHtml(value)}</td>`
        )
        .join("")}
      </tr>
    `;
  };

  const headerCells = `
    <tr>
      <th class="text-center">#</th>
      ${reportCols
      .map((col) => {
        const label =
          col.accessor === "salesDate"
            ? "Date & Time (BD)"
            : col.header;

        return `<th class="${detectAlignment(col)}">${escapeHtml(label || "")}</th>`;
      })
      .join("")}
    </tr>
  `;

  const makeDataRow = (row, index) => {
    const cells = reportCols.map((col) => {
      let value = "";

      if (col.accessor === "salesDate") {
        const date = dateCol
          ? getCellValue(dateCol, row, index)
          : "-";

        const time = timeCol
          ? getCellValue(timeCol, row, index)
          : "-";

        value = `
          <div>${escapeHtml(date)}</div>
          <div class="sales-time">${escapeHtml(time)}</div>
        `;
      } else {
        value = getCellValue(col, row, index);

        if (col.accessor === "items") {
          value = String(value || "-")
            .split(" | ")
            .map((line) => `<div class="product-line">${escapeHtml(line)}</div>`)
            .join("");
        } else {
          value = escapeHtml(value || "-");
        }
      }

      const noWrap = [
        "grandTotal",
        "paidAmount",
        "dueAmount",
      ].includes(col.accessor);

      return `
        <td class="${detectAlignment(col)} ${noWrap ? "no-wrap" : ""}">
          ${value}
        </td>
      `;
    }).join("");

    return `
      <tr>
        <td class="text-center text-muted font-mono">${index + 1}</td>
        ${cells}
      </tr>
    `;
  };

  const metaHtml = Array.isArray(metaLines)
    ? `<div class="report-filters">
        ${metaLines
      .filter((m) => m && m.label)
      .map(
        (m) => `
              <div class="report-filter">
                <span class="rf-label">${escapeHtml(m.label)}:</span>
                <span class="rf-value">${escapeHtml(
          m.value ?? "-"
        )}</span>
              </div>
            `
      )
      .join("")}
      </div>`
    : "";

  const headerHtml = `
    <div class="report-header">
      <div style="flex:1;min-width:0">
        ${reportBrandHtml()}
      </div>
      <div class="report-meta">
        <h2 class="report-title">${escapeHtml(title)}</h2>
        ${subtitle
      ? `<div class="report-subtitle">${escapeHtml(subtitle)}</div>`
      : ""}
        <div class="print-date">
          ${isBn ? "প্রিন্টের সময় ও তারিখ:" : "Printed on:"}
          ${escapeHtml(currentDate)}
        </div>
      </div>
    </div>
    ${metaHtml}
  `;

  const allRowsHtml = sortedRows
    .map((row, index) => makeDataRow(row, index))
    .join("");

  const fullHtml = `<!DOCTYPE html>
<html lang="${isBn ? "bn" : "en"}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)} - ${escapeHtml(businessName)}</title>

  <style>
    ${PRINT_DOC_CSS}

    @page {
      size: A4 landscape;
      margin: 8mm !important;
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: #fff;
      color: #0f172a;
      font-family: ${PRINT_FONT_STACK};
      font-size: 12px;
      line-height: 1.35;
    }

    .sales-page {
      width: 281mm;
      height: 194mm;
      overflow: hidden;
      break-after: page;
      page-break-after: always;
    }

    .sales-page:last-child {
      break-after: auto;
      page-break-after: auto;
    }

    .report-container {
      width: 100%;
      padding: 2mm 3mm;
    }

    .report-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      padding-bottom: 8px;
      margin-bottom: 10px;
      border-bottom: 2px solid #0284c7;
    }

    .report-meta {
      text-align: right;
    }

    .report-title {
      font-size: 13px;
      font-weight: 700;
      color: #0369a1;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      margin: 0;
    }

    .report-subtitle {
      font-size: 12px !important;
      font-weight: 800 !important;
      color: #0f172a !important;
      margin-top: 2px;
    }

    .print-date {
      font-size: 12px !important;
      font-weight: 800 !important;
      color: #0f172a !important;
      margin-top: 3px;
      margin-top: 3px;
      margin-left: 3px;
    }

    .report-filters {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 2px 14px;
      margin: 0 0 8px;
      padding: 6px 8px;
      border: 1px solid #cbd5e1;
      border-radius: 3px;
      background: #f8fafc;
      font-size: 11px;
    }

    .rf-label {
      color: #000000 !important;
      font-weight: 700 !important;
    }

    .rf-value {
      color: #0f172a;
      font-weight: 700;
    }

    table.clean-table {
      width: 100% !important;
      border-collapse: collapse !important;
      table-layout: auto;
      margin-top: 4px;
    }

    table.clean-table th {
      background: #f1f5f9 !important;
      color: #334155 !important;
      font-weight: 700 !important;
      font-size: 11.5px !important;
      padding: 6px 7px !important;
      border: 1px solid #cbd5e1 !important;
      white-space: normal;
      overflow-wrap: anywhere;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }

    table.clean-table td {
      overflow-wrap: anywhere;
      padding: 4.5px 7px !important;
      border: 1px solid #e2e8f0 !important;
      font-size: 11px !important;
      font-weight: 700 !important;
      color: #1e293b !important;
      vertical-align: middle !important;
    }

    table.clean-table tbody tr:nth-child(even) {
      background: #f8fafc !important;
    }

    .text-left { text-align: left !important; }
    .text-center { text-align: center !important; }
    .text-right { text-align: right !important; }
    .font-mono { font-family: ui-monospace, monospace !important; }
    .text-muted { color: #64748b !important; }
    .tabular-nums { font-variant-numeric: tabular-nums; }

    .sales-time {
      white-space: nowrap;
      font-size: 10px;
    }

    .product-line {
      display: block;
      white-space: normal;
      margin-bottom: 2px;
    }

    .no-wrap {
      white-space: nowrap !important;
      overflow-wrap: normal !important;
    }

    .page-total-row td,
    .grand-total-row td {
      background: #f1f5f9 !important;
      border-top: 2px solid #94a3b8 !important;
      border-bottom: 2px solid #94a3b8 !important;
      font-weight: 800 !important;
      white-space: nowrap;
    }

    .grand-total-row td {
      background: #e2e8f0 !important;
    }

    .sales-measure {
      position: absolute;
      left: -100000px;
      top: 0;
      width: 281mm;
      visibility: hidden;
    }
  </style>
</head>

<body>
  <div id="sales-report-root"></div>

  <div class="sales-measure" id="sales-measure">
    <div id="measure-first-header">${headerHtml}</div>
    <table class="clean-table">
      <thead>${headerCells}</thead>
      <tbody>${allRowsHtml}</tbody>
    </table>
    <table class="clean-table">
      <tbody>
        ${makeTotalRow(sortedRows, "Page Total")}
        ${makeTotalRow(sortedRows, "Grand Total", true)}
      </tbody>
    </table>
  </div>
</body>
</html>`;

  printHtmlDocument(fullHtml, {
    landscape: true,

    prepareDocument: async (doc) => {
      const root = doc.getElementById("sales-report-root");
      const measure = doc.getElementById("sales-measure");

      const header = doc.getElementById("measure-first-header");
      const measureTables = measure.querySelectorAll("table");

      const measureTable = measureTables[0];
      const totalTable = measureTables[1];

      const sourceRows = Array.from(
        measureTable.querySelectorAll("tbody tr")
      );

      const tableHeader = measureTable.querySelector("thead").cloneNode(true);
      const measuredTableHeader = measureTable
        .querySelector("thead")
        .getBoundingClientRect();

      const pageTotalSample = totalTable.querySelector(
        ".page-total-row"
      );

      const grandTotalSample = totalTable.querySelector(
        ".grand-total-row"
      );

      const pxPerMm = 96 / 25.4;
      const availableHeight = 194 * pxPerMm;

      const headerHeight = header.getBoundingClientRect().height;
      const tableHeaderHeight = measuredTableHeader.height;

      const pageTotalHeight =
        pageTotalSample.getBoundingClientRect().height;

      const grandTotalHeight =
        grandTotalSample.getBoundingClientRect().height;

      const rowHeights = sourceRows.map(
        (row) => row.getBoundingClientRect().height
      );

      const groups = [];
      let currentRows = [];
      let usedHeight = 0;
      let pageIndex = 0;

      for (let i = 0; i < sourceRows.length; i++) {
        const startHeight =
          (pageIndex === 0 ? headerHeight : 0) +
          tableHeaderHeight +
          pageTotalHeight;

        const availableForRows = Math.max(
          0,
          availableHeight - startHeight
        );

        const nextHeight = rowHeights[i];

        if (
          currentRows.length > 0 &&
          usedHeight + nextHeight > availableForRows
        ) {
          groups.push(currentRows);
          currentRows = [];
          usedHeight = 0;
          pageIndex++;
        }

        currentRows.push(sourceRows[i]);
        usedHeight += nextHeight;
      }

      if (currentRows.length) {
        groups.push(currentRows);
      }
      // Ensure the final page has enough room for Grand Total.
      if (groups.length > 0) {
        const lastGroup = groups[groups.length - 1];

        const getGroupHeight = (rows) =>
          rows.reduce((sum, row) => {
            const index = sourceRows.indexOf(row);
            return sum + (index >= 0 ? rowHeights[index] : 0);
          }, 0);

        const finalPageStartHeight =
          tableHeaderHeight +
          pageTotalHeight +
          grandTotalHeight;

        const finalPageAvailable =
          availableHeight - finalPageStartHeight;

        if (groups.length > 0) {
          const lastGroup = groups[groups.length - 1];

          const getRowsHeight = (rows) =>
            rows.reduce((sum, row) => {
              const index = sourceRows.indexOf(row);
              return sum + (index >= 0 ? rowHeights[index] : 0);
            }, 0);

          const finalPageStartHeight =
            tableHeaderHeight +
            pageTotalHeight +
            grandTotalHeight;

          const finalPageAvailable =
            availableHeight - finalPageStartHeight;

          if (getRowsHeight(lastGroup) > finalPageAvailable) {
            const finalRows = [];

            while (
              lastGroup.length > 1 &&
              getRowsHeight(lastGroup) > finalPageAvailable
            ) {
              finalRows.unshift(lastGroup.pop());
            }

            if (finalRows.length > 0) {
              groups.push(finalRows);
            }
          }
        }
      }

      groups.forEach((rows, pageIndex) => {
        const page = doc.createElement("section");
        page.className = "sales-page";

        if (pageIndex === 0) {
          const firstHeader = header.cloneNode(true);
          page.appendChild(firstHeader);
        }

        const table = doc.createElement("table");
        table.className = "clean-table";

        table.appendChild(tableHeader.cloneNode(true));

        const tbody = doc.createElement("tbody");

        rows.forEach((row) => {
          tbody.appendChild(row.cloneNode(true));
        });

        table.appendChild(tbody);

        const tfoot = doc.createElement("tbody");

        const pageRows = rows.map((row) => {
          const rowIndex = sourceRows.indexOf(row);
          return sortedRows[rowIndex];
        });

        const pageTotalHolder = doc.createElement("tbody");
        pageTotalHolder.innerHTML = makeTotalRow(
          pageRows,
          "Page Total"
        );

        const pageTotal = pageTotalHolder.firstElementChild;
        tfoot.appendChild(pageTotal);

        if (pageIndex === groups.length - 1) {
          const grandTotalHolder = doc.createElement("tbody");
          grandTotalHolder.innerHTML = makeTotalRow(
            sortedRows,
            "Grand Total",
            true
          );

          const grandTotal = grandTotalHolder.firstElementChild;
          tfoot.appendChild(grandTotal);
        }

        table.appendChild(tfoot);
        page.appendChild(table);
        root.appendChild(page);
      });

      measure.remove();
    },
  });
}

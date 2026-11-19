import React from "react";
import useMemoBrandVersion from "../../utils/useMemoBrands.js";
import {
  PRINT_DOC_CSS,
  buildDocHeaderHtml,
  buildDocFooterHtml,
  getDocType,
} from "../../utils/printBrand.js";

/**
 * Wraps an on-screen invoice so it prints with the exact same A4 header + footer
 * as printA4Memo(). Children are the document body (parties, items table, totals).
 */
export default function PrintDoc({ type, code, date, metaLines = [], signatures, className = "", children }) {
  useMemoBrandVersion(); // re-render when the global header arrives / changes
  const isBn = (typeof localStorage !== "undefined" && localStorage.getItem("erp_lang")) !== "en";
  const accent = getDocType(type).color;
  return (
    <div
      className={`pd-sheet bg-white rounded-lg shadow-sm border border-gray-200 p-4 sm:p-6 md:p-8 print:p-0 print:border-none print:shadow-none max-w-4xl mx-auto text-xs ${className}`}
      style={{ "--pd-accent": accent }}
    >
      <style>{PRINT_DOC_CSS}</style>
      <div dangerouslySetInnerHTML={{ __html: buildDocHeaderHtml({ type, code, date, metaLines, isBn }) }} />
      <div className="pd-body space-y-4">{children}</div>
      <div dangerouslySetInnerHTML={{ __html: buildDocFooterHtml({ type, code, signatures, isBn }) }} />
    </div>
  );
}

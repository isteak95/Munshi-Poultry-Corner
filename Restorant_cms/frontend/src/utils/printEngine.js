// Print engine for memos / vouchers: A4, one page, only the memo, bundled fonts.
//
// In-page memos (PrintDoc, receipt modals - any visible .pd-sheet): every print, whether from a
// Print / PDF button (window.print) or Ctrl+P, goes through "beforeprint": the visible memo becomes
// the print root (everything else - the page / list behind a modal - is hidden by index.css), the
// page is set to "@page { size: A4; margin: 0 }", and the memo is fitted onto ONE page.
//
// Iframe memos / reports (printA4Memo, printCleanTable, printCleanElement): printHtmlDocument()
// writes the document into a hidden A4-wide iframe, waits for the bundled fonts, fits single-page
// memos, then prints.
import { ensureFontsLoaded, fontFaceCss } from "./printFonts.js";
import { PRINT_DOC_CSS } from "./printBrand.js";

const PX_PER_MM = 96 / 25.4;
const A4_HEIGHT_MM = 297;
const SAFETY_MM = 4; // printer rounding / sub-pixel safety: never touch the page edge
const FILL_MM = A4_HEIGHT_MM - 6; // when the memo fits, it is stretched to this so the footer sits at the bottom

// Fit steps: [compact spacing?, body text scale, header/footer scale]. Text never goes below 11px
// (CSS max(11px, ...)); the shop header keeps its size unless nothing else is left.
const FIT_STEPS = [
  [false, 1, 1],
  [true, 1, 1],
  [true, 0.94, 1],
  [true, 0.88, 1],
  [true, 0.82, 1],
  [true, 0.76, 1],
  [true, 0.7, 1],
  [true, 0.7, 0.9],
  [true, 0.7, 0.8],
];

const resetFit = (sheet) => {
  sheet.removeAttribute("data-fit");
  sheet.style.removeProperty("--pd-k");
  sheet.style.removeProperty("--pd-hk");
  sheet.style.removeProperty("min-height");
};

/**
 * Fit a .pd-sheet onto one A4 page: first tighter spacing, then smaller text (never < 11px).
 * Synchronous (layout is measured), so it also works inside a "beforeprint" handler.
 * The sheet must already be laid out at print width (.pd-print-root / .pd-standalone = 210mm).
 * Returns true when it fits.
 */
export function fitSheetToA4(sheet) {
  if (!sheet) return true;
  resetFit(sheet);
  const limit = (A4_HEIGHT_MM - SAFETY_MM) * PX_PER_MM;
  let fits = false;
  for (const [compact, k, hk] of FIT_STEPS) {
    if (compact) sheet.setAttribute("data-fit", "1");
    else sheet.removeAttribute("data-fit");
    if (k !== 1) sheet.style.setProperty("--pd-k", String(k));
    else sheet.style.removeProperty("--pd-k");
    if (hk !== 1) sheet.style.setProperty("--pd-hk", String(hk));
    else sheet.style.removeProperty("--pd-hk");
    if (sheet.getBoundingClientRect().height <= limit) {
      fits = true;
      break;
    }
  }
  // Short memo: stretch to (almost) the page so the footer sits at the bottom - never past it
  if (fits) sheet.style.minHeight = `${FILL_MM}mm`;
  return fits;
}

// ---------------------------------------------------------------------------------------------
// In-page memos
// ---------------------------------------------------------------------------------------------
let activeSheet = null;
let pageStyle = null;

const isVisible = (el) => !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== "hidden");

/** The memo to print: the last visible .pd-sheet (a modal is rendered after the page behind it). */
const findPrintableSheet = () => {
  const sheets = [...document.querySelectorAll(".pd-sheet")].filter(isVisible);
  return sheets.length ? sheets[sheets.length - 1] : null;
};

function beginInPagePrint() {
  // Statements own their print layout (PartyLedgerModal: body.print-ledger-statement)
  if (document.body.classList.contains("print-ledger-statement")) return;
  const sheet = findPrintableSheet();
  if (!sheet) return;
  activeSheet = sheet;
  sheet.classList.add("pd-print-root");
  document.body.classList.add("pd-print-isolate");
  pageStyle = document.createElement("style");
  pageStyle.id = "pd-print-page";
  pageStyle.textContent = "@page { size: A4 portrait; margin: 0; }";
  document.head.appendChild(pageStyle);
  fitSheetToA4(sheet);
}

function endInPagePrint() {
  if (activeSheet) {
    activeSheet.classList.remove("pd-print-root");
    resetFit(activeSheet);
    activeSheet = null;
  }
  document.body.classList.remove("pd-print-isolate");
  if (pageStyle) {
    pageStyle.remove();
    pageStyle = null;
  }
}

/** Installed once at startup (main.jsx). */
export function installPrintEngine() {
  if (typeof window === "undefined" || window.__pdPrintEngine) return;
  window.__pdPrintEngine = true;
  // The shared memo typography is always present (receipt modals that do not render it themselves)
  if (!document.getElementById("pd-doc-css")) {
    const st = document.createElement("style");
    st.id = "pd-doc-css";
    st.textContent = PRINT_DOC_CSS;
    document.head.appendChild(st);
  }
  window.addEventListener("beforeprint", beginInPagePrint);
  window.addEventListener("afterprint", endInPagePrint);
}

// ---------------------------------------------------------------------------------------------
// Iframe documents
// ---------------------------------------------------------------------------------------------
/**
 * Print a complete HTML document in a hidden iframe.
 *  - The bundled @font-face rules are injected, and printing waits until the fonts are loaded.
 *  - fitOnePage: fit the document's .pd-sheet onto one A4 page (memos / vouchers).
 *  - landscape: lay the iframe out at A4 landscape width (wide reports).
 */
export async function printHtmlDocument(
  html,
  { fitOnePage = false, landscape = false, prepareDocument = null } = {}
) {
  const iframe = document.createElement("iframe");
  const widthMm = landscape ? 297 : 210;
  iframe.setAttribute(
    "style",
    `position:fixed;right:0;bottom:0;width:${widthMm}mm;height:${landscape ? 210 : 297}mm;border:0;opacity:0;pointer-events:none;z-index:-1;`
  );
  document.body.appendChild(iframe);
  const cleanup = () => setTimeout(() => iframe.parentNode && iframe.parentNode.removeChild(iframe), 1500);
  try {
    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
    const fontStyle = doc.createElement("style");
    fontStyle.textContent = fontFaceCss();
    doc.head.insertBefore(fontStyle, doc.head.firstChild);

    await ensureFontsLoaded(doc, 5000);
    if (typeof prepareDocument === "function") {
     await prepareDocument(doc);
    }
    // memo logo (data-URL) must be decoded before the one-page fit measures the sheet
    await Promise.all(
      Array.from(doc.images || []).map((img) =>
        img.complete ? null : Promise.race([img.decode?.().catch(() => null), new Promise((r) => setTimeout(r, 2000))])
      )
    );
    if (fitOnePage) fitSheetToA4(doc.querySelector(".pd-sheet"));
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
  } catch (err) {
    console.error("Print failed:", err);
  } finally {
    cleanup();
  }
}

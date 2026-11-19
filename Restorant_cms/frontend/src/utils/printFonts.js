// Bundled fonts (no internet needed): Hind Siliguri (Bengali + Latin) and Inter (Latin), weights
// 400 / 500 / 600 / 700. ONE @font-face stylesheet is used by the app AND by every print iframe,
// so screen, print and PDF always render with the same font files.
import hb400 from "@fontsource/hind-siliguri/files/hind-siliguri-bengali-400-normal.woff2?url";
import hb500 from "@fontsource/hind-siliguri/files/hind-siliguri-bengali-500-normal.woff2?url";
import hb600 from "@fontsource/hind-siliguri/files/hind-siliguri-bengali-600-normal.woff2?url";
import hb700 from "@fontsource/hind-siliguri/files/hind-siliguri-bengali-700-normal.woff2?url";
import hl400 from "@fontsource/hind-siliguri/files/hind-siliguri-latin-400-normal.woff2?url";
import hl500 from "@fontsource/hind-siliguri/files/hind-siliguri-latin-500-normal.woff2?url";
import hl600 from "@fontsource/hind-siliguri/files/hind-siliguri-latin-600-normal.woff2?url";
import hl700 from "@fontsource/hind-siliguri/files/hind-siliguri-latin-700-normal.woff2?url";
import il400 from "@fontsource/inter/files/inter-latin-400-normal.woff2?url";
import il500 from "@fontsource/inter/files/inter-latin-500-normal.woff2?url";
import il600 from "@fontsource/inter/files/inter-latin-600-normal.woff2?url";
import il700 from "@fontsource/inter/files/inter-latin-700-normal.woff2?url";
import ie400 from "@fontsource/inter/files/inter-latin-ext-400-normal.woff2?url";
import ie500 from "@fontsource/inter/files/inter-latin-ext-500-normal.woff2?url";
import ie600 from "@fontsource/inter/files/inter-latin-ext-600-normal.woff2?url";
import ie700 from "@fontsource/inter/files/inter-latin-ext-700-normal.woff2?url";

/** The app / print font stack (Bengali glyphs fall through to Hind Siliguri). */
export const PRINT_FONT_STACK = `"Inter", "Hind Siliguri", "Segoe UI", system-ui, sans-serif`;

const BENGALI = "U+0951-0952,U+0964-0965,U+0980-09FE,U+1CD0-1CF7,U+200C-200D,U+20B9,U+25CC,U+A8F1";
const LATIN =
  "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const LATIN_EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";

const FACES = [
  ["Hind Siliguri", 400, hb400, BENGALI], ["Hind Siliguri", 500, hb500, BENGALI],
  ["Hind Siliguri", 600, hb600, BENGALI], ["Hind Siliguri", 700, hb700, BENGALI],
  ["Hind Siliguri", 400, hl400, LATIN], ["Hind Siliguri", 500, hl500, LATIN],
  ["Hind Siliguri", 600, hl600, LATIN], ["Hind Siliguri", 700, hl700, LATIN],
  ["Inter", 400, il400, LATIN], ["Inter", 500, il500, LATIN],
  ["Inter", 600, il600, LATIN], ["Inter", 700, il700, LATIN],
  ["Inter", 400, ie400, LATIN_EXT], ["Inter", 500, ie500, LATIN_EXT],
  ["Inter", 600, ie600, LATIN_EXT], ["Inter", 700, ie700, LATIN_EXT],
];

const abs = (u) => {
  try {
    return new URL(u, window.location.href).href; // absolute: also valid inside an about:blank iframe
  } catch {
    return u;
  }
};

/** @font-face rules for every bundled face (absolute URLs). */
export const fontFaceCss = () =>
  FACES.map(
    ([family, weight, url, range]) =>
      `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};font-display:block;src:url("${abs(url)}") format("woff2");unicode-range:${range};}`
  ).join("\n");

/** Put the bundled @font-face rules into the app document (called once at startup). */
export function installAppFonts() {
  if (typeof document === "undefined" || document.getElementById("app-bundled-fonts")) return;
  const style = document.createElement("style");
  style.id = "app-bundled-fonts";
  style.textContent = fontFaceCss();
  document.head.appendChild(style);
  // Warm every weight now, so a print started later never waits for (or misses) a face
  ensureFontsLoaded(document, 8000);
}

/**
 * Resolve when every bundled face is loaded in `doc` (or after `timeoutMs`, so printing never
 * hangs). Faces load lazily, so each one is requested explicitly with Bengali + Latin sample text.
 */
export function ensureFontsLoaded(doc = document, timeoutMs = 4000) {
  const fonts = doc?.fonts;
  if (!fonts || typeof fonts.load !== "function") return Promise.resolve();
  const loads = [];
  for (const w of [400, 500, 600, 700]) {
    loads.push(fonts.load(`${w} 16px "Hind Siliguri"`, "অআক৳১ Aa1"));
    loads.push(fonts.load(`${w} 16px "Inter"`, "Aa1"));
  }
  const all = Promise.allSettled(loads).then(() => fonts.ready);
  return Promise.race([all, new Promise((r) => setTimeout(r, timeoutMs))]).catch(() => {});
}

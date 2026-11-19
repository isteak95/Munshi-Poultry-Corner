// App branding (sidebar + login page) and the per-company memo headers.
// Both are edited by Super Admin only (pages/settings/BrandingMemoSettingsPage.jsx).
import { useEffect, useState } from "react";
import api from "../services/api.js";
import { PRINT_BRAND, setMemoBrand } from "./printBrand.js";

export const DEFAULT_APP_BRANDING = Object.freeze({ appName: "Billing Book", appTagline: "", logo: "" });
const DEFAULT_SYSTEM = PRINT_BRAND.system; // memo footer strip text

const CACHE_KEY = "app_branding_v1";
const readCache = () => {
  try {
    const v = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
};
const writeCache = (v) => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(v));
  } catch {
    /* storage full / blocked: branding still works from memory */
  }
};

let current = { ...DEFAULT_APP_BRANDING, ...(readCache() || {}) };
const listeners = new Set();

const apply = (b) => {
  current = {
    appName: String(b?.appName || "").trim(),
    appTagline: String(b?.appTagline || "").trim(),
    logo: String(b?.logo || ""),
  };
  PRINT_BRAND.system = current.appName || DEFAULT_SYSTEM;
  if (typeof document !== "undefined") {
    document.title = current.appName ? current.appName : "Billing Book - Enterprise Agro & Pharma ERP";
  }
  writeCache(current);
  listeners.forEach((fn) => fn(current));
};
if (current.appName) PRINT_BRAND.system = current.appName;

let inflight = null;
export const loadAppBranding = (force = false) => {
  if (inflight && !force) return inflight;
  inflight = api
    .get("/settings/branding", { params: { _: Date.now() } })
    .then((res) => apply(res.data?.data || {}))
    .catch(() => {
      /* offline / server down: keep cached or built-in branding */
    });
  return inflight;
};
export const setAppBranding = (b) => apply(b);

/** { appName, appTagline, logo } - "" fields mean "use the built-in default" */
export function useAppBranding() {
  const [b, setB] = useState(current);
  useEffect(() => {
    listeners.add(setB);
    loadAppBranding();
    return () => listeners.delete(setB);
  }, []);
  return b;
}

/** The ONE global memo header (same for every user and role). Call after login / on focus. */
export const loadMemoBrands = () =>
  api
    .get("/settings/memo-brand", { params: { _: Date.now() } })
    .then((res) => {
      const brand = res.data?.data?.brand || null;
      setMemoBrand(brand);
      return brand;
    })
    .catch(() => null);

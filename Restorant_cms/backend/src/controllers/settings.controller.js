import { Settings } from "../models/settings.model.js";
import { MemoBrand } from "../models/memoBrand.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiResponse } from "../utils/apiResponse.js";
import { apiError } from "../utils/apiError.js";

// Helper: Ensure settings document exists (never overwrites saved data)
export const getOrCreateSettings = async () => {
  let settings = await Settings.findOne().populate("siteSettings.currencyId");
  if (!settings) {
    settings = await Settings.create({});
  }
  return settings;
};

// GET /api/v1/settings
export const getSettings = asyncHandler(async (req, res) => {
  const settings = await getOrCreateSettings();
  return res.status(200).json(new apiResponse(200, "Settings fetched successfully", settings));
});

// PUT /api/v1/settings/company-profile  (Super Admin - legacy page, hidden from the menu)
export const updateCompanyProfile = asyncHandler(async (req, res) => {
  const profileData = req.body;
  let settings = await Settings.findOne();
  if (!settings) {
    settings = await Settings.create({});
  }

  // Merge companyProfile fields
  settings.companyProfile = {
    ...settings.companyProfile.toObject(),
    ...profileData,
    invoicePrefixes: {
      ...settings.companyProfile.invoicePrefixes,
      ...(profileData.invoicePrefixes || {}),
    },
  };

  settings.updatedBy = req.user ? req.user._id : null;
  await settings.save();

  return res.status(200).json(new apiResponse(200, "Company profile updated successfully", settings.companyProfile));
});

// PUT /api/v1/settings/site-settings  (Super Admin - legacy page, hidden from the menu)
export const updateSiteSettings = asyncHandler(async (req, res) => {
  const siteData = req.body;
  let settings = await Settings.findOne();
  if (!settings) {
    settings = await Settings.create({});
  }

  settings.siteSettings = {
    ...settings.siteSettings.toObject(),
    ...siteData,
  };

  settings.updatedBy = req.user ? req.user._id : null;
  await settings.save();

  return res.status(200).json(new apiResponse(200, "Site settings updated successfully", settings.siteSettings));
});

// ─── Super Admin only: memo header per company + app branding ───────────────────────────────

// Logos are stored resized as data-URLs (no file storage / Cloudinary needed, works on Vercel).
const MAX_LOGO_CHARS = 210 * 1024; // ~150KB image after base64 (+ header)
const LOGO_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const cleanLogo = (v) => {
  if (v === undefined) return undefined;
  const s = String(v || "").trim();
  if (!s) return "";
  if (s.length > MAX_LOGO_CHARS) throw new apiError(400, "Logo is too large (max ~150KB after resize)");
  if (!LOGO_RE.test(s)) throw new apiError(400, "Logo must be a PNG, JPG or WebP image");
  return s;
};
const cleanText = (v, max) => (v === undefined ? undefined : String(v ?? "").trim().slice(0, max));
const pickDefined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

// GET /api/v1/settings/branding  (PUBLIC: the login page needs it; read-only, no secrets)
export const getBranding = asyncHandler(async (req, res) => {
  const s = await Settings.findOne().select("branding").lean();
  const b = s?.branding || {};
  return res
    .status(200)
    .json(new apiResponse(200, "Branding fetched", { appName: b.appName || "", appTagline: b.appTagline || "", logo: b.logo || "" }));
});

// PUT /api/v1/settings/branding  (Super Admin)
export const updateBranding = asyncHandler(async (req, res) => {
  const patch = pickDefined({
    appName: cleanText(req.body?.appName, 60),
    appTagline: cleanText(req.body?.appTagline, 80),
    logo: cleanLogo(req.body?.logo),
  });
  const settings = await getOrCreateSettings();
  const current = settings.branding?.toObject ? settings.branding.toObject() : settings.branding || {};
  settings.branding = { ...current, ...patch };
  settings.updatedBy = req.user?._id || null;
  await settings.save();
  const b = settings.branding || {};
  return res
    .status(200)
    .json(new apiResponse(200, "Branding updated", { appName: b.appName || "", appTagline: b.appTagline || "", logo: b.logo || "" }));
});

const brandOut = (b) => ({
  nameBn: b.nameBn || "",
  nameEn: b.nameEn || "",
  lines: Array.isArray(b.lines) ? b.lines : [],
  mobiles: b.mobiles || "",
  logo: b.logo || "",
  logoPosition: b.logoPosition === "right" ? "right" : "left",
  updatedAt: b.updatedAt || null,
});

// ONE GLOBAL memo header for the whole system (every memo / voucher / receipt / statement, every
// user and role). Stored in Settings.memoBrand. Not saved yet -> the first read adopts the most
// recently saved legacy per-company header (old MemoBrand records stay in the DB, unused);
// nothing there either -> null = the built-in Munshi default.
const readGlobalMemoBrand = async () => {
  const settings = await getOrCreateSettings();
  const mb = settings.memoBrand;
  if (mb && mb.configured) return brandOut({ ...(mb.toObject ? mb.toObject() : mb), updatedAt: mb.updatedAt || settings.updatedAt });
  const legacy = await MemoBrand.findOne({}).sort({ updatedAt: -1 }).lean();
  if (!legacy) return null;
  settings.memoBrand = {
    configured: true,
    nameBn: legacy.nameBn || "",
    nameEn: legacy.nameEn || "",
    lines: legacy.lines || [],
    mobiles: legacy.mobiles || "",
    logo: legacy.logo || "",
    logoPosition: legacy.logoPosition === "right" ? "right" : "left",
    updatedAt: legacy.updatedAt,
  };
  await settings.save();
  return brandOut(legacy);
};

// GET /api/v1/settings/memo-brand  (any signed-in user: every role prints with it; read-only)
export const getMemoBrand = asyncHandler(async (req, res) => {
  return res.status(200).json(new apiResponse(200, "Memo settings fetched", { brand: await readGlobalMemoBrand() }));
});

// PUT /api/v1/settings/memo-brand  (Super Admin)
export const updateMemoBrand = asyncHandler(async (req, res) => {
  const b = req.body || {};
  const current = (await readGlobalMemoBrand()) || {};
  let lines;
  if (b.lines !== undefined) {
    const arr = Array.isArray(b.lines) ? b.lines : String(b.lines || "").split("\n");
    lines = arr.map((l) => String(l ?? "").trim().slice(0, 160)).filter(Boolean).slice(0, 5);
  }
  const patch = pickDefined({
    nameBn: cleanText(b.nameBn, 120),
    nameEn: cleanText(b.nameEn, 120),
    lines,
    mobiles: cleanText(b.mobiles, 200),
    logo: cleanLogo(b.logo),
    logoPosition: b.logoPosition === undefined ? undefined : b.logoPosition === "right" ? "right" : "left",
  });
  const settings = await getOrCreateSettings();
  settings.memoBrand = { ...current, ...patch, configured: true, updatedAt: new Date() };
  settings.updatedBy = req.user?._id || null;
  await settings.save();
  return res.status(200).json(new apiResponse(200, "Memo settings updated", { brand: brandOut(settings.memoBrand.toObject ? settings.memoBrand.toObject() : settings.memoBrand) }));
});

// DELETE /api/v1/settings/memo-brand  (Super Admin) - back to the built-in default header
export const resetMemoBrand = asyncHandler(async (req, res) => {
  const settings = await getOrCreateSettings();
  settings.memoBrand = { configured: false, nameBn: "", nameEn: "", lines: [], mobiles: "", logo: "", logoPosition: "left" };
  await settings.save();
  // legacy per-company records must not be re-adopted after an explicit reset
  await MemoBrand.updateMany({}, { $set: { updatedAt: new Date(0) } }, { timestamps: false });
  return res.status(200).json(new apiResponse(200, "Memo settings reset to default", { brand: null }));
});

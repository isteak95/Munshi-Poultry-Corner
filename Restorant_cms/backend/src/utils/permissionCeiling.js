import { User } from "../models/user.model.js";
import { ceilingFromAdmin, isAdminRole, isSuperAdminRole } from "./permissionHelper.js";

/**
 * The Admin (tenant owner) of a Manager / Staff user: adminId, else walk up the creator chain
 * (max 5 hops). Returns null for Admin / Super Admin or when no Admin can be found.
 */
export const resolveCompanyAdminId = async (user) => {
  if (!user || isAdminRole(user) || isSuperAdminRole(user)) return null;
  if (user.adminId) return user.adminId;
  let cursor = user.createdBy;
  for (let i = 0; i < 5 && cursor; i++) {
    const parent = await User.findById(cursor).select("roleName adminId createdBy").lean();
    if (!parent) break;
    if (String(parent.roleName || "").toLowerCase().trim() === "admin") return parent._id;
    if (parent.adminId) return parent.adminId;
    cursor = parent.createdBy;
  }
  return null;
};

const normBiz = (v) => String(v || "").toLowerCase().trim();

/**
 * The business a user may work in: "all" for Super Admin, the Admin's own assigned business for an
 * Admin, and for a Manager / Staff the company Admin's business (they inherit it). A Manager under a
 * "both" Admin keeps their own narrower assignment. Returns "poultry" | "medicine" | "both" | "all".
 */
export const resolveEffectiveBusiness = async (user, companyAdminId) => {
  if (!user) return "both";
  if (isSuperAdminRole(user)) return "all";
  const own = ["poultry", "medicine", "both"].includes(normBiz(user.assignedBusiness || user.businessType))
    ? normBiz(user.assignedBusiness || user.businessType)
    : "both";
  if (isAdminRole(user)) return own;
  const adminId = companyAdminId !== undefined ? companyAdminId : await resolveCompanyAdminId(user);
  if (!adminId) return own;
  const admin = await User.findById(adminId).select("assignedBusiness businessType").lean();
  const adminBiz = normBiz(admin?.assignedBusiness || admin?.businessType);
  if (adminBiz === "poultry" || adminBiz === "medicine") return adminBiz;
  return own;
};

/**
 * Runtime permission ceiling of a Manager / Staff user = their company Admin's permission list.
 * null means "no cap" (Admin / Super Admin users, or a company Admin with full access).
 */
export const loadPermissionCeiling = async (user, companyAdminId) => {
  if (!user || isAdminRole(user) || isSuperAdminRole(user)) return null;
  const adminId = companyAdminId !== undefined ? companyAdminId : await resolveCompanyAdminId(user);
  if (!adminId) return null;
  const admin = await User.findById(adminId)
    .select("roleName role")
    .populate("role", "roleName permissions")
    .lean();
  if (!admin || String(admin.roleName || "").toLowerCase().trim() !== "admin") return null;
  return ceilingFromAdmin(admin);
};

import jwt from "jsonwebtoken";
import { apiError } from "../utils/apiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { User } from "../models/user.model.js";
import { userHasPermission, isAdminRole, isSuperAdminRole } from "../utils/permissionHelper.js";
import { resolveCompanyAdminId, loadPermissionCeiling, resolveEffectiveBusiness } from "../utils/permissionCeiling.js";
import { assertBusinessAllowed } from "../utils/businessFilterHelper.js";

export const verifyJWT = asyncHandler(async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization || req.headers.Authorization;
    const token =
      (authHeader && authHeader.startsWith("Bearer ")
        ? authHeader.split(" ")[1]
        : null) || req.cookies?.accessToken;

    if (!token) {
      throw new apiError(401, "Unauthorized request: No token provided");
    }

    const decodedToken = jwt.verify(
      token,
      process.env.ACCESS_TOKEN_SECRET || "supersecretkey123"
    );

    const user = await User.findById(decodedToken?._id)
      .select("-password")
      .populate("role");

    if (!user) {
      throw new apiError(401, "Invalid Access Token: User not found");
    }

    req.user = user;
    // Bind assigned warehouse for Managers/Staff
    const isMgrOrStaff = !["super admin", "superadmin", "admin"].includes(
      (user.roleName || "").toLowerCase().trim()
    );
    // DB is the source of truth (reflects reassignment immediately, not stale token)
    req.assignedWarehouseId =
      isMgrOrStaff && user.warehouseId
        ? (user.warehouseId._id || user.warehouseId).toString()
        : null;

    // Resolve the owning Admin (company) of a Manager/Staff. Visibility is company + warehouse only
    // (utils/access.js) - never "who created it".
    req.permissionCeiling = null;
    if (isMgrOrStaff) {
      const companyAdminId = await resolveCompanyAdminId(user);
      req.companyAdminId = companyAdminId;
      // Runtime ceiling: a Manager/Staff can never exercise a permission their company Admin lacks
      req.permissionCeiling = await loadPermissionCeiling(user, companyAdminId);
      user.$locals.permissionCeiling = req.permissionCeiling;
    }
    // Effective business: Super Admin "all", Admin their own assignment, Manager / Staff inherit
    // their company Admin's business (utils/permissionCeiling.js).
    const userAssigned = await resolveEffectiveBusiness(user, isMgrOrStaff ? req.companyAdminId ?? null : undefined);
    req.userBusinessScope = userAssigned;
    user.$locals.effectiveBusiness = userAssigned;

    if (userAssigned === "poultry" || userAssigned === "medicine") {
      // Locked to ONE business: header AND ?businessType= are both pinned to it, so no endpoint can
      // be asked for the other business's data (Express 5 req.query is a getter -> own property).
      req.businessType = userAssigned;
      req.businessLocked = true;
      Object.defineProperty(req, "query", {
        value: { ...req.query, businessType: userAssigned },
        writable: true,
        configurable: true,
        enumerable: true,
      });
    } else {
      req.businessType = req.headers["x-business-type"] || "poultry";
      req.businessLocked = false;
    }

    // Writes may only carry a business type inside the user's scope (Super Admin: any).
    // Business-neutral routes (cashboxes + cash documents, see businessNeutral) are exempt: they are
    // always stored as "both", whatever the form sends.
    if (!req.businessNeutral && ["POST", "PUT", "PATCH"].includes(req.method) && req.body && typeof req.body === "object") {
      assertBusinessAllowed(req, req.body.businessType);
    }
    next();
  } catch (error) {
    if (error instanceof apiError && error.statusCode === 403) throw error;
    throw new apiError(401, error?.message || "Invalid or expired access token");
  }
});

/**
 * Business-neutral routes: cashboxes and cash documents (Account, Deposit, Withdraw, Move / Transfer)
 * are shared by both businesses. Mount BEFORE verifyJWT: the business-type write restriction is skipped
 * and any businessType in the body is replaced by "both" (the controllers store "both" as well).
 */
export const businessNeutral = (req, res, next) => {
  req.businessNeutral = true;
  if (req.body && typeof req.body === "object" && !Array.isArray(req.body) && "businessType" in req.body) {
    req.body.businessType = "both";
  }
  next();
};

/**
 * A switched-off feature (hidden in the UI, data kept): every request through it gets 410 Gone.
 * Used for create / edit / import of Price Estimate (Quote) and Services & Visits; reads and deletes of
 * old records stay available.
 */
export const featureDisabled = (label) => (req, res) =>
  res.status(410).json({
    success: false,
    message: `${label} বন্ধ করা হয়েছে (this feature is switched off)`,
  });

/**
 * Universal Permission Middleware
 * Enforces role-based permissions on mutating endpoints (POST, PUT, DELETE) and sensitive queries.
 * @param {string} moduleName - Module identifier (e.g. 'sales', 'customers', 'quotations')
 * @param {string} actionName - Action identifier ('view', 'add', 'edit', 'delete')
 */
export const checkPermission = (moduleName, actionName = "view") => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized: User not authenticated",
      });
    }

    const hasAccess = userHasPermission(req.user, moduleName, actionName);
    if (!hasAccess) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: You do not have permission (${moduleName}.${actionName}) to perform this operation`,
      });
    }

    next();
  };
};

/**
 * Hard role check: only Super Admin or Admin. Used for user / role management that Managers and
 * Staff may never perform, whatever permissions their role carries.
 */
export const requireAdminTier = (req, res, next) => {
  if (!req.user || (!isAdminRole(req.user) && !isSuperAdminRole(req.user))) {
    return res.status(403).json({
      success: false,
      message: "Forbidden: Only an Admin or Super Admin can manage users and roles",
    });
  }
  next();
};

/**
 * Hard role check: Super Admin ONLY (memo header / app branding settings). No permission key or
 * role setting can grant this to an Admin, Manager or any other role.
 */
export const requireSuperAdmin = (req, res, next) => {
  if (!req.user || !isSuperAdminRole(req.user)) {
    return res.status(403).json({
      success: false,
      message: "Forbidden: Only the Super Admin can change these settings",
    });
  }
  next();
};

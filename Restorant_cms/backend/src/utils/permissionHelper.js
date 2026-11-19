/**
 * Universal Permission Helper for Role-Based Access Control (RBAC)
 * Normalizes modules, actions, and permission variants across the entire ERP.
 *
 * KEEP THE ALIAS TABLES IN SYNC with frontend/src/hooks/usePermissions.js.
 */
import { ALL_MATRIX_KEYS } from "./permissionMatrix.js";

// Marker stored in the Admin role's permission list when Super Admin has reduced its access
export const ADMIN_RESTRICTED_FLAG = "restricted";
// Values that are flags, never a grantable permission key
const WILDCARDS = ["all", "*"];

// Module alias mapping
const MODULE_ALIASES = {
  sales: ["sales", "sale"],
  sales_returns: ["sales_returns", "sales_return", "salesreturn", "salesreturns"],
  purchases: ["purchases", "purchase"],
  purchase_returns: ["purchase_returns", "purchase_return", "purchasereturn", "purchasereturns"],
  quotations: ["quotations", "quotation"],
  customers: ["customers", "customer"],
  suppliers: ["suppliers", "supplier"],
  advances: ["advances", "advance", "customer_advance", "customer_advances"],
  big_chick: ["big_chick", "bigchick", "big_chicks", "bird_buyback"],
  // Cash Box (accounts_*) and Payment Types (payment_types_*) are SEPARATE permissions - no alias
  // between them. Deposits / Money Transfers are cash box operations (accounts_*).
  accounts: ["accounts", "account"],
  deposits: ["deposits", "deposit", "money_deposit", "money_deposits", "moneydeposits", "accounts", "account"],
  money_transfers: ["money_transfers", "money_transfer", "moneytransfers", "moneytransfer", "transfer", "transfers", "accounts", "account"],
  // Customer / Supplier money entries (add / withdraw / transfer / receive / pay / discount and the
  // edit / delete of those entries): own keys, never implied by customers_* / suppliers_*
  customer_money: ["customer_money"],
  supplier_money: ["supplier_money"],
  items: ["items", "item"],
  categories: ["categories", "category", "item_categories", "item_category", "itemcategories", "itemcategory"],
  brands: ["brands", "brand"],
  variants: ["variants", "variant"],
  services: ["services", "service"],
  stock_adjustments: ["stock_adjustments", "stock_adjustment", "stockadjustment", "stockadjustments", "stock"],
  stock_transfers: ["stock_transfers", "stock_transfer", "stocktransfer", "stocktransfers", "stock"],
  expenses: ["expenses", "expense"],
  // Expense categories are managed with the "Expenses & Categories" permission row (expenses_*)
  expense_categories: ["expense_categories", "expense_category", "expensecategory", "expensecategories", "expenses", "expense"],
  sms: ["sms", "messages", "messaging"],
  reports: ["reports", "report"],
  warehouses: ["warehouses", "warehouse", "stores", "store"],
  users: ["users", "user"],
  roles: ["roles", "role"],
  settings: ["settings", "setting"],
  units: ["units", "unit", "settings"],
  taxes: ["taxes", "tax", "tax_rates", "taxrates", "settings"],
  payment_types: ["payment_types", "payment_type", "paymenttypes", "paymenttype", "settings"],
  places: ["places", "place", "countries", "country", "states", "state", "settings"],
  // Deleted History / Trash Box
  trash: ["trash", "trash_box", "trashbox", "deleted_history"],
  // Edit History Section
  edit_history: ["edit_history", "edithistory", "edit_log", "edit_logs", "editlog", "editlogs"],
};

// A module name such as "edit_history" must never be parsed as "edit" + "history"
const isKnownModule = (key) =>
  Object.entries(MODULE_ALIASES).some(([canonical, aliases]) => canonical === key || aliases.includes(key));

// SMS has its own columns in the Role & Permission matrix (View / Send / Templates / API), so its
// actions map to dedicated keys. Older keys (sms_add / sms_edit) stay accepted where they used to be.
// KEEP IN SYNC with the SMS block in frontend/src/hooks/usePermissions.js.
const SMS_MODULES = ["sms", "messages", "messaging"];
const smsVariants = (act) => {
  switch (act) {
    case "delete":
    case "remove":
    case "destroy":
      return ["sms.delete", "sms_delete", "delete.sms", "delete_sms", "sms.remove", "sms_remove"];
    case "edit":
    case "update":
      return ["sms.edit", "sms_edit", "edit.sms", "edit_sms", "sms.templates", "sms_templates", "sms.template", "sms_template"];
    case "add":
    case "create":
    case "new":
      return ["sms.add", "sms_add", "add.sms", "add_sms", "sms.templates", "sms_templates", "sms.template", "sms_template", "sms.send", "sms_send"];
    case "templates":
    case "template":
      return ["sms.templates", "sms_templates", "sms.template", "sms_template", "sms.edit", "sms_edit", "sms.add", "sms_add"];
    case "send":
      return ["sms.send", "sms_send", "sms.add", "sms_add"];
    case "api":
      return ["sms.api", "sms_api", "api.sms", "api_sms", "sms.edit", "sms_edit"];
    default:
      return null; // view & co. use the generic variants
  }
};

// Action alias mapping
const ACTION_ALIASES = {
  view: ["view", "list", "read", "get"],
  add: ["add", "create", "new", "post"],
  edit: ["edit", "update", "put", "patch"],
  delete: ["delete", "remove", "destroy"],
  send: ["send"],
  templates: ["templates", "template"],
  api: ["api"],
};

/**
 * Returns all possible string variants for a given module and action.
 * e.g., ('sales', 'delete') -> ['sales_delete', 'delete_sales', 'sales.delete', 'sale_delete', 'delete_sale', 'sale.delete']
 */
export const getPermissionVariants = (moduleName, actionName = "view") => {
  if (!moduleName) return [];

  const modKey = String(moduleName).toLowerCase().trim().replace(/[.-]/g, "_");
  const actKey = String(actionName || "view").toLowerCase().trim();

  if (SMS_MODULES.includes(modKey)) {
    const special = smsVariants(actKey);
    if (special) return special;
  }

  // Find all module aliases
  let modAliases = [modKey];
  for (const [canonical, aliases] of Object.entries(MODULE_ALIASES)) {
    if (canonical === modKey || aliases.includes(modKey)) {
      modAliases = Array.from(new Set([...modAliases, canonical, ...aliases]));
      break;
    }
  }

  // Find all action aliases
  let actAliases = [actKey];
  for (const [canonical, aliases] of Object.entries(ACTION_ALIASES)) {
    if (canonical === actKey || aliases.includes(actKey)) {
      actAliases = Array.from(new Set([...actAliases, canonical, ...aliases]));
      break;
    }
  }

  const variants = new Set();

  modAliases.forEach((m) => {
    // Bare module name only grants view/navigation access, NEVER add/edit/delete
    if (actAliases.includes("view")) {
      variants.add(m);
    }

    actAliases.forEach((a) => {
      variants.add(`${m}_${a}`);
      variants.add(`${a}_${m}`);
      variants.add(`${m}.${a}`);
      variants.add(`${a}.${m}`);
    });
  });

  return Array.from(variants);
};

// Resolves "sales.delete" / "sales_delete" / "delete_sales" / ("sales", "delete") to its variants
const resolveVariants = (moduleOrKey, action = "view") => {
  if (action && action !== "view") return getPermissionVariants(moduleOrKey, action);
  if (typeof moduleOrKey !== "string") return getPermissionVariants(moduleOrKey, action);

  const trimmed = moduleOrKey.toLowerCase().trim();
  if (isKnownModule(trimmed)) return getPermissionVariants(trimmed, action || "view");
  if (trimmed.includes(".")) {
    const dotIndex = trimmed.lastIndexOf(".");
    return getPermissionVariants(trimmed.substring(0, dotIndex), trimmed.substring(dotIndex + 1));
  }
  if (
    trimmed.endsWith("_view") ||
    trimmed.endsWith("_add") ||
    trimmed.endsWith("_edit") ||
    trimmed.endsWith("_delete") ||
    trimmed.endsWith("_send") ||
    trimmed.endsWith("_templates") ||
    trimmed.endsWith("_api")
  ) {
    const underIndex = trimmed.lastIndexOf("_");
    return getPermissionVariants(trimmed.substring(0, underIndex), trimmed.substring(underIndex + 1));
  }
  if (
    trimmed.startsWith("view_") ||
    trimmed.startsWith("add_") ||
    trimmed.startsWith("edit_") ||
    trimmed.startsWith("delete_")
  ) {
    const underIndex = trimmed.indexOf("_");
    return getPermissionVariants(trimmed.substring(underIndex + 1), trimmed.substring(0, underIndex));
  }
  return getPermissionVariants(trimmed, action || "view");
};

const normalizeList = (list) =>
  (Array.isArray(list) ? list : []).map((p) => String(p).toLowerCase().trim()).filter(Boolean);

/** Does a raw permission list grant module/action? ("all" / "*" grant everything.) */
const listGrants = (perms, moduleOrKey, action = "view") => {
  if (perms.some((p) => WILDCARDS.includes(p))) return true;
  if (!moduleOrKey) return true;
  return resolveVariants(moduleOrKey, action).some((v) => perms.includes(v.toLowerCase()));
};

const roleNameOf = (user) =>
  String(user?.roleName || user?.role?.roleName || user?.role?.name || "").toLowerCase().trim();

export const isSuperAdminRole = (user) => {
  const r = roleNameOf(user);
  return r === "super admin" || r === "superadmin";
};

export const isAdminRole = (user) => roleNameOf(user) === "admin";

/** The user's own role permission list (lower-cased). */
export const getOwnPermissions = (user) =>
  normalizeList(
    Array.isArray(user?.permissions)
      ? user.permissions
      : Array.isArray(user?.role?.permissions)
      ? user.role.permissions
      : []
  );

// True when the Admin user is on the shared system "Admin" role (or the role is not populated).
// An Admin assigned a custom per-Admin role is governed strictly by that role's list.
const onSystemAdminRole = (user) => {
  const r = user?.role;
  if (!r || typeof r !== "object" || !r.roleName) return true;
  return String(r.roleName).toLowerCase().trim() === "admin";
};

/**
 * True when the user's own role list does not limit them at all:
 *  - Super Admin
 *  - anyone holding "all" / "*"
 *  - an Admin on the system "Admin" role that Super Admin has NOT reduced (no "restricted" flag)
 */
export const hasFullPermissionList = (user) => {
  if (!user) return false;
  if (isSuperAdminRole(user)) return true;
  const perms = getOwnPermissions(user);
  if (perms.some((p) => WILDCARDS.includes(p))) return true;
  return isAdminRole(user) && onSystemAdminRole(user) && !perms.includes(ADMIN_RESTRICTED_FLAG);
};

/**
 * Runtime ceiling of a Manager / Staff user: their company Admin's permission list
 * (null = the Admin has full access, nothing to cap). Set by verifyJWT on req.user.$locals,
 * or present as a plain field on JSON user objects.
 */
export const getPermissionCeiling = (user) => {
  if (!user || isSuperAdminRole(user) || isAdminRole(user)) return null;
  const c = user.$locals?.permissionCeiling !== undefined ? user.$locals.permissionCeiling : user.permissionCeiling;
  return Array.isArray(c) ? normalizeList(c) : null;
};

/** Ceiling a company Admin imposes on their staff: null when the Admin has full access. */
export const ceilingFromAdmin = (adminUser) => {
  if (!adminUser || hasFullPermissionList(adminUser)) return null;
  return getOwnPermissions(adminUser).filter((p) => p !== ADMIN_RESTRICTED_FLAG);
};

/**
 * Evaluates whether a user has permission for a specific module and action.
 * - Super Admin: always.
 * - Own role list (see hasFullPermissionList for the Admin default).
 * - Manager / Staff: additionally capped by the company Admin's permissions (runtime ceiling),
 *   so a role can never give more than the Admin who owns the company holds.
 */
export const userHasPermission = (user, moduleOrKey, action = "view") => {
  if (!user) return false;
  if (isSuperAdminRole(user)) return true;

  const ownOk = hasFullPermissionList(user) || listGrants(getOwnPermissions(user), moduleOrKey, action);
  if (!ownOk) return false;

  const ceiling = getPermissionCeiling(user);
  return ceiling ? listGrants(ceiling, moduleOrKey, action) : true;
};

/**
 * Permission keys of the matrix this user personally holds and may therefore grant.
 * full = true only when nothing limits the user (own list AND ceiling) - only then may "all" be granted.
 */
export const getGrantablePermissions = (user) => {
  if (!user) return { full: false, keys: [] };
  const full = isSuperAdminRole(user) || (hasFullPermissionList(user) && !getPermissionCeiling(user));
  const keys = full ? [...ALL_MATRIX_KEYS] : ALL_MATRIX_KEYS.filter((k) => userHasPermission(user, k));
  return { full, keys };
};

/**
 * Validates a permission list a (non Super Admin) user wants to save on a role.
 * Returns { granted, rejected }: granted is the clean list to store, rejected the keys the user
 * may not grant ("all" without full access, the "restricted" flag, or any key they do not hold).
 */
export const checkGrantRequest = (user, permissions) => {
  const { full, keys } = getGrantablePermissions(user);
  const allowed = new Set(keys);
  const granted = new Set();
  const rejected = [];
  for (const raw of Array.isArray(permissions) ? permissions : []) {
    const p = String(raw ?? "").toLowerCase().trim();
    if (!p) continue;
    if (WILDCARDS.includes(p)) {
      if (full) granted.add("all");
      else rejected.push(p);
    } else if (p === ADMIN_RESTRICTED_FLAG) {
      rejected.push(p); // only Super Admin restricts roles
    } else if (allowed.has(p)) {
      granted.add(p);
    } else {
      rejected.push(p);
    }
  }
  return { granted: [...granted], rejected };
};

/**
 * Can `user` assign a role with these permissions to someone? Every permission of the role must
 * be one the user holds ("all" needs full access). Legacy non-matrix keys count when the user
 * effectively holds them.
 */
export const canAssignRolePermissions = (user, rolePermissions) => {
  if (isSuperAdminRole(user)) return true;
  const { full } = getGrantablePermissions(user);
  if (full) return true;
  const perms = normalizeList(rolePermissions).filter((p) => p !== ADMIN_RESTRICTED_FLAG);
  if (perms.some((p) => WILDCARDS.includes(p))) return false;
  return perms.every((p) => userHasPermission(user, p));
};

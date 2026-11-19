import { useSelector } from "react-redux";
import { getUserBusinessScope } from "./useBusinessScope.js";

// Marker stored in the Admin role's permission list when Super Admin has reduced its access
export const ADMIN_RESTRICTED_FLAG = "restricted";

// Module aliases map (KEEP IN SYNC with backend/src/utils/permissionHelper.js)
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

// "big_chick", "big_chick_view", "bigchick_add", "bird_buyback" ... (any Big Chick permission key)
const isBigChickKey = (key) => /^(big_?chicks?|bird_buyback)(_|$)/.test(String(key || "").toLowerCase().trim());

// A module name such as "edit_history" must never be parsed as "edit" + "history"
const isKnownModule = (key) =>
  Object.entries(MODULE_ALIASES).some(([canonical, aliases]) => canonical === key || aliases.includes(key));

// Action aliases map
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
 * Returns all possible string variants for module and action.
 */
export const getPermissionVariants = (moduleOrKey, action = "view") => {
  if (!moduleOrKey) return [];

  let modKey = "";
  let actKey = "";

  if (action && action !== "view") {
    // Explicit action provided, moduleOrKey is definitely the module
    modKey = String(moduleOrKey).toLowerCase().trim();
    actKey = String(action).toLowerCase().trim();
  } else if (typeof moduleOrKey === "string") {
    const trimmed = moduleOrKey.toLowerCase().trim();

    if (isKnownModule(trimmed)) {
      modKey = trimmed;
      actKey = action || "view";
    } else if (trimmed.includes(".")) {
      // Dot-separated string like 'sales.delete' or 'sales_returns.edit'
      const dotIndex = trimmed.lastIndexOf(".");
      modKey = trimmed.substring(0, dotIndex);
      actKey = trimmed.substring(dotIndex + 1);
    } else if (
      trimmed.endsWith("_view") ||
      trimmed.endsWith("_add") ||
      trimmed.endsWith("_edit") ||
      trimmed.endsWith("_delete") ||
      trimmed.endsWith("_send") ||
      trimmed.endsWith("_templates") ||
      trimmed.endsWith("_api")
    ) {
      const underIndex = trimmed.lastIndexOf("_");
      modKey = trimmed.substring(0, underIndex);
      actKey = trimmed.substring(underIndex + 1);
    } else if (
      trimmed.startsWith("view_") ||
      trimmed.startsWith("add_") ||
      trimmed.startsWith("edit_") ||
      trimmed.startsWith("delete_")
    ) {
      const underIndex = trimmed.indexOf("_");
      actKey = trimmed.substring(0, underIndex);
      modKey = trimmed.substring(underIndex + 1);
    } else {
      modKey = trimmed;
      actKey = action || "view";
    }
  }

  // Special Handling for SMS module permissions (KEEP IN SYNC with smsVariants in the backend helper)
  if (modKey === "sms" || modKey === "messages" || modKey === "messaging") {
    if (actKey === "delete" || actKey === "remove" || actKey === "destroy") {
      // SMS Delete strictly requires sms.delete / sms_delete - NEVER match sms_templates or sms_view!
      return [
        "sms.delete",
        "sms_delete",
        "delete.sms",
        "delete_sms",
        "sms.remove",
        "sms_remove",
      ];
    }
    if (actKey === "edit" || actKey === "update") {
      return [
        "sms.edit",
        "sms_edit",
        "edit.sms",
        "edit_sms",
        "sms.templates",
        "sms_templates",
        "sms.template",
        "sms_template",
      ];
    }
    if (actKey === "add" || actKey === "create" || actKey === "new") {
      return [
        "sms.add",
        "sms_add",
        "add.sms",
        "add_sms",
        "sms.templates",
        "sms_templates",
        "sms.template",
        "sms_template",
        "sms.send",
        "sms_send",
      ];
    }
    if (actKey === "templates" || actKey === "template") {
      return [
        "sms.templates",
        "sms_templates",
        "sms.template",
        "sms_template",
        "sms.edit",
        "sms_edit",
        "sms.add",
        "sms_add",
      ];
    }
    if (actKey === "send") {
      return [
        "sms.send",
        "sms_send",
        "sms.add",
        "sms_add",
      ];
    }
    if (actKey === "api") {
      return ["sms.api", "sms_api", "api.sms", "api_sms", "sms.edit", "sms_edit"];
    }
  }

  // Find module aliases
  let modAliases = [modKey];
  for (const [canonical, aliases] of Object.entries(MODULE_ALIASES)) {
    if (canonical === modKey || aliases.includes(modKey)) {
      modAliases = Array.from(new Set([...modAliases, canonical, ...aliases]));
      break;
    }
  }

  // Find action aliases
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

const normalizeList = (list) =>
  (Array.isArray(list) ? list : []).map((p) => String(p).toLowerCase().trim()).filter(Boolean);

const listGrants = (perms, moduleOrKey, action) => {
  if (perms.includes("all") || perms.includes("*")) return true;
  if (!moduleOrKey) return true;
  return getPermissionVariants(moduleOrKey, action).some((v) => perms.includes(v.toLowerCase()));
};

// Admin on the shared system "Admin" role (or role not populated). An Admin given a custom
// per-Admin role by Super Admin is governed strictly by that role's list (same rule as backend).
const onSystemAdminRole = (user) => {
  const r = user?.role;
  if (!r || typeof r !== "object" || !r.roleName) return true;
  return String(r.roleName).toLowerCase().trim() === "admin";
};

/**
 * Checks if user has permission (mirrors backend userHasPermission).
 * - Super Admin: always.
 * - Admin on the system Admin role: All Access unless Super Admin reduced it ("restricted").
 * - Everyone else: their role's list, and for Manager / Staff additionally capped by the company
 *   Admin's permissions (user.permissionCeiling, sent by /auth/me and login).
 */
export const checkUserPermission = (user, moduleOrKey, action = "view") => {
  if (!user) return false;

  const roleName = (
    (typeof user.role === "string" ? user.role : "") ||
    user.roleName ||
    user.role?.roleName ||
    user.role?.name ||
    ""
  ).toLowerCase().trim();

  // Super Admin has 100% full access
  if (roleName === "super admin" || roleName === "superadmin") {
    return true;
  }

  // Big Chick is a POULTRY-only module: a medicine-only company (Admin + its Managers, who inherit
  // the Admin's business) never gets it - menu, pages and buttons all follow (backend: 403).
  if (isBigChickKey(moduleOrKey) && getUserBusinessScope(user) === "medicine") {
    return false;
  }

  const rawPerms = Array.isArray(user.permissions)
    ? user.permissions
    : Array.isArray(user.role?.permissions)
    ? user.role.permissions
    : [];

  const perms = rawPerms.map((p) => String(p).toLowerCase().trim());

  // Admin: All Access by default. It is limited only when Super Admin has explicitly reduced
  // the Admin role, which the role form marks with the "restricted" flag (same rule as backend).
  if (roleName === "admin" && onSystemAdminRole(user) && !perms.includes(ADMIN_RESTRICTED_FLAG)) {
    return true;
  }

  if (!listGrants(perms, moduleOrKey, action)) return false;

  // Runtime ceiling: a Manager / Staff never exceeds their company Admin's permissions
  if (roleName !== "admin" && Array.isArray(user.permissionCeiling)) {
    return listGrants(normalizeList(user.permissionCeiling), moduleOrKey, action);
  }
  return true;
};

/**
 * React Hook for checking permissions in components
 */
export function usePermissions() {
  const { user } = useSelector((state) => state.auth);

  const roleName = (
    (typeof user?.role === "string" ? user?.role : "") ||
    user?.roleName ||
    user?.role?.roleName ||
    user?.role?.name ||
    ""
  ).toLowerCase().trim();

  const isSuperAdmin = roleName === "super admin" || roleName === "superadmin";
  // isAdmin = Admin tier (Admin or Super Admin). Managers / Staff are never Admin tier: they
  // cannot manage users or roles whatever their permissions say.
  const isAdmin = isSuperAdmin || roleName === "admin";
  const isManagerTier = !isAdmin;

  const hasPermission = (permissionKey) => {
    return checkUserPermission(user, permissionKey);
  };

  const can = (module, action = "view") => {
    return checkUserPermission(user, module, action);
  };

  return {
    user,
    role: user?.role,
    roleName: user?.roleName || user?.role?.roleName || "",
    isSuperAdmin,
    isAdmin,
    isManagerTier,
    hasPermission,
    can,
  };
}

export default usePermissions;

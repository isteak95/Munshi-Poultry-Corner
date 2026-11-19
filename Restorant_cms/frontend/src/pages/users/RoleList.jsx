import React, { useEffect, useState } from "react";
import { CreatedAtCell } from "../../utils/createdAtColumn.jsx";
import TableScroll from "../../components/common/TableScroll.jsx";
import { Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchRoles,
  deleteRole,
  toggleRoleStatus,
} from "../../store/slices/settingsSlice.js";
import toast from "react-hot-toast";
import usePermissions, { ADMIN_RESTRICTED_FLAG } from "../../hooks/usePermissions.js";

// Admin is All Access by default; it is "reduced" only when Super Admin saved it with the flag
const isReducedAdminRole = (role) =>
  role?.roleName === "Admin" && Array.isArray(role?.permissions) && role.permissions.includes(ADMIN_RESTRICTED_FLAG);
const countRolePermissions = (role) =>
  (role?.permissions || []).filter((p) => p !== "all" && p !== ADMIN_RESTRICTED_FLAG).length;
import {
  Plus,
  Shield,
  Edit,
  Trash2,
  CheckCircle,
  XCircle,
  Eye,
  X,
  ShieldCheck,
  Check,
  Search,
  RotateCcw,
  Copy,
} from "lucide-react";

// Master ERP Module Categories for Permission Grouping
const KNOWN_MODULE_MAPPING = [
  {
    prefix: ["sales_return", "salesreturn"],
    moduleName: "Sales Returns & Refunds",
  },
  {
    prefix: ["sales"],
    moduleName: "Sales & Invoicing",
  },
  {
    prefix: ["purchase_return", "purchasereturn"],
    moduleName: "Purchase Returns",
  },
  {
    prefix: ["purchase", "purchases"],
    moduleName: "Purchases & Inward Memos",
  },
  {
    prefix: ["customer_money"],
    moduleName: "Customer Money (কাস্টমার টাকা লেনদেন)",
  },
  {
    prefix: ["supplier_money"],
    moduleName: "Supplier Money (মহাজন টাকা লেনদেন)",
  },
  {
    prefix: ["customer", "customers"],
    moduleName: "Customers & Baki Ledger",
  },
  {
    prefix: ["supplier", "suppliers"],
    moduleName: "Suppliers & Payable Ledger",
  },
  {
    prefix: ["advance"],
    moduleName: "Customer Advance Booking",
  },
  {
    prefix: ["quotation", "quotations"],
    moduleName: "Quotations & Estimates",
  },
  {
    prefix: ["items", "item"],
    moduleName: "Items & Inventory Catalog",
  },
  {
    prefix: ["categories", "category"],
    moduleName: "Item Categories",
  },
  {
    prefix: ["brands", "brand"],
    moduleName: "Product Brands",
  },
  {
    prefix: ["variants", "variant"],
    moduleName: "Variants & Attributes",
  },
  {
    prefix: ["services", "service"],
    moduleName: "Services",
  },
  {
    prefix: ["warehouse", "warehouses"],
    moduleName: "Warehouse & Stores",
  },
  {
    prefix: ["stock_transfer", "stocktransfer"],
    moduleName: "Stock Transfers",
  },
  {
    prefix: ["stock_adjustment", "stockadjustment", "stock"],
    moduleName: "Stock Adjustments & Mortality",
  },
  {
    prefix: ["payment_types", "paymenttypes"],
    moduleName: "Payment Types",
  },
  {
    prefix: ["accounts", "account"],
    moduleName: "Cash Box / Accounts (ক্যাশ বক্স)",
  },
  {
    prefix: ["expenses", "expense"],
    moduleName: "Daily Expenses & Categories",
  },
  {
    prefix: ["sms"],
    moduleName: "SMS Notifications & Templates",
  },
  {
    prefix: ["reports", "report"],
    moduleName: "Executive Business Reports",
  },
  {
    prefix: ["users", "user"],
    moduleName: "Staff Users",
  },
  {
    prefix: ["roles", "role"],
    moduleName: "Roles & Permissions",
  },
  {
    prefix: ["tax", "taxes"],
    moduleName: "Tax Rates & Groups",
  },
  {
    prefix: ["units", "unit"],
    moduleName: "Units of Measure",
  },
  {
    prefix: ["places", "country", "state"],
    moduleName: "Places (Countries & States)",
  },
  {
    prefix: ["settings"],
    moduleName: "Company & Site Settings",
  },
];

const formatPermissionAction = (key) => {
  const k = key.toLowerCase();
  if (k.endsWith("_view") || k.startsWith("view_")) return { label: "View", color: "blue" };
  if (k.endsWith("_add") || k.startsWith("add_")) return { label: "Add", color: "emerald" };
  if (k.endsWith("_edit") || k.startsWith("edit_")) return { label: "Edit", color: "amber" };
  if (k.endsWith("_delete") || k.startsWith("delete_")) return { label: "Delete", color: "rose" };
  if (k.endsWith("_withdraw")) return { label: "Withdraw", color: "rose" };
  if (k.endsWith("_transfer")) return { label: "Transfer", color: "indigo" };
  if (k.endsWith("_receive")) return { label: "Receive", color: "emerald" };
  if (k.endsWith("_pay")) return { label: "Pay", color: "purple" };
  if (k.endsWith("_discount")) return { label: "Discount", color: "amber" };
  if (k.includes("send")) return { label: "Send", color: "emerald" };
  if (k.includes("template")) return { label: "Templates", color: "purple" };
  if (k.includes("api")) return { label: "API Config", color: "indigo" };
  return { label: key.replace(/_/g, " "), color: "slate" };
};

const ACTION_BADGE_STYLES = {
  blue: "bg-blue-50 text-blue-700 border-blue-200",
  emerald: "bg-emerald-50 text-emerald-700 border-emerald-200",
  amber: "bg-amber-50 text-amber-700 border-amber-200",
  rose: "bg-rose-50 text-rose-700 border-rose-200",
  purple: "bg-purple-50 text-purple-700 border-purple-200",
  indigo: "bg-indigo-50 text-indigo-700 border-indigo-200",
  slate: "bg-slate-50 text-slate-700 border-slate-200",
};

const groupRolePermissions = (permissions = []) => {
  if (!Array.isArray(permissions) || permissions.length === 0) return [];

  const groups = {};

  permissions.forEach((perm) => {
    if (perm === "all" || perm === ADMIN_RESTRICTED_FLAG) return;
    const clean = perm.toLowerCase().trim();
    let matchedModule = null;

    for (const mapping of KNOWN_MODULE_MAPPING) {
      if (mapping.prefix.some((p) => clean.startsWith(p) || clean.endsWith(p) || clean.includes(p))) {
        matchedModule = mapping.moduleName;
        break;
      }
    }

    if (!matchedModule) {
      matchedModule = "General Permissions";
    }

    if (!groups[matchedModule]) {
      groups[matchedModule] = [];
    }

    groups[matchedModule].push({
      key: perm,
      ...formatPermissionAction(perm),
    });
  });

  return Object.entries(groups).map(([moduleName, actions]) => ({
    moduleName,
    actions,
  }));
};

export default function RoleList() {
  const dispatch = useDispatch();
  const { can, isAdmin: isAdminTier } = usePermissions();
  const { roles, rolesLoading } = useSelector((state) => state.settings);
  const { user: currentUser } = useSelector((state) => state.auth);

  const [selectedRoleForModal, setSelectedRoleForModal] = useState(null);
  const [roleSearch, setRoleSearch] = useState("");
  const [roleStatusSel, setRoleStatusSel] = useState("all");

  const isSuperAdmin = currentUser?.roleName === "Super Admin";
  // Role management is Admin-tier only, and nobody but Super Admin manages their own role
  const ownRoleId = String(currentUser?.role?._id || currentUser?.role || "");
  const canManageRole = (role) =>
    isAdminTier && (isSuperAdmin || (String(role._id) !== ownRoleId && !role.isAdminRole && role.roleName !== "Admin"));

  useEffect(() => {
    dispatch(fetchRoles());
  }, [dispatch]);

  // Handle ESC key to close permissions modal
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setSelectedRoleForModal(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleDelete = async (id, name) => {
    if (name === "Super Admin") {
      toast.error(`Cannot delete master system role "${name}"`);
      return;
    }
    if (name === "Admin" && !isSuperAdmin) {
      toast.error("Only Super Admin can delete the Admin role");
      return;
    }
    if (window.confirm(`Are you sure you want to delete role "${name}"?`)) {
      try {
        await dispatch(deleteRole(id)).unwrap();
        toast.success("Role deleted successfully");
      } catch (err) {
        toast.error(err || "Failed to delete role");
      }
    }
  };

  const handleToggleStatus = async (id, name) => {
    if (name === "Super Admin") {
      toast.error("Cannot deactivate Super Admin role");
      return;
    }
    if (name === "Admin" && !isSuperAdmin) {
      toast.error("Only Super Admin can deactivate Admin role");
      return;
    }
    try {
      await dispatch(toggleRoleStatus(id)).unwrap();
      toast.success("Role status updated");
    } catch (err) {
      toast.error(err || "Failed to toggle role status");
    }
  };

  const visibleRoles = roles.filter((role) => {
    if (!isSuperAdmin) {
      const rName = (role.roleName || "").toLowerCase().trim();
      if (rName === "super admin" || rName === "superadmin" || rName === "admin") return false;
    }
    if (roleStatusSel !== "all") {
      const active = role.status?.toLowerCase() === "active" || role.roleName === "Super Admin";
      if (roleStatusSel === "active" ? !active : active) return false;
    }
    if (roleSearch.trim()) {
      const term = roleSearch.toLowerCase();
      return (
        (role.roleName || "").toLowerCase().includes(term) ||
        (role.description || "").toLowerCase().includes(term)
      );
    }
    return true;
  });

  const modalIsSystem =
    selectedRoleForModal?.roleName === "Super Admin" ||
    (selectedRoleForModal?.roleName === "Admin" && !isReducedAdminRole(selectedRoleForModal)) ||
    (selectedRoleForModal?.roleName !== "Admin" && selectedRoleForModal?.permissions?.includes("all"));

  const modalGroupedPermissions = selectedRoleForModal
    ? groupRolePermissions(selectedRoleForModal.permissions)
    : [];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Shield className="w-5 h-5 text-blue-600" />
            Roles List
          </h1>
          <p className="text-xs text-gray-500">
            Define system roles and granular module-level access permissions
          </p>
          {isAdminTier && can("roles", "add") && (
            <p className="text-[11px] text-indigo-700 mt-1">
              প্রতিটি Manager-কে আলাদা পারমিশন দিতে: একটি রোলের পাশে <Copy className="w-3 h-3 inline" /> (কপি) চাপুন, নতুন নাম দিন
              (যেমন &quot;Manager - Mirpur&quot;), বক্স ঠিক করে সেভ করুন, তারপর User Edit থেকে সেই Manager-কে এই রোল দিন।
            </p>
          )}
        </div>
        {isAdminTier && can("roles", "add") && (
          <Link
            to="/users/roles/create"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded hover:bg-blue-700 transition-colors shadow-sm self-start sm:self-auto"
          >
            <Plus className="w-3.5 h-3.5" /> + New Role
          </Link>
        )}
      </div>

      {/* Main Table Card */}
      <div className="bg-white border border-gray-200 rounded shadow-sm overflow-hidden">
        <div className="p-3 border-b border-gray-200 bg-gray-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
              <input
                type="text"
                placeholder="Search role name, description..."
                value={roleSearch}
                onChange={(e) => setRoleSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 bg-white"
              />
            </div>
            <select
              value={roleStatusSel}
              onChange={(e) => setRoleStatusSel(e.target.value)}
              className="w-full sm:w-36 px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white focus:ring-1 focus:ring-blue-500 outline-none"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            {(roleSearch || roleStatusSel !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setRoleSearch("");
                  setRoleStatusSel("all");
                }}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white hover:bg-gray-100 text-gray-700"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            )}
          </div>
          <span className="text-xs text-gray-500">
            Total: <span className="font-semibold text-gray-800">{visibleRoles.length}</span>
          </span>
        </div>

        <div className="overflow-x-auto">
          <TableScroll><table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-gray-100/80 text-gray-700 font-semibold border-b border-gray-200 uppercase tracking-wider text-xs">
                <th className="py-2.5 px-4 w-12 text-center">#</th>
                <th className="py-2.5 px-4">Role Name</th>
                <th className="py-2.5 px-4">Description</th>
                <th className="py-2.5 px-4 text-center">Permission Keys</th>
                <th className="py-2.5 px-4 text-center">Status</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Created at</th>
                <th className="py-2.5 px-4 text-center w-28">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 text-gray-700">
              {rolesLoading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-gray-400">
                    Loading roles...
                  </td>
                </tr>
              ) : visibleRoles.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-gray-400">
                    No roles found. Click "+ New Role" to create one.
                  </td>
                </tr>
              ) : (
                visibleRoles.map((role, idx) => {
                  const isSuper = role.roleName === "Super Admin";
                  const isAdmin = role.roleName === "Admin";
                  const canEdit = canManageRole(role) && can("roles", "edit") && (isSuperAdmin || !isAdmin);
                  const canDelete = canManageRole(role) && !isSuper && can("roles", "delete") && (isSuperAdmin || !isAdmin);
                  const canToggle = canManageRole(role) && !isSuper && can("roles", "edit") && (isSuperAdmin || !isAdmin);
                  // Copy = start a new role with the same boxes ticked (e.g. one role per Manager)
                  const canCopy = isAdminTier && can("roles", "add") && !isSuper;

                  // Admin is All Access by default; it stops being "full" once Super Admin reduces it
                  const isFullAccess = isSuper
                    ? true
                    : isAdmin
                    ? !isReducedAdminRole(role)
                    : role.permissions?.includes("all");

                  return (
                    <tr key={role._id} className="hover:bg-blue-50/40 transition-colors">
                      <td className="py-2.5 px-4 text-center font-mono text-gray-400">{idx + 1}</td>
                      <td className="py-2.5 px-4 font-bold text-gray-900 flex items-center gap-1.5">
                        <Shield
                          className={`w-3.5 h-3.5 ${
                            isSuper ? "text-amber-500" : isAdmin ? "text-blue-600" : "text-gray-400"
                          }`}
                        />
                        {role.roleName}
                      </td>
                      <td className="py-2.5 px-4 text-gray-500 max-w-sm truncate">
                        {role.description || "—"}
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => setSelectedRoleForModal(role)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-all cursor-pointer shadow-2xs hover:shadow-xs active:scale-95 ${
                            isSuper
                              ? "bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200"
                              : isAdmin
                              ? "bg-blue-100 text-blue-900 border border-blue-300 hover:bg-blue-200"
                              : "bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100"
                          }`}
                          title="Click to view detailed role permissions"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {isFullAccess
                            ? "Full Access (All)"
                            : `View ${countRolePermissions(role)} Permissions`}
                        </button>
                      </td>
                      <td className="py-2.5 px-4 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(role._id, role.roleName)}
                          disabled={!canToggle}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded-full transition-colors ${
                            !canToggle
                              ? "bg-green-100 text-green-800 cursor-not-allowed opacity-80"
                              : role.status?.toLowerCase() === "active"
                              ? "bg-green-100 text-green-800 hover:bg-green-200 cursor-pointer"
                              : "bg-red-100 text-red-800 hover:bg-red-200 cursor-pointer"
                          }`}
                          title={
                            isSuper
                              ? "Super Admin role is permanently active"
                              : isAdmin && !isSuperAdmin
                              ? "Only Super Admin can deactivate Admin role"
                              : "Click to toggle role status"
                          }
                        >
                          {role.status?.toLowerCase() === "active" || isSuper ? (
                            <>
                              <CheckCircle className="w-3 h-3" /> Active
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3 h-3" /> Inactive
                            </>
                          )}
                        </button>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap"><CreatedAtCell value={role.createdAt} /></td>
                      <td className="py-2.5 px-4 text-center">
                        {!canEdit && !canDelete && !canCopy ? (
                          <span className="text-gray-400 text-xs italic">—</span>
                        ) : (
                          <div className="flex items-center justify-center gap-1.5">
                            {canEdit ? (
                              <Link
                                to={`/users/roles/edit/${role._id}`}
                                className="p-1 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded transition-colors"
                                title="Edit Role & Permissions"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </Link>
                            ) : (
                              <span
                                className="p-1 text-gray-300 cursor-not-allowed"
                                title="Only Super Admin can edit Admin role permissions"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </span>
                            )}

                            {canCopy && (
                              <Link
                                to={`/users/roles/create?copyFrom=${role._id}`}
                                className="p-1 text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 rounded transition-colors"
                                title="Copy this role (new role with the same permissions)"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </Link>
                            )}

                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDelete(role._id, role.roleName)}
                                className="p-1 text-red-600 hover:text-red-800 hover:bg-red-50 rounded transition-colors"
                                title="Delete Role"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table></TableScroll>
        </div>
      </div>

      {/* Details Modal: Role Permissions */}
      {selectedRoleForModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          onClick={() => setSelectedRoleForModal(null)}
        >
          <div
            className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden border border-gray-200 animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-4 sm:px-5 py-3.5 border-b border-gray-200 bg-gray-50 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                    modalIsSystem ? "bg-amber-100 text-amber-700" : "bg-blue-100 text-blue-700"
                  }`}
                >
                  <Shield className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900 flex flex-wrap items-center gap-x-2">
                    Role Permissions:
                    <span
                      className={`text-xs font-semibold px-2 py-0.5 rounded ${
                        modalIsSystem
                          ? "bg-amber-100 text-amber-800 border border-amber-300"
                          : "bg-blue-100 text-blue-800 border border-blue-200"
                      }`}
                    >
                      {selectedRoleForModal.roleName}
                    </span>
                  </h3>
                  <p className="text-xs text-gray-500 truncate max-w-md">
                    {selectedRoleForModal.description || "Configured module authorizations and action privileges"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRoleForModal(null)}
                className="p-1.5 shrink-0 text-gray-400 hover:text-gray-600 hover:bg-gray-200 rounded-md transition-colors"
                title="Close (Esc)"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {modalIsSystem ? (
                <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-6 text-center">
                  <ShieldCheck className="w-12 h-12 text-amber-600 mx-auto mb-2" />
                  <h4 className="text-base font-bold text-amber-900">
                    Full System Access (All Modules)
                  </h4>
                  <p className="text-xs text-amber-700 mt-1 max-w-md mx-auto">
                    This role has unrestricted master administrative authority across all ERP modules,
                    business records, ledger reports, and system operations.
                  </p>
                </div>
              ) : modalGroupedPermissions.length === 0 ? (
                <div className="py-10 text-center text-gray-400 text-xs">
                  No module permissions currently configured for this role.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {modalGroupedPermissions.map((grp) => (
                    <div
                      key={grp.moduleName}
                      className="p-3 bg-gray-50/80 border border-gray-200 rounded-lg flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-semibold text-xs text-gray-800">
                          {grp.moduleName}
                        </span>
                        <span className="text-[10px] text-gray-400 font-medium">
                          {grp.actions.length} {grp.actions.length === 1 ? "action" : "actions"}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {grp.actions.map((act) => (
                          <span
                            key={act.key}
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                              ACTION_BADGE_STYLES[act.color] || ACTION_BADGE_STYLES.slate
                            }`}
                          >
                            {act.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-gray-200 bg-gray-50 flex items-center justify-between">
              <span className="text-xs text-gray-500">
                Total Authorized Keys:{" "}
                <strong className="text-gray-800">
                  {modalIsSystem ? "All Modules" : countRolePermissions(selectedRoleForModal)}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setSelectedRoleForModal(null)}
                className="px-4 py-1.5 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-100 transition-colors shadow-2xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

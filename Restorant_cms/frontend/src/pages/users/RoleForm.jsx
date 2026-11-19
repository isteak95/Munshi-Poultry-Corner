import React, { useState, useEffect, useRef, useMemo } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import { useNavigate, useParams, Link, useSearchParams } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  createRole,
  updateRole,
  fetchRoles,
} from "../../store/slices/settingsSlice.js";
import api from "../../services/api.js";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import { ArrowLeft, Save, X, Shield, CheckSquare, Lock, AlertTriangle } from "lucide-react";
import usePermissions, { ADMIN_RESTRICTED_FLAG } from "../../hooks/usePermissions.js";
import { MODULES_MATRIX, ALL_MATRIX_KEYS, PERMISSION_COLUMNS } from "../../utils/permissionMatrix.js";

const isAdminRoleName = (name) => String(name || "").trim().toLowerCase() === "admin";
const COLUMN_LABELS = { view: "View", add: "Add", edit: "Edit", delete: "Delete" };

export default function RoleForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const isEdit = Boolean(id);
  // "Copy role": /users/roles/create?copyFrom=<roleId> starts a new role with the same boxes ticked
  const [searchParams] = useSearchParams();
  const copyFromId = !isEdit ? searchParams.get("copyFrom") : null;

  const { roles } = useSelector((state) => state.settings);
  const { user: currentUser } = useSelector((state) => state.auth);
  const { isSuperAdmin, isAdmin: isAdminTier } = usePermissions();
  const ownRoleId = String(currentUser?.role?._id || currentUser?.role || "");

  const [roleName, setRoleName] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("Active");
  const [selectedPermissions, setSelectedPermissions] = useState(new Set());
  const [loading, setLoading] = useState(false);
  // The role being edited (to know whether it is the SHARED system Admin role)
  const [editingRole, setEditingRole] = useState(null);
  // What the current user may grant: only permissions they personally hold (from the API)
  const [grantable, setGrantable] = useState({ loaded: false, full: false, keys: new Set() });
  // True once the user has changed any checkbox, so the Admin default never overrides a manual choice
  const permsTouchedRef = useRef(false);

  const rawRoles = Array.isArray(roles) ? roles : [];

  // Managers / Staff can never create or edit roles (hard rule, same as the backend)
  useEffect(() => {
    if (currentUser && !isAdminTier) {
      toast.error("Only an Admin can create or edit roles");
      navigate("/users/roles");
    }
  }, [currentUser, isAdminTier, navigate]);

  useEffect(() => {
    let cancelled = false;
    api
      .get("/users/roles/grantable")
      .then((res) => {
        if (cancelled) return;
        const d = res.data?.data || {};
        setGrantable({
          loaded: true,
          full: !!d.full,
          keys: new Set(d.full ? ALL_MATRIX_KEYS : (d.keys || []).map((k) => String(k).toLowerCase())),
        });
      })
      .catch((err) => {
        if (cancelled) return;
        toast.error(err.response?.data?.message || "Could not load your grantable permissions");
        setGrantable({ loaded: true, full: false, keys: new Set() });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const canGrant = (key) => !!key && grantable.keys.has(key);
  // Every key of a row: the View / Add / Edit / Delete columns plus its "Other actions" (extra)
  const keysOf = (m) => [...PERMISSION_COLUMNS.map((c) => m.keys[c]), ...(m.extra || []).map((e) => e.key)].filter(Boolean);
  const hasExtraColumn = MODULES_MATRIX.some((m) => (m.extra || []).length > 0);

  // Rows the user holds nothing of are hidden entirely; partially held rows show locked boxes
  const visibleMatrix = useMemo(
    () => MODULES_MATRIX.filter((m) => keysOf(m).some((k) => grantable.keys.has(k))),
    [grantable]
  );

  useEffect(() => {
    if (rawRoles.length === 0) {
      dispatch(fetchRoles());
    }
  }, [dispatch, rawRoles.length]);

  useEffect(() => {
    if (isEdit && rawRoles.length > 0 && grantable.loaded) {
      const existing = rawRoles.find((r) => r._id === id);
      if (existing) {
        if (existing.roleName === "Super Admin" && !isSuperAdmin) {
          toast.error("Unauthorized access to Super Admin role");
          navigate("/users/roles");
          return;
        }
        if ((existing.roleName === "Admin" || existing.isAdminRole) && !isSuperAdmin) {
          toast.error("Only Super Admin can modify Admin roles");
          navigate("/users/roles");
          return;
        }
        if (!isSuperAdmin && ownRoleId && String(existing._id) === ownRoleId) {
          toast.error("You cannot modify your own role");
          navigate("/users/roles");
          return;
        }

        setEditingRole(existing);
        setRoleName(existing.roleName || "");
        setDescription(existing.description || "");
        setStatus(existing.status || "Active");

        const existingPerms = (Array.isArray(existing.permissions) ? existing.permissions : []).map((p) =>
          String(p).toLowerCase().trim()
        );
        // The system Admin role is All Access by default: it is reduced only when saved with "restricted"
        const adminFullAccess =
          isAdminRoleName(existing.roleName) && !existingPerms.includes(ADMIN_RESTRICTED_FLAG);

        const loadedKeys =
          existingPerms.includes("all") || existingPerms.includes("*") || adminFullAccess
            ? ALL_MATRIX_KEYS
            : existingPerms.filter((p) => p !== "all" && p !== ADMIN_RESTRICTED_FLAG);
        // Permissions the editor does not hold are dropped: they are never shown and never re-saved
        setSelectedPermissions(new Set(loadedKeys.filter((k) => grantable.keys.has(k))));
        permsTouchedRef.current = false;
      }
    }
  }, [isEdit, id, rawRoles, grantable, isSuperAdmin, ownRoleId, navigate]);

  // Copy role: prefill name / description / permissions from the source role (only grantable keys)
  const copiedRef = useRef(false);
  useEffect(() => {
    if (isEdit || !copyFromId || copiedRef.current || !grantable.loaded || rawRoles.length === 0) return;
    const source = rawRoles.find((r) => String(r._id) === String(copyFromId));
    if (!source) return;
    copiedRef.current = true;
    const perms = (Array.isArray(source.permissions) ? source.permissions : []).map((p) => String(p).toLowerCase().trim());
    const sourceFull =
      perms.includes("all") || perms.includes("*") || (isAdminRoleName(source.roleName) && !perms.includes(ADMIN_RESTRICTED_FLAG));
    const keys = sourceFull ? ALL_MATRIX_KEYS : perms.filter((p) => p !== "all" && p !== ADMIN_RESTRICTED_FLAG);
    setRoleName(`${source.roleName || "Role"} (copy)`);
    setDescription(source.description || "");
    setSelectedPermissions(new Set(keys.filter((k) => grantable.keys.has(k))));
    permsTouchedRef.current = true;
    toast.success(`"${source.roleName}" কপি হয়েছে - নতুন নাম দিন, বক্স ঠিক করে সেভ করুন`);
  }, [isEdit, copyFromId, grantable, rawRoles]);

  // Editing the SHARED system "Admin" role (not a per-Admin template): it applies to every Admin and,
  // as their permission ceiling, to all of their Managers / Staff
  const isSharedAdminRole =
    isEdit && !!editingRole && isAdminRoleName(editingRole.roleName) && !editingRole.isAdminRole;

  // New "Admin" role: start with All Access (Super Admin can still uncheck anything)
  useEffect(() => {
    if (isEdit || permsTouchedRef.current || !grantable.loaded) return;
    if (isAdminRoleName(roleName)) {
      setSelectedPermissions(new Set([...grantable.keys]));
    }
  }, [isEdit, roleName, grantable]);

  const togglePermission = (key) => {
    if (!canGrant(key)) return;
    permsTouchedRef.current = true;
    const updated = new Set(selectedPermissions);
    if (updated.has(key)) {
      updated.delete(key);
    } else {
      updated.add(key);
    }
    setSelectedPermissions(updated);
  };

  const toggleKeys = (keys) => {
    const own = keys.filter(canGrant);
    if (own.length === 0) return;
    permsTouchedRef.current = true;
    const allSelected = own.every((k) => selectedPermissions.has(k));
    const updated = new Set(selectedPermissions);
    own.forEach((k) => (allSelected ? updated.delete(k) : updated.add(k)));
    setSelectedPermissions(updated);
  };

  const toggleRowAll = (moduleItem) => toggleKeys(keysOf(moduleItem));
  const toggleColumnAll = (columnType) => toggleKeys(visibleMatrix.map((m) => m.keys[columnType]).filter(Boolean));

  const grantableList = [...grantable.keys];
  const allGrantableSelected = grantableList.length > 0 && grantableList.every((k) => selectedPermissions.has(k));
  // "All" (every key of the whole matrix) is only reachable by a user with full access
  const allMatrixSelected = grantable.full && ALL_MATRIX_KEYS.every((k) => selectedPermissions.has(k));

  const toggleSelectEntireMatrix = () => {
    permsTouchedRef.current = true;
    setSelectedPermissions(allGrantableSelected ? new Set() : new Set(grantableList));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!roleName.trim()) {
      toast.error("Role name is required");
      return;
    }
    const lowerName = roleName.trim().toLowerCase();
    if (["super admin", "superadmin", "admin"].includes(lowerName) && !isSuperAdmin) {
      toast.error("You do not have permission to create or modify system Admin roles");
      return;
    }

    if (loading || !grantable.loaded) return;

    if (isSharedAdminRole && isSuperAdmin) {
      const ok = (
        await Swal.fire({
          icon: "warning",
          title: "শেয়ার্ড Admin রোল পরিবর্তন করবেন?",
          html:
            "এই রোল <b>সব Admin</b> ব্যবহার করে। পরিবর্তন করলে <b>সব Admin এবং তাদের সব Manager / Staff</b>-এর অ্যাক্সেস বদলে যাবে।<br/><br/>" +
            "<small>This affects ALL Admins and their Managers. To limit only one Admin, create a separate Admin role template and assign it to that Admin.</small>",
          showCancelButton: true,
          confirmButtonColor: "#d97706",
          confirmButtonText: "হ্যাঁ, সব Admin-এর জন্য সেভ করুন",
          cancelButtonText: "বাতিল",
        })
      ).isConfirmed;
      if (!ok) return;
    }

    // Only keys the user holds are ever sent (the API rejects anything else with 403)
    const grantedKeys = Array.from(selectedPermissions).filter(
      (p) => p !== "all" && p !== ADMIN_RESTRICTED_FLAG && grantable.keys.has(p)
    );
    let permissionsToSave = grantedKeys;
    if (allMatrixSelected) {
      permissionsToSave = ["all", ...grantedKeys];
    } else if (lowerName === "admin" && isSuperAdmin) {
      // A reduced system Admin role carries the "restricted" flag
      if (grantedKeys.length === 0) {
        toast.error("Admin role needs at least one permission");
        return;
      }
      permissionsToSave = [ADMIN_RESTRICTED_FLAG, ...grantedKeys];
    }

    setLoading(true);
    try {
      const payload = {
        roleName: roleName.trim(),
        description: description.trim(),
        status,
        permissions: permissionsToSave,
      };

      if (isEdit) {
        await dispatch(updateRole({ id, data: payload })).unwrap();
        toast.success("Role and permissions updated successfully");
      } else {
        await dispatch(createRole(payload)).unwrap();
        toast.success("Role created successfully");
      }
      navigate("/users/roles");
    } catch (err) {
      toast.error(err || "Failed to save role");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Shield className="w-5 h-5 text-blue-600" />
            {isEdit ? "Edit Role & Permissions" : "New Role & Permissions"}
          </h1>
          <p className="text-xs text-gray-500">
            Configure role details and grant granular view, add, edit, or delete capabilities across ERP modules
          </p>
        </div>
        <Link
          to="/users/roles"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition-colors shadow-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Roles
        </Link>
      </div>

      {/* Main Form Card (users-2.png) */}
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Role Basic Info */}
        <div className="bg-white border border-gray-200 rounded shadow-sm p-5 space-y-4">
          <h2 className="text-sm font-semibold text-gray-800 border-b border-gray-100 pb-2">
            Role Basic Information
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Role Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={roleName}
                onChange={(e) => setRoleName(e.target.value)}
                placeholder="e.g. Poultry Sales Executive, Store Accountant"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Description
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Responsible for daily poultry feed invoices"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white"
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>
        </div>

        {/* Permissions Matrix Card (users-2.png) */}
        <div className="bg-white border border-gray-200 rounded shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-gray-200 bg-gray-50 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-gray-800">Module Access Permissions Matrix</h2>
              <p className="text-xs text-gray-500">
                Check specific actions granted to users assigned this role
              </p>
            </div>
            <button
              type="button"
              onClick={toggleSelectEntireMatrix}
              disabled={!grantable.loaded || grantableList.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-blue-600 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 transition-colors disabled:opacity-50"
            >
              <CheckSquare className="w-3.5 h-3.5" /> Toggle All Permissions
            </button>
          </div>

          {isSuperAdmin && !isAdminRoleName(roleName) && (
            <div className="px-5 py-2.5 border-b border-indigo-100 bg-indigo-50 text-xs text-indigo-800">
              <strong>Per-Admin role:</strong> roles created by Super Admin are Admin role templates. Assign one to an
              Admin from the user form to limit that Admin to exactly the boxes ticked below.
            </div>
          )}

          {isSharedAdminRole && isSuperAdmin && (
            <div className="px-5 py-2.5 border-b border-amber-200 bg-amber-50 text-xs text-amber-900 flex items-start gap-1.5">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
              <span>
                <strong>সতর্কতা: এটি শেয়ার্ড Admin রোল।</strong> এখানে কোনো বক্স বদলালে <strong>সব Admin এবং তাদের সব
                Manager / Staff</strong>-এর অ্যাক্সেস বদলে যাবে (affects all Admins and their Managers). শুধু একজন Admin-কে
                সীমিত করতে চাইলে আলাদা Admin role template তৈরি করে তাকে দিন। পরিবর্তনটি Edit History-তে লগ হবে।
              </span>
            </div>
          )}

          {isAdminRoleName(roleName) && (
            <div className="px-5 py-2.5 border-b border-blue-100 bg-blue-50 text-xs text-blue-800">
              <strong>Admin role:</strong> All Access by default.{" "}
              {allMatrixSelected
                ? "Every permission is enabled. Uncheck any box to remove that permission from Admin users."
                : "Some permissions are unchecked, so Admin users are limited to the boxes ticked below."}
            </div>
          )}

          {grantable.loaded && !grantable.full && (
            <div className="px-5 py-2.5 border-b border-amber-100 bg-amber-50 text-xs text-amber-800 flex items-start gap-1.5">
              <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0" />
              <span>
                You can only grant permissions you hold yourself. Modules you have no access to are hidden and locked
                boxes (<Lock className="w-3 h-3 inline" />) are permissions you do not have.
              </span>
            </div>
          )}

          {!isSuperAdmin && (
            <div className="px-5 py-2 border-b border-gray-100 bg-gray-50 text-[11px] text-gray-500">
              Note: creating, editing or deleting users and roles is reserved for Admins - Users / Roles add, edit and
              delete boxes have no effect for Manager / Staff roles.
            </div>
          )}

          <div className="overflow-x-auto">
            <TableScroll><table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-gray-100 text-gray-700 font-semibold border-b border-gray-200 uppercase tracking-wider text-xs">
                  <th className="py-2.5 px-4 w-12 text-center">#</th>
                  <th className="py-2.5 px-4 w-72">Modules</th>
                  {PERMISSION_COLUMNS.map((col) => (
                    <th key={col} className="py-2.5 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => toggleColumnAll(col)}
                        className="hover:text-blue-600 font-semibold uppercase tracking-wider flex items-center justify-center gap-1 mx-auto"
                      >
                        {COLUMN_LABELS[col]}
                      </button>
                    </th>
                  ))}
                  {hasExtraColumn && <th className="py-2.5 px-4 text-left">Other actions</th>}
                  <th className="py-2.5 px-4 text-center w-28">Row Select</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200 text-gray-700">
                {!grantable.loaded ? (
                  <tr>
                    <td colSpan={hasExtraColumn ? 8 : 7} className="py-6 text-center text-gray-400">
                      Loading permissions...
                    </td>
                  </tr>
                ) : visibleMatrix.length === 0 ? (
                  <tr>
                    <td colSpan={hasExtraColumn ? 8 : 7} className="py-6 text-center text-gray-400">
                      You do not hold any permission that can be granted.
                    </td>
                  </tr>
                ) : (
                  visibleMatrix.map((m, idx) => {
                    const ownKeys = keysOf(m).filter(canGrant);
                    const allRowSelected = ownKeys.length > 0 && ownKeys.every((k) => selectedPermissions.has(k));

                    return (
                      <tr key={m.id} className="hover:bg-blue-50/30 transition-colors">
                        <td className="py-2.5 px-4 text-center font-mono text-gray-400">{idx + 1}</td>
                        <td className="py-2.5 px-4 font-semibold text-gray-900">{m.name}</td>
                        {PERMISSION_COLUMNS.map((col) => {
                          const key = m.keys[col];
                          if (!key) {
                            return (
                              <td key={col} className="py-2.5 px-4 text-center text-gray-300">
                                —
                              </td>
                            );
                          }
                          const allowed = canGrant(key);
                          return (
                            <td key={col} className="py-2.5 px-4 text-center">
                              {allowed ? (
                                <input
                                  type="checkbox"
                                  checked={selectedPermissions.has(key)}
                                  onChange={() => togglePermission(key)}
                                  className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer"
                                />
                              ) : (
                                <span title="You do not have this permission, so you cannot grant it">
                                  <Lock className="w-3.5 h-3.5 text-gray-300 inline" />
                                </span>
                              )}
                            </td>
                          );
                        })}
                        {hasExtraColumn && (
                          <td className="py-2.5 px-4">
                            {(m.extra || []).length === 0 ? (
                              <span className="text-gray-300">—</span>
                            ) : (
                              <div className="flex flex-wrap gap-x-3 gap-y-1">
                                {m.extra.map((e) => (
                                  <label
                                    key={e.key}
                                    className={`inline-flex items-center gap-1 whitespace-nowrap ${canGrant(e.key) ? "cursor-pointer" : "text-gray-300"}`}
                                    title={canGrant(e.key) ? e.key : "You do not have this permission, so you cannot grant it"}
                                  >
                                    {canGrant(e.key) ? (
                                      <input
                                        type="checkbox"
                                        checked={selectedPermissions.has(e.key)}
                                        onChange={() => togglePermission(e.key)}
                                        className="w-3.5 h-3.5 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer"
                                      />
                                    ) : (
                                      <Lock className="w-3 h-3" />
                                    )}
                                    <span>{e.label}</span>
                                  </label>
                                ))}
                              </div>
                            )}
                          </td>
                        )}
                        <td className="py-2.5 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => toggleRowAll(m)}
                            className={`text-xs font-medium px-2 py-0.5 rounded border transition-colors ${
                              allRowSelected
                                ? "bg-blue-100 text-blue-700 border-blue-300"
                                : "bg-gray-100 text-gray-600 border-gray-300 hover:bg-gray-200"
                            }`}
                          >
                            {allRowSelected ? "Deselect" : "Select All"}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table></TableScroll>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="bg-white border border-gray-200 rounded p-4 flex items-center gap-3">
          <button
            type="submit"
            disabled={loading || !grantable.loaded}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-colors disabled:opacity-50 shadow-sm"
          >
            <Save className="w-4 h-4" />
            {loading ? "Saving..." : isEdit ? "Update Role & Permissions" : "Save Role"}
          </button>
          <button
            type="button"
            onClick={() => navigate("/users/roles")}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition-colors"
          >
            <X className="w-4 h-4" /> Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

import React, { useEffect, useMemo, useState } from "react";
import { CreatedAtCell } from "../../utils/createdAtColumn.jsx";
import TableScroll from "../../components/common/TableScroll.jsx";
import { Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchUsers,
  deleteUser,
  toggleUserStatus,
} from "../../store/slices/settingsSlice.js";
import toast from "react-hot-toast";
import usePermissions from "../../hooks/usePermissions.js";
import { Plus, Users, Edit, Trash2, Search, CheckCircle, XCircle, Shield, RotateCcw } from "lucide-react";
import ItemThumbnail from "../../components/common/ItemThumbnail.jsx";
import { isSuperAdminUser, isAdminUser } from "../../utils/roles.js";

export default function UserList() {
  const dispatch = useDispatch();
  const { can, isAdmin: isAdminTier } = usePermissions();
  const { users, usersLoading } = useSelector((state) => state.settings);
  const { user: currentUser } = useSelector((state) => state.auth);
  // Header business toggle (Poultry / Medicine / All Business)
  const { activeBusiness } = useSelector((state) => state.business);

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilterVal, setStatusFilterVal] = useState("all");
  const [createdByFilter, setCreatedByFilter] = useState("all");

  useEffect(() => {
    dispatch(fetchUsers());
  }, [dispatch]);

  const handleDelete = async (id, name, email, roleName) => {
    if (isSuperAdminUser({ roleName })) {
      toast.error("Cannot delete Super Admin master account");
      return;
    }
    if (currentUser?._id === id) {
      toast.error("You cannot delete your own logged-in user account");
      return;
    }
    if (roleName === "Admin" && currentUser?.roleName !== "Super Admin") {
      toast.error("Only Super Admin can delete an Admin account");
      return;
    }

    if (window.confirm(`Are you sure you want to delete user "${name}"?`)) {
      try {
        await dispatch(deleteUser(id)).unwrap();
        toast.success("User deleted successfully");
      } catch (err) {
        toast.error(err || "Failed to delete user");
      }
    }
  };

  const handleToggleStatus = async (id, email, roleName) => {
    if (currentUser?._id === id) {
      toast.error("Cannot change your own active status");
      return;
    }
    if (isSuperAdminUser({ roleName })) {
      toast.error("Cannot deactivate Super Admin account");
      return;
    }
    if (roleName === "Admin" && currentUser?.roleName !== "Super Admin") {
      toast.error("Only Super Admin can modify an Admin account status");
      return;
    }
    try {
      await dispatch(toggleUserStatus(id)).unwrap();
      toast.success("User status updated");
    } catch (err) {
      toast.error(err || "Failed to toggle status");
    }
  };

  const isSuperAdmin = isSuperAdminUser(currentUser);

  // Creator of a user row (createdBy is populated by GET /users); no creator = seeded / system account
  const creatorOf = (u) => {
    const c = u.createdBy;
    if (c && typeof c === "object") {
      return { id: String(c._id), name: c.name || c.username || c.email || "Unknown" };
    }
    if (c) return { id: String(c), name: "Unknown" };
    return { id: "none", name: "System" };
  };
  const creatorOptions = useMemo(() => {
    const map = new Map();
    (users || []).forEach((u) => {
      const c = creatorOf(u);
      if (!map.has(c.id)) map.set(c.id, c.name);
    });
    return [...map.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [users]);

  // A user assigned "both" belongs to Poultry AND Medicine
  const matchesBusiness = (u) => {
    if (!activeBusiness || activeBusiness === "all") return true;
    const biz = String(u.assignedBusiness || u.businessType || "both").toLowerCase().trim();
    return biz === "both" || biz === activeBusiness;
  };

  const filteredUsers = users
    .filter(matchesBusiness)
    .filter((u) => createdByFilter === "all" || creatorOf(u).id === createdByFilter)
    .filter((u) => {
      // Non-Super Admin cannot view or inspect Super Admin
      if (!isSuperAdmin) {
        if (isSuperAdminUser(u)) {
          return false;
        }
      }
      return true;
    })
    .filter((u) => roleFilter === "all" || (u.roleName || "") === roleFilter)
    .filter((u) => {
      if (statusFilterVal === "all") return true;
      const active = (u.status || "active").toLowerCase() === "active";
      return statusFilterVal === "active" ? active : !active;
    })
    .filter((u) => {
      if (!search.trim()) return true;
      const term = search.toLowerCase();
      return (
        u.name?.toLowerCase().includes(term) ||
        u.username?.toLowerCase().includes(term) ||
        u.email?.toLowerCase().includes(term) ||
        u.mobile?.toLowerCase().includes(term) ||
        u.roleName?.toLowerCase().includes(term)
      );
    });

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-600" />
            {isSuperAdmin ? "System Admins & Staff Users" : "Staff & Users List"}
          </h1>
          <p className="text-xs text-gray-500">
            {isSuperAdmin
              ? "Manage all client company Admins and staff across the platform"
              : "View company staff accounts, manage assigned roles, and toggle access permissions"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/users/roles"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition-colors shadow-sm"
          >
            <Shield className="w-3.5 h-3.5 text-gray-500" /> Manage Roles
          </Link>
          {isAdminTier && can("users", "add") && (
            <Link
              to="/users/create"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 rounded hover:bg-blue-700 transition-colors shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" /> {isSuperAdmin ? "+ New Admin" : "+ New Staff"}
            </Link>
          )}
        </div>
      </div>

      {/* Main Table Card (users-4.png) */}
      <div className="bg-white border border-gray-200 rounded shadow-sm overflow-hidden">
        {/* Table Toolbar */}
        <div className="p-3 border-b border-gray-200 bg-gray-50/70 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
              <input
                type="text"
                placeholder="Search user name, email, role..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="w-full sm:w-44 px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white focus:ring-1 focus:ring-blue-500 outline-none"
            >
              <option value="all">All Roles</option>
              {[...new Set(users.map((u) => u.roleName).filter(Boolean))]
                .sort((a, b) => a.localeCompare(b))
                .map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
            </select>
            <select
              value={statusFilterVal}
              onChange={(e) => setStatusFilterVal(e.target.value)}
              className="w-full sm:w-36 px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white focus:ring-1 focus:ring-blue-500 outline-none"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            <select
              value={createdByFilter}
              onChange={(e) => setCreatedByFilter(e.target.value)}
              className="w-full sm:w-44 px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white focus:ring-1 focus:ring-blue-500 outline-none"
              title="Created by"
            >
              <option value="all">Created by: All</option>
              {creatorOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            {(search || roleFilter !== "all" || statusFilterVal !== "all" || createdByFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setRoleFilter("all");
                  setStatusFilterVal("all");
                  setCreatedByFilter("all");
                }}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs border border-gray-300 rounded bg-white hover:bg-gray-100 text-gray-700"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            )}
          </div>
          <div className="text-xs text-gray-500">
            Total Staff Users: <span className="font-semibold text-gray-800">{filteredUsers.length}</span>
          </div>
        </div>

        {/* Users Table */}
        <div className="overflow-x-auto">
          <TableScroll><table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-gray-100/80 text-gray-700 font-semibold border-b border-gray-200 uppercase tracking-wider text-xs">
                <th className="py-2.5 px-3 w-10 text-center">#</th>
                <th className="py-2.5 px-3">Full Name</th>
                <th className="py-2.5 px-3">Username</th>
                <th className="py-2.5 px-3">Mobile</th>
                <th className="py-2.5 px-3">Email Address</th>
                <th className="py-2.5 px-3">Role</th>
                <th className="py-2.5 px-3">Business</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Created at</th>
                <th className="py-2.5 px-3 text-center w-24">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 text-gray-700">
              {usersLoading ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-gray-400">
                    Loading users...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-gray-400">
                    No users found matching search query.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u, idx) => {
                  const isActive = (u.status || "active").toLowerCase() === "active";
                  const isCurrent = currentUser?._id === u._id;
                  const isTargetSuper = isSuperAdminUser(u);
                  const isTargetAdmin = isAdminUser(u);

                  // Managers / Staff only ever edit their own profile; Admins manage their company staff
                  const canEdit = isCurrent || (isAdminTier && (isSuperAdmin || can("users", "edit")) && (!isTargetAdmin || isSuperAdmin));
                  const canDelete = isAdminTier && !isTargetSuper && !isCurrent && can("users", "delete") && (isSuperAdmin || !isTargetAdmin);
                  const canToggleStatus = isAdminTier && !isCurrent && !isTargetSuper && can("users", "edit") && (isSuperAdmin || !isTargetAdmin);

                  return (
                    <tr key={u._id} className="hover:bg-blue-50/40 transition-colors">
                      <td className="py-2.5 px-3 text-center font-mono text-gray-400">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-semibold text-gray-900 flex items-center gap-2">
                        <ItemThumbnail
                          src={u.profileImage || u.avatar}
                          alt={u.name}
                          type="user"
                          size="xs"
                          rounded="rounded-full"
                        />
                        {u.name}
                        {isCurrent && (
                          <span className="text-xs bg-blue-100 text-blue-700 font-bold px-1.5 py-0.2 rounded">
                            You
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-gray-600">{u.username || "—"}</td>
                      <td className="py-2.5 px-3 font-mono text-gray-600">{u.mobile || "—"}</td>
                      <td className="py-2.5 px-3 text-gray-700">{u.email}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 text-xs font-semibold rounded ${
                            isTargetSuper
                              ? "bg-amber-100 text-amber-800 border border-amber-300"
                              : isTargetAdmin
                              ? "bg-blue-100 text-blue-800 border border-blue-200"
                              : "bg-slate-100 text-slate-700 border border-slate-200"
                          }`}
                        >
                          {u.roleName || (isTargetAdmin ? "Admin" : "Staff")}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-block px-1.5 py-0.5 text-xs font-semibold rounded ${
                            u.assignedBusiness === "poultry"
                              ? "bg-amber-50 text-amber-700 border border-amber-200"
                              : u.assignedBusiness === "medicine"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : "bg-purple-50 text-purple-700 border border-purple-200"
                          }`}
                        >
                          {u.assignedBusiness === "poultry"
                            ? "Poultry"
                            : u.assignedBusiness === "medicine"
                            ? "Medicine"
                            : "Both"}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(u._id, u.email, u.roleName)}
                          disabled={!canToggleStatus}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-semibold rounded-full transition-colors ${
                            isActive
                              ? "bg-green-100 text-green-800 hover:bg-green-200 cursor-pointer"
                              : "bg-red-100 text-red-800 hover:bg-red-200 cursor-pointer"
                          } ${!canToggleStatus ? "opacity-60 cursor-not-allowed" : ""}`}
                          title={
                            isCurrent
                              ? "Cannot deactivate yourself"
                              : isTargetSuper
                              ? "Cannot deactivate Super Admin"
                              : isTargetAdmin && !isSuperAdmin
                              ? "Only Super Admin can change Admin status"
                              : "Click to toggle active status"
                          }
                        >
                          {isActive ? (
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
                      <td className="py-2.5 px-3 whitespace-nowrap"><CreatedAtCell value={u.createdAt} /></td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {canEdit ? (
                            <Link
                              to={`/users/edit/${u._id}`}
                              className="p-1 text-blue-600 hover:text-blue-800 hover:bg-blue-50 rounded transition-colors"
                              title="Edit User"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </Link>
                          ) : (
                            <span
                              className="p-1 text-gray-300 cursor-not-allowed"
                              title="Only Super Admin can edit other Admins"
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </span>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => handleDelete(u._id, u.name, u.email, u.roleName)}
                              className="p-1 text-red-600 hover:text-red-800 hover:bg-red-50 rounded transition-colors"
                              title="Delete User"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table></TableScroll>
        </div>
      </div>
    </div>
  );
}

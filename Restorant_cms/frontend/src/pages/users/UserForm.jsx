import React, { useState, useEffect } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  createUser,
  updateUser,
  fetchUsers,
  fetchRoles,
} from "../../store/slices/settingsSlice.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";
import toast from "react-hot-toast";
import { ArrowLeft, Save, X, User, Lock, Mail, Phone } from "lucide-react";
import ImageUploader from "../../components/common/ImageUploader.jsx";
import api from "../../services/api.js";
import usePermissions, { checkUserPermission } from "../../hooks/usePermissions.js";
import { getUserBusinessScope } from "../../hooks/useBusinessScope.js";
import { isSuperAdminUser, isAdminUser } from "../../utils/roles.js";

export default function UserForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const isEdit = Boolean(id);

  const { users, roles } = useSelector((state) => state.settings);
  const { user: currentUser } = useSelector((state) => state.auth);
  const { warehouses } = useSelector((state) => state.catalog);
  const { activeBusiness } = useSelector((state) => state.business);

  const rawUsers = Array.isArray(users) ? users : [];
  const rawRoles = Array.isArray(roles) ? roles : [];
  const rawWarehouses = Array.isArray(warehouses) ? warehouses : [];

  const isSuperAdmin = (currentUser?.roleName || "").toLowerCase().trim() === "super admin";
  const { isAdmin: isAdminTier, can } = usePermissions();
  const isEditingSelf = isEdit && currentUser?._id === id;
  // Nobody but Super Admin changes their own role, warehouse, business or status
  const selfLocked = isEditingSelf && !isSuperAdmin;
  // Effective business: Managers inherit their Admin's (hooks/useBusinessScope.js)
  const currentUserBusiness = getUserBusinessScope(currentUser);

  // Permission keys the current user holds (a role may only be assigned when it fits inside them)
  const [grantable, setGrantable] = useState({ loaded: false, full: false, keys: new Set() });
  useEffect(() => {
    if (isSuperAdmin) {
      setGrantable({ loaded: true, full: true, keys: new Set() });
      return;
    }
    api
      .get("/users/roles/grantable")
      .then((res) => {
        const d = res.data?.data || {};
        setGrantable({ loaded: true, full: !!d.full, keys: new Set((d.keys || []).map((k) => String(k).toLowerCase())) });
      })
      .catch(() => setGrantable({ loaded: true, full: false, keys: new Set() }));
  }, [isSuperAdmin]);

  const lowerName = (r) => (r?.roleName || "").toLowerCase().trim();
  // Roles assignable to Admin users: the system Admin role or a Super Admin per-Admin role template
  const isAdminEligible = (r) => lowerName(r) === "admin" || r?.isAdminRole === true;
  const roleFitsMyPermissions = (r) => {
    if (grantable.full) return true;
    const perms = (r?.permissions || []).map((p) => String(p).toLowerCase().trim()).filter((p) => p !== "restricted");
    if (perms.some((p) => p === "all" || p === "*")) return false;
    return perms.every((p) => grantable.keys.has(p) || checkUserPermission(currentUser, p));
  };

  const editedUser = isEdit ? rawUsers.find((u) => u._id === id) : null;
  const editingAnAdmin = isEdit && (editedUser?.roleName || "").toLowerCase().trim() === "admin";
  const currentRoleId = String(editedUser?.role?._id || editedUser?.role || "");

  // Role Filtering:
  // - Super Admin creating an Admin / editing an Admin: the Admin role + per-Admin role templates
  // - Super Admin editing a staff user: staff roles only (no Super Admin, no Admin templates)
  // - Admin: own company staff roles that carry NO permission beyond the Admin's own
  //   (the user's current role is always listed so a profile edit never forces a role change)
  const availableRoles = rawRoles.filter((r) => {
    const rName = lowerName(r);
    if (rName === "super admin" || rName === "superadmin") return false;
    if (isSuperAdmin) {
      if (!isEdit || editingAnAdmin) return isAdminEligible(r);
      return !isAdminEligible(r);
    }
    if (isAdminEligible(r)) return false;
    if (String(r._id) === currentRoleId) return true;
    return roleFitsMyPermissions(r);
  });

  const defaultBusiness = !isSuperAdmin && currentUserBusiness !== "both"
    ? currentUserBusiness
    : (activeBusiness !== "all" ? activeBusiness : "both");

  const [formData, setFormData] = useState({
    username: "",
    name: "",
    email: "",
    mobile: "",
    roleId: "",
    roleName: isSuperAdmin && !isEdit ? "Admin" : "Staff",
    warehouseId: "",
    assignedBusiness: defaultBusiness,
    password: "",
    confirmPassword: "",
    profileImage: "",
    status: "Active",
  });
  const [loading, setLoading] = useState(false);

  // The form is about an Admin account when Super Admin creates one / edits one, or the role is Admin.
  // Super Admin editing a STAFF user gets the normal staff form (warehouse kept, not wiped).
  const isFormAdmin =
    (isSuperAdmin && (!isEdit || editingAnAdmin)) || (formData.roleName || "").toLowerCase().trim() === "admin";
  // Super Admin sees every company's warehouses: offer only the edited staff user's company ones
  const staffCompanyId = String(editedUser?.adminId?._id || editedUser?.adminId || "");
  const warehouseChoices =
    isSuperAdmin && staffCompanyId
      ? rawWarehouses.filter((w) => String(w.adminId?._id || w.adminId || "") === staffCompanyId)
      : rawWarehouses;

  useEffect(() => {
    dispatch(fetchRoles());
    dispatch(fetchWarehouses());
    if (rawUsers.length === 0) {
      dispatch(fetchUsers());
    }
  }, [dispatch, rawUsers.length]);

  // Auto-bind Admin role for Super Admin creating new user
  useEffect(() => {
    if (!isEdit && isSuperAdmin && rawRoles.length > 0) {
      const adminRole = rawRoles.find((r) => (r.roleName || "").toLowerCase().trim() === "admin");
      if (adminRole && !formData.roleId) {
        setFormData((prev) => ({
          ...prev,
          roleId: adminRole._id,
          roleName: "Admin",
        }));
      }
    }
  }, [isEdit, isSuperAdmin, rawRoles, formData.roleId]);

  // Managers / Staff can only open their own profile
  useEffect(() => {
    if (currentUser && !isAdminTier && !isEditingSelf) {
      toast.error("Managers and staff can only edit their own profile");
      navigate("/users");
    }
  }, [currentUser, isAdminTier, isEditingSelf, navigate]);

  useEffect(() => {
    if (isEdit && rawUsers.length > 0) {
      const existing = rawUsers.find((u) => u._id === id);
      if (existing) {
        if (!isSuperAdmin) {
          if (isSuperAdminUser(existing)) {
            toast.error("Unauthorized access to Super Admin profile");
            navigate("/users");
            return;
          }
          if (isAdminUser(existing) && currentUser?._id !== existing._id) {
            toast.error("Only Super Admin can modify another Admin user");
            navigate("/users");
            return;
          }
        }

        setFormData({
          username: existing.username || "",
          name: existing.name || "",
          email: existing.email || "",
          mobile: existing.mobile || "",
          roleId: existing.role?._id || existing.role || "",
          roleName: existing.roleName || "Staff",
          warehouseId: existing.warehouseId?._id || existing.warehouseId || "",
          assignedBusiness: existing.assignedBusiness || existing.businessType || "both",
          password: "",
          confirmPassword: "",
          profileImage: existing.profileImage || existing.avatar || "",
          status: existing.status?.toLowerCase() === "active" ? "Active" : "Inactive",
        });
      }
    }
  }, [isEdit, id, rawUsers, isSuperAdmin, currentUser, navigate]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === "roleId") {
      const r = rawRoles.find((role) => role._id === value);
      setFormData((prev) => ({
        ...prev,
        roleId: value,
        // An Admin keeps roleName "Admin" whichever Admin role / per-Admin template is assigned
        roleName: r ? (isSuperAdmin && isAdminEligible(r) ? "Admin" : r.roleName) : "Staff",
      }));
    } else {
      setFormData((prev) => ({ ...prev, [name]: value }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error("Full name is required");
      return;
    }
    if (!formData.email.trim()) {
      toast.error("Email address is required");
      return;
    }

    if (!isEdit) {
      if (!formData.password || formData.password.length < 6) {
        toast.error("Password must be at least 6 characters long");
        return;
      }
      if (formData.password !== formData.confirmPassword) {
        toast.error("Password and Confirm Password do not match");
        return;
      }
    } else if (formData.password) {
      if (formData.password.length < 6) {
        toast.error("Password must be at least 6 characters long");
        return;
      }
      if (formData.password !== formData.confirmPassword) {
        toast.error("Password and Confirm Password do not match");
        return;
      }
    }

    const submissionData = { ...formData };
    if (isSuperAdmin) {
      if (!isEdit) {
        submissionData.roleName = "Admin";
        if (!submissionData.roleId) {
          const adminR = rawRoles.find((r) => (r.roleName || "").toLowerCase().trim() === "admin");
          if (adminR) submissionData.roleId = adminR._id;
        }
      }
    }
    // Admin accounts never have a warehouse; a staff user keeps the one selected in the form
    if (isFormAdmin) {
      submissionData.warehouseId = "";
    }

    // Own profile keeps its stored business (the backend refuses self-changes)
    if (!isSuperAdmin && !selfLocked && currentUserBusiness !== "both") {
      submissionData.assignedBusiness = currentUserBusiness;
    }

    setLoading(true);
    try {
      if (isEdit) {
        await dispatch(updateUser({ id, data: submissionData })).unwrap();
        toast.success("User updated successfully");
      } else {
        await dispatch(createUser(submissionData)).unwrap();
        toast.success(
          isSuperAdmin
            ? "Client Admin created successfully"
            : "Staff user created successfully"
        );
      }
      navigate("/users");
    } catch (err) {
      toast.error(err || "Failed to save user");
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
            <User className="w-5 h-5 text-blue-600" />
            {isEdit
              ? "Edit User Account"
              : isSuperAdmin
              ? "Create Client Admin (নতুন এডমিন তৈরি)"
              : "Create Staff User (নতুন স্টাফ তৈরি)"}
          </h1>
          <p className="text-xs text-gray-500">
            {isEdit
              ? "Update staff user credentials, role assignment, and business permissions"
              : isSuperAdmin
              ? "Register a new client Admin account with isolated business scope (Poultry, Medicine, or Both)"
              : "Register a staff user (e.g. Boiler House Manager, Store Manager, Sales Manager) under your company"}
          </p>
        </div>
        <Link
          to="/users"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition-colors shadow-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Users
        </Link>
      </div>

      {/* Main Form Card (users-3.png) */}
      <div className="bg-white border border-gray-200 rounded shadow-sm">
        <div className="px-5 py-3 border-b border-gray-200 bg-gray-50/70 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-800">
            {isEdit ? "Update Staff Information" : "User Profile & Security Details"}
          </h2>
          <span className="text-xs text-gray-400">* Required fields</span>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-w-3xl">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Full Name */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Full Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                placeholder="e.g. Rafiqul Islam, Dr. Tanvir Ahmed"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                required
              />
            </div>

            {/* Username */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Username (Login Handle)
              </label>
              <input
                type="text"
                name="username"
                value={formData.username}
                onChange={handleChange}
                placeholder="e.g. rafiqul, drtanvir"
                className="w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Email */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Email Address <span className="text-red-500">*</span>
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
                <input
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="staff@smartagroerp.com"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                  required
                />
              </div>
            </div>

            {/* Mobile */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Mobile Number
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
                <input
                  type="text"
                  name="mobile"
                  value={formData.mobile}
                  onChange={handleChange}
                  placeholder="01711000000"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
            </div>
          </div>

          <div className={`grid grid-cols-1 ${isFormAdmin ? "md:grid-cols-2" : "md:grid-cols-3"} gap-4`}>
            {/* Role */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Assign Role <span className="text-red-500">*</span>
              </label>
              {(
                <select
                  name="roleId"
                  value={formData.roleId}
                  onChange={handleChange}
                  disabled={!isSuperAdmin && (isEditingSelf || isFormAdmin)}
                  className={`w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white ${
                    !isSuperAdmin && (isEditingSelf || isFormAdmin)
                      ? "opacity-60 cursor-not-allowed bg-gray-50"
                      : ""
                  }`}
                  required
                >
                  <option value="">
                    {isSuperAdmin && (!isEdit || editingAnAdmin) ? "-- Select Admin Role --" : "-- Select Staff Role --"}
                  </option>
                  {/* Own profile: show the own role even though it is not in the assignable list */}
                  {selfLocked && formData.roleId && !availableRoles.some((r) => r._id === formData.roleId) && (
                    <option value={formData.roleId}>{formData.roleName}</option>
                  )}
                  {availableRoles.map((r) => (
                    <option key={r._id} value={r._id}>
                      {lowerName(r) === "admin" ? "Admin (default - All Access unless restricted)" : r.roleName}
                      {String(r._id) === currentRoleId && !isSuperAdmin && !roleFitsMyPermissions(r) ? " (current)" : ""}
                    </option>
                  ))}
                </select>
              )}
              {isSuperAdmin && (!isEdit || editingAnAdmin) ? (
                <p className="text-[11px] text-blue-600 mt-1 font-medium">
                  ★ সুপার এডমিন শুধুমাত্র ক্লায়েন্ট <strong>Admin</strong> অ্যাকাউন্ট তৈরি করবেন। Choose a per-Admin role to
                  restrict this Admin - the account always stays an Admin.
                </p>
              ) : !isSuperAdmin && (isEditingSelf || isFormAdmin) ? (
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Only Super Admin can change this account's role.
                </p>
              ) : null}
              {/* One role per Manager: create (or copy) a role right from here */}
              {isAdminTier && !isSuperAdmin && !isEditingSelf && !isFormAdmin && can("roles", "add") && (
                <p className="text-[11px] mt-1">
                  <Link to="/users/roles/create" className="text-indigo-600 hover:underline font-medium">
                    + নতুন রোল তৈরি করুন
                  </Link>{" "}
                  <span className="text-gray-500">
                    (প্রতিটি Manager-কে আলাদা পারমিশন দিতে আলাদা রোল দিন; Roles List-এ কপি বাটনে একটি রোল কপি করা যায়)
                  </span>
                </p>
              )}
            </div>

            {/* Assigned Business */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Assigned Business <span className="text-red-500">*</span>
              </label>
              <select
                name="assignedBusiness"
                value={formData.assignedBusiness}
                onChange={handleChange}
                disabled={selfLocked || (!isSuperAdmin && currentUserBusiness !== "both")}
                className={`w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white ${
                  selfLocked || (!isSuperAdmin && currentUserBusiness !== "both")
                    ? "opacity-75 cursor-not-allowed bg-gray-50"
                    : ""
                }`}
              >
                {(isSuperAdmin || currentUserBusiness === "both") && (
                  <option value="both">Both Businesses (উভয় ব্যবসা - পোল্ট্রি ও ওষুধ)</option>
                )}
                {(isSuperAdmin || currentUserBusiness === "both" || currentUserBusiness === "poultry") && (
                  <option value="poultry">Poultry Business (শুধুমাত্র পোল্ট্রি ব্যবসা)</option>
                )}
                {(isSuperAdmin || currentUserBusiness === "both" || currentUserBusiness === "medicine") && (
                  <option value="medicine">Medicine Business (শুধুমাত্র ওষুধের ব্যবসা)</option>
                )}
              </select>
              {!isSuperAdmin && currentUserBusiness !== "both" ? (
                <p className="text-[11px] text-amber-600 mt-1 font-medium">
                  🔒 আপনার কোম্পানি শুধুমাত্র {currentUserBusiness === "poultry" ? "পোল্ট্রি" : "ওষুধ"} ব্যবসার জন্য অনুমোদিত।
                </p>
              ) : (
                <p className="text-[11px] text-gray-400 mt-1">
                  {isSuperAdmin
                    ? "এই নতুন এডমিনের অনুমোদিত ব্যবসার ধরন নির্ধারণ করুন"
                    : "এই স্টাফের ব্যবসার পরিধি"}
                </p>
              )}
            </div>

            {/* Warehouse / Store - Only for Staff Users under Client Admin */}
            {!isFormAdmin && (
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Default Warehouse / Store
                </label>
                <select
                  name="warehouseId"
                  value={formData.warehouseId}
                  onChange={handleChange}
                  disabled={selfLocked}
                  className={`w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white ${
                    selfLocked ? "opacity-60 cursor-not-allowed bg-gray-50" : ""
                  }`}
                >
                  <option value="">-- Central / All Stores (সমস্ত গোডাউন) --</option>
                  {warehouseChoices.map((w) => (
                    <option key={w._id} value={w._id}>
                      {w.name || w.warehouseName}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-gray-400 mt-1">
                  স্টাফের নির্দিষ্ট গোডাউন নির্বাচন করুন (ফাঁকা রাখলে সমস্ত গোডাউন এক্সেস পাবে)
                </p>
              </div>
            )}
          </div>

          {/* Passwords */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-gray-100">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Password {!isEdit && <span className="text-red-500">*</span>}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
                <input
                  type="password"
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder={isEdit ? "Leave blank to keep unchanged" : "Min 6 characters"}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                  required={!isEdit}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Confirm Password {!isEdit && <span className="text-red-500">*</span>}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-2.5 text-gray-400" />
                <input
                  type="password"
                  name="confirmPassword"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  placeholder={isEdit ? "Confirm new password" : "Re-enter password"}
                  className="w-full pl-9 pr-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                  required={!isEdit && Boolean(formData.password)}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Status */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Account Status
              </label>
              <select
                name="status"
                value={formData.status}
                onChange={handleChange}
                disabled={!isSuperAdmin && (isEditingSelf || isFormAdmin)}
                className={`w-full px-3 py-2 text-sm border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white ${
                  !isSuperAdmin && (isEditingSelf || isFormAdmin)
                    ? "opacity-60 cursor-not-allowed bg-gray-50"
                    : ""
                }`}
              >
                <option value="Active">Active (Can Login)</option>
                <option value="Inactive">Inactive (Disabled)</option>
              </select>
              {!isSuperAdmin && (isEditingSelf || isFormAdmin) && (
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Cannot modify own or Admin account active status.
                </p>
              )}
            </div>

            {/* Profile Picture */}
            <div className="md:col-span-2">
              <ImageUploader
                label="প্রোফাইল ছবি (Profile Photo)"
                value={formData.profileImage}
                onChange={(url) => setFormData((prev) => ({ ...prev, profileImage: url }))}
                previewHeight="h-36"
                objectFit="cover"
                helperText="JPG, PNG, WEBP • Max 5MB (কর্মচারী বা পরিচালকের ছবি আপলোড করুন)"
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-4 border-t border-gray-100 flex items-center gap-3">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-semibold text-white bg-blue-600 rounded hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-colors disabled:opacity-50 shadow-sm"
            >
              <Save className="w-4 h-4" />
              {loading
                ? "Saving..."
                : isEdit
                ? "Update User"
                : isSuperAdmin
                ? "Create Admin User"
                : "Create Staff User"}
            </button>
            <button
              type="button"
              onClick={() => navigate("/users")}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition-colors"
            >
              <X className="w-4 h-4" /> Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

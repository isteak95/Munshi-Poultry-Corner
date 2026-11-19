import mongoose from "mongoose";
import { companyOf } from "../utils/access.js";
import { User } from "../models/user.model.js";
import { Role } from "../models/role.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { logDeletion } from "../utils/trashHelper.js";
import { logEdit, editSnapshot } from "../utils/editHelper.js";
import { assertBusinessAllowed } from "../utils/businessFilterHelper.js";
import {
  isSuperAdminRole,
  isAdminRole,
  userHasPermission,
  getGrantablePermissions,
  checkGrantRequest,
  canAssignRolePermissions,
} from "../utils/permissionHelper.js";

// ============================================================
// SHARED ACCESS HELPERS
// ============================================================
//
// Hierarchy:
//  - Super Admin: manages Admin accounts and the role templates assigned to Admins.
//  - Admin: manages the staff / managers and the staff roles of their OWN company only, and can
//    only grant permissions they personally hold (getGrantablePermissions).
//  - Manager / Staff: can never create, edit, promote or delete any user or role. They may only
//    update their own profile (name, contact, avatar, password) - never their own role,
//    warehouse, business or status.

const lower = (v) => String(v || "").toLowerCase().trim();
const isSuperRoleName = (n) => ["super admin", "superadmin"].includes(lower(n));
const isSystemRoleName = (n) => ["super admin", "superadmin", "admin"].includes(lower(n));
const isSuperTarget = (u) => isSuperRoleName(u?.roleName);
const isAdminTarget = (u) => lower(u?.roleName) === "admin";
// Roles that may be assigned to Admin users: the shared system "Admin" role or a Super Admin template
const isAdminEligibleRole = (role) => !!role && (lower(role.roleName) === "admin" || role.isAdminRole === true);
const idStr = (v) => String(v?._id || v || "");
// Default business for a new / edited user when none is sent: the editor's own single business, else "both"
const defaultBusinessFor = (req) =>
  ["poultry", "medicine"].includes(String(req?.userBusinessScope || "")) ? req.userBusinessScope : "both";
// The caller's company: the ONE resolution in utils/access.js
const companyIdOf = (req) => companyOf(req);
const ownRoleId = (req) => idStr(req.user?.role);

/**
 * Throws unless the (non Super Admin) caller may access this company role.
 * mode "view": any user of the company; mode "manage": edit / toggle / delete.
 */
const assertRoleAccess = (req, role, mode = "view") => {
  if (isSuperAdminRole(req.user)) return;
  if (isSuperRoleName(role.roleName)) throw new apiError(404, "Role not found");
  if (lower(role.roleName) === "admin" || role.isAdminRole) {
    if (mode === "view") throw new apiError(404, "Role not found");
    throw new apiError(403, "Only Super Admin can manage Admin roles");
  }
  const company = idStr(companyIdOf(req));
  const mine =
    (role.adminId && idStr(role.adminId) === company) ||
    idStr(role.createdBy) === idStr(req.user?._id);
  if (!mine) {
    throw new apiError(403, "You do not have permission to access roles from another company");
  }
  if (mode === "manage" && ownRoleId(req) && ownRoleId(req) === idStr(role._id)) {
    throw new apiError(403, "You cannot modify your own role");
  }
};

/**
 * Throws unless the caller may act on the target user.
 * action: "view" | "edit" | "toggle" | "delete". Self-actions are checked by the callers.
 */
const assertUserAccess = (req, target, action) => {
  if (isSuperAdminRole(req.user)) return;
  if (isSuperTarget(target)) throw new apiError(404, "User not found");

  const isSelf = idStr(req.user?._id) === idStr(target._id);
  if (isSelf && (action === "view" || action === "edit")) return;

  // Manager / Staff: never another user
  if (!isAdminRole(req.user)) {
    throw new apiError(403, "Managers and staff cannot view or manage other users");
  }
  if (isAdminTarget(target)) {
    throw new apiError(403, "Only Super Admin can modify an Admin account");
  }
  const me = idStr(req.user._id);
  const inCompany =
    idStr(target.adminId) === me ||
    idStr(target.createdBy) === me;
  if (!inCompany) throw new apiError(404, "User not found");
};

/** Role an Admin assigns to a staff user: must be their company's role and within their own permissions. */
const assertAssignableStaffRole = (req, roleDoc) => {
  if (isSystemRoleName(roleDoc.roleName) || roleDoc.isAdminRole) {
    throw new apiError(403, "Admins cannot assign Admin or Super Admin roles. You can only assign staff / manager roles.");
  }
  assertRoleAccess(req, roleDoc, "view");
  if (!canAssignRolePermissions(req.user, roleDoc.permissions)) {
    throw new apiError(403, `You cannot assign the role "${roleDoc.roleName}" because it carries permissions you do not have yourself`);
  }
};

// Validates and cleans a permission list sent by a non Super Admin (403 on anything not grantable)
const clampRequestedPermissions = (req, permissions) => {
  const { granted, rejected } = checkGrantRequest(req.user, permissions);
  if (rejected.length > 0) {
    throw new apiError(
      403,
      `You cannot grant permissions you do not have yourself: ${[...new Set(rejected)].join(", ")}`
    );
  }
  return granted;
};

// Edit History note for a role change: which permissions were added / removed, and a warning when
// the shared system "Admin" role changed (it applies to every Admin and, as their ceiling, to all of
// their Managers / Staff).
const rolePermissionNote = (before, after) => {
  const norm = (list) => new Set((Array.isArray(list) ? list : []).map((p) => lower(p)).filter(Boolean));
  const b = norm(before?.permissions);
  const a = norm(after?.permissions);
  const added = [...a].filter((p) => !b.has(p));
  const removed = [...b].filter((p) => !a.has(p));
  const parts = [];
  if (lower(after?.roleName) === "admin" && !after?.isAdminRole) {
    parts.push("Shared Admin role - affects ALL Admins and their Managers / Staff");
  }
  if (added.length) parts.push(`Added: ${added.join(", ")}`);
  if (removed.length) parts.push(`Removed: ${removed.join(", ")}`);
  return parts.join(" | ");
};

// ============================================================
// ROLES CONTROLLERS
// ============================================================

// GET /api/v1/users/roles
export const getAllRoles = asyncHandler(async (req, res) => {
  if (isSuperAdminRole(req.user)) {
    const roles = await Role.find({}).sort({ createdAt: -1 });
    return res.status(200).json(new apiResponse(200, "Roles fetched successfully", roles));
  }
  // Everyone else: only staff roles of their own company (never Super Admin / Admin / Admin templates)
  const companyAdminId = companyIdOf(req) || req.user?._id;
  const filter = {
    roleName: { $nin: ["Super Admin", "super admin", "superadmin", "Admin", "admin"] },
    isAdminRole: { $ne: true },
    $or: [
      { adminId: companyAdminId },
      { createdBy: req.user?._id },
    ],
  };
  const roles = await Role.find(filter).sort({ createdAt: -1 });
  return res.status(200).json(new apiResponse(200, "Roles fetched successfully", roles));
});

// GET /api/v1/users/roles/grantable
// The matrix keys the current user personally holds and may grant (full = may grant "all").
export const getGrantableRolePermissions = asyncHandler(async (req, res) => {
  const { full, keys } = getGrantablePermissions(req.user);
  return res.status(200).json(
    new apiResponse(200, "Grantable permissions fetched successfully", {
      full,
      keys,
      isSuperAdmin: isSuperAdminRole(req.user),
      canManageRoles: isSuperAdminRole(req.user) || isAdminRole(req.user),
    })
  );
});

// GET /api/v1/users/roles/:id
export const getRoleById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw new apiError(404, "Role not found");
  const role = await Role.findById(id);
  if (!role) {
    throw new apiError(404, "Role not found");
  }
  assertRoleAccess(req, role, "view");
  return res.status(200).json(new apiResponse(200, "Role fetched successfully", role));
});

// POST /api/v1/users/roles   (Super Admin / Admin only - see requireAdminTier)
export const createRole = asyncHandler(async (req, res) => {
  const { roleName, description = "", permissions = [], status = "Active" } = req.body;

  if (!roleName || !roleName.trim()) {
    throw new apiError(400, "Role name is required");
  }

  const isSuperAdmin = isSuperAdminRole(req.user);
  const normRole = roleName.trim().toLowerCase();
  if (isSystemRoleName(normRole) && !isSuperAdmin) {
    throw new apiError(403, "You do not have permission to create Admin or Super Admin system roles");
  }

  const companyAdminId = isSuperAdmin ? null : companyIdOf(req);

  const existingRole = await Role.findOne({
    roleName: new RegExp(`^${roleName.trim()}$`, "i"),
    adminId: companyAdminId,
  });
  if (existingRole) {
    throw new apiError(409, "A role with this name already exists in your company");
  }

  let rolePermissions;
  if (isSuperAdmin) {
    rolePermissions = Array.isArray(permissions) ? permissions : [];
    // The Admin role defaults to All Access when no explicit permission list is sent
    if (normRole === "admin" && rolePermissions.length === 0) {
      rolePermissions = ["all"];
    }
  } else {
    // Admin: only permissions they personally hold, never "all" unless they have full access
    rolePermissions = clampRequestedPermissions(req, permissions);
  }

  const role = await Role.create({
    roleName: roleName.trim(),
    description: description.trim(),
    permissions: rolePermissions,
    status,
    adminId: companyAdminId,
    // Every role Super Admin creates is a per-Admin role template (assignable to Admin users only)
    isAdminRole: isSuperAdmin && normRole !== "admin",
    createdBy: req.user ? req.user._id : null,
  });

  return res.status(201).json(new apiResponse(201, "Role created successfully", role));
});

// PUT /api/v1/users/roles/:id   (Super Admin / Admin only)
export const updateRole = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { roleName, description, permissions, status } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) throw new apiError(404, "Role not found");
  const role = await Role.findById(id);
  if (!role) {
    throw new apiError(404, "Role not found");
  }

  const isSuperAdmin = isSuperAdminRole(req.user);

  if (isSuperRoleName(role.roleName)) {
    if (!isSuperAdmin) {
      throw new apiError(403, "Only Super Admin can modify the Super Admin role");
    }
    if (roleName && roleName.trim() !== "Super Admin") {
      throw new apiError(400, "Cannot rename the Super Admin system role");
    }
  }

  assertRoleAccess(req, role, "manage");
  const editBefore = editSnapshot(role); // Edit History: state before this edit

  if (roleName !== undefined && roleName.trim() !== role.roleName) {
    if (isSystemRoleName(roleName) && !isSuperAdmin) {
      throw new apiError(403, "You do not have permission to rename a role to Admin or Super Admin");
    }
    const duplicate = await Role.findOne({
      _id: { $ne: id },
      roleName: new RegExp(`^${roleName.trim()}$`, "i"),
      adminId: role.adminId || (isSuperAdmin ? null : companyIdOf(req)),
    });
    if (duplicate) {
      throw new apiError(409, "A role with this name already exists in your company");
    }
    role.roleName = roleName.trim();
  }

  if (description !== undefined) role.description = description.trim();

  if (isSuperAdmin) {
    if (permissions !== undefined) role.permissions = Array.isArray(permissions) ? permissions : [];
  } else if (permissions !== undefined) {
    // 403 on any permission the Admin does not hold; whatever the role held beyond that is dropped
    role.permissions = clampRequestedPermissions(req, permissions);
  } else {
    // No list sent: still never keep permissions above the editor's own
    const { full } = getGrantablePermissions(req.user);
    role.permissions = (role.permissions || []).filter((p) => {
      const k = lower(p);
      if (k === "all" || k === "*") return full;
      if (k === "restricted") return false;
      return userHasPermission(req.user, k);
    });
  }

  if (status !== undefined) role.status = status;

  await role.save();
  await logEdit(req, "Role", editBefore, role, {
    title: role.roleName,
    code: role.roleName,
    note: rolePermissionNote(editBefore, role),
  });

  // If roleName changed, update roleName in linked users (Admins always stay "Admin")
  if (roleName !== undefined) {
    await User.updateMany(
      { role: role._id, roleName: { $nin: ["Admin", "Super Admin"] } },
      { roleName: role.roleName }
    );
  }

  return res.status(200).json(new apiResponse(200, "Role updated successfully", role));
});

// PATCH /api/v1/users/roles/:id/status   (Super Admin / Admin only)
export const toggleRoleStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw new apiError(404, "Role not found");
  const role = await Role.findById(id);
  if (!role) {
    throw new apiError(404, "Role not found");
  }

  if (isSuperRoleName(role.roleName)) {
    throw new apiError(400, "Cannot deactivate Super Admin role");
  }
  assertRoleAccess(req, role, "manage");
  const editBefore = editSnapshot(role);

  role.status = role.status === "Active" || role.status === "active" ? "Inactive" : "Active";
  await role.save();
  await logEdit(req, "Role", editBefore, role, {
    title: role.roleName,
    code: role.roleName,
    note: rolePermissionNote(editBefore, role) || `Status -> ${role.status}`,
  });

  return res.status(200).json(new apiResponse(200, "Role status updated successfully", role));
});

// DELETE /api/v1/users/roles/:id   (Super Admin / Admin only)
export const deleteRole = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw new apiError(404, "Role not found");
  const role = await Role.findById(id);
  if (!role) {
    throw new apiError(404, "Role not found");
  }

  // Super Admin role can NEVER be deleted
  if (isSuperRoleName(role.roleName)) {
    throw new apiError(400, 'Cannot delete the master "Super Admin" system role');
  }
  assertRoleAccess(req, role, "manage");

  const assignedUsersCount = await User.countDocuments({ role: id });
  if (assignedUsersCount > 0) {
    throw new apiError(400, `Cannot delete role "${role.roleName}". It is currently assigned to ${assignedUsersCount} active user(s). Please reassign or delete those user(s) first.`);
  }

  await logDeletion(req, "Role", role);
  await Role.findByIdAndDelete(id);
  return res.status(200).json(new apiResponse(200, "Role deleted successfully", { id }));
});

// ============================================================
// USERS CONTROLLERS
// ============================================================

// GET /api/v1/users
export const getAllUsers = asyncHandler(async (req, res) => {
  const { search, role, status, businessType } = req.query;

  const isSuperAdmin = isSuperAdminRole(req.user);
  const isAdmin = isAdminRole(req.user);

  const andConditions = [];

  // Non-Super Admin cannot see Super Admin users
  if (!isSuperAdmin) {
    andConditions.push({
      roleName: { $nin: ["Super Admin", "super admin", "superadmin"] },
    });

    if (isAdmin) {
      // Admin sees their own staff + themselves
      andConditions.push({
        $or: [
          { adminId: req.user._id },
          { _id: req.user._id },
          { createdBy: req.user._id },
            ],
      });
    } else {
      // Manager / Staff only sees their own profile
      andConditions.push({ _id: req.user._id });
    }
  }

  if (role && mongoose.Types.ObjectId.isValid(role)) {
    andConditions.push({ role });
  }

  if (status && status !== "all") {
    andConditions.push({ status: new RegExp(`^${status}$`, "i") });
  }

  if (businessType && businessType !== "all") {
    andConditions.push({
      $or: [{ assignedBusiness: businessType }, { assignedBusiness: "both" }],
    });
  }

  if (search && search.trim()) {
    const searchRegex = new RegExp(search.trim(), "i");
    andConditions.push({
      $or: [
        { name: searchRegex },
        { username: searchRegex },
        { email: searchRegex },
        { mobile: searchRegex },
        { roleName: searchRegex },
      ],
    });
  }

  const query = andConditions.length > 0 ? { $and: andConditions } : {};

  const users = await User.find(query)
    .select("-password")
    .populate("role", "roleName permissions status isAdminRole")
    .populate("warehouseId", "name warehouseName")
    .populate("createdBy", "name username email roleName")
    .sort({ createdAt: -1 });

  return res.status(200).json(new apiResponse(200, "Users fetched successfully", users));
});

// GET /api/v1/users/:id
export const getUserById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw new apiError(404, "User not found");
  const user = await User.findById(id)
    .select("-password")
    .populate("role", "roleName permissions status isAdminRole")
    .populate("warehouseId", "name warehouseName");

  if (!user) {
    throw new apiError(404, "User not found");
  }
  assertUserAccess(req, user, "view");

  return res.status(200).json(new apiResponse(200, "User fetched successfully", user));
});

// POST /api/v1/users   (Super Admin / Admin only - see requireAdminTier)
export const createUser = asyncHandler(async (req, res) => {
  const {
    username,
    name,
    email,
    mobile = "",
    password,
    roleId,
    role,
    roleName,
    warehouseId,
    assignedBusiness, // empty -> the creator's own business (defaultBusinessFor)
    profileImage = "",
    avatar = "",
    status = "Active",
  } = req.body;

  const isSuperAdmin = isSuperAdminRole(req.user);
  const isAdmin = isAdminRole(req.user);

  // Only Super Admin and Admin can create users
  if (!isSuperAdmin && !isAdmin) {
    throw new apiError(403, "You do not have permission to create users");
  }

  if (!name || !name.trim()) throw new apiError(400, "Name is required");
  if (!email || !email.trim()) throw new apiError(400, "Email is required");
  if (!password || password.length < 6) {
    throw new apiError(400, "Password must be at least 6 characters long");
  }

  const normalizedEmail = email.toLowerCase().trim();
  const existingEmail = await User.findOne({ email: normalizedEmail });
  if (existingEmail) {
    throw new apiError(409, "User with this email already exists");
  }

  let finalUsername = username ? username.toLowerCase().trim() : normalizedEmail.split("@")[0];
  const existingUsername = await User.findOne({ username: finalUsername });
  if (existingUsername) {
    finalUsername = `${finalUsername}_${Math.floor(1000 + Math.random() * 9000)}`;
  }

  let targetRoleId = roleId || role;
  let finalRoleName = "Staff";
  let roleDoc = null;

  if (isSuperAdmin) {
    // 1. Super Admin ONLY creates client Admin accounts. The Admin gets either the shared system
    //    "Admin" role or a per-Admin role template - and always keeps roleName "Admin".
    if (targetRoleId && mongoose.Types.ObjectId.isValid(targetRoleId)) {
      const chosen = await Role.findById(targetRoleId);
      if (chosen && !isAdminEligibleRole(chosen)) {
        throw new apiError(400, "An Admin can only be given the Admin role or a Super Admin per-Admin role");
      }
      roleDoc = chosen;
    }
    if (!roleDoc) {
      roleDoc = await Role.findOne({ roleName: new RegExp("^admin$", "i") });
    }
    if (!roleDoc) {
      // Find or create core Admin role
      roleDoc = await Role.create({
        roleName: "Admin",
        description: "Operational Administrator with full ERP business management access",
        permissions: ["all"],
        status: "Active",
      });
    }
    targetRoleId = roleDoc._id;
    finalRoleName = "Admin";
  } else {
    // 2. Regular Admin creates staff / managers (Boiler House Manager, Store Manager, etc.)
    if (targetRoleId && mongoose.Types.ObjectId.isValid(targetRoleId)) {
      roleDoc = await Role.findById(targetRoleId);
      if (!roleDoc) throw new apiError(404, "Role not found");
      assertAssignableStaffRole(req, roleDoc);
      finalRoleName = roleDoc.roleName;
    } else if (roleName) {
      finalRoleName = roleName;
    }

    if (isSystemRoleName(finalRoleName)) {
      throw new apiError(403, "Admins cannot create another Admin or Super Admin. You can only create staff / managers under your company.");
    }
  }

  // 3. Business Type Isolation
  // A poultry-only / medicine-only Admin can only create staff of that business; anything else is refused.
  // Nothing sent: the creator's own business (a single-business Admin never defaults to "both")
  const finalAssignedBusiness = (assignedBusiness || defaultBusinessFor(req)).toLowerCase().trim();
  if (!["poultry", "medicine", "both"].includes(finalAssignedBusiness)) {
    throw new apiError(400, "Invalid business type");
  }
  if (!isSuperAdmin) assertBusinessAllowed(req, finalAssignedBusiness, "business");

  const finalAdminId = isSuperAdmin ? null /* assigned to newUser._id below */ : req.user._id;

  const newUser = await User.create({
    username: finalUsername,
    name: name.trim(),
    email: normalizedEmail,
    mobile: mobile.trim(),
    password,
    role: targetRoleId && mongoose.Types.ObjectId.isValid(targetRoleId) ? targetRoleId : null,
    roleName: finalRoleName,
    warehouseId: (finalRoleName !== "Admin" && !isSuperAdmin && warehouseId && mongoose.Types.ObjectId.isValid(warehouseId)) ? warehouseId : null,
    assignedBusiness: finalAssignedBusiness,
    businessType: finalAssignedBusiness,
    profileImage: profileImage || avatar || "",
    avatar: avatar || profileImage || "",
    status,
    adminId: finalAdminId,
    createdBy: req.user ? req.user._id : null,
  });

  if (finalRoleName === "Admin" && !newUser.adminId) {
    newUser.adminId = newUser._id;
    await newUser.save();
  }

  const createdUser = await User.findById(newUser._id)
    .select("-password")
    .populate("warehouseId", "name warehouseName");
  return res.status(201).json(new apiResponse(201, "User created successfully", createdUser));
});

// PUT /api/v1/users/:id
export const updateUser = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    username,
    name,
    email,
    mobile,
    password,
    roleId,
    role,
    roleName,
    warehouseId,
    assignedBusiness,
    profileImage,
    avatar,
    status,
  } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) throw new apiError(404, "User not found");
  const targetUser = await User.findById(id);
  if (!targetUser) {
    throw new apiError(404, "User not found");
  }

  const isSuperAdmin = isSuperAdminRole(req.user);
  const isSelf = req.user && String(req.user._id) === String(targetUser._id);

  assertUserAccess(req, targetUser, "edit");

  // Nobody but Super Admin changes their own role, warehouse, business or status. The edit form
  // sends the current values back, so only a real change is refused.
  const targetRoleId = roleId || role;
  if (isSelf && !isSuperAdmin) {
    const roleChanged =
      (targetRoleId !== undefined && idStr(targetRoleId) !== idStr(targetUser.role)) ||
      (roleName !== undefined && roleName !== "" && String(roleName) !== String(targetUser.roleName));
    if (roleChanged) throw new apiError(403, "You cannot modify your own assigned role");
    if (warehouseId !== undefined && idStr(warehouseId) !== idStr(targetUser.warehouseId) && !isAdminTarget(targetUser)) {
      throw new apiError(403, "You cannot change your own assigned warehouse");
    }
    if (status !== undefined && lower(status) !== lower(targetUser.status)) {
      throw new apiError(403, "You cannot modify your own active status");
    }
    if (
      assignedBusiness !== undefined &&
      lower(assignedBusiness || "both") !== lower(targetUser.assignedBusiness || targetUser.businessType || "both")
    ) {
      throw new apiError(403, "You cannot change your own assigned business");
    }
  }

  if (name !== undefined) targetUser.name = name.trim();
  if (mobile !== undefined) targetUser.mobile = mobile.trim();
  if (assignedBusiness !== undefined && !(isSelf && !isSuperAdmin)) {
    const finalAssigned = (assignedBusiness || defaultBusinessFor(req)).toLowerCase().trim();
    if (!["poultry", "medicine", "both"].includes(finalAssigned)) {
      throw new apiError(400, "Invalid business type");
    }
    if (!isSuperAdmin) assertBusinessAllowed(req, finalAssigned, "business");
    targetUser.assignedBusiness = finalAssigned;
    targetUser.businessType = finalAssigned;
  }
  if (status !== undefined && !isSelf) {
    targetUser.status = status;
  }
  if (profileImage !== undefined) {
    targetUser.profileImage = profileImage;
    targetUser.avatar = profileImage;
  }
  if (avatar !== undefined) {
    targetUser.avatar = avatar;
    targetUser.profileImage = avatar;
  }

  if (email !== undefined && email.toLowerCase().trim() !== targetUser.email) {
    const normalizedEmail = email.toLowerCase().trim();
    const existing = await User.findOne({ email: normalizedEmail, _id: { $ne: id } });
    if (existing) {
      throw new apiError(409, "Another user already uses this email");
    }
    targetUser.email = normalizedEmail;
  }

  if (username !== undefined && username.toLowerCase().trim() !== targetUser.username) {
    const finalUsername = username.toLowerCase().trim();
    const existing = await User.findOne({ username: finalUsername, _id: { $ne: id } });
    if (existing) {
      throw new apiError(409, "Another user already uses this username");
    }
    targetUser.username = finalUsername;
  }

  // Role modification (self-changes were refused above). Re-sending the user's current role is not
  // a change, so editing a staff member's profile never re-validates the role they already hold.
  const roleUnchanged =
    targetRoleId !== undefined && targetRoleId !== "" && idStr(targetRoleId) === idStr(targetUser.role);
  if (targetRoleId !== undefined && !roleUnchanged && !(isSelf && !isSuperAdmin)) {
    if (targetRoleId && mongoose.Types.ObjectId.isValid(targetRoleId)) {
      const roleDoc = await Role.findById(targetRoleId);
      if (roleDoc) {
        if (isSuperRoleName(roleDoc.roleName) && !isSuperAdmin) {
          throw new apiError(403, "You do not have permission to promote a user to Super Admin");
        }
        if (isSuperAdmin) {
          if (isAdminTarget(targetUser)) {
            // Admin keeps roleName "Admin" whichever Admin role (system or per-Admin) is assigned
            if (!isAdminEligibleRole(roleDoc)) {
              throw new apiError(400, "An Admin can only be given the Admin role or a Super Admin per-Admin role");
            }
            targetUser.role = roleDoc._id;
            targetUser.roleName = "Admin";
          } else {
            if (roleDoc.isAdminRole) {
              throw new apiError(400, "Per-Admin roles can only be assigned to Admin users");
            }
            targetUser.role = roleDoc._id;
            targetUser.roleName = roleDoc.roleName;
          }
        } else {
          assertAssignableStaffRole(req, roleDoc);
          targetUser.role = roleDoc._id;
          targetUser.roleName = roleDoc.roleName;
        }
      }
    } else if (!isAdminTarget(targetUser)) {
      if (isSuperRoleName(roleName) && !isSuperAdmin) {
        throw new apiError(403, "You do not have permission to promote a user to Super Admin");
      }
      if (lower(roleName) === "admin" && !isSuperAdmin) {
        throw new apiError(403, "Only Super Admin can assign the Admin role");
      }
      targetUser.role = null;
      if (roleName) targetUser.roleName = roleName;
    }
  }

  if (warehouseId !== undefined && !(isSelf && !isSuperAdmin)) {
    if (targetUser.roleName === "Admin") {
      targetUser.warehouseId = null;
    } else {
      targetUser.warehouseId = warehouseId && mongoose.Types.ObjectId.isValid(warehouseId) ? warehouseId : null;
    }
  }

  if (password && password.trim().length >= 6) {
    targetUser.password = password.trim(); // Will be hashed by pre-save hook
  }

  await targetUser.save();
  const updatedUser = await User.findById(id)
    .select("-password")
    .populate("warehouseId", "name warehouseName");
  return res.status(200).json(new apiResponse(200, "User updated successfully", updatedUser));
});

// PATCH /api/v1/users/:id/status   (Super Admin / Admin only)
export const toggleUserStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw new apiError(404, "User not found");
  const targetUser = await User.findById(id);
  if (!targetUser) {
    throw new apiError(404, "User not found");
  }

  if (req.user && String(req.user._id) === String(targetUser._id)) {
    throw new apiError(400, "Cannot change your own active status");
  }

  if (isSuperTarget(targetUser)) {
    if (!isSuperAdminRole(req.user)) throw new apiError(404, "User not found");
    throw new apiError(400, "Cannot deactivate the Super Admin account");
  }
  assertUserAccess(req, targetUser, "toggle");

  const currentStatus = (targetUser.status || "active").toLowerCase();
  targetUser.status = currentStatus === "active" ? "Inactive" : "Active";
  await targetUser.save();

  return res.status(200).json(new apiResponse(200, "User status updated successfully", targetUser));
});

// DELETE /api/v1/users/:id   (Super Admin / Admin only)
export const deleteUser = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) throw new apiError(404, "User not found");
  const targetUser = await User.findById(id);
  if (!targetUser) {
    throw new apiError(404, "User not found");
  }

  // Self-deletion forbidden
  if (req.user && String(req.user._id) === String(targetUser._id)) {
    throw new apiError(400, "You cannot delete your own logged-in user account");
  }

  // Super Admin can NEVER be deleted
  if (isSuperTarget(targetUser)) {
    throw new apiError(400, "Cannot delete the Super Admin system account");
  }
  assertUserAccess(req, targetUser, "delete");

  await logDeletion(req, "User", targetUser);
  await User.findByIdAndDelete(id);
  return res.status(200).json(new apiResponse(200, "User deleted successfully", { id }));
});

// POST /api/v1/users/change-password (settings-15.png)
export const changePassword = asyncHandler(async (req, res) => {
  const { currentPassword, newPassword, confirmPassword } = req.body;

  if (!currentPassword || !newPassword) {
    throw new apiError(400, "Current password and new password are required");
  }

  if (confirmPassword && newPassword !== confirmPassword) {
    throw new apiError(400, "New password and confirm password do not match");
  }

  if (newPassword.length < 6) {
    throw new apiError(400, "New password must be at least 6 characters");
  }

  const userId = req.user?._id;
  if (!userId) {
    throw new apiError(401, "Authentication required to change password");
  }

  const user = await User.findById(userId);
  if (!user) {
    throw new apiError(404, "User account not found");
  }

  const isCurrentValid = await user.isCorrectPassword(currentPassword);
  if (!isCurrentValid) {
    throw new apiError(400, "Current password does not match");
  }

  user.password = newPassword; // Pre-save hook hashes it
  await user.save();

  return res.status(200).json(new apiResponse(200, "Password changed successfully"));
});

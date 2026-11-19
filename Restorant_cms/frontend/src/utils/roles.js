// Role detection by ROLE NAME only - the same rule as backend utils/permissionHelper.js
// (isSuperAdminRole / isAdminRole). Never detect a role from an email address.

export const roleNameOf = (user) =>
  String(user?.roleName || user?.role?.roleName || user?.role?.name || "").toLowerCase().trim();

export const isSuperAdminUser = (user) => {
  const r = roleNameOf(user);
  return r === "super admin" || r === "superadmin";
};

export const isAdminUser = (user) => roleNameOf(user) === "admin";

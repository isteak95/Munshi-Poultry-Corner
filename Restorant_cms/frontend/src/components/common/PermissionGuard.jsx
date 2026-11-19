import React from "react";
import { Navigate, Outlet } from "react-router-dom";
import usePermissions from "../../hooks/usePermissions.js";
import toast from "react-hot-toast";

let lastToastTime = 0;

export default function PermissionGuard({ permission, module, action = "view", children }) {
  const { hasPermission, can, isSuperAdmin } = usePermissions();

  let isAllowed = true;

  // Admin goes through can()/hasPermission(): All Access by default, minus anything
  // Super Admin has unchecked on the Admin role.
  if (isSuperAdmin) {
    isAllowed = true;
  } else if (module) {
    isAllowed = can(module, action);
  } else if (Array.isArray(permission)) {
    // An array = any one of these permission keys
    isAllowed = permission.some((p) => hasPermission(p));
  } else if (permission) {
    isAllowed = hasPermission(permission);
  }

  if (!isAllowed) {
    const now = Date.now();
    if (now - lastToastTime > 2000) {
      toast.error("You do not have permission to access this page or action");
      lastToastTime = now;
    }
    return <Navigate to="/dashboard" replace />;
  }

  return children ? children : <Outlet />;
}

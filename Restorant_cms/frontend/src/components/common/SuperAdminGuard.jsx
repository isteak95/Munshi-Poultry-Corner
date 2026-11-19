import React from "react";
import { Navigate, Outlet } from "react-router-dom";
import usePermissions from "../../hooks/usePermissions.js";

/**
 * Route guard for Super Admin-only pages (e.g. Deleted History / Trash Box).
 * A hard role check - there is no permission checkbox that can grant these pages to other roles.
 */
export default function SuperAdminGuard({ children }) {
  const { isSuperAdmin } = usePermissions();

  if (!isSuperAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  return children ? children : <Outlet />;
}

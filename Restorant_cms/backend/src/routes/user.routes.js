import { Router } from "express";
import { verifyJWT, checkPermission, requireAdminTier } from "../middlewares/auth.middleware.js";
import {
  getAllRoles,
  getGrantableRolePermissions,
  getRoleById,
  createRole,
  updateRole,
  toggleRoleStatus,
  deleteRole,
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  toggleUserStatus,
  deleteUser,
  changePassword,
} from "../controllers/user.controller.js";

const router = Router();

router.use(verifyJWT);

// Roles routes. Creating / editing / deleting roles is Admin / Super Admin only (hard role check):
// a Manager can never manage roles, whatever permissions their own role carries.
router.route("/roles")
  .get(checkPermission("roles", "view"), getAllRoles)
  .post(requireAdminTier, checkPermission("roles", "add"), createRole);

// Permission keys the current user personally holds (drives the Role & Permission matrix)
router.get("/roles/grantable", getGrantableRolePermissions);

router.route("/roles/:id")
  .get(checkPermission("roles", "view"), getRoleById)
  .put(requireAdminTier, checkPermission("roles", "edit"), updateRole)
  .delete(requireAdminTier, checkPermission("roles", "delete"), deleteRole);

router.route("/roles/:id/status")
  .patch(requireAdminTier, checkPermission("roles", "edit"), toggleRoleStatus);

// Change password (Available to any authenticated user for their own account)
router.route("/change-password").post(changePassword);

// Users routes. Create / delete / activate are Admin / Super Admin only. PUT stays reachable for
// Managers so they can edit their OWN profile; the controller refuses anything else.
router.route("/")
  .get(checkPermission("users", "view"), getAllUsers)
  .post(requireAdminTier, checkPermission("users", "add"), createUser);

router.route("/:id")
  .get(checkPermission("users", "view"), getUserById)
  .put(checkPermission("users", "edit"), updateUser)
  .delete(requireAdminTier, checkPermission("users", "delete"), deleteUser);

router.route("/:id/status")
  .patch(requireAdminTier, checkPermission("users", "edit"), toggleUserStatus);

export default router;

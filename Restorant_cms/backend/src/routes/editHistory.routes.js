import { Router } from "express";
import { getEditLogs, getEditLogById, deleteEditLog } from "../controllers/editHistory.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

// Edit History Section ("Edit History Section" row of the Role & Permission matrix).
// edit_history_view -> list / inspect entries, edit_history_delete -> permanently remove an entry.
// Super Admin sees every company; everyone else is scoped to their own company / warehouse
// inside the controller (same rules as the Trash Box).
router.use(verifyJWT);

router.get("/", checkPermission("edit_history", "view"), getEditLogs);
router.get("/:id", checkPermission("edit_history", "view"), getEditLogById);
router.delete("/:id", checkPermission("edit_history", "delete"), deleteEditLog);

export default router;

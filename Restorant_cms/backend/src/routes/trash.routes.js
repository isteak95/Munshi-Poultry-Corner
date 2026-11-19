import { Router } from "express";
import {
  getTrashLogs,
  getTrashLogById,
  deleteTrashLog,
  clearTrashLogs,
} from "../controllers/trash.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

// Deleted History / Trash Box ("Delete Section (Trash Box)" row of the Role & Permission matrix).
// trash_view  -> list / inspect entries, trash_delete -> permanently remove entries.
// Super Admin sees every company; everyone else is scoped to their own company / warehouse
// inside the controller.
router.use(verifyJWT);

router.get("/", checkPermission("trash", "view"), getTrashLogs);
router.delete("/", checkPermission("trash", "delete"), clearTrashLogs);
router.get("/:id", checkPermission("trash", "view"), getTrashLogById);
router.delete("/:id", checkPermission("trash", "delete"), deleteTrashLog);

export default router;

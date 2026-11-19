import { Router } from "express";
import {
  getAllAdvances,
  getNextAdvanceCode,
  getAdvanceById,
  createAdvance,
  updateAdvance,
  deleteAdvance,
} from "../controllers/advance.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.get("/next-code", checkPermission("advances", "view"), getNextAdvanceCode);
router.get("/", checkPermission("advances", "view"), getAllAdvances);
router.post("/", checkPermission("advances", "add"), createAdvance);
router.get("/:id", checkPermission("advances", "view"), getAdvanceById);
router.put("/:id", checkPermission("advances", "edit"), updateAdvance);
router.delete("/:id", checkPermission("advances", "delete"), deleteAdvance);

export default router;

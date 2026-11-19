import { Router } from "express";
import {
  getAllBigChick,
  getBigChickLines,
  getNextBigChickCode,
  getBigChickById,
  createBigChick,
  updateBigChick,
  deleteBigChick,
  payBigChickLine,
} from "../controllers/bigChick.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";
import { poultryModuleOnly } from "../utils/businessFilterHelper.js";

const router = Router();

// Big Chick is poultry-only: a medicine-only company gets 403 on every Big Chick endpoint
router.use(verifyJWT, poultryModuleOnly);

router.get("/next-code", checkPermission("big_chick", "view"), getNextBigChickCode);
router.get("/", checkPermission("big_chick", "view"), getAllBigChick);
router.get("/lines", checkPermission("big_chick", "view"), getBigChickLines);
// Memo-wise payment of one Sell List line (works together with the automatic oldest-first allocation)
router.post("/lines/pay", checkPermission("big_chick", "add"), payBigChickLine);
router.post("/", checkPermission("big_chick", "add"), createBigChick);
router.get("/:id", checkPermission("big_chick", "view"), getBigChickById);
router.put("/:id", checkPermission("big_chick", "edit"), updateBigChick);
router.delete("/:id", checkPermission("big_chick", "delete"), deleteBigChick);

export default router;

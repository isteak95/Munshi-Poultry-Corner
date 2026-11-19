import { Router } from "express";
import {
  getAllPaymentTypes,
  getPaymentTypeById,
  createPaymentType,
  updatePaymentType,
  togglePaymentTypeStatus,
  deletePaymentType,
} from "../controllers/paymentType.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

// Payment Types use their OWN permission (payment_types_*; settings_* still counts) - never the
// Cash Box (accounts_*) one. Reading the list stays open to every signed-in user: every money form
// (sale, purchase, customer / supplier payment, advance ...) needs it for its dropdown.
router.route("/")
  .get(getAllPaymentTypes)
  .post(checkPermission("payment_types", "add"), createPaymentType);

router.route("/:id")
  .get(getPaymentTypeById)
  .put(checkPermission("payment_types", "edit"), updatePaymentType)
  .delete(checkPermission("payment_types", "delete"), deletePaymentType);

router.route("/:id/status")
  .patch(checkPermission("payment_types", "edit"), togglePaymentTypeStatus);

export default router;

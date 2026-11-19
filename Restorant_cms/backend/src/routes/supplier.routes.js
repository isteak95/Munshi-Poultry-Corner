import { Router } from "express";
import {
  getAllSuppliers,
  getSupplierById,
  createSupplier,
  updateSupplier,
  toggleSupplierStatus,
  deleteSupplier,
  importSuppliers,
  paySupplierDue,
  paySupplierReturnDue,
  getSupplierPayments,
  getSupplierLedger,
  addSupplierBalance,
  withdrawSupplierBalance,
  transferSupplierBalance,
  getAllSupplierHistory,
} from "../controllers/supplier.controller.js";
import {
  updateSupplierPartyPayment,
  deleteSupplierPartyPayment,
} from "../controllers/partyTransaction.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("suppliers", "view"), getAllSuppliers)
  .post(checkPermission("suppliers", "add"), createSupplier);

router.route("/all-history")
  .get(checkPermission("suppliers", "view"), getAllSupplierHistory);

router.route("/import")
  .post(checkPermission("suppliers", "add"), importSuppliers);

// Supplier-to-Supplier balance transfer (mirrors the customer transfer)
router.route("/transfer")
  .post(checkPermission("supplier_money", "transfer"), transferSupplierBalance);

// Individual Edit / Delete of a deposit, withdraw, transfer or payment (supplier_money_*, not suppliers_*)
router.route("/payments/:paymentId")
  .put(checkPermission("supplier_money", "edit"), updateSupplierPartyPayment)
  .delete(checkPermission("supplier_money", "delete"), deleteSupplierPartyPayment);

router.route("/:id")
  .get(checkPermission("suppliers", "view"), getSupplierById)
  .put(checkPermission("suppliers", "edit"), updateSupplier)
  .delete(checkPermission("suppliers", "delete"), deleteSupplier);

router.route("/:id/status")
  .patch(checkPermission("suppliers", "edit"), toggleSupplierStatus);

router.route("/:id/add-balance")
  .post(checkPermission("supplier_money", "add"), addSupplierBalance);

router.route("/:id/withdraw")
  .post(checkPermission("supplier_money", "withdraw"), withdrawSupplierBalance);

router.route("/:id/pay-due")
  .post(checkPermission("supplier_money", "pay"), paySupplierDue);

router.route("/:id/pay-return-due")
  .post(checkPermission("supplier_money", "receive"), paySupplierReturnDue);

router.route("/:id/payments")
  .get(checkPermission("suppliers", "view"), getSupplierPayments);

router.route("/:id/ledger")
  .get(checkPermission("suppliers", "view"), getSupplierLedger);

export default router;

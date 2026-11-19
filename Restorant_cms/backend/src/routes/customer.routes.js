import { Router } from "express";
import {
  getAllCustomers,
  getCustomerById,
  createCustomer,
  updateCustomer,
  toggleCustomerStatus,
  deleteCustomer,
  importCustomers,
  receiveCustomerDue,
  payCustomerReturnDue,
  getCustomerPayments,
  getCustomerLedger,
  addCustomerBalance,
  applyCustomerDiscount,
  withdrawCustomerBalance,
  transferCustomerBalance,
  getAllCustomerHistory,
} from "../controllers/customer.controller.js";
import {
  updateCustomerPartyPayment,
  deleteCustomerPartyPayment,
  getCustomerDiscounts,
} from "../controllers/partyTransaction.controller.js";
import { verifyJWT, checkPermission } from "../middlewares/auth.middleware.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .get(checkPermission("customers", "view"), getAllCustomers)
  .post(checkPermission("customers", "add"), createCustomer);

router.route("/all-history")
  .get(checkPermission("customers", "view"), getAllCustomerHistory);

// Customer money entries use their own permission keys (customer_money_*), not customers_*
router.route("/transfer")
  .post(checkPermission("customer_money", "transfer"), transferCustomerBalance);

router.route("/import")
  .post(checkPermission("customers", "add"), importCustomers);

// Overall Discount list (each discount individually editable / deletable)
router.route("/discounts")
  .get(checkPermission("customers", "view"), getCustomerDiscounts);

// Individual Edit / Delete of a deposit, withdraw, transfer, discount or receipt
router.route("/payments/:paymentId")
  .put(checkPermission("customer_money", "edit"), updateCustomerPartyPayment)
  .delete(checkPermission("customer_money", "delete"), deleteCustomerPartyPayment);

router.route("/:id")
  .get(checkPermission("customers", "view"), getCustomerById)
  .put(checkPermission("customers", "edit"), updateCustomer)
  .delete(checkPermission("customers", "delete"), deleteCustomer);

router.route("/:id/status")
  .patch(checkPermission("customers", "edit"), toggleCustomerStatus);

router.route("/:id/add-balance")
  .post(checkPermission("customer_money", "add"), addCustomerBalance);

router.route("/:id/discount")
  .post(checkPermission("customer_money", "discount"), applyCustomerDiscount);

router.route("/:id/withdraw")
  .post(checkPermission("customer_money", "withdraw"), withdrawCustomerBalance);

router.route("/:id/receive-due")
  .post(checkPermission("customer_money", "receive"), receiveCustomerDue);

router.route("/:id/pay-return-due")
  .post(checkPermission("customer_money", "pay"), payCustomerReturnDue);

router.route("/:id/payments")
  .get(checkPermission("customers", "view"), getCustomerPayments);

router.route("/:id/ledger")
  .get(checkPermission("customers", "view"), getCustomerLedger);

export default router;

import { Router } from "express";
import {
  getAllAccounts,
  getNextAccountNumber,
  getAccountById,
  createAccount,
  updateAccount,
  deleteAccount,
  getAccountBook,
  getAllTransfers,
  getNextTransferCode,
  createTransfer,
  updateTransfer,
  deleteTransfer,
  getAllDeposits,
  getNextDepositCode,
  createDeposit,
  updateDeposit,
  deleteDeposit,
  getAllWithdrawals,
  getNextWithdrawalCode,
  createWithdrawal,
  updateWithdrawal,
  deleteWithdrawal,
  getCashTransactions,
  linkAccountToTransaction,
} from "../controllers/account.controller.js";
import { verifyJWT, checkPermission, businessNeutral } from "../middlewares/auth.middleware.js";

const router = Router();

// Cashboxes and cash documents are business-neutral (no Poultry / Medicine write restriction, always
// stored as "both"); then protect all routes with auth
router.use(businessNeutral);
router.use(verifyJWT);

// ==========================================
// Money Transfers Routes
// ==========================================
router.get("/transfers", checkPermission("money_transfers", "view"), getAllTransfers);
router.get("/transfers/next-code", checkPermission("money_transfers", "view"), getNextTransferCode);
router.post("/transfers", checkPermission("money_transfers", "add"), createTransfer);
router.put("/transfers/:id", checkPermission("money_transfers", "edit"), updateTransfer);
router.delete("/transfers/:id", checkPermission("money_transfers", "delete"), deleteTransfer);

// ==========================================
// Money Deposits Routes
// ==========================================
router.get("/deposits", checkPermission("deposits", "view"), getAllDeposits);
router.get("/deposits/next-code", checkPermission("deposits", "view"), getNextDepositCode);
router.post("/deposits", checkPermission("deposits", "add"), createDeposit);
router.put("/deposits/:id", checkPermission("deposits", "edit"), updateDeposit);
router.delete("/deposits/:id", checkPermission("deposits", "delete"), deleteDeposit);

// ==========================================
// Money Withdrawals Routes (Owner Drawings)
// ==========================================
router.get("/withdrawals", checkPermission("accounts", "view"), getAllWithdrawals);
router.get("/withdrawals/next-code", checkPermission("accounts", "view"), getNextWithdrawalCode);
router.post("/withdrawals", checkPermission("accounts", "add"), createWithdrawal);
router.put("/withdrawals/:id", checkPermission("accounts", "edit"), updateWithdrawal);
router.delete("/withdrawals/:id", checkPermission("accounts", "delete"), deleteWithdrawal);

// ==========================================
// Cash Transactions Routes
// ==========================================
router.get("/cash-transactions", checkPermission("accounts", "view"), getCashTransactions);
router.patch("/cash-transactions/link-account", checkPermission("accounts", "edit"), linkAccountToTransaction);

// ==========================================
// Accounts CRUD & Book Routes
// ==========================================
router.get("/", checkPermission("accounts", "view"), getAllAccounts);
router.get("/next-number", checkPermission("accounts", "view"), getNextAccountNumber);
router.post("/", checkPermission("accounts", "add"), createAccount);
router.get("/:id", checkPermission("accounts", "view"), getAccountById);
router.put("/:id", checkPermission("accounts", "edit"), updateAccount);
router.delete("/:id", checkPermission("accounts", "delete"), deleteAccount);
router.get("/:id/book", checkPermission("accounts", "view"), getAccountBook);

export default router;

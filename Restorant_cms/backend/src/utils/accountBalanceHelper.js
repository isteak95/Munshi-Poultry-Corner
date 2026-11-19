import mongoose from "mongoose";
import { Account } from "../models/account.model.js";
import { apiError } from "./apiError.js";
import { scoped, warehouseOf, resolveOwner } from "./access.js";

/** Cashboxes the user may use: their company's (Manager: own warehouse + company-wide ones). */
const ACCOUNT_SCOPE = { companyWide: true };
const withScope = (req, cond) => (req ? scoped(req, cond, ACCOUNT_SCOPE) : cond);

/**
 * The cashbox of a warehouse (the warehouse's company only, never another warehouse's cashbox):
 *  1. an Active Account bound to exactly this warehouse
 *  2. otherwise a company-wide Active Account (no warehouse) of the warehouse's company (never
 *     rebound automatically - stored data changes only through an explicit edit or the data fix)
 * Returns null when neither exists.
 */
export const resolveCashboxForWarehouse = async (req, warehouseId) => {
  const wid = warehouseId || warehouseOf(req);
  if (!wid) return null;
  const owner = await resolveOwner(req, wid);
  const exact = await Account.findOne({ adminId: owner.adminId, warehouseId: owner.warehouseId, status: "Active" });
  if (exact) return exact;
  return Account.findOne({
    adminId: owner.adminId,
    status: "Active",
    $or: [{ warehouseId: null }, { warehouseId: { $exists: false } }],
  });
};

/**
 * Record an account balance change for financial transactions.
 *
 * The cashbox is the one the user picked (it must be usable by the user AND belong to the
 * transaction's warehouse, or be a company-wide cashbox of the same company), otherwise the
 * warehouse's own cashbox (resolveCashboxForWarehouse). A transaction never moves another
 * warehouse's or another company's money.
 *
 * @param {Object} params
 * @param {Object} [params.req]
 * @param {string|ObjectId} [params.accountId]
 * @param {string} [params.accountName]
 * @param {number} params.amount
 * @param {"In"|"Out"} params.direction - "In" adds to balance, "Out" deducts
 * @param {string|ObjectId} [params.warehouseId] - the transaction's warehouse
 * @returns {Promise<{ accountId: ObjectId|null, accountName: string }>}
 */
export const recordAccountTransaction = async ({
  req = null,
  accountId,
  accountName,
  amount,
  direction = "In",
  warehouseId = null,
}) => {
  const numericAmount = Number(amount) || 0;
  if (numericAmount <= 0) {
    return { accountId: null, accountName: accountName || "Cash Counter" };
  }

  const wid = warehouseId || (req ? warehouseOf(req) : null);
  const hasWarehouse = Boolean(wid && mongoose.Types.ObjectId.isValid(String(wid)));
  let account = null;

  // 1. The account the user explicitly picked
  if (accountId && mongoose.Types.ObjectId.isValid(String(accountId))) {
    account = await Account.findOne(withScope(req, { _id: accountId, status: "Active" }));
    if (!account) throw new apiError(404, "ক্যাশবক্স পাওয়া যায়নি বা আপনার অ্যাক্সেস নেই। (Cashbox not found or not accessible.)");
  } else if (accountName && accountName.trim() && req) {
    account = await Account.findOne(withScope(req, { accountName: accountName.trim(), status: "Active" }));
  }

  if (account && hasWarehouse) {
    const owner = await resolveOwner(req, wid);
    if (String(account.adminId || "") !== String(owner.adminId)) {
      throw new apiError(400, `"${account.accountName}" ক্যাশবক্সটি এই গুদামের কোম্পানির নয়। (This cashbox belongs to another company.)`);
    }
    if (account.warehouseId && String(account.warehouseId) !== String(owner.warehouseId)) {
      throw new apiError(400, `"${account.accountName}" অন্য গুদামের ক্যাশবক্স। (This cashbox belongs to another warehouse than "${owner.warehouseName}".)`);
    }
  }

  // 2. The warehouse's own cashbox
  if (!account && req && hasWarehouse) {
    account = await resolveCashboxForWarehouse(req, wid);
  } else if (!account && !req && hasWarehouse) {
    // Callers without a request context (scripts): warehouse-bound lookup only
    account = await Account.findOne({ warehouseId: wid, status: "Active" }).sort({ createdAt: 1 });
  }

  if (!account) {
    if (hasWarehouse) {
      throw new apiError(
        400,
        "এই গুদামের কোনো সক্রিয় ক্যাশবক্স/অ্যাকাউন্ট নেই। প্রথমে একটি অ্যাকাউন্ট তৈরি করুন। (This warehouse has no active Account/Cashbox. Please create one first.)"
      );
    }
    return { accountId: null, accountName: accountName || "Cash Counter" };
  }

  if (direction === "Out" && (account.currentBalance || 0) + 1e-9 < numericAmount) {
    throw new apiError(
      400,
      `ক্যাশবক্সে পর্যাপ্ত ব্যালেন্স নেই (${account.accountName}: ${account.currentBalance || 0})। (Insufficient cashbox balance)`
    );
  }

  await Account.findByIdAndUpdate(account._id, {
    $inc: { currentBalance: direction === "In" ? numericAmount : -numericAmount },
  });

  return { accountId: account._id, accountName: account.accountName };
};

/**
 * Reverse an account balance change when a payment is deleted or rolled back.
 */
export const reverseAccountTransaction = async ({
  req = null,
  accountId,
  accountName,
  amount,
  direction = "In",
  session = null,
  // The memo's own company / warehouse: a name-only payment is reversed ONLY on a cashbox of that
  // warehouse (or a company-wide cashbox of that company) - never a same-named cashbox elsewhere.
  warehouseId = null,
  adminId = null,
}) => {
  const numericAmount = Number(amount) || 0;
  if (numericAmount <= 0) return;

  const queryOptions = session ? { session } : {};
  let account = null;
  if (accountId && mongoose.Types.ObjectId.isValid(accountId)) {
    account = await Account.findById(accountId, null, queryOptions);
  } else if (accountName && accountName.trim()) {
    const cond = { accountName: accountName.trim() };
    if (adminId && mongoose.Types.ObjectId.isValid(String(adminId))) cond.adminId = adminId;
    if (warehouseId && mongoose.Types.ObjectId.isValid(String(warehouseId))) {
      cond.$or = [{ warehouseId }, { warehouseId: null }, { warehouseId: { $exists: false } }];
    }
    account = await Account.findOne(req ? withScope(req, cond) : cond, null, queryOptions);
  }

  // No guessing: only the cashbox the original transaction used is reversed (never "any" cashbox,
  // which could belong to another warehouse)

  if (account) {
    // Reverse direction
    const delta = direction === "In" ? -numericAmount : numericAmount;
    await Account.findByIdAndUpdate(
      account._id,
      { $inc: { currentBalance: delta } },
      queryOptions
    );
  }
};

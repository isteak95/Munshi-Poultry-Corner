import mongoose from "mongoose";
import { TrashLog } from "../models/trashLog.model.js";
import { companyOf } from "./access.js";

/**
 * Deleted History / Trash Box helper.
 *
 * logDeletion() stores a snapshot of a record right before it is deleted. It is purely additive:
 * it never changes the record, never touches stock / ledger / cashbox, and NEVER throws - a failed
 * log write is reported on the console and the delete carries on exactly as before.
 */

// Shared with editHelper.js (Edit History) - keep both logs describing records the same way.
// First non-empty field wins (most specific code first: a Big Chick voucher also carries a salesCode)
export const CODE_FIELDS = [
  "bigChickCode",
  "advanceCode",
  "expenseCode",
  "quotationCode",
  "returnCode",
  "salesCode",
  "purchaseCode",
  "paymentCode",
  "depositCode",
  "withdrawalCode",
  "transferCode",
  "adjustmentCode",
  "customerCode",
  "supplierCode",
  "itemCode",
  "serviceCode",
  "categoryCode",
  "accountNumber",
  "code",
  "referenceNo",
];
export const TITLE_FIELDS = ["name", "itemName", "serviceName", "accountName", "roleName", "templateName", "username", "expenseFor"];
export const PARTY_FIELDS = ["customerName", "supplierName", "partyName", "recipientName", "sourceName"];
export const AMOUNT_FIELDS = ["grandTotal", "amount", "totalAmount"];
const SECRET_FIELDS = ["password", "refreshToken", "accessToken", "resetPasswordToken"];

export const pick = (obj, fields) => {
  for (const f of fields) {
    const v = obj?.[f];
    if (v !== undefined && v !== null && String(v).trim() !== "") return v;
  }
  return undefined;
};

export const idOf = (v) => {
  if (!v) return "";
  const raw = v._id || v;
  return mongoose.Types.ObjectId.isValid(String(raw)) ? String(raw) : "";
};

// Plain JSON copy (ObjectIds -> strings, Dates -> ISO strings), without credentials
export const toSnapshot = (doc) => {
  const plain = doc?.toObject ? doc.toObject({ virtuals: false }) : doc;
  const json = JSON.parse(JSON.stringify(plain ?? {}));
  for (const f of SECRET_FIELDS) delete json[f];
  return json;
};

const warehouseNameById = async (id) => {
  const wid = idOf(id);
  const Warehouse = mongoose.models.Warehouse;
  if (!wid || !Warehouse) return "";
  const wh = await Warehouse.findById(wid).select("name warehouseName").lean();
  return wh?.name || wh?.warehouseName || "";
};

// "Main Godown", or "Godown A → Godown B" for transfers
export const resolveWarehouseName = async (src) => {
  if (!src) return "";
  if (src.fromWarehouseId || src.toWarehouseId || src.fromWarehouseName || src.toWarehouseName) {
    const from = src.fromWarehouseName || (await warehouseNameById(src.fromWarehouseId));
    const to = src.toWarehouseName || (await warehouseNameById(src.toWarehouseId));
    return [from, to].filter(Boolean).join(" → ");
  }
  if (src.warehouseName) return src.warehouseName;
  if (src.warehouseId?.name) return src.warehouseId.name;
  return warehouseNameById(src.warehouseId);
};

/**
 * @param {Object} req        Express request (req.user = who is deleting)
 * @param {string} moduleName Human module label, e.g. "Sale", "Customer", "Purchase Payment"
 * @param {Object} doc        The record about to be deleted (mongoose document, sub-document or plain object)
 * @param {Object} [opts]
 *   - parent / parentCode: for a payment removed from an invoice - the invoice it belonged to
 *   - code, title, partyName, amount, warehouseName: explicit values overriding the automatic ones
 * @returns {Promise<Object|null>} the TrashLog entry, or null if logging failed
 */
export const logDeletion = async (req, moduleName, doc, opts = {}) => {
  try {
    if (!doc) return null;
    const snapshot = toSnapshot(doc);
    const parent = opts.parent ? toSnapshot(opts.parent) : null;
    const parentCode = opts.parentCode || (parent ? pick(parent, CODE_FIELDS) : "") || "";
    const src = parent || snapshot; // context (party / warehouse / company) comes from the invoice for payments

    if (parent) {
      snapshot._parent = {
        id: parent._id || "",
        code: parentCode,
        partyName: pick(parent, PARTY_FIELDS) || "",
        grandTotal: parent.grandTotal ?? null,
        paidAmount: parent.paidAmount ?? null,
        dueAmount: parent.dueAmount ?? null,
      };
    }

    const code = opts.code ?? pick(snapshot, CODE_FIELDS) ?? parentCode;
    const title =
      opts.title ??
      (parent ? `Payment on ${parentCode}`.trim() : pick(snapshot, TITLE_FIELDS)) ??
      pick(snapshot, PARTY_FIELDS) ??
      "";
    const amountRaw = opts.amount ?? pick(snapshot, AMOUNT_FIELDS);
    const amount = amountRaw === undefined || isNaN(Number(amountRaw)) ? null : Number(amountRaw);

    let warehouseName = opts.warehouseName || "";
    if (!warehouseName) {
      try {
        warehouseName = await resolveWarehouseName(src);
      } catch {
        warehouseName = "";
      }
    }

    const user = req?.user || {};
    // Company + warehouse of the deleted record (ONE rule: the audit list is filtered by them)
    const adminId = idOf(src.adminId) || idOf(companyOf(req)) || "";

    return await TrashLog.create({
      module: moduleName,
      recordId: String(snapshot._id || ""),
      code: String(code || ""),
      title: String(title || ""),
      partyName: String(opts.partyName ?? pick(src, PARTY_FIELDS) ?? ""),
      amount,
      warehouseId: idOf(src.warehouseId) || idOf(src.fromWarehouseId),
      warehouseName,
      businessType: String(src.businessType || ""),
      adminId: adminId || null,
      snapshot,
      deletedBy: user._id || null,
      deletedByName: user.name || user.username || user.email || "",
      deletedByRole: user.roleName || user.role?.roleName || "",
      deletedByEmail: user.email || "",
      deletedAt: new Date(),
    });
  } catch (err) {
    console.error(`[TrashLog] Could not log deleted ${moduleName}:`, err?.message || err);
    return null;
  }
};

/**
 * Removes the trash entry of a record whose delete was rolled back (so the Trash Box never lists
 * something that still exists). Never throws.
 */
export const discardDeletionLog = async (moduleName, recordId) => {
  try {
    if (!recordId) return;
    await TrashLog.deleteMany({ module: moduleName, recordId: String(recordId) });
  } catch (err) {
    console.error(`[TrashLog] Could not discard ${moduleName} log:`, err?.message || err);
  }
};

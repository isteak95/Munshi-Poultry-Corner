import mongoose from "mongoose";
import { apiError } from "./apiError.js";
import { Warehouse } from "../models/warehouse.model.js";
import { Item } from "../models/item.model.js";

/**
 * ONE access rule for the whole ERP (warehouse ownership + visibility).
 *
 *  Ownership (writes) - resolveOwner / resolveCompany / ownerFields
 *    Every record belongs to ONE company (adminId) and, when it is warehouse-bound, to ONE warehouse.
 *    The company is ALWAYS the company that owns the selected warehouse - for every role, the
 *    Super Admin included - so no record is ever saved with adminId = null.
 *    A Manager can only use their own (single) warehouse.
 *
 *  Visibility (reads) - visibilityFilter / scoped / findVisible
 *    Super Admin : everything (optional ?adminId= company filter and warehouse filter)
 *    Admin       : everything of their company (optional warehouse filter)
 *    Manager     : their company AND their warehouse. Never "who created it".
 *                  A Manager asking for another warehouse still only gets their own.
 */

const lower = (v) => String(v || "").trim().toLowerCase();
const isValidId = (v) => Boolean(v) && mongoose.Types.ObjectId.isValid(String(v?._id || v));
const idString = (v) => (v ? String(v._id || v) : "");

/** "super" | "admin" | "manager" (Manager / Staff / any other role) */
export const roleOf = (user) => {
  const r = lower(user?.roleName || user?.role?.roleName);
  if (r === "super admin" || r === "superadmin") return "super";
  if (r === "admin") return "admin";
  return "manager";
};
export const isSuperAdminUser = (user) => Boolean(user) && roleOf(user) === "super";
export const isAdminUser = (user) => Boolean(user) && roleOf(user) === "admin";

/** The company (Admin user id) the signed-in user works for. Super Admin: null (all companies). */
export const companyOf = (req) => {
  const user = req?.user;
  if (!user) return null;
  const role = roleOf(user);
  if (role === "super") return null;
  if (role === "admin") return user._id;
  return req.companyAdminId || user.adminId || null;
};

/** The one warehouse a Manager / Staff is bound to (string), null for Admin / Super Admin. */
export const warehouseOf = (req) => {
  const user = req?.user;
  if (!user || roleOf(user) !== "manager") return null;
  const wh = req.assignedWarehouseId || user.warehouseId?._id || user.warehouseId;
  return isValidId(wh) ? String(wh) : null;
};

/** ObjectId and string forms, so ObjectId- and String-typed fields both match. */
const bothForms = (id) => {
  const s = idString(id);
  return isValidId(s) ? [new mongoose.Types.ObjectId(s), s] : [s];
};

/** A filter that matches nothing (e.g. a Manager without a warehouse asking for warehouse data). */
export const NOTHING = Object.freeze({ _id: { $in: [] } });

/**
 * THE visibility rule. Returns a MongoDB filter ({} = no restriction).
 *
 * @param {Object} req
 * @param {Object} [o]
 * @param {"warehouse"|"company"} [o.scope="warehouse"] company = shared company master data
 *        (categories, brands, units, products catalog ...): company only, no warehouse condition.
 * @param {string[]} [o.fields=["warehouseId"]] warehouse field(s) of the document (any may match)
 * @param {boolean} [o.companyWide=false] Manager also sees company documents with NO warehouse
 *        (company-wide cashboxes)
 * @param {string} [o.warehouseId] warehouse filter requested by an Admin / Super Admin (ignored for a
 *        Manager, who is always locked to their own warehouse)
 * @param {string} [o.companyField="adminId"]
 */
export const visibilityFilter = (req, o = {}) => {
  const { scope = "warehouse", fields = ["warehouseId"], companyWide = false, warehouseId = null, companyField = "adminId" } = o;
  const user = req?.user;
  if (!user) return NOTHING;
  const role = roleOf(user);
  const conds = [];

  if (role === "super") {
    const q = req.query?.adminId;
    if (isValidId(q)) conds.push({ [companyField]: { $in: bothForms(q) } });
  } else {
    const company = companyOf(req);
    if (!company) return NOTHING;
    conds.push({ [companyField]: { $in: bothForms(company) } });
  }

  if (scope === "warehouse") {
    let wh = null;
    if (role === "manager") {
      wh = warehouseOf(req);
      if (!wh) return NOTHING;
    } else if (isValidId(warehouseId)) {
      wh = idString(warehouseId);
    }
    if (wh) {
      const ors = fields.map((f) => ({ [f]: { $in: bothForms(wh) } }));
      if (companyWide) for (const f of fields) ors.push({ [f]: null });
      conds.push(ors.length === 1 ? ors[0] : { $or: ors });
    }
  }

  if (!conds.length) return {};
  return conds.length === 1 ? conds[0] : { $and: conds };
};

/** query AND the visibility rule */
export const scoped = (req, query = {}, o = {}) => {
  const vis = visibilityFilter(req, o);
  const hasQuery = query && Object.keys(query).length > 0;
  const hasVis = Object.keys(vis).length > 0;
  if (hasQuery && hasVis) return { $and: [query, vis] };
  return hasVis ? vis : query || {};
};

/** Model.findOne(_id AND visibility) - returns the Mongoose query (await it). */
export const findVisible = (req, Model, id, o = {}) => {
  if (!isValidId(id)) return Model.findOne(NOTHING);
  return Model.findOne(scoped(req, { _id: id }, o));
};

/**
 * Ownership of a NEW or MOVED warehouse-bound record.
 *  - Manager: always their own warehouse (another one -> 403)
 *  - Admin: a warehouse of their company
 *  - Super Admin: any warehouse - but one MUST be chosen
 * The company is the warehouse's company for everyone.
 * @returns {{ warehouseId, warehouseName, adminId, warehouse }}
 */
export const resolveOwner = async (req, warehouseId) => {
  const role = roleOf(req?.user);
  let wid = isValidId(warehouseId) ? idString(warehouseId) : null;
  if (role === "manager") {
    const own = warehouseOf(req);
    if (!own) throw new apiError(403, "আপনার কোনো গুদাম নির্ধারিত নেই। (No warehouse is assigned to you.)");
    if (wid && wid !== own) {
      throw new apiError(403, "আপনি শুধু নিজের গুদামের জন্য কাজ করতে পারবেন। (You can only work in your own warehouse.)");
    }
    wid = own;
  }
  if (!wid) throw new apiError(400, "গুদাম নির্বাচন করা আবশ্যক। (Warehouse is required.)");

  const wh = await Warehouse.findById(wid).select("name warehouseName adminId status").lean();
  if (!wh) throw new apiError(404, "Warehouse not found");
  if (!wh.adminId) {
    throw new apiError(400, `"${wh.name || wh.warehouseName}" গুদামটি কোনো কোম্পানির নয়। (This warehouse has no company.)`);
  }
  const company = companyOf(req);
  if (role !== "super" && String(wh.adminId) !== String(company)) {
    throw new apiError(403, "এই গুদামটি আপনার কোম্পানির নয়। (This warehouse belongs to another company.)");
  }
  return { warehouseId: wh._id, warehouseName: wh.name || wh.warehouseName || "", adminId: wh.adminId, warehouse: wh };
};

/**
 * Company of a NEW company-level record (categories, brands, units, cashboxes without a warehouse...).
 * Admin -> self, Manager -> their company, Super Admin -> the company of the chosen warehouse or the
 * chosen company (adminId of an Admin user). Never null.
 */
export const resolveCompany = async (req, { warehouseId = null, adminId = null } = {}) => {
  const role = roleOf(req?.user);
  if (role !== "super") {
    const company = companyOf(req);
    if (!company) throw new apiError(403, "আপনার কোম্পানি পাওয়া যায়নি। (Your company could not be resolved.)");
    return company;
  }
  if (isValidId(warehouseId)) return (await resolveOwner(req, warehouseId)).adminId;
  if (isValidId(adminId)) {
    const User = mongoose.models.User;
    const admin = User ? await User.findById(idString(adminId)).select("roleName").lean() : null;
    if (admin && roleOf(admin) === "admin") return admin._id;
  }
  throw new apiError(400, "কোম্পানি / গুদাম নির্বাচন করা আবশ্যক। (Select the company or warehouse.)");
};

/**
 * A record saved before the ownership rule (adminId = null) cannot be changed, paid or deleted until
 * the data-fix script has given it a company: one clear 409 instead of a failure halfway through.
 */
export const assertOwned = (doc, label = "Record") => {
  if (doc && !doc.adminId) {
    throw new apiError(
      409,
      `এই ${label} রেকর্ডটির কোম্পানি নির্ধারিত নেই; ডেটা ঠিক (data-fix) না হওয়া পর্যন্ত এটি পরিবর্তন বা ডিলিট করা যাবে না। (This ${label} has no company yet - it cannot be changed or deleted until the data fix has run.)`
    );
  }
};

/** A new warehouse-bound record: data + its company, warehouse and creator */
export const withOwner = (req, owner, data = {}) => ({
  ...data,
  adminId: owner.adminId,
  warehouseId: owner.warehouseId,
  warehouseName: data.warehouseName || owner.warehouseName || "",
  createdBy: req?.user?._id || null,
});

/** A new company-level record (master data): data + its company and creator */
export const withCompany = (req, adminId, data = {}) => ({ ...data, adminId, createdBy: req?.user?._id || null });

/**
 * D3: a party (Customer / Supplier / Big Chick Buyer) of warehouse A can never be used on a
 * memo / voucher / payment of warehouse B.
 */
export const assertPartyWarehouse = (party, owner, label = "Party") => {
  const name = party?.name || party?.customerName || party?.supplierName || label;
  if (!party?.warehouseId) {
    throw new apiError(
      400,
      `"${name}" এর কোনো গুদাম নির্ধারিত নেই। আগে ${label} এডিট করে গুদাম নির্বাচন করুন। (${label} "${name}" has no warehouse yet - edit it and set its warehouse first.)`
    );
  }
  if (String(party.warehouseId?._id || party.warehouseId) !== String(owner.warehouseId)) {
    throw new apiError(
      400,
      `"${name}" অন্য গুদামের ${label}, এই গুদামে ব্যবহার করা যাবে না। (${label} "${name}" belongs to another warehouse than "${owner.warehouseName}".)`
    );
  }
};

/** Ownership of party money (receipt, Add / Withdraw, discount, advance): the party's own warehouse. */
export const resolvePartyOwner = async (req, party, label = "Party") => {
  assertOwned(party, label);
  if (!party?.warehouseId) assertPartyWarehouse(party, { warehouseId: null }, label);
  const owner = await resolveOwner(req, party.warehouseId);
  if (String(owner.adminId) !== String(party.adminId)) {
    throw new apiError(400, `${label} এবং তার গুদাম ভিন্ন কোম্পানির। (${label} and its warehouse belong to different companies.)`);
  }
  return owner;
};

/** Every product line of a memo must be a product of the memo's company (never another company's). */
export const assertItemsOfCompany = async (lines, adminId) => {
  const ids = [...new Set((lines || []).map((l) => idString(l?.itemId)).filter(isValidId))];
  if (!ids.length) return;
  const found = await Item.countDocuments({ _id: { $in: ids }, adminId });
  if (found !== ids.length) {
    throw new apiError(400, "এক বা একাধিক পণ্য এই কোম্পানির নয়। (One or more products belong to another company.)");
  }
};

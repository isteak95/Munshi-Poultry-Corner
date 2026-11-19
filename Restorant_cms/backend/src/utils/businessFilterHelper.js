import { Item } from "../models/item.model.js";
import { Category } from "../models/category.model.js";
import mongoose from "mongoose";
import { apiError } from "./apiError.js";

/**
 * Top-navbar business filter (Poultry / Medicine / All Business).
 *
 * Documents (sales, purchases, returns, quotations) used to be filtered ONLY by the `businessType`
 * saved on the memo. Many memos were saved as "poultry" (the default) although every line was a
 * Medicine product, so the Medicine tab showed "0 invoices".
 *
 * A product's business is decided by its CATEGORY first (category name pattern, then the category's
 * own businessType), then by the product's businessType. A document belongs to business B when
 *   - at least one of its lines is a B product (or its saved line category says B), OR
 *   - it was saved as B / "both" AND none of its lines belongs to another business.
 */

export const BUSINESS_TYPES = ["poultry", "medicine"];

// Category-name patterns (English + Bangla spellings in use)
export const BUSINESS_CATEGORY_PATTERNS = {
  // m[ei]dicin also catches the misspelt "Midicin" / "Midicine" categories in use
  medicine: /m[ei]dicin|ঔষধ|ওষুধ|ঔষুধ|ওষধ|vaccine|ভ্যাকসিন|টিকা|vitamin|ভিটামিন|antibiotic|vet/i,
  poultry: /poultry|পোল্ট্রি|feed|ফিড|খাদ্য|chick|বাচ্চা|মুরগ|মোরগ|bird|broiler|ব্রয়লার|layer|লেয়ার|sonali|সোনালী|egg|ডিম/i,
};

const otherBusiness = (biz) => (biz === "medicine" ? "poultry" : "medicine");

const businessOfCategory = (cat) => {
  if (!cat) return null;
  const name = String(cat.name || "");
  if (BUSINESS_CATEGORY_PATTERNS.medicine.test(name)) return "medicine";
  if (BUSINESS_CATEGORY_PATTERNS.poultry.test(name)) return "poultry";
  if (BUSINESS_TYPES.includes(cat.businessType)) return cat.businessType;
  return null;
};

/** Resolve product ids per business: { poultry: ObjectId[], medicine: ObjectId[] } */
export const resolveBusinessItemIds = async () => {
  const [categories, items] = await Promise.all([
    Category.find({}).select("name businessType").lean(),
    Item.find({}).select("businessType categoryId").lean(),
  ]);
  const catBiz = new Map(categories.map((c) => [String(c._id), businessOfCategory(c)]));
  const out = { poultry: [], medicine: [] };
  for (const it of items) {
    const biz =
      (it.categoryId && catBiz.get(String(it.categoryId))) ||
      (BUSINESS_TYPES.includes(it.businessType) ? it.businessType : null);
    if (biz) out[biz].push(it._id);
  }
  return out;
};

/** Mongo condition: "this line belongs to business biz" (used inside $elemMatch) */
const lineMatch = (biz, ids, { itemIdField, categoryNameField, babyChickField }) => {
  const ors = [{ [categoryNameField]: BUSINESS_CATEGORY_PATTERNS[biz] }];
  if (ids.length) ors.push({ [itemIdField]: { $in: ids } });
  if (biz === "poultry" && babyChickField) ors.push({ [babyChickField]: true });
  return { $or: ors };
};

/**
 * Build the business condition for a document collection with an items array.
 * Returns null for "all" / empty (no filtering).
 */
export const buildBusinessDocCondition = async (
  business,
  {
    itemsField = "items",
    itemIdField = "itemId",
    categoryNameField = "categoryName",
    babyChickField = "isBabyChick",
    businessField = "businessType",
  } = {}
) => {
  const biz = String(business || "").toLowerCase();
  if (!BUSINESS_TYPES.includes(biz)) return null;
  const ids = await resolveBusinessItemIds();
  const other = otherBusiness(biz);
  const opts = { itemIdField, categoryNameField, babyChickField };
  return {
    $or: [
      { [itemsField]: { $elemMatch: lineMatch(biz, ids[biz], opts) } },
      {
        [businessField]: { $in: [biz, "both"] },
        [itemsField]: { $not: { $elemMatch: lineMatch(other, ids[other], opts) } },
      },
    ],
  };
};

/** Item master list: an item belongs to biz by its category first, then its own businessType. */
export const buildBusinessItemCondition = async (business) => {
  const biz = String(business || "").toLowerCase();
  if (!BUSINESS_TYPES.includes(biz)) return null;
  const ids = await resolveBusinessItemIds();
  const other = otherBusiness(biz);
  return {
    $or: [
      { _id: { $in: ids[biz] } },
      { businessType: "both", _id: { $nin: ids[other] } },
    ],
  };
};

// ───────────────────────── one rule for the whole app ─────────────────────────
//
// requestBusiness(req)          which business the request is about: "poultry" | "medicine" | "all"
//                               (a user locked to one business ALWAYS gets that one - the auth
//                               middleware sets req.businessLocked; ?businessType= can never bypass it)
// businessFieldCondition(biz)   plain documents (parties, payments, expenses, advances, accounts, logs):
//                               saved businessType is biz or "both" (shared by both businesses)
// buildBusinessDocCondition()   memos with product lines (sale / purchase / returns / quotation)
// buildBusinessItemCondition()  products (category first)
// Every list, report, history and the dashboard use these, so their numbers always agree.

/**
 * Business values a user may SAVE, from their effective business scope:
 *   "poultry" / "medicine" -> only that one; "both" / "all" (Super Admin) -> every value.
 */
export const allowedBusinessValues = (scope) => {
  const s = String(scope || "").toLowerCase().trim();
  return BUSINESS_TYPES.includes(s) ? [s] : ["poultry", "medicine", "both", "all"];
};

/** Throws 403 when `value` (if given) is outside the requesting user's business scope. */
export const assertBusinessAllowed = (req, value, label = "business type") => {
  if (value === undefined || value === null || String(value).trim() === "") return;
  const allowed = allowedBusinessValues(req?.userBusinessScope);
  if (!allowed.includes(String(value).toLowerCase().trim())) {
    throw new apiError(403, `You can only use the ${allowed.join(" / ")} ${label}`);
  }
};

/** "poultry" | "medicine" for those two, anything else ("all", "both", "", undefined) -> "all" */
export const normalizeBusiness = (value) => {
  const v = String(value || "").toLowerCase().trim();
  return BUSINESS_TYPES.includes(v) ? v : "all";
};

/** The business a request is filtered by. `override` replaces the query value (e.g. a body field). */
export const requestBusiness = (req, override) => {
  if (req?.businessLocked) return normalizeBusiness(req.businessType);
  const q = override !== undefined ? override : req?.query?.businessType;
  if (q !== undefined && q !== null && String(q).trim() !== "") return normalizeBusiness(q);
  return normalizeBusiness(req?.businessType);
};

/** { field: { $in: [biz, "both", "all"] } } or null for "all". includeUnset: also records without a type. */
export const businessFieldCondition = (business, { field = "businessType", includeUnset = false } = {}) => {
  const biz = normalizeBusiness(business);
  if (biz === "all") return null;
  const values = [biz, "both", "all"];
  if (includeUnset) values.push("", null);
  return { [field]: { $in: values } };
};

/** $and of every non-empty condition (null / {} skipped). */
/**
 * Party money entries (customer / supplier Add / Withdraw / Transfer) are cash records: they are listed
 * by warehouse + role only, never hidden by the Poultry / Medicine toggle. Other party payments (memo
 * dues, discounts ...) keep the normal business condition.
 */
export const PARTY_MONEY_CATEGORIES = [
  "BalanceAdd",
  "BalanceWithdraw",
  "CustomerTransferIn",
  "CustomerTransferOut",
  "SupplierTransferIn",
  "SupplierTransferOut",
];
export const partyPaymentBusinessCondition = (business) => {
  const cond = businessFieldCondition(business);
  return cond ? { $or: [cond, { paymentCategory: { $in: PARTY_MONEY_CATEGORIES } }] } : null;
};

export const andConditions = (...conds) => {
  const list = conds.filter((c) => c && Object.keys(c).length > 0);
  if (list.length === 0) return {};
  if (list.length === 1) return list[0];
  return { $and: list };
};

/** Combines two business values: same -> it, one empty -> the other, different -> "both". */
export const combineBusiness = (a, b) => {
  const x = ["poultry", "medicine", "both"].includes(a) ? a : null;
  const y = ["poultry", "medicine", "both"].includes(b) ? b : null;
  if (!x) return y;
  if (!y || x === y) return x;
  return "both";
};

/**
 * SAVING RULE: the business of a memo comes from its own product lines.
 *   all lines poultry -> "poultry", all medicine -> "medicine", mixed -> "both".
 * A product's business: its category (name, then the category's type), then the product's own type.
 * Non-stock baby-chick lines are poultry. Lines that cannot be classified are ignored; when no line
 * can be classified the `fallback` (the active business) is used.
 */
export const deriveBusinessFromLines = async (lines = [], fallback = "poultry") => {
  const list = Array.isArray(lines) ? lines : [];
  const ids = [
    ...new Set(
      list
        .map((l) => l?.itemId?._id || l?.itemId)
        .filter((id) => id && mongoose.Types.ObjectId.isValid(String(id)))
        .map(String)
    ),
  ];
  const items = ids.length ? await Item.find({ _id: { $in: ids } }).select("businessType categoryId").lean() : [];
  const catIds = [...new Set(items.map((i) => i.categoryId && String(i.categoryId)).filter(Boolean))];
  const cats = catIds.length ? await Category.find({ _id: { $in: catIds } }).select("name businessType").lean() : [];
  const catBiz = new Map(cats.map((c) => [String(c._id), businessOfCategory(c)]));
  const itemBiz = new Map(
    items.map((i) => [
      String(i._id),
      (i.categoryId && catBiz.get(String(i.categoryId))) || (BUSINESS_TYPES.includes(i.businessType) ? i.businessType : null),
    ])
  );

  const found = new Set();
  for (const l of list) {
    if (!l) continue;
    const id = String(l.itemId?._id || l.itemId || "");
    let biz = id ? itemBiz.get(id) : null;
    if (!biz && l.isBabyChick) biz = "poultry";
    if (!biz && l.categoryName) {
      if (BUSINESS_CATEGORY_PATTERNS.medicine.test(l.categoryName)) biz = "medicine";
      else if (BUSINESS_CATEGORY_PATTERNS.poultry.test(l.categoryName)) biz = "poultry";
    }
    if (biz) found.add(biz);
  }
  if (found.size === 2) return "both";
  if (found.size === 1) return [...found][0];
  const fb = String(fallback || "").toLowerCase();
  return ["poultry", "medicine", "both"].includes(fb) ? fb : "poultry";
};

/** Party (Customer / Supplier) trading in a business: becomes "both" once it trades in both. */
export const syncPartyBusiness = async (Model, partyId, business) => {
  if (!partyId || !mongoose.Types.ObjectId.isValid(String(partyId))) return null;
  const party = await Model.findById(partyId).select("businessType").lean();
  if (!party) return null;
  const next = combineBusiness(party.businessType, business);
  if (next && next !== party.businessType) await Model.updateOne({ _id: partyId }, { $set: { businessType: next } });
  return next;
};

/** Big Chick is a POULTRY-only module: visible under Poultry and All Business, empty under Medicine. */
export const bigChickBusinessCondition = (business) =>
  normalizeBusiness(business) === "medicine" ? { _id: null } : null;

/**
 * Big Chick is a POULTRY-only module: a medicine-only company (its Admin and their Managers, whose
 * effective business is "medicine") can neither use it nor create Big Chick Buyers. Super Admin,
 * "both" and poultry companies are unaffected. (Frontend hides it with the same rule.)
 */
export const assertPoultryModule = (req) => {
  if (String(req?.userBusinessScope || "").toLowerCase() === "medicine") {
    throw new apiError(403, "বড় মুরগি (Big Chick) শুধু পোল্ট্রি ব্যবসার জন্য। (Big Chick is a poultry-only feature.)");
  }
};

/** Express middleware form of assertPoultryModule (after verifyJWT). */
export const poultryModuleOnly = (req, res, next) => {
  assertPoultryModule(req);
  next();
};

/** Fallback business for a memo without classifiable lines: active business, then the party's own. */
export const businessFallback = (req, bodyBusiness, partyBusiness) => {
  const active = requestBusiness(req, bodyBusiness);
  if (active !== "all") return active;
  return BUSINESS_TYPES.includes(partyBusiness) ? partyBusiness : "poultry";
};

/** The money rows of a memo (its own PartyPayments) carry the memo's business. */
export const syncMemoPaymentsBusiness = async (memo, business) => {
  const ids = (memo?.payments || []).map((p) => p?.partyPaymentId).filter((id) => id && mongoose.Types.ObjectId.isValid(String(id)));
  if (!ids.length || !business) return;
  const { PartyPayment } = await import("../models/partyPayment.model.js");
  await PartyPayment.updateMany({ _id: { $in: ids } }, { $set: { businessType: business } });
};

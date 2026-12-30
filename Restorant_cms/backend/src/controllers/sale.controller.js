import mongoose from "mongoose";
import { Sale } from "../models/sale.model.js";
import { Customer } from "../models/customer.model.js";
import { Warehouse } from "../models/warehouse.model.js";
import { Account } from "../models/account.model.js";
import { Item } from "../models/item.model.js";
import { Tax } from "../models/tax.model.js";
import { Quotation } from "../models/quotation.model.js";
import { PartyPayment } from "../models/partyPayment.model.js";
import { SalesReturn } from "../models/salesReturn.model.js";
import { SmsTemplate, SmsLog } from "../models/sms.model.js";
import { Settings } from "../models/settings.model.js";
import { replaceSmsPlaceholders } from "./sms.controller.js";
import { generatePaymentCode } from "./supplier.controller.js";
import { resolveCashboxForWarehouse, recordAccountTransaction, reverseAccountTransaction } from "../utils/accountBalanceHelper.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { isAdjustmentPayment, isLegacyAllocationPayment } from "../utils/reconcileHelper.js";
import { rebuildCustomerBalance, rebuildCustomerBalances, getCustomerLedgerNet } from "../utils/customerLedger.js";
import { issueCode, maxCodeNumber, isSequenceCode } from "../utils/codeSequence.js";
import { scoped, findVisible, resolveOwner, withOwner, assertPartyWarehouse, assertItemsOfCompany, assertOwned } from "../utils/access.js";
import { FROM_BALANCE } from "../utils/salePaymentType.js";
import { buildSearchCondition, escapeRegex } from "../utils/searchHelper.js";
import { Category } from "../models/category.model.js";
import {
  buildBusinessDocCondition,
  requestBusiness,
  deriveBusinessFromLines,
  businessFallback,
  syncPartyBusiness,
  syncMemoPaymentsBusiness,
} from "../utils/businessFilterHelper.js";
import { assertStock, deductStock, restoreStock, allocationUnitCost } from "../utils/stockHelper.js";
import { toBDDate, toBDDateKeepTime, bdStartOfDay, bdEndOfDay, bdDayString } from "../utils/bdTime.js";
import { logDeletion, discardDeletionLog } from "../utils/trashHelper.js";
import { logEdit, editSnapshot } from "../utils/editHelper.js";
import { Expense } from "../models/expense.model.js";
import { generateExpenseCode } from "./expense.controller.js";

// ─────────────────────────────────────────────────────────────────────────────────────────────
// Vehicle Rent (গাড়ি ভাড়া) on a Sales Memo
// The shop pays the vehicle from its Cash Box, so the fare is recorded as an Expense (cash OUT).
// The same amount is already part of the memo's grand total, so it is charged to the customer
// (invoice due / customer balance). Each expense stores the customer name + code and the invoice
// number so the Cash Box ledger shows who the rent was paid for.
// ─────────────────────────────────────────────────────────────────────────────────────────────
export const SALE_TRANSPORT_SOURCE = "SaleTransport";
const SALE_TRANSPORT_CATEGORY = "Vehicle Rent (গাড়ি ভাড়া)";
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

const transportExpenseTexts = (salesCode, customer) => {
  const name = customer?.name || customer?.customerName || "Customer";
  const code = customer?.customerCode || "";
  const who = code ? `${name} (${code})` : name;
  return {
    customerName: name,
    customerCode: code,
    expenseFor: `${who} - Invoice ${salesCode}`,
    note: `গাড়ি ভাড়া - কাস্টমার: ${who}, চালান: ${salesCode} (Vehicle rent paid for ${who}, invoice ${salesCode})`,
  };
};

const fareCashError = (err) =>
  new apiError(
    err?.statusCode || 400,
    `গাড়ি ভাড়া ক্যাশবক্স থেকে দেওয়া যায়নি (Vehicle rent could not be paid from the Cash Box): ${err?.message || "unknown error"}`
  );

/** Pays the vehicle rent out of the Cash Box and stores it as an Expense linked to the memo. */
const createSaleTransportExpense = async ({ req, saleId, salesCode, salesDate, warehouseId, businessType, customer, amount, accountId = null }) => {
  const fare = round2(amount);
  if (fare <= 0) return null;

  let accInfo;
  try {
    accInfo = await recordAccountTransaction({ req, accountId, amount: fare, direction: "Out", warehouseId });
  } catch (err) {
    throw fareCashError(err);
  }

  const texts = transportExpenseTexts(salesCode, customer);
  try {
    // expenseCode is unique: regenerate on a clash
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const owner = await resolveOwner(req, warehouseId);
        return await Expense.create(
          withOwner(req, owner, {
            expenseCode: await generateExpenseCode(),
            expenseDate: salesDate,
            categoryId: null,
            categoryName: SALE_TRANSPORT_CATEGORY,
            expenseFor: texts.expenseFor,
            paymentTypeName: "Cash",
            accountId: accInfo.accountId,
            accountName: accInfo.accountName,
            amount: fare,
            referenceNo: salesCode,
            note: texts.note,
            businessType: ["poultry", "medicine", "both"].includes(businessType) ? businessType : "poultry",
            sourceType: SALE_TRANSPORT_SOURCE,
            saleId,
            salesCode,
            customerId: customer?._id || null,
            customerName: texts.customerName,
            customerCode: texts.customerCode,
            warehouseId,
          })
        );
      } catch (err) {
        if (err?.code !== 11000 || attempt === 4) throw err;
      }
    }
  } catch (err) {
    // the expense row was not saved -> give the cash back
    await reverseAccountTransaction({ req, accountId: accInfo.accountId, accountName: accInfo.accountName, amount: fare, direction: "Out" });
    throw err;
  }
  return null;
};

/**
 * Keeps the memo's Vehicle Rent expense in step with an edited memo:
 * creates it, changes its amount (cash box adjusted by the difference), or removes it.
 */
const syncSaleTransportExpense = async ({ req, sale, customer, amount, warehouseId, salesDate, businessType }) => {
  const desired = round2(Math.max(0, amount));
  const existing = await Expense.findOne({ saleId: sale._id, sourceType: SALE_TRANSPORT_SOURCE });

  if (!existing) {
    if (desired <= 0) return null;
    return createSaleTransportExpense({
      req, saleId: sale._id, salesCode: sale.salesCode, salesDate, warehouseId, businessType, customer, amount: desired,
    });
  }

  const oldAmount = round2(existing.amount);
  if (desired <= 0) {
    await reverseAccountTransaction({ req, accountId: existing.accountId, accountName: existing.accountName, amount: oldAmount, direction: "Out" });
    await Expense.deleteOne({ _id: existing._id });
    return null;
  }

  if (Math.abs(desired - oldAmount) > 0.005) {
    // put the old fare back, then pay the new one (same account when it is still usable)
    await reverseAccountTransaction({ req, accountId: existing.accountId, accountName: existing.accountName, amount: oldAmount, direction: "Out" });
    try {
      const accInfo = await recordAccountTransaction({ req, accountId: existing.accountId, amount: desired, direction: "Out", warehouseId });
      existing.accountId = accInfo.accountId;
      existing.accountName = accInfo.accountName;
      existing.amount = desired;
    } catch (err) {
      // new fare could not be paid -> take the old fare out again so nothing changed
      // (reversing an "In" movement deducts the amount)
      await reverseAccountTransaction({ req, accountId: existing.accountId, accountName: existing.accountName, amount: oldAmount, direction: "In" });
      throw fareCashError(err);
    }
  }

  const texts = transportExpenseTexts(sale.salesCode, customer);
  existing.expenseFor = texts.expenseFor;
  existing.note = texts.note;
  existing.customerId = customer?._id || null;
  existing.customerName = texts.customerName;
  existing.customerCode = texts.customerCode;
  existing.salesCode = sale.salesCode;
  existing.referenceNo = sale.salesCode;
  existing.warehouseId = warehouseId;
  if (salesDate) existing.expenseDate = salesDate;
  await existing.save();
  return existing;
};

/**
 * Baby chicks are sold live and never held as inventory, so a baby-chick line is NON-STOCK when it is
 * flagged `isBabyChick` AND does not point to a real product (no id, or an id that matches no Item -
 * e.g. the old "64b0...04" placeholder). It is then stored on the invoice by name / qty / price only:
 * no stock check, no FEFO deduction, no restore. A line that points to a real product ALWAYS follows the
 * normal stock rules, whatever flag the client sends, so the flag can never bypass inventory.
 */
const isNonStockChickRow = async (row) => {
  if (!row || !row.isBabyChick) return false;
  const id = row.itemId?._id || row.itemId || row._id;
  if (!id || !mongoose.Types.ObjectId.isValid(id)) return true;
  return !(await Item.exists({ _id: id }));
};

// Validates (aggregated per item) that the warehouse holds enough stock for the whole invoice.
const assertSaleStock = async (processedItems, warehouseId) => {
  const need = new Map();
  for (const it of processedItems) {
    if (!it.itemId) continue; // non-stock baby-chick line
    const k = String(it.itemId);
    need.set(k, (need.get(k) || 0) + Number(it.quantity));
  }
  for (const [itemId, qty] of need) {
    const doc = await Item.findById(itemId);
    if (!doc) throw new apiError(404, "Product not found");
    assertStock(doc, warehouseId, qty, doc.name || doc.itemName);
  }
};

// Sales Code SL0001+ from a never-decreasing counter: a deleted memo's number is never reused
// (see utils/codeSequence.js).
const liveSalesMax = async () =>
  maxCodeNumber((await Sale.find({ salesCode: /^SL\d+$/i }, { salesCode: 1 }).lean()).map((s) => s.salesCode), "SL");

export const generateSalesCode = async () => issueCode({ key: "sales", prefix: "SL", liveMax: liveSalesMax });

/** Effect of one memo on its customer's ledger: bill - bird buyback - real money received on it. */
const memoLedgerEffect = (sale) => {
  const cash = (sale?.payments || [])
    .filter((p) => !isAdjustmentPayment(p))
    .reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const buyback = sale?.birdBuyback?.enabled ? Number(sale.birdBuyback.totalAmount) || 0 : 0;
  return round2((Number(sale?.grandTotal) || 0) - buyback - cash);
};

/**
 * PartyPayment records that belong to THIS memo only: its cash rows (by id / legacy code) and the
 * bird-buyback helper row - always restricted to the memo's own customer and company, so another
 * company's (or another customer's) entry with the same invoice number is never touched. A customer
 * receipt that merely quotes the invoice number as reference is a separate event and is kept.
 */
const memoPartyPaymentFilter = (sale) => {
  const ids = (sale.payments || []).map((p) => p.partyPaymentId).filter(Boolean);
  const codes = (sale.payments || []).filter((p) => !isAdjustmentPayment(p)).map((p) => p.paymentCode).filter(Boolean);
  const own = [{ paymentTypeName: /Murgi Bikroy|মুরগী বিক্রয়/i }];
  if (codes.length) own.push({ paymentCode: { $in: codes } });
  const byInvoiceNo = { referenceInvoiceNo: sale.salesCode, $or: own };
  if (sale.adminId) byInvoiceNo.adminId = { $in: [sale.adminId, null] }; // same company only
  return {
    partyType: "Customer",
    partyId: sale.customerId,
    $or: [...(ids.length ? [{ _id: { $in: ids } }] : []), byInvoiceNo],
  };
};

// GET /api/v1/sales
export const getAllSales = asyncHandler(async (req, res) => {
  const {
    businessType,
    warehouseId,
    customerId,
    category,
    salesStatus,
    paymentStatus,
    startDate,
    endDate,
    search,
    dueFilter,
    page = 1,
    limit = 100,
  } = req.query;

  const query = {};

  // Top-bar business: matches the memo's saved business OR the category of its lines
  // (a Medicine memo saved as "poultry" now shows under Medicine).
  const effectiveBusiness = requestBusiness(req, businessType);
  const businessCond = await buildBusinessDocCondition(effectiveBusiness);
  if (businessCond) query.$and = [...(query.$and || []), businessCond];

  if (customerId && mongoose.Types.ObjectId.isValid(customerId)) {
    query.customerId = customerId;
  }

  if (category && category !== "all") {
    const catLower = category.toLowerCase();
    if (catLower.includes("chick") || catLower.includes("বাচ্চা")) {
      query.$or = [
        { "items.isBabyChick": true },
        { "items.itemName": /বাচ্চা|chick|doc/i },
        { "items.categoryName": /বাচ্চা|chick|doc/i },
      ];
    } else if (catLower.includes("buyback") || catLower.includes("মুরগী বিক্রয়") || catLower.includes("মোরগ")) {
      query["birdBuyback.enabled"] = true;
      query["birdBuyback.totalAmount"] = { $gt: 0 };
    } else {
      // Real product category (Feed, Medicine, ...): a memo matches when at least one of its lines
      // belongs to that category - either by the category saved on the line, or (older memos whose
      // lines have no category saved) by the product's current category.
      const exactName = new RegExp(`^\\s*${escapeRegex(String(category).trim())}\\s*$`, "i");
      const categoryIds = await Category.find({ name: exactName }).distinct("_id");
      const itemIds = categoryIds.length
        ? await Item.find({ categoryId: { $in: categoryIds } }).distinct("_id")
        : [];
      const categoryMatch = [{ "items.categoryName": exactName }];
      if (itemIds.length) categoryMatch.push({ "items.itemId": { $in: itemIds } });
      query.$or = categoryMatch;
    }
  }

  if (salesStatus && salesStatus !== "all") {
    query.salesStatus = new RegExp(`^${salesStatus}$`, "i");
  }

  if (paymentStatus && paymentStatus !== "all") {
    query.paymentStatus = new RegExp(`^${paymentStatus}$`, "i");
  }

  // Due-date filter (Bangladesh calendar day): only invoices that still owe money
  if (["overdue", "today", "upcoming"].includes(dueFilter)) {
    const todayStr = bdDayString(new Date());
    query.dueAmount = { $gt: 0 };
    if (dueFilter === "overdue") query.dueDate = { $lt: bdStartOfDay(todayStr) };
    else if (dueFilter === "today") query.dueDate = { $gte: bdStartOfDay(todayStr), $lte: bdEndOfDay(todayStr) };
    else query.dueDate = { $gt: bdEndOfDay(todayStr) };
  }

  if (startDate || endDate) {
    query.salesDate = {};
    if (startDate) query.salesDate.$gte = bdStartOfDay(startDate);
    if (endDate) query.salesDate.$lte = bdEndOfDay(endDate);
  }

  if (search) {
    const searchCond = await buildSearchCondition(search, ["salesCode", "referenceNo", "customerName", "warehouseName", "items.itemName", "items.itemCode"], { Model: Customer, codeField: "customerCode", idField: "customerId" });
    if (searchCond) query.$and = [...(query.$and || []), searchCond];
  }

  // ONE visibility rule (Admin / Super Admin: optional ?warehouseId=, Manager: own warehouse only)
  const finalQuery = scoped(req, query, { warehouseId });

  const sales = await Sale.find(finalQuery)
    .populate("customerId", "name customerName mobile email address salesDue openingBalance totalDue advanceBalance")
    .populate("warehouseId", "name")
    .populate("createdBy", "name email username roleName")
    .populate("adminId", "name username email")
    .populate("quotationId", "quotationCode")
    .sort({ salesDate: -1, createdAt: -1 })
    .limit(Number(limit))
    .skip((Number(page) - 1) * Number(limit));

  const total = await Sale.countDocuments(finalQuery);

  // Category names per memo (for the list's Category column). Lines saved without a category
  // fall back to the product's current category.
  const lineItemIds = new Set();
  for (const s of sales) {
    for (const it of s.items || []) {
      if (it.itemId && !String(it.categoryName || "").trim()) lineItemIds.add(String(it.itemId));
    }
  }
  const itemCategoryMap = new Map();
  if (lineItemIds.size > 0) {
    const itemDocs = await Item.find({ _id: { $in: Array.from(lineItemIds) } })
      .select("categoryId")
      .populate("categoryId", "name")
      .lean();
    for (const d of itemDocs) itemCategoryMap.set(String(d._id), d.categoryId?.name || "");
  }
  const salesWithCategories = sales.map((s) => {
    const names = [];
    for (const it of s.items || []) {
      const name = it.isBabyChick
        ? "Baby Chick (বাচ্চা)"
        : String(it.categoryName || "").trim() ||
        (it.itemId ? itemCategoryMap.get(String(it.itemId)) || "" : "");
      if (name && !names.some((n) => n.toLowerCase() === name.toLowerCase())) names.push(name);
    }
    return { ...s.toObject({ virtuals: true }), categoryNames: names };
  });

  // Aggregated summary metrics matching sales-4.png
  const allMatching = await Sale.find(finalQuery);
  const summary = allMatching.reduce(
    (acc, curr) => {
      acc.totalInvoices += 1;
      acc.totalSalesAmount += curr.grandTotal || 0;
      acc.totalInvoicesAmount += curr.grandTotal || 0;
      acc.totalReceivedAmount += curr.paidAmount || 0;
      acc.totalPaidAmount += curr.paidAmount || 0;
      acc.totalSalesDue += curr.dueAmount || 0;
      return acc;
    },
    {
      totalInvoices: 0,
      totalSalesAmount: 0,
      totalInvoicesAmount: 0,
      totalReceivedAmount: 0,
      totalPaidAmount: 0,
      totalSalesDue: 0,
    }
  );

  return res.status(200).json(
    new apiResponse(200, "Sales invoices retrieved successfully", {
      sales: salesWithCategories,
      total,
      summary,
      page: Number(page),
      totalPages: Math.ceil(total / Number(limit)),
    })
  );
});

// GET /api/v1/sales/:id
export const getSaleById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const sale = await findVisible(req, Sale, id)
    .populate("customerId", "name customerName mobile phone email address gstNumber taxNumber salesDue openingBalance totalDue advanceBalance")
    .populate("warehouseId", "name address mobile")
    .populate("quotationId", "quotationCode quotationDate")
    .populate("otherChargesTaxId", "name percentage")
    .populate("createdBy", "name email")
    .populate("payments.createdBy", "name email");

  if (!sale) {
    throw new apiError(404, "Sales invoice not found");
  }

  // Backwards compatibility / live reconciliation for advance deposit balance
  const saleObj = sale.toObject();
  const currentCustAdvance = Number(sale.customerId?.advanceBalance || 0);
  const advAdj = Number(sale.advanceAdjusted || 0);
  if (advAdj > 0) {
    if (!saleObj.previousAdvance) {
      saleObj.previousAdvance = advAdj + currentCustAdvance;
    }
    if (saleObj.remainingAdvance === undefined || saleObj.remainingAdvance === null) {
      saleObj.remainingAdvance = currentCustAdvance;
    }
  } else if (currentCustAdvance > 0) {
    if (saleObj.remainingAdvance === undefined || saleObj.remainingAdvance === null) {
      saleObj.remainingAdvance = currentCustAdvance;
    }
  }

  return res.status(200).json(new apiResponse(200, "Sale retrieved successfully", saleObj));
});

// POST /api/v1/sales
export const createSale = asyncHandler(async (req, res) => {
  const {
    salesCode,
    referenceNo = "",
    salesDate = new Date(),
    dueDate = null,
    challanNote = "",
    customerId,
    customerName,
    warehouseId,
    warehouseName,
    businessType,
    salesStatus = "Final",
    quotationId = null,
    items = [],
    otherCharges = 0,
    otherChargesTaxId = null,
    transportFare = 0,
    discountOnAll = 0,
    discountOnAllType = "Fixed",
    roundOff = 0,
    paidAmount = 0,
    paymentTypeId = null,
    paymentTypeName = "Cash",
    accountName = "Cash Counter",
    paymentNote = "",
    birdBuyback = null,
    adjustAdvance = false,
    showBalanceOnPdf = false,
    sendSms = false,
    note = "",
    termsAndConditions = "",
  } = req.body;

  // Price Estimate (Quote) is switched off: no draft "Quotation" sales and no Quote -> Sale conversion
  if (String(salesStatus).toLowerCase() === "quotation") {
    throw new apiError(410, "কোটেশন (Quotation) স্ট্যাটাস বন্ধ করা হয়েছে - শুধু Final বিক্রি করা যাবে। (Quotation status is switched off.)");
  }
  if (quotationId) {
    throw new apiError(410, "কোটেশন থেকে বিক্রি বন্ধ করা হয়েছে। (Quote to Sale conversion is switched off.)");
  }

  if (!customerId || !mongoose.Types.ObjectId.isValid(customerId)) {
    throw new apiError(400, "A valid Customer is required");
  }

  if (!warehouseId || !mongoose.Types.ObjectId.isValid(warehouseId)) {
    throw new apiError(400, "A valid Warehouse is required");
  }

  if (!Array.isArray(items) || items.length === 0) {
    throw new apiError(400, "At least one line item must be added to the sale");
  }

  // Ownership: the memo's warehouse decides its company (every role, Super Admin included); the
  // customer must belong to that same warehouse (D3)
  const owner = await resolveOwner(req, warehouseId);
  const customer = await findVisible(req, Customer, customerId);
  if (!customer) {
    throw new apiError(404, "Customer not found");
  }
  assertPartyWarehouse(customer, owner, "Customer");
  await assertItemsOfCompany(items, owner.adminId);
  // Quotation -> Sale: the quotation must be this customer's quotation of this same warehouse
  if (quotationId && mongoose.Types.ObjectId.isValid(quotationId)) {
    const q = await Quotation.findOne(scoped(req, { _id: quotationId })).select("customerId warehouseId quotationCode").lean();
    if (!q) throw new apiError(404, "Quotation not found");
    if (String(q.customerId) !== String(customer._id) || String(q.warehouseId) !== String(owner.warehouseId)) {
      throw new apiError(
        400,
        `কোটেশন ${q.quotationCode} এই গ্রাহক / গুদামের নয়। (Quotation ${q.quotationCode} belongs to another customer or warehouse.)`
      );
    }
  }

  const warehouse = await Warehouse.findById(owner.warehouseId);
  if (!warehouse) {
    throw new apiError(404, "Warehouse not found");
  }

  // ── Cashbox Guard (resilient) ──────────────────────────────────────────────────────────
  // Exact warehouse Account -> company-wide Account -> (Admin) any active company Account.
  // The sale is blocked ONLY when the company has no usable active Account at all.
  {
    const cashbox = await resolveCashboxForWarehouse(req, owner.warehouseId);
    if (!cashbox) {
      throw new apiError(
        400,
        `আপনার কোম্পানিতে কোনো সক্রিয় ক্যাশবক্স/অ্যাকাউন্ট নেই। বিক্রয় সম্পন্ন করতে প্রথমে একটি অ্যাকাউন্ট তৈরি করুন।
(No active cashbox/account exists for your company or warehouse "${warehouse.name}". Please create an Account first.)`
      );
    }
  }
  // ────────────────────────────────────────────────────────────────────────────────────────

  // SLxxxx numbers are always issued by the server (never reused); a custom code is kept if unused
  const requestedCode = String(salesCode || "").trim();
  let finalSalesCode =
    requestedCode && !isSequenceCode(requestedCode, "SL") && !(await Sale.exists({ salesCode: requestedCode }))
      ? requestedCode
      : await generateSalesCode();

  // SAVING RULE: the business comes from the memo's own products (all poultry / all medicine / mixed
  // -> "both"); the active business is only the fallback when no line can be classified
  const resolvedBusinessType = await deriveBusinessFromLines(items, businessFallback(req, businessType, customer.businessType));

  // Calculate line items and validate inventory if Final
  let subtotal = 0;
  let totalQuantity = 0;
  const processedItems = [];

  for (const row of items) {
    const nonStock = await isNonStockChickRow(row);
    if (nonStock) {
      if (!String(row.itemName || row.name || "").trim()) {
        throw new apiError(400, "Baby chick line needs a name / breed");
      }
      if (!(Number(row.unitPrice || row.salesPrice || row.price) > 0)) {
        throw new apiError(400, `Rate is required for ${row.itemName || row.name}`);
      }
    }
    const qty = Number(row.quantity) || 0;
    const price = Number(row.unitPrice || row.salesPrice || row.price) || 0;
    if (qty <= 0) {
      throw new apiError(400, `Invalid quantity for item ${row.itemName || "Row"}`);
    }

    const discountPerQty = Number(row.discountPerQty) || 0;
    const discountVal = Number(row.discount) || 0;
    let discountAmount = 0;

    if (discountPerQty > 0) {
      discountAmount = discountPerQty * qty;
    } else if (row.discountType === "Percentage") {
      discountAmount = (price * qty * discountVal) / 100;
    } else {
      discountAmount = discountVal;
    }

    discountAmount = Math.min(discountAmount, price * qty);
    const priceAfterDiscount = Math.max(0, price * qty - discountAmount);

    let taxPercentage = Number(row.taxPercentage) || 0;
    let taxName = row.taxName || "";
    if (row.taxId && mongoose.Types.ObjectId.isValid(row.taxId) && !taxPercentage) {
      const taxDoc = await Tax.findById(row.taxId);
      if (taxDoc) {
        taxPercentage = taxDoc.percentage || 0;
        taxName = taxDoc.name || "";
      }
    }

    const taxAmount = (priceAfterDiscount * taxPercentage) / 100;
    const lineTotal = priceAfterDiscount + taxAmount;
    const unitCost = qty > 0 ? lineTotal / qty : price;

    subtotal += lineTotal;
    totalQuantity += qty;

    processedItems.push({
      itemId: nonStock ? null : row.itemId || row._id,
      itemName: row.itemName || row.name || "Item",
      itemCode: row.itemCode || "",
      unitName: row.unitName || row.unit || "Piece",
      lotNumber: row.lotNumber || "",
      expiryDate: row.expiryDate ? new Date(row.expiryDate) : null,
      availableStock: Number(row.availableStock) || 0,
      quantity: qty,
      unitPrice: price,
      discountType: discountPerQty > 0 ? "PerUnit" : row.discountType || "Percentage",
      discount: discountVal,
      discountPerQty,
      isBabyChick: nonStock || Boolean(row.isBabyChick),
      categoryName: row.categoryName || "",
      taxId: row.taxId && mongoose.Types.ObjectId.isValid(row.taxId) ? row.taxId : null,
      taxName,
      taxPercentage,
      taxAmount: Math.round(taxAmount * 100) / 100,
      unitCost: Math.round(unitCost * 100) / 100,
      totalAmount: Math.round(lineTotal * 100) / 100,
    });
  }

  // ── Stock Guard: no invoice if any product lacks stock in this warehouse ──
  if (salesStatus === "Final") {
    await assertSaleStock(processedItems, warehouse._id);
  }

  // Calculate Other Charges & Tax
  const otherChargesVal = Number(otherCharges) || 0;
  let otherChargesTaxPercentage = 0;
  if (otherChargesTaxId && mongoose.Types.ObjectId.isValid(otherChargesTaxId)) {
    const ocTax = await Tax.findById(otherChargesTaxId);
    if (ocTax) otherChargesTaxPercentage = ocTax.percentage || 0;
  }
  const otherChargesTaxAmount = (otherChargesVal * otherChargesTaxPercentage) / 100;
  const totalOtherCharges = otherChargesVal + otherChargesTaxAmount;

  // Calculate Discount on All
  const discOnAllVal = Number(discountOnAll) || 0;
  const discountOnAllAmount =
    discountOnAllType === "Percentage" ? (subtotal * discOnAllVal) / 100 : discOnAllVal;

  const roundOffVal = Number(roundOff) || 0;
  const transportFareVal = Number(transportFare) || 0;
  const rawGrandTotal = subtotal + totalOtherCharges + transportFareVal - discountOnAllAmount + roundOffVal;
  const grandTotal = Math.max(0, Math.round(rawGrandTotal * 100) / 100);

  // Bird Buyback (Ready Bird Buyback from Farmer)
  let birdBuybackTotal = 0;
  const bbEnabled = Boolean(birdBuyback && birdBuyback.enabled);
  let bbPieces = 0, bbWeightKg = 0, bbRate = 0, bbNote = "";
  if (bbEnabled) {
    bbPieces = Number(birdBuyback.pieces) || 0;
    bbWeightKg = Number(birdBuyback.weightKg) || 0;
    bbRate = Number(birdBuyback.rate) || 0;
    birdBuybackTotal =
      Number(birdBuyback.totalAmount) || Math.round(bbWeightKg * bbRate * 100) / 100;
    bbNote = birdBuyback.note || "";
  }

  // Cash / Direct Payment
  const initialPaid = Math.max(0, Number(paidAmount) || 0);

  // Customer position BEFORE this memo = the true ledger closing balance (+ due / - advance),
  // the same figure the Customer List, the ledger and the New Sale Memo screen show.
  const ledgerNetBefore = await getCustomerLedgerNet(customer);

  // Advance Adjustment Calculation: Automatically adjusts from customer's existing advance balance
  const customerPreviousAdvance = Math.max(0, -ledgerNetBefore);
  let advanceAdjusted = 0;
  if (customerPreviousAdvance > 0) {
    const remainingToPay = Math.max(0, grandTotal - birdBuybackTotal - initialPaid);
    advanceAdjusted = Math.min(customerPreviousAdvance, remainingToPay);
    advanceAdjusted = Math.round(advanceAdjusted * 100) / 100;
  }

  const totalEffectivePaid = initialPaid + advanceAdjusted;
  const dueAmount = Math.max(
    0,
    Math.round((grandTotal - birdBuybackTotal - totalEffectivePaid) * 100) / 100
  );

  const paymentStatus =
    (totalEffectivePaid + birdBuybackTotal) >= grandTotal && grandTotal > 0
      ? "Paid"
      : totalEffectivePaid > 0
        ? "Partial"
        : "Unpaid";

  // Farmer's Previous Balance (snapshot printed on the memo)
  const customerPreviousDue = Math.max(0, ledgerNetBefore);
  // Net Balance after Memo, Buyback and Cash Payment (+ due / - advance still held)
  const totalDueAfterSale = round2(ledgerNetBefore + grandTotal - birdBuybackTotal - initialPaid);
  const customerRemainingAdvance = Math.max(0, -totalDueAfterSale);

  const paymentsList = [];
  let partyPaymentRecord = null;

  // 1. Log Cash Payment if entered
  const companyAdminId = owner.adminId;

  if (initialPaid > 0) {
    const accInfo = await recordAccountTransaction({
      req,
      accountId: req.body.accountId,
      accountName: accountName,
      amount: initialPaid,
      direction: "In",
      warehouseId: warehouse._id,
    });

    const pCode = await generatePaymentCode();
    partyPaymentRecord = await PartyPayment.create({
      paymentCode: pCode,
      paymentDate: toBDDate(salesDate),
      partyType: "Customer",
      partyId: customer._id,
      partyName: customer.name || customer.customerName,
      businessType: resolvedBusinessType,
      paymentCategory: "DuePayment",
      direction: "In",
      amount: initialPaid,
      paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
      paymentTypeName: paymentTypeName || "Cash",
      accountId: accInfo.accountId,
      accountName: accInfo.accountName,
      referenceInvoiceNo: finalSalesCode,
      note: paymentNote || `নগদ টাকা জমা - চালান ${finalSalesCode}`,
      adminId: companyAdminId,
      warehouseId: owner.warehouseId,
      warehouseName: owner.warehouseName,
      createdBy: req.user ? req.user._id : null,
    });

    paymentsList.push({
      paymentCode: pCode,
      paymentDate: toBDDate(salesDate),
      amount: initialPaid,
      paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
      paymentTypeName: paymentTypeName || "Cash",
      accountId: accInfo.accountId,
      accountName: accInfo.accountName,
      note: paymentNote || "",
      createdBy: req.user ? req.user._id : null,
      partyPaymentId: partyPaymentRecord._id,
    });
  }

  // 1.0 Vehicle Rent (গাড়ি ভাড়া): paid out of the Cash Box as an Expense for this customer + memo.
  //     It runs after the cash received above so today's collection can cover the fare. The fare is
  //     already inside grandTotal, i.e. charged to the customer's invoice / balance.
  const saleObjectId = new mongoose.Types.ObjectId();
  let transportExpense = null;
  if (salesStatus === "Final" && transportFareVal > 0) {
    try {
      transportExpense = await createSaleTransportExpense({
        req,
        saleId: saleObjectId,
        salesCode: finalSalesCode,
        salesDate: toBDDate(salesDate),
        warehouseId: warehouse._id,
        businessType: resolvedBusinessType,
        customer,
        amount: transportFareVal,
        accountId: req.body.accountId || null,
      });
    } catch (err) {
      // Nothing else has been saved yet: undo the cash receipt so a failed memo leaves no trace
      if (partyPaymentRecord) {
        await reverseAccountTransaction({
          req,
          accountId: partyPaymentRecord.accountId,
          accountName: partyPaymentRecord.accountName,
          amount: initialPaid,
          direction: "In",
        });
        await PartyPayment.deleteOne({ _id: partyPaymentRecord._id });
      }
      throw err;
    }
  }

  // 1.1 Advance applied to this memo is tracked ONLY in sale.advanceAdjusted / paidAmount / dueAmount.
  //     No "Advance Adjustment" payment row (and no PAYxxxx code) is created: the advance was already
  //     credited at its source (Customer Advance), and the ledger running balance shows it being
  //     consumed by this invoice debit.

  // 2. Log Bird Buyback Credit to Ledger if entered
  if (birdBuybackTotal > 0) {
    const bbCode = await generatePaymentCode();
    await PartyPayment.create({
      paymentCode: bbCode,
      paymentDate: toBDDate(salesDate),
      partyType: "Customer",
      partyId: customer._id,
      partyName: customer.name || customer.customerName,
      businessType: resolvedBusinessType,
      paymentCategory: "DuePayment",
      direction: "In",
      amount: birdBuybackTotal,
      paymentTypeName: "Murgi Bikroy (মুরগী বিক্রয়)",
      referenceInvoiceNo: finalSalesCode,
      note: `মুরগী বিক্রয় বাবদ জমা: ${bbPieces} পিস, ${bbWeightKg} কেজি × ৳${bbRate}`,
      adminId: companyAdminId,
      warehouseId: owner.warehouseId,
      warehouseName: owner.warehouseName,
      createdBy: req.user ? req.user._id : null,
    });
  }

  // Invoice Payment Method: only "From Balance" exists (client rule). The cash / bank / bKash part
  // of the memo's Payment Type comes from the Payment / Adjustment row(s) in payments[].
  const scopedSalePayload = withOwner(req, owner, {
    _id: saleObjectId,
    invoicePaymentTypeId: null,
    invoicePaymentTypeName: FROM_BALANCE,
    salesCode: finalSalesCode,
    referenceNo: referenceNo.trim(),
    salesDate: toBDDate(salesDate),
    dueDate: dueDate ? new Date(dueDate) : null,
    challanNote: challanNote ? challanNote.trim() : "",
    customerId: customer._id,
    customerName: customer.name || customer.customerName,
    warehouseId: warehouse._id,
    warehouseName: warehouse.name,
    businessType: resolvedBusinessType,
    salesStatus,
    quotationId: quotationId && mongoose.Types.ObjectId.isValid(quotationId) ? quotationId : null,
    items: processedItems,
    totalQuantity,
    subtotal: Math.round(subtotal * 100) / 100,
    otherCharges: otherChargesVal,
    otherChargesTaxId: otherChargesTaxId && mongoose.Types.ObjectId.isValid(otherChargesTaxId) ? otherChargesTaxId : null,
    otherChargesTaxPercentage,
    otherChargesTaxAmount: Math.round(otherChargesTaxAmount * 100) / 100,
    transportFare: transportFareVal,
    discountOnAll: discOnAllVal,
    discountOnAllType,
    discountOnAllAmount: Math.round(discountOnAllAmount * 100) / 100,
    roundOff: roundOffVal,
    grandTotal,
    birdBuyback: {
      enabled: bbEnabled,
      pieces: bbPieces,
      weightKg: bbWeightKg,
      rate: bbRate,
      totalAmount: birdBuybackTotal,
      note: bbNote,
    },
    previousDue: customerPreviousDue,
    totalDueAfterSale,
    showBalanceOnPdf: showBalanceOnPdf === true || showBalanceOnPdf === "true", // OFF unless ticked
    adjustAdvance: Boolean(adjustAdvance),
    advanceAdjusted,
    advanceUsedAtSale: advanceAdjusted, // print snapshot; advanceAdjusted itself follows later allocations
    previousAdvance: customerPreviousAdvance,
    remainingAdvance: customerRemainingAdvance,
    paidAmount: totalEffectivePaid,
    dueAmount,
    paymentStatus,
    payments: paymentsList,
    sendSms: Boolean(sendSms),
    note: note.trim(),
    termsAndConditions: termsAndConditions.trim(),
    createdBy: req.user ? req.user._id : null,
  });

  // Create Sale Document
  let newSale;
  try {
    newSale = await Sale.create(scopedSalePayload);
  } catch (err) {
    // The memo was not saved: put the vehicle rent back into the Cash Box and drop its expense row
    if (transportExpense) {
      await reverseAccountTransaction({
        req,
        accountId: transportExpense.accountId,
        accountName: transportExpense.accountName,
        amount: transportExpense.amount,
        direction: "Out",
      });
      await Expense.deleteOne({ _id: transportExpense._id });
    }
    throw err;
  }

  // If status is Final, decrement stock from currentStock and warehouseStocks
  if (salesStatus === "Final") {
    // TRUE cost of each line = purchase price of the exact batches that left the warehouse (FEFO).
    // Stored on the memo so Profit & Loss never has to guess (and never uses the selling price).
    const costSet = {};
    for (let i = 0; i < processedItems.length; i++) {
      const item = processedItems[i];
      const itemDoc = item.itemId ? await Item.findById(item.itemId) : null; // non-stock chick line: nothing to move
      if (itemDoc) {
        if (!itemDoc.name) itemDoc.name = itemDoc.itemName || item.itemName;
        const allocations = deductStock(itemDoc, warehouse._id, item.quantity, { label: item.itemName });
        await itemDoc.save();
        costSet[`items.${i}.costPrice`] = allocationUnitCost(allocations, itemDoc.purchasePrice);
        costSet[`items.${i}.costCaptured`] = true;
      }
    }
    if (Object.keys(costSet).length > 0) {
      await Sale.updateOne({ _id: newSale._id }, { $set: costSet });
    }
  }

  // If converted from a Quotation, mark Quotation as Converted
  if (quotationId && mongoose.Types.ObjectId.isValid(quotationId)) {
    await Quotation.findByIdAndUpdate(quotationId, {
      quotationStatus: "Converted",
      convertedSaleId: newSale._id,
    });
  }

  // Customer balances & memo allocations: rebuilt from the ledger (the memo + its payments are saved)
  await Customer.updateOne(
    { _id: customer._id },
    { $inc: { totalReceived: initialPaid + birdBuybackTotal + advanceAdjusted } }
  );
  const freshCustomer = await rebuildCustomerBalance(customer._id);
  if (freshCustomer) {
    customer.salesDue = freshCustomer.salesDue;
    customer.openingBalance = freshCustomer.openingBalance;
    customer.advanceBalance = freshCustomer.advanceBalance;
  }

  // Trigger SMS if sendSms is checked and customer mobile exists

  // Trigger Alpha Net SMS if checkbox is enabled
  if (sendSms && (customer.mobile || customer.phone)) {
    try {
      const settings = await Settings.findOne();

      const shopName =
        settings?.shopName ||
        settings?.generalSettings?.companyName ||
        "মুন্সি পোল্ট্রি কর্ণার";

      const cfg = settings?.smsConfig || {};
      const provider = cfg.activeProvider || "AlphaSMS";
      const mobile = String(customer.mobile || customer.phone).trim();

      // Customer's current net balance after memo save and balance rebuild
      const currentNetBalance = await getCustomerLedgerNet(
        freshCustomer || customer
      );

      // Current total due or advance
      let currentBalanceText = "";

      if (currentNetBalance > 0.005) {
        currentBalanceText =
          `বর্তমানে বাকি আছে: ৳${currentNetBalance.toFixed(2)}।`;
      } else if (currentNetBalance < -0.005) {
        currentBalanceText =
          `বর্তমানে জমা আছে: ৳${Math.abs(currentNetBalance).toFixed(2)}।`;
      } else {
        currentBalanceText = "বর্তমানে কোনো জমা-বাকি নেই।";
      }

      // This memo's payment (including advance adjustment)
      const memoPaid = totalEffectivePaid;

      // SMS message
      const msgBody =
        `প্রিয় ${customer.customerName || customer.name}।\n\n` +
        `মেমো নং: ${newSale.salesCode}।\n` +
        `এই মেমোর মোট বিল: ৳${grandTotal.toFixed(2)}।\n` +
        `এই মেমোতে জমা: ৳${totalEffectivePaid.toFixed(2)}।\n` +
        `${currentBalanceText}\n\n` +
        `- মুন্সি পোল্ট্রি কর্ণার\n\n` +
        `ধন্যবাদ, আবার আসবেন।`;

      let smsStatus = "Failed";

      if (cfg.isSimulation === true) {
        smsStatus = "Simulated (Logged)";
      } else if (provider === "AlphaSMS" && cfg.apiKey) {
        const params = new URLSearchParams({
          api_key: cfg.apiKey,
          to: mobile,
          msg: msgBody,
        });

        if (cfg.senderId?.trim()) {
          params.append("sender_id", cfg.senderId.trim());
        }

        const response = await fetch("https://api.sms.net.bd/sendsms", {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: params.toString(),
        });

        const result = await response.json();

        if (!response.ok || Number(result?.error) !== 0) {
          throw new Error(
            result?.msg || "Alpha Net SMS failed"
          );
        }

        smsStatus = "Sent";
      }

      await SmsLog.create({
        recipientType: "Customer",
        recipientId: customer._id,
        recipientName: customer.customerName || customer.name,
        mobile,
        message: msgBody,
        provider,
        status: smsStatus,
        sentAt: new Date(),
        businessType: newSale.businessType || "poultry",
        createdBy: req.user ? req.user._id : null,
      });
    } catch (smsErr) {
      console.error("Auto SMS send error (non-fatal):", smsErr);
    }
  }


  await syncPartyBusiness(Customer, customer._id, resolvedBusinessType); // trades in both -> "both"
  const savedSale = (await Sale.findById(newSale._id)) || newSale; // paid / due after the rebuild
  return res.status(201).json(new apiResponse(201, "Sales invoice created successfully", savedSale));
});

// PUT /api/v1/sales/:id
export const updateSale = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const existingSale = await findVisible(req, Sale, id);

  if (!existingSale) {
    throw new apiError(404, "Sales invoice not found");
  }
  assertOwned(existingSale, "Sales invoice");
  const editBefore = editSnapshot(existingSale); // Edit History: state before this edit

  // Ownership of the edited memo (same rule as a new one): its target warehouse must be usable by the
  // user, stay in the same company, and the (new or old) customer must belong to that warehouse (D3).
  const editOwner = await resolveOwner(
    req,
    mongoose.Types.ObjectId.isValid(req.body.warehouseId) ? req.body.warehouseId : existingSale.warehouseId
  );
  if (String(editOwner.adminId) !== String(existingSale.adminId)) {
    throw new apiError(400, "মেমোটি অন্য কোম্পানির গুদামে সরানো যাবে না। (A memo cannot move to another company.)");
  }
  {
    const editCustomerId = mongoose.Types.ObjectId.isValid(req.body.customerId) ? req.body.customerId : existingSale.customerId;
    const editCustomer = await findVisible(req, Customer, editCustomerId);
    if (!editCustomer) throw new apiError(404, "Customer not found");
    assertPartyWarehouse(editCustomer, editOwner, "Customer");
    await assertItemsOfCompany(Array.isArray(req.body.items) ? req.body.items : existingSale.items, editOwner.adminId);
  }

  const {
    referenceNo,
    salesDate,
    dueDate,
    challanNote,
    customerId,
    warehouseId,
    businessType,
    salesStatus,
    items,
    otherCharges,
    otherChargesTaxId,
    transportFare,
    discountOnAll,
    discountOnAllType,
    roundOff,
    birdBuyback,
    showBalanceOnPdf,
    sendSms,
    note,
    termsAndConditions,
  } = req.body;

  const prevCustomer = await Customer.findById(existingSale.customerId);
  const prevWarehouse = await Warehouse.findById(existingSale.warehouseId);

  // Values the Vehicle Rent sync needs (decided before anything is changed)
  const prevSalesStatus = existingSale.salesStatus;
  // Quotation status is switched off: a Final sale can never be turned into a draft "Quotation"
  // (an OLD draft may still be edited or finalised)
  if (String(salesStatus || "").toLowerCase() === "quotation" && String(prevSalesStatus).toLowerCase() !== "quotation") {
    throw new apiError(410, "কোটেশন (Quotation) স্ট্যাটাস বন্ধ করা হয়েছে। (Quotation status is switched off.)");
  }
  const prevTransportFare = Number(existingSale.transportFare) || 0;

  // 0. Pre-flight stock check (before anything is reversed) so a failed edit leaves data untouched
  if ((salesStatus || existingSale.salesStatus) === "Final" && Array.isArray(items)) {
    const targetWh = warehouseId || existingSale.warehouseId;
    const need = new Map();
    for (const r of items) {
      if (await isNonStockChickRow(r)) continue; // baby chicks are non-stock
      const k = String(r.itemId || r._id);
      need.set(k, (need.get(k) || 0) + (Number(r.quantity) || 0));
    }
    if (existingSale.salesStatus === "Final" && String(existingSale.warehouseId) === String(targetWh)) {
      for (const o of existingSale.items) {
        if (!o.itemId) continue; // non-stock chick line
        const k = String(o.itemId);
        if (need.has(k)) need.set(k, need.get(k) - (Number(o.quantity) || 0));
      }
    }
    for (const [itemId, qty] of need) {
      if (qty <= 0) continue;
      const doc = await Item.findById(itemId);
      if (!doc) throw new apiError(404, "Product not found");
      assertStock(doc, targetWh, qty, doc.name || doc.itemName);
    }
  }

  // 0.1 Vehicle Rent (গাড়ি ভাড়া): keep the Cash Box expense in step with the edited memo.
  //      Done before stock / balances are touched so an unpayable fare leaves the memo unchanged.
  //      Memos saved before this feature (fare but no expense) are left alone unless the fare or
  //      status is actually changed.
  {
    const nextStatus = salesStatus || existingSale.salesStatus;
    const nextFare = Math.max(0, transportFare !== undefined ? Number(transportFare) || 0 : prevTransportFare);
    const hasLinkedExpense = await Expense.exists({ saleId: existingSale._id, sourceType: SALE_TRANSPORT_SOURCE });
    if (hasLinkedExpense || Math.abs(nextFare - prevTransportFare) > 0.005 || nextStatus !== prevSalesStatus) {
      const fareCustomerId =
        customerId && mongoose.Types.ObjectId.isValid(customerId) ? customerId : existingSale.customerId;
      const fareWarehouseId =
        warehouseId && mongoose.Types.ObjectId.isValid(warehouseId) ? warehouseId : existingSale.warehouseId;
      const fareCustomer = await Customer.findById(fareCustomerId);
      await syncSaleTransportExpense({
        req,
        sale: existingSale,
        customer: fareCustomer,
        amount: nextStatus === "Final" ? nextFare : 0,
        warehouseId: fareWarehouseId,
        salesDate: salesDate ? toBDDateKeepTime(salesDate, existingSale.salesDate) : existingSale.salesDate,
        businessType: businessType || existingSale.businessType,
      });
    }
  }

  // 1. Safely Reverse Previous Inventory impact if previous status was Final
  if (existingSale.salesStatus === "Final" && prevWarehouse) {
    for (const item of existingSale.items) {
      const itemDoc = item.itemId ? await Item.findById(item.itemId) : null; // non-stock chick line: nothing to move
      if (itemDoc) {
        if (!itemDoc.name) itemDoc.name = itemDoc.itemName || item.itemName;
        restoreStock(itemDoc, prevWarehouse._id, item.quantity);
        await itemDoc.save();
      }
    }
  }

  // 2. Customer balances are rebuilt from the ledger after the memo is saved (step 8); only the
  //    received-money statistic is moved here.
  const prevBuybackVal = Number(existingSale.birdBuyback?.totalAmount) || 0;
  const prevPaidVal = Number(existingSale.paidAmount) || 0;
  const prevMemoEffect = memoLedgerEffect(existingSale);
  if (prevCustomer) {
    await Customer.updateOne(
      { _id: prevCustomer._id },
      [{ $set: { totalReceived: { $max: [0, { $subtract: [{ $ifNull: ["$totalReceived", 0] }, round2(prevPaidVal + prevBuybackVal)] }] } } }],
      { updatePipeline: true }
    );
  }

  // 3. Resolve target customer & warehouse
  const targetCustomerId =
    customerId && mongoose.Types.ObjectId.isValid(customerId)
      ? customerId
      : existingSale.customerId;
  const targetWarehouseId =
    warehouseId && mongoose.Types.ObjectId.isValid(warehouseId)
      ? warehouseId
      : existingSale.warehouseId;

  const targetCustomer = await Customer.findById(targetCustomerId);
  if (!targetCustomer) throw new apiError(404, "Customer not found");

  const targetWarehouse = await Warehouse.findById(targetWarehouseId);
  if (!targetWarehouse) throw new apiError(404, "Warehouse not found");

  const newSalesStatus = salesStatus || existingSale.salesStatus;
  const targetItems = items || existingSale.items;

  // 4. Recalculate line items
  let subtotal = 0;
  let totalQuantity = 0;
  const processedItems = [];

  for (const row of targetItems) {
    const nonStock = await isNonStockChickRow(row);
    if (nonStock) {
      if (!String(row.itemName || row.name || "").trim()) {
        throw new apiError(400, "Baby chick line needs a name / breed");
      }
      if (!(Number(row.unitPrice || row.salesPrice || row.price) > 0)) {
        throw new apiError(400, `Rate is required for ${row.itemName || row.name}`);
      }
    }
    const qty = Number(row.quantity) || 0;
    const price = Number(row.unitPrice || row.salesPrice || row.price) || 0;
    if (qty <= 0) {
      throw new apiError(400, `Invalid quantity for item ${row.itemName || "Row"}`);
    }

    const discountPerQty = Number(row.discountPerQty) || 0;
    const discountVal = Number(row.discount) || 0;
    let discountAmount = 0;

    if (discountPerQty > 0) {
      discountAmount = discountPerQty * qty;
    } else if (row.discountType === "Percentage") {
      discountAmount = (price * qty * discountVal) / 100;
    } else {
      discountAmount = discountVal;
    }

    discountAmount = Math.min(discountAmount, price * qty);
    const priceAfterDiscount = Math.max(0, price * qty - discountAmount);

    let taxPercentage = Number(row.taxPercentage) || 0;
    let taxName = row.taxName || "";
    if (row.taxId && mongoose.Types.ObjectId.isValid(row.taxId) && !taxPercentage) {
      const taxDoc = await Tax.findById(row.taxId);
      if (taxDoc) {
        taxPercentage = taxDoc.percentage || 0;
        taxName = taxDoc.name || "";
      }
    }

    const taxAmount = (priceAfterDiscount * taxPercentage) / 100;
    const lineTotal = priceAfterDiscount + taxAmount;
    const unitCost = qty > 0 ? lineTotal / qty : price;

    subtotal += lineTotal;
    totalQuantity += qty;

    processedItems.push({
      itemId: nonStock ? null : row.itemId || row._id,
      itemName: row.itemName || row.name || "Item",
      itemCode: row.itemCode || "",
      unitName: row.unitName || row.unit || "Piece",
      lotNumber: row.lotNumber || "",
      expiryDate: row.expiryDate ? new Date(row.expiryDate) : null,
      availableStock: Number(row.availableStock) || 0,
      quantity: qty,
      unitPrice: price,
      discountType: discountPerQty > 0 ? "PerUnit" : row.discountType || "Percentage",
      discount: discountVal,
      discountPerQty,
      isBabyChick: nonStock || Boolean(row.isBabyChick),
      categoryName: row.categoryName || "",
      taxId: row.taxId && mongoose.Types.ObjectId.isValid(row.taxId) ? row.taxId : null,
      taxName,
      taxPercentage,
      taxAmount: Math.round(taxAmount * 100) / 100,
      unitCost: Math.round(unitCost * 100) / 100,
      totalAmount: Math.round(lineTotal * 100) / 100,
    });
  }

  // 5. Recalculate charges & totals
  const otherChargesVal =
    otherCharges !== undefined ? Number(otherCharges) : existingSale.otherCharges;
  const targetOcTaxId =
    otherChargesTaxId !== undefined ? otherChargesTaxId : existingSale.otherChargesTaxId;
  let otherChargesTaxPercentage = 0;
  if (targetOcTaxId && mongoose.Types.ObjectId.isValid(targetOcTaxId)) {
    const ocTax = await Tax.findById(targetOcTaxId);
    if (ocTax) otherChargesTaxPercentage = ocTax.percentage || 0;
  }
  const otherChargesTaxAmount = (otherChargesVal * otherChargesTaxPercentage) / 100;
  const totalOtherCharges = otherChargesVal + otherChargesTaxAmount;

  const discOnAllVal =
    discountOnAll !== undefined ? Number(discountOnAll) : existingSale.discountOnAll;
  const discOnAllType = discountOnAllType || existingSale.discountOnAllType;
  const discountOnAllAmount =
    discOnAllType === "Percentage" ? (subtotal * discOnAllVal) / 100 : discOnAllVal;

  const roundOffVal = roundOff !== undefined ? Number(roundOff) : existingSale.roundOff;
  const transportFareVal =
    transportFare !== undefined ? Number(transportFare) : (existingSale.transportFare || 0);
  const rawGrandTotal = subtotal + totalOtherCharges + transportFareVal - discountOnAllAmount + roundOffVal;
  const grandTotal = Math.max(0, Math.round(rawGrandTotal * 100) / 100);

  // Bird Buyback handling on update
  const effectiveBb = birdBuyback !== undefined ? birdBuyback : existingSale.birdBuyback;
  const bbEnabled = Boolean(effectiveBb && effectiveBb.enabled);
  let bbPieces = 0, bbWeightKg = 0, bbRate = 0, birdBuybackTotal = 0, bbNote = "";
  if (bbEnabled) {
    bbPieces = Number(effectiveBb.pieces) || 0;
    bbWeightKg = Number(effectiveBb.weightKg) || 0;
    bbRate = Number(effectiveBb.rate) || 0;
    birdBuybackTotal =
      Number(effectiveBb.totalAmount) || Math.round(bbWeightKg * bbRate * 100) / 100;
    bbNote = effectiveBb.note || "";
  }

  // Paid so far = real payment rows + money allocated to this memo from customer credit
  // (advance / receipts), which is now tracked numerically in `advanceAdjusted` instead of fake rows.
  const totalPaidSoFar =
    Math.round(
      ((existingSale.payments || [])
        .filter((p) => !isLegacyAllocationPayment(p))
        .reduce((sum, p) => sum + (p.amount || 0), 0) +
        (Number(existingSale.advanceAdjusted) || 0)) *
      100
    ) / 100;
  const dueAmount = Math.max(0, Math.round((grandTotal - totalPaidSoFar) * 100) / 100);
  const paymentStatus =
    totalPaidSoFar >= grandTotal && grandTotal > 0
      ? "Paid"
      : totalPaidSoFar > 0
        ? "Partial"
        : "Unpaid";

  // Position before this memo = true ledger balance without this memo's own effect
  const targetNet = await getCustomerLedgerNet(targetCustomer);
  const sameCustomer = String(targetCustomer._id) === String(existingSale.customerId);
  const netBeforeMemo = round2(targetNet - (sameCustomer ? prevMemoEffect : 0));
  const memoCash = round2(
    (existingSale.payments || []).filter((p) => !isAdjustmentPayment(p)).reduce((s, p) => s + (Number(p.amount) || 0), 0)
  );
  const customerPrevDue = Math.max(0, netBeforeMemo);
  const totalDueAfterSale = round2(netBeforeMemo + grandTotal - birdBuybackTotal - memoCash);

  // 6. Apply New Inventory impact if status is Final
  if (newSalesStatus === "Final") {
    for (const item of processedItems) {
      const itemDoc = item.itemId ? await Item.findById(item.itemId) : null; // non-stock chick line: nothing to move
      if (itemDoc) {
        if (!itemDoc.name) itemDoc.name = itemDoc.itemName || item.itemName;
        const allocations = deductStock(itemDoc, targetWarehouse._id, item.quantity, { label: item.itemName });
        await itemDoc.save();
        // True purchase cost of the batches consumed (saved with the memo below)
        item.costPrice = allocationUnitCost(allocations, itemDoc.purchasePrice);
        item.costCaptured = true;
      }
    }
  }

  // 7. Update Sales Document
  existingSale.referenceNo =
    referenceNo !== undefined ? referenceNo.trim() : existingSale.referenceNo;
  existingSale.salesDate = salesDate ? toBDDateKeepTime(salesDate, existingSale.salesDate) : existingSale.salesDate;
  if (dueDate !== undefined) existingSale.dueDate = dueDate ? new Date(dueDate) : null;
  if (challanNote !== undefined) existingSale.challanNote = challanNote.trim();
  existingSale.customerId = targetCustomer._id;
  existingSale.customerName = targetCustomer.name || targetCustomer.customerName;
  existingSale.warehouseId = targetWarehouse._id;
  existingSale.warehouseName = targetWarehouse.name;
  // SAVING RULE: business from the memo's products (new lines if sent, otherwise the saved ones)
  existingSale.businessType = await deriveBusinessFromLines(
    Array.isArray(req.body.items) && req.body.items.length ? req.body.items : existingSale.items,
    businessFallback(req, businessType, existingSale.businessType)
  );
  existingSale.salesStatus = newSalesStatus;
  existingSale.items = processedItems;
  existingSale.totalQuantity = totalQuantity;
  existingSale.subtotal = Math.round(subtotal * 100) / 100;
  existingSale.otherCharges = otherChargesVal;
  existingSale.otherChargesTaxId =
    targetOcTaxId && mongoose.Types.ObjectId.isValid(targetOcTaxId) ? targetOcTaxId : null;
  existingSale.otherChargesTaxPercentage = otherChargesTaxPercentage;
  existingSale.otherChargesTaxAmount = Math.round(otherChargesTaxAmount * 100) / 100;
  existingSale.transportFare = transportFareVal;
  existingSale.discountOnAll = discOnAllVal;
  existingSale.discountOnAllType = discOnAllType;
  existingSale.discountOnAllAmount = Math.round(discountOnAllAmount * 100) / 100;
  existingSale.roundOff = roundOffVal;
  existingSale.grandTotal = grandTotal;
  existingSale.birdBuyback = {
    enabled: bbEnabled,
    pieces: bbPieces,
    weightKg: bbWeightKg,
    rate: bbRate,
    totalAmount: birdBuybackTotal,
    note: bbNote,
  };
  existingSale.previousDue = customerPrevDue;
  existingSale.totalDueAfterSale = totalDueAfterSale;
  if (showBalanceOnPdf !== undefined) existingSale.showBalanceOnPdf = Boolean(showBalanceOnPdf);
  existingSale.paidAmount = totalPaidSoFar;
  existingSale.dueAmount = dueAmount;
  existingSale.paymentStatus = paymentStatus;
  if (sendSms !== undefined) existingSale.sendSms = Boolean(sendSms);
  // Only "From Balance" exists as Invoice Payment Method (also normalises memos saved before the rule)
  existingSale.invoicePaymentTypeName = FROM_BALANCE;
  existingSale.invoicePaymentTypeId = null;
  if (note !== undefined) existingSale.note = note.trim();
  if (termsAndConditions !== undefined)
    existingSale.termsAndConditions = termsAndConditions.trim();

  await existingSale.save();

  // 8. Memo moved to another customer: its own payment records move with it (otherwise the old
  //    customer's ledger would still show the cash / buyback credit of a memo it no longer has)
  if (!sameCustomer) {
    await PartyPayment.updateMany(
      memoPartyPaymentFilter({ ...existingSale.toObject(), customerId: prevCustomer?._id || editBefore?.customerId }),
      { $set: { partyId: targetCustomer._id, partyName: targetCustomer.name || targetCustomer.customerName } }
    );
  }
  await Customer.updateOne(
    { _id: targetCustomer._id },
    { $inc: { totalReceived: round2(prevPaidVal + birdBuybackTotal) } }
  );

  // 9. Balances + memo paid / due / status of every affected customer, from the ledger
  await rebuildCustomerBalances(targetCustomer._id, prevCustomer?._id);

  await syncMemoPaymentsBusiness(existingSale, existingSale.businessType);
  // The memo's own payment rows always live in the memo's warehouse (moved memo -> moved rows)
  // (rows saved before warehouses existed are left to the data-fix script)
  await PartyPayment.updateMany(
    { $and: [memoPartyPaymentFilter(existingSale), { warehouseId: { $ne: null } }] },
    { $set: { adminId: editOwner.adminId, warehouseId: editOwner.warehouseId, warehouseName: editOwner.warehouseName } }
  );
  await Expense.updateMany(
    { saleId: existingSale._id, sourceType: SALE_TRANSPORT_SOURCE, warehouseId: { $ne: null } },
    { $set: { warehouseId: editOwner.warehouseId } }
  );
  await syncPartyBusiness(Customer, targetCustomer._id, existingSale.businessType);
  await logEdit(req, "Sale", editBefore, existingSale);

  const savedSale = (await Sale.findById(existingSale._id)) || existingSale;
  return res
    .status(200)
    .json(new apiResponse(200, "Sales invoice updated successfully", savedSale));
});

// DELETE /api/v1/sales/:id
export const deleteSale = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const sale = await Sale.findById(id);

  if (!sale) {
    throw new apiError(404, "Sales invoice not found");
  }

  if (!(await Sale.exists(scoped(req, { _id: id })))) throw new apiError(404, "Sales invoice not found or access denied");
  assertOwned(sale, "Sales invoice");

  // A sale with sales returns cannot be deleted: the returned stock / credit would be counted twice
  // (same rule as Purchase -> Purchase Return). Delete the returns first.
  const returnCount = await SalesReturn.countDocuments({ saleId: sale._id });
  if (returnCount > 0) {
    throw new apiError(
      400,
      `এই মেমোর ${returnCount}টি সেলস রিটার্ন আছে, আগে রিটার্নগুলো ডিলিট করুন। (This invoice has ${returnCount} sales return(s). Delete the returns first.)`
    );
  }

  // Detect if MongoDB is running as a Replica Set or Sharded cluster (supports multi-doc transactions)
  const topologyType = mongoose.connection?.client?.topology?.description?.type || "";
  const supportsTransactions =
    topologyType.toLowerCase().includes("replica") ||
    topologyType.toLowerCase().includes("sharded");

  let session = null;
  if (supportsTransactions) {
    session = await mongoose.startSession();
    session.startTransaction();
  }

  const queryOpts = session ? { session } : {};

  try {
    // 1. Restore Stock if status was Final
    if (sale.salesStatus === "Final" && Array.isArray(sale.items)) {
      for (const item of sale.items) {
        if (!item.itemId) continue;
        const itemDoc = await Item.findById(item.itemId, null, queryOpts);
        if (itemDoc) {
          if (!itemDoc.name) itemDoc.name = itemDoc.itemName || item.itemName;
          restoreStock(itemDoc, sale.warehouseId, Number(item.quantity) || 0);
          await itemDoc.save(queryOpts);
        }
      }
    }

    // 2. Customer balances are NOT patched here: once the memo and its own payment records are gone,
    //    rebuildCustomerBalance() recomputes them (and every other memo's paid / due) from the ledger.
    //    Patching only this memo's own due / advance used to leave credit that its over-payment had
    //    spread onto OTHER memos in place (CU0002: ৳650 phantom credit). Only the statistic moves here.
    {
      const buybackVal = Number(sale.birdBuyback?.totalAmount) || 0;
      const paidVal = Number(sale.paidAmount) || 0;
      await Customer.updateOne(
        { _id: sale.customerId },
        [{ $set: { totalReceived: { $max: [0, { $subtract: [{ $ifNull: ["$totalReceived", 0] }, round2(paidVal + buybackVal)] }] } } }],
        { ...queryOpts, updatePipeline: true }
      );
    }

    // 3. Reverse Account Balance for all payments recorded on this sale
    if (Array.isArray(sale.payments) && sale.payments.length > 0) {
      for (const p of sale.payments) {
        // Only real cash went through a cashbox; allocation entries never did
        if (!isAdjustmentPayment(p) && Number(p.amount) > 0) {
          await reverseAccountTransaction({
            warehouseId: sale.warehouseId, adminId: sale.adminId,
            req,
            accountId: p.accountId,
            accountName: p.accountName,
            amount: Number(p.amount),
            direction: "In",
            session,
          });
        }
      }
    } else if (Number(sale.paidAmount) - (Number(sale.advanceAdjusted) || 0) > 0.005) {
      // Fallback for initial paid amount if payments array is empty (advance never touched a cashbox)
      await reverseAccountTransaction({
        warehouseId: sale.warehouseId, adminId: sale.adminId,
        req,
        accountId: sale.accountId,
        accountName: sale.accountName,
        amount: Math.round((Number(sale.paidAmount) - (Number(sale.advanceAdjusted) || 0)) * 100) / 100,
        direction: "In",
        session,
      });
    }

    // 3.1 Vehicle Rent (গাড়ি ভাড়া): return the fare to the Cash Box and remove its expense row
    const fareExpenses = await Expense.find({ saleId: sale._id, sourceType: SALE_TRANSPORT_SOURCE }, null, queryOpts);
    for (const fx of fareExpenses) {
      await reverseAccountTransaction({
        warehouseId: sale.warehouseId, adminId: sale.adminId,
        req,
        accountId: fx.accountId,
        accountName: fx.accountName,
        amount: Number(fx.amount) || 0,
        direction: "Out",
        session,
      });
    }
    if (fareExpenses.length > 0) {
      await Expense.deleteMany({ saleId: sale._id, sourceType: SALE_TRANSPORT_SOURCE }, queryOpts);
    }

    await logDeletion(req, "Sale", sale);
    // 4. Remove this memo's OWN PartyPayment records (same customer + company only)
    await PartyPayment.deleteMany(memoPartyPaymentFilter(sale), queryOpts);

    // 5. Delete the Sale document
    await Sale.findByIdAndDelete(id, queryOpts);

    if (session) {
      await session.commitTransaction();
      session.endSession();
    }
  } catch (error) {
    if (session) {
      await session.abortTransaction();
      session.endSession();
    }
    await discardDeletionLog("Sale", sale._id); // delete failed / rolled back -> the invoice still exists
    throw new apiError(500, error.message || "Failed to delete sales invoice");
  }

  // 6. Customer balance + remaining memos straight from the ledger (after the delete is committed)
  await rebuildCustomerBalance(sale.customerId);

  return res
    .status(200)
    .json(new apiResponse(200, "Sales invoice deleted and rolled back successfully", { id }));
});

// POST /api/v1/sales/:id/payments (Pay Now Modal sales-8.png)
export const addSalePayment = asyncHandler(async (req, res) => {
  // Payment status is 100% automated (sale creation, customer due receive / adjustment,
  // balance transfer, sales return). Manual per-invoice collection is disabled.
  if (process.env.ALLOW_MANUAL_SALE_PAYMENT !== "true") {
    throw new apiError(
      403,
      "Manual invoice payment is disabled. Use Customer Due Receive / Adjustment so Paid/Partial/Unpaid updates automatically."
    );
  }
  const { id } = req.params;
  const {
    amount,
    paymentDate = new Date(),
    paymentTypeId,
    paymentTypeName = "Cash",
    note = "",
  } = req.body;

  const paymentVal = Number(amount);
  if (!paymentVal || paymentVal <= 0) {
    throw new apiError(400, "A valid positive payment amount is required");
  }

  let sale = await Sale.findById(id);
  if (!sale) {
    throw new apiError(404, "Sales invoice not found");
  }

  if (!(await Sale.exists(scoped(req, { _id: id })))) throw new apiError(404, "Sales invoice not found or access denied");
  assertOwned(sale, "Sales invoice");

  // Make sure any adjustment/advance/transfer already cleared this memo before collecting cash
  await rebuildCustomerBalance(sale.customerId);
  sale = await Sale.findById(id);

  if (sale.dueAmount <= 0 || sale.paymentStatus === "Paid") {
    throw new apiError(
      400,
      "This memo is already cleared (Paid / settled via Customer Adjustment). Manual collection is blocked to avoid double counting."
    );
  }
  if (paymentVal > sale.dueAmount + 0.001) {
    throw new apiError(400, `Payment exceeds remaining memo due (৳${sale.dueAmount})`);
  }

  const customer = await Customer.findById(sale.customerId);
  if (!customer) {
    throw new apiError(404, "Customer not found");
  }

  const accInfo = await recordAccountTransaction({
    req,
    accountId: req.body.accountId,
    accountName: req.body.accountName,
    amount: paymentVal,
    direction: "In",
    warehouseId: sale.warehouseId,
  });

  const pCode = await generatePaymentCode();
  const partyPayment = await PartyPayment.create({
    paymentCode: pCode,
    paymentDate: toBDDate(paymentDate),
    partyType: "Customer",
    partyId: customer._id,
    partyName: customer.name || customer.customerName,
    businessType: sale.businessType,
    paymentCategory: "DuePayment",
    direction: "In",
    amount: paymentVal,
    paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
    paymentTypeName: paymentTypeName || "Cash",
    accountId: accInfo.accountId,
    accountName: accInfo.accountName,
    referenceInvoiceNo: sale.salesCode,
    note: note.trim() || `Sales invoice due settlement for ${sale.salesCode}`,
    adminId: sale.adminId,
    warehouseId: sale.warehouseId,
    warehouseName: sale.warehouseName || "",
    createdBy: req.user ? req.user._id : null,
  });

  const paymentRecord = {
    paymentCode: pCode,
    paymentDate: toBDDate(paymentDate),
    amount: paymentVal,
    paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
    paymentTypeName: paymentTypeName || "Cash",
    accountId: accInfo.accountId,
    accountName: accInfo.accountName,
    note: note.trim(),
    createdBy: req.user ? req.user._id : null,
    partyPaymentId: partyPayment._id,
  };

  sale.payments.push(paymentRecord);
  await sale.save();

  await Customer.updateOne({ _id: customer._id }, { $inc: { totalReceived: paymentVal } });
  await rebuildCustomerBalance(customer._id); // memo paid / due + customer balance from the ledger

  return res.status(200).json(
    new apiResponse(200, "Payment recorded successfully", {
      sale: (await Sale.findById(sale._id)) || sale,
      payment: paymentRecord,
    })
  );
});

// DELETE /api/v1/sales/:id/payments/:paymentId (View Payments Modal sales-9.png)
export const deleteSalePayment = asyncHandler(async (req, res) => {
  const { id, paymentId } = req.params;

  const sale = await Sale.findById(id);
  if (!sale) {
    throw new apiError(404, "Sales invoice not found");
  }

  if (!(await Sale.exists(scoped(req, { _id: id })))) throw new apiError(404, "Sales invoice not found or access denied");
  assertOwned(sale, "Sales invoice");

  const paymentIndex = sale.payments.findIndex(
    (p) => String(p._id) === String(paymentId)
  );
  if (paymentIndex === -1) {
    throw new apiError(404, "Payment transaction not found on this invoice");
  }

  const payment = sale.payments[paymentIndex];
  const paymentAmount = payment.amount || 0;

  // Allocation rows (Sales Return / Big Chick adjustment) are not money: they follow their source
  // document and are recomputed by the ledger rebuild, so they cannot be deleted one by one.
  if (isAdjustmentPayment(payment)) {
    throw new apiError(
      400,
      `এটি ${payment.paymentCode || ""} থেকে সমন্বয় - মূল এন্ট্রি (রিটার্ন / বড় মুরগি) পরিবর্তন করুন। (This row is an allocation from ${payment.paymentCode || "another entry"}; change that entry instead.)`
    );
  }

  // Reverse Account balance
  await reverseAccountTransaction({
    req,
    accountId: payment.accountId,
    accountName: payment.accountName,
    amount: paymentAmount,
    direction: "In",
  });

  // Remove PartyPayment if linked (only this customer's own record)
  if (payment.partyPaymentId) {
    await PartyPayment.deleteOne({ _id: payment.partyPaymentId, partyType: "Customer", partyId: sale.customerId });
  }

  await logDeletion(req, "Sale Payment", payment, { parent: sale, parentCode: sale.salesCode });
  sale.payments.splice(paymentIndex, 1);
  await sale.save();

  await Customer.updateOne(
    { _id: sale.customerId },
    [{ $set: { totalReceived: { $max: [0, { $subtract: [{ $ifNull: ["$totalReceived", 0] }, round2(paymentAmount)] }] } } }],
    { updatePipeline: true }
  );
  await rebuildCustomerBalance(sale.customerId); // memo paid / due + customer balance from the ledger

  return res.status(200).json(new apiResponse(200, "Payment deleted successfully", (await Sale.findById(sale._id)) || sale));
});

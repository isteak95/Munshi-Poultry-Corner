import mongoose from "mongoose";
import { Customer } from "../models/customer.model.js";
import { PartyPayment } from "../models/partyPayment.model.js";
import { attachCreatorNames } from "../utils/creatorNames.js";
import { Sale } from "../models/sale.model.js";
import { SalesReturn } from "../models/salesReturn.model.js";
import { CustomerAdvance } from "../models/customerAdvance.model.js";
import { BigChick } from "../models/bigChick.model.js";
import { Account } from "../models/account.model.js";
import { generatePaymentCode, generatePaymentCodes } from "./supplier.controller.js";
import { recordAccountTransaction } from "../utils/accountBalanceHelper.js";
import { finalizeLedger } from "../utils/ledgerHelper.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import {
  computeCustomerLedgerBalances,
  buildCustomerLedgerEntries,
  rebuildCustomerBalance,
  rebuildCustomerBalances,
  getCustomerLedgerNet,
  bigChickSummary,
  bigChickDetails,
} from "../utils/customerLedger.js";
import { salePaymentType } from "../utils/salePaymentType.js";
import { scoped, visibilityFilter, findVisible, resolveOwner, resolvePartyOwner, withOwner, assertOwned } from "../utils/access.js";
import { assertPartyDeletable, assertPartyDocsInWarehouse } from "../utils/partyDocs.js";
import { escapeRegex } from "../utils/searchHelper.js";
import { toBDDate, bdStartOfDay, bdEndOfDay } from "../utils/bdTime.js";
import { logDeletion } from "../utils/trashHelper.js";
import { logEdit, editSnapshot } from "../utils/editHelper.js";
import { findPaymentLinks, describePayment } from "../utils/partyTxnEngine.js";
import {
  requestBusiness,
  andConditions,
  businessFieldCondition,
  partyPaymentBusinessCondition,
  buildBusinessDocCondition,
  bigChickBusinessCondition,
} from "../utils/businessFilterHelper.js";

// Helper to generate next Customer Code CU0001+
export const generateCustomerCode = async () => {
  const customers = await Customer.find({ customerCode: /^CU\d+$/i }, { customerCode: 1 });
  let maxNum = 0;
  for (const c of customers) {
    const match = c.customerCode?.match(/\d+$/);
    if (match) {
      const num = parseInt(match[0], 10);
      if (num > maxNum) maxNum = num;
    }
  }
  return `CU${String(maxNum + 1).padStart(4, "0")}`;
};

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Opening Advance (প্রারম্ভিক জমা) from the customer form. undefined = field not sent.
const parseOpeningAdvance = (value) => {
  if (value === undefined || value === null || value === "") return undefined;
  const amount = r2(value);
  if (amount < 0) {
    throw new apiError(400, "Opening Balance / প্রারম্ভিক জমা cannot be negative");
  }
  return amount;
};

// GET /api/v1/customers
export const getAllCustomers = asyncHandler(async (req, res) => {
  const { businessType, search, hasDue, status, warehouseId, page = 1, limit = 100, withLedger } = req.query;
  const query = {};
  const andConds = [];

  const effectiveBusiness = requestBusiness(req, businessType);
  if (effectiveBusiness && effectiveBusiness !== "all") {
    query.businessType = { $in: [effectiveBusiness, "both"] };
  }

  if (status) {
    query.status = new RegExp(`^${status}$`, "i");
  }

  if (hasDue === "true") {
    andConds.push({
      $or: [
        { openingBalance: { $gt: 0 } },
        { salesDue: { $gt: 0 } },
        { salesReturnDue: { $gt: 0 } },
      ],
    });
  }

  if (search) {
    const searchRegex = new RegExp(escapeRegex(search.trim()), "i");
    andConds.push({
      $or: [
        { name: searchRegex },
        { customerName: searchRegex },
        { customerCode: searchRegex },
        { mobile: searchRegex },
        { phone: searchRegex },
      ],
    });
  }
  if (andConds.length) query.$and = andConds;

  // ONE visibility rule: Admin / Super Admin optional ?warehouseId=, Manager only their warehouse
  const finalQuery = scoped(req, query, { warehouseId });

  const customers = await Customer.find(finalQuery)
    .populate("createdBy", "name username email roleName")
    .populate("adminId", "name username email")
    .sort({ createdAt: -1 })
    .limit(Number(limit))
    .skip((Number(page) - 1) * Number(limit));

  const total = await Customer.countDocuments(finalQuery);

  // Compute footer aggregate sums
  const allMatching = await Customer.find(finalQuery);
  // "Current Due / Balance" = the SAME closing balance the "View Full Account" ledger shows
  // (replayed from every document), so list and ledger can never disagree.
  // Opt-in (?withLedger=true, used by the Customer List) - dropdown lookups skip the replay.
  const wantLedger = String(withLedger) === "true";
  const ledgerBalances = wantLedger ? await computeCustomerLedgerBalances(allMatching, visibilityFilter(req)) : new Map();
  const summary = allMatching.reduce(
    (acc, curr) => {
      acc.totalOpeningBalance += curr.openingBalance || 0;
      acc.totalSalesDue += curr.salesDue || 0;
      acc.totalSalesReturnDue += curr.salesReturnDue || 0;
      acc.totalDue += (curr.openingBalance || 0) + (curr.salesDue || 0);
      const lb = ledgerBalances.get(String(curr._id)) || 0;
      acc.totalLedgerDue += Math.max(0, lb);
      acc.totalLedgerAdvance += Math.max(0, -lb);
      acc.netLedgerBalance += lb;
      return acc;
    },
    { totalOpeningBalance: 0, totalSalesDue: 0, totalSalesReturnDue: 0, totalDue: 0, totalLedgerDue: 0, totalLedgerAdvance: 0, netLedgerBalance: 0 }
  );
  summary.netLedgerBalance = r2(summary.netLedgerBalance);
  const customersWithLedger = !wantLedger ? customers : customers.map((c) => {
    const lb = ledgerBalances.get(String(c._id)) ?? 0;
    return { ...c.toObject({ virtuals: true }), ledgerBalance: lb, ledgerDue: Math.max(0, lb), ledgerAdvance: Math.max(0, -lb) };
  });

  return res.status(200).json(
    new apiResponse(200, "Customers retrieved successfully", {
      customers: customersWithLedger,
      total,
      summary,
      page: Number(page),
      totalPages: Math.ceil(total / Number(limit)),
    })
  );
});

// GET /api/v1/customers/:id
export const getCustomerById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const customer = await findVisible(req, Customer, id);

  if (!customer) {
    throw new apiError(404, "Customer not found");
  }

  // Retrieve payment transaction history (same visibility rule as every list)
  const paymentQuery = scoped(req, { partyId: id, partyType: "Customer" });

  const payments = await PartyPayment.find(paymentQuery)
    .populate("paymentTypeId", "name")
    .populate("createdBy", "name email")
    .sort({ paymentDate: -1, createdAt: -1 });

  return res.status(200).json(
    new apiResponse(200, "Customer retrieved successfully", {
      customer,
      payments,
    })
  );
});

// POST /api/v1/customers
export const createCustomer = asyncHandler(async (req, res) => {
  const {
    name,
    customerName,
    customerCode,
    mobile,
    phone,
    email,
    gstNumber,
    taxNumber,
    locationLink,
    attachment,
    creditLimit = 0,
    country = "Bangladesh",
    state = "Dhaka",
    city,
    postcode,
    address,
    businessType,
    openingBalance = 0,
    status = "Active",
  } = req.body;

  const resolvedName = name || customerName;
  if (!resolvedName || !resolvedName.trim()) {
    throw new apiError(400, "Customer Name is required");
  }
  // D2: a customer belongs to exactly ONE warehouse (chosen at creation; Manager: their own)
  const owner = await resolveOwner(req, req.body.warehouseId);

  let finalCode = customerCode && customerCode.trim() ? customerCode.trim() : await generateCustomerCode();
  const existing = await Customer.findOne({ customerCode: finalCode });
  if (existing) {
    finalCode = await generateCustomerCode();
  }

  let resolvedBusinessType = businessType;
  if (!resolvedBusinessType) {
    resolvedBusinessType = req.businessType && req.businessType !== "all" ? req.businessType : "both";
  }

  const openingDue = Number(openingBalance || req.body.previousDue) || 0;
  const openingAdvance = parseOpeningAdvance(req.body.openingAdvance) ?? 0;
  // Signed original opening position: + due, - advance (the ledger's first row reads this)
  const initialOpeningBalance = r2(openingDue - openingAdvance);

  const customerPayload = withOwner(req, owner, {
    customerCode: finalCode,
    name: resolvedName.trim(),
    customerName: resolvedName.trim(),
    mobile: mobile ? mobile.trim() : "",
    phone: phone ? phone.trim() : "",
    email: email ? email.trim() : "",
    gstNumber: gstNumber ? gstNumber.trim() : "",
    taxNumber: taxNumber ? taxNumber.trim() : "",
    locationLink: locationLink ? locationLink.trim() : "",
    attachment: attachment || "",
    creditLimit: Number(creditLimit) || 0,
    country: country || "Bangladesh",
    state: state || "Dhaka",
    city: city ? city.trim() : "",
    postcode: postcode ? postcode.trim() : "",
    address: address ? address.trim() : "",
    businessType: resolvedBusinessType,
    openingBalance: openingDue,
    initialOpeningBalance, // original opening position - never consumed by payments
    // Opening advance is ordinary advance credit. The model's pre-save auto-reconcile offsets it against
    // the opening due, so a new customer never holds a due and an advance at the same time.
    openingAdvance,
    advanceBalance: openingAdvance,
    salesDue: 0,
    salesReturnDue: 0,
    totalReceived: 0,
    status: status || "Active",
  });

  const newCustomer = await Customer.create(customerPayload);

  return res.status(201).json(new apiResponse(201, "Customer created successfully", newCustomer));
});

// PUT /api/v1/customers/:id
export const updateCustomer = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const updateData = { ...req.body };

  // Opening advance is applied as a delta further down, never written straight onto the document
  const nextOpeningAdvance = parseOpeningAdvance(updateData.openingAdvance);
  delete updateData.openingAdvance;

  if (updateData.name && !updateData.customerName) updateData.customerName = updateData.name;
  if (updateData.customerName && !updateData.name) updateData.name = updateData.customerName;

  if (updateData.customerCode) {
    const existing = await Customer.findOne({ customerCode: updateData.customerCode, _id: { $ne: id } });
    if (existing) {
      throw new apiError(400, "Customer code already in use");
    }
  }

  if (updateData.openingBalance !== undefined) {
    updateData.openingBalance = Number(updateData.openingBalance) || 0;
  } else if (updateData.previousDue !== undefined) {
    updateData.openingBalance = Number(updateData.previousDue) || 0;
  }
  if (updateData.creditLimit !== undefined) {
    updateData.creditLimit = Number(updateData.creditLimit) || 0;
  }

  const query = scoped(req, { _id: id });
  // The original opening is system-managed: a client can never overwrite it directly. A manual edit of the
  // (remaining) opening balance shifts the original opening by the same delta so the ledger stays exact.
  delete updateData.initialOpeningBalance;
  delete updateData.adminId; // the company follows the warehouse, never the form
  delete updateData.createdBy;
  delete updateData.warehouseName;
  const editBefore = await Customer.findOne(query).lean(); // Edit History: state before this edit
  if (!editBefore) throw new apiError(404, "Customer not found");
  assertOwned(editBefore, "Customer");
  let movedOwner = null;
  if (updateData.warehouseId !== undefined) {
    if (String(updateData.warehouseId || "") === String(editBefore.warehouseId || "")) {
      delete updateData.warehouseId;
    } else {
      movedOwner = await resolveOwner(req, updateData.warehouseId);
      if (String(movedOwner.adminId) !== String(editBefore.adminId)) {
        throw new apiError(400, "গ্রাহককে অন্য কোম্পানির গুদামে সরানো যাবে না। (A customer cannot move to another company.)");
      }
      await assertPartyDocsInWarehouse("Customer", editBefore._id, movedOwner.warehouseId);
      updateData.warehouseId = movedOwner.warehouseId;
      updateData.warehouseName = movedOwner.warehouseName;
    }
  }
  if (updateData.openingBalance !== undefined) {
    const current = await Customer.findOne(query).select("openingBalance initialOpeningBalance");
    if (current) {
      const curRemaining = Number(current.openingBalance) || 0;
      const base = current.initialOpeningBalance ?? curRemaining;
      updateData.initialOpeningBalance = Math.round((base + (updateData.openingBalance - curRemaining)) * 100) / 100;
    }
  }
  let updatedCustomer = await Customer.findOneAndUpdate(query, updateData, { new: true, runValidators: true });
  if (!updatedCustomer) {
    throw new apiError(404, "Customer not found");
  }

  // Opening Advance (প্রারম্ভিক জমা): only the CHANGE moves the original opening position (advance is its
  // negative side). Due / advance / memo allocations are then derived from the ledger like every write.
  let openingChanged = updateData.openingBalance !== undefined;
  if (nextOpeningAdvance !== undefined) {
    const delta = r2(nextOpeningAdvance - (Number(updatedCustomer.openingAdvance) || 0));
    if (Math.abs(delta) >= 0.005) {
      const base = updatedCustomer.initialOpeningBalance ?? (Number(updatedCustomer.openingBalance) || 0);
      await Customer.updateOne(
        { _id: updatedCustomer._id },
        { $set: { openingAdvance: nextOpeningAdvance, initialOpeningBalance: r2(base - delta) } }
      );
      openingChanged = true;
    }
  }
  if (openingChanged) {
    updatedCustomer = (await rebuildCustomerBalance(updatedCustomer._id)) || updatedCustomer;
  }

  if (editBefore) await logEdit(req, "Customer", editBefore, updatedCustomer);

  return res.status(200).json(new apiResponse(200, "Customer updated successfully", updatedCustomer));
});

// PATCH /api/v1/customers/:id/status
export const toggleCustomerStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id });
  const customer = await Customer.findOne(query);
  if (!customer) {
    throw new apiError(404, "Customer not found");
  }
  assertOwned(customer, "Customer");

  const nextStatus = customer.status && customer.status.toLowerCase() === "active" ? "Inactive" : "Active";
  customer.status = nextStatus;
  await customer.save();

  return res.status(200).json(new apiResponse(200, `Customer status updated to ${nextStatus}`, customer));
});

// DELETE /api/v1/customers/:id
export const deleteCustomer = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id });
  const customer = await Customer.findOne(query);
  if (!customer) {
    throw new apiError(404, "Customer not found");
  }
  assertOwned(customer, "Customer");

  const isWalkIn =
    customer.customerCode === "CU0000" ||
    /walk-in/i.test(customer.name || customer.customerName || "");
  if (isWalkIn) {
    throw new apiError(400, "The system default POS Walk-in Customer cannot be deleted");
  }

  await assertPartyDeletable("Customer", customer);

  const activeDue = (customer.openingBalance || 0) + (customer.salesDue || 0);
  const returnDue = customer.salesReturnDue || 0;
  const totalActive = activeDue + returnDue;
  if (totalActive > 0) {
    throw new apiError(
      400,
      `Cannot delete customer with active balance of ৳ ${totalActive.toLocaleString()}. Please settle all outstanding dues first.`
    );
  }

  await logDeletion(req, "Customer", customer);
  await Customer.deleteOne({ _id: customer._id });
  return res.status(200).json(new apiResponse(200, "Customer deleted successfully", null));
});

// POST /api/v1/customers/:id/receive-due (হালখাতা বা বাকি আদায়)
export const receiveCustomerDue = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    amount,
    paymentTypeId,
    paymentTypeName = "Cash",
    paymentDate = new Date(),
    referenceInvoiceNo = "",
    note = "",
  } = req.body;

  const receiveAmount = Number(amount);
  if (!receiveAmount || receiveAmount <= 0) {
    throw new apiError(400, "Received amount must be greater than zero");
  }

  const query = scoped(req, { _id: id });
  const customer = await Customer.findOne(query);
  if (!customer) {
    throw new apiError(404, "Customer not found");
  }

  // Cash enters the cashbox first (validates the warehouse cashbox exists) before balances change
  const owner = await resolvePartyOwner(req, customer, "Customer");
  const accInfo = await recordAccountTransaction({
    req,
    accountId: req.body.accountId,
    accountName: req.body.accountName,
    amount: receiveAmount,
    direction: "In",
    warehouseId: owner.warehouseId,
  });

  // Create Master Ledger Payment Record (the receipt is the ledger credit row; balances follow it)
  const paymentCode = await generatePaymentCode();
  const paymentRecord = await PartyPayment.create(withOwner(req, owner, {
    paymentCode,
    paymentDate: toBDDate(paymentDate),
    partyType: "Customer",
    partyId: customer._id,
    partyName: customer.name || customer.customerName,
    businessType: customer.businessType || "both",
    paymentCategory: "DuePayment",
    direction: "In", // Cash received into business
    amount: receiveAmount,
    paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
    paymentTypeName: paymentTypeName || "Cash",
    accountId: accInfo.accountId,
    accountName: accInfo.accountName,
    referenceInvoiceNo: referenceInvoiceNo ? referenceInvoiceNo.trim() : "",
    note: note ? note.trim() : "",
  }));

  // Opening due -> oldest memos -> surplus advance: all derived from the ledger
  await Customer.updateOne({ _id: customer._id }, { $inc: { totalReceived: receiveAmount } });
  const freshCustomer = (await rebuildCustomerBalance(customer._id)) || customer;

  return res.status(201).json(
    new apiResponse(201, `Due collection of ৳ ${receiveAmount} recorded successfully for ${customer.name}`, {
      customer: freshCustomer,
      payment: paymentRecord,
    })
  );
});

// POST /api/v1/customers/:id/pay-return-due (Customer Sales Return Refund)
export const payCustomerReturnDue = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const {
    amount,
    paymentTypeId,
    paymentTypeName = "Cash",
    paymentDate = new Date(),
    note = "",
  } = req.body;

  const returnAmount = Number(amount);
  if (!returnAmount || returnAmount <= 0) {
    throw new apiError(400, "Refund amount must be greater than zero");
  }

  const query = scoped(req, { _id: id });
  const customer = await Customer.findOne(query);
  if (!customer) {
    throw new apiError(404, "Customer not found");
  }

  // Return value is credited to the customer's account, so a cash refund pays out of the advance
  // (ledger figure - the same one every screen shows)
  const refundable = Math.max(0, -(await getCustomerLedgerNet(customer)));
  if (refundable <= 0) {
    throw new apiError(400, "This customer has no sales return refund due pending");
  }
  if (returnAmount > refundable + 0.005) {
    throw new apiError(400, `Refund cannot exceed the customer's available balance of ৳ ${r2(refundable).toLocaleString()}`);
  }

  // Money leaving store to refund customer (direction: "Out") — validated before balances change
  const owner = await resolvePartyOwner(req, customer, "Customer");
  const accInfo = await recordAccountTransaction({
    req,
    accountId: req.body.accountId,
    accountName: req.body.accountName,
    amount: returnAmount,
    direction: "Out",
    warehouseId: owner.warehouseId,
  });

  const paymentCode = await generatePaymentCode();
  const paymentRecord = await PartyPayment.create(withOwner(req, owner, {
    paymentCode,
    paymentDate: toBDDate(paymentDate),
    partyType: "Customer",
    partyId: customer._id,
    partyName: customer.name || customer.customerName,
    businessType: customer.businessType || "both",
    paymentCategory: "ReturnDuePayment",
    direction: "Out", // Refund paid to customer
    amount: returnAmount,
    paymentTypeId: paymentTypeId && mongoose.Types.ObjectId.isValid(paymentTypeId) ? paymentTypeId : null,
    paymentTypeName: paymentTypeName || "Cash",
    accountId: accInfo.accountId,
    accountName: accInfo.accountName,
    note: note ? note.trim() : "",
  }));
  const freshCustomer = (await rebuildCustomerBalance(customer._id)) || customer; // refund = ledger debit

  return res.status(201).json(
    new apiResponse(201, `Sales return refund of ৳ ${returnAmount} recorded for ${customer.name}`, {
      customer: freshCustomer,
      payment: paymentRecord,
    })
  );
});

// GET /api/v1/customers/:id/payments
export const getCustomerPayments = asyncHandler(async (req, res) => {
  const { id } = req.params;
  // Only a customer of the caller's own company
  if (!(await Customer.exists(scoped(req, { _id: id })))) {
    throw new apiError(404, "Customer not found");
  }
  const payments = await PartyPayment.find(scoped(req, { partyId: id, partyType: "Customer" }))
    .populate("paymentTypeId", "name")
    .populate("createdBy", "name email")
    .sort({ paymentDate: -1, createdAt: -1 });

  // editable / link / cash / transfer flags for the Edit / Delete buttons
  const links = await findPaymentLinks(payments);
  const flagged = payments.map((pp) => ({ ...pp.toObject(), ...describePayment(pp, links) }));

  return res.status(200).json(new apiResponse(200, "Customer payments retrieved", flagged));
});

// POST /api/v1/customers/import
export const importCustomers = asyncHandler(async (req, res) => {
  const { customers } = req.body;
  if (!Array.isArray(customers) || customers.length === 0) {
    throw new apiError(400, "Customers array is required for bulk import");
  }

  if (customers.length > 500) {
    throw new apiError(400, "Maximum batch size for import is 500 customers");
  }

  // D2: imported customers belong to ONE chosen warehouse (Manager: their own)
  const owner = await resolveOwner(req, req.body.warehouseId);

  const importedList = [];
  const errors = [];

  for (let i = 0; i < customers.length; i++) {
    const row = customers[i];
    const name = row.name || row.customerName || row["Customer Name"] || row["Name"] || row["গ্রাহকের নাম"];
    if (!name || !name.trim()) {
      errors.push(`Row ${i + 1}: Customer Name is required`);
      continue;
    }

    let customerCode = row.customerCode || row["Customer Code"] || row["Customer ID"] || row["কাস্টমার আইডি"];
    if (!customerCode || !customerCode.trim()) {
      customerCode = await generateCustomerCode();
    } else {
      const exists = await Customer.findOne({ customerCode: customerCode.trim() });
      if (exists) {
        customerCode = await generateCustomerCode();
      }
    }

    const businessType = req.businessLocked ? req.businessType : row.businessType || row["Business Type"] || row["Business Scope"] || row["BusinessScope"] || (req.businessType !== "all" ? req.businessType : "both");
    const openingBalance = Number(row.openingBalance || row.previousDue || row["Previous Due"] || row["PreviousDue"] || row["Opening Balance"] || row["সাবেক বাকি"] || 0);
    const creditLimit = Number(row.creditLimit || row["Credit Limit"] || row["CreditLimit"] || 0);

    try {
      const created = await Customer.create(withOwner(req, owner, {
        customerCode: customerCode.trim(),
        name: name.trim(),
        customerName: name.trim(),
        mobile: row.mobile || row["Mobile"] || "",
        phone: row.phone || row["Phone"] || "",
        email: row.email || row["Email"] || "",
        gstNumber: row.gstNumber || row["GST Number"] || "",
        taxNumber: row.taxNumber || row["TAX Number"] || "",
        creditLimit,
        country: row.country || row["Country Name"] || row["Country"] || "Bangladesh",
        state: row.state || row["State Name"] || row["State"] || "Dhaka",
        city: row.city || row["City"] || "",
        postcode: row.postcode || row["Postcode"] || "",
        address: row.address || row["Address"] || "",
        businessType: ["poultry", "medicine", "both"].includes(businessType) ? businessType : "both",
        openingBalance,
        status: "Active",
      }));
      importedList.push(created);
    } catch (err) {
      errors.push(`Row ${i + 1}: ${err.message}`);
    }
  }

  return res.status(200).json(
    new apiResponse(200, `Successfully imported ${importedList.length} customers (${errors.length} failed)`, {
      importedCount: importedList.length,
      failedCount: errors.length,
      errors: errors.slice(0, 20),
    })
  );
});

// GET /api/v1/customers/:id/ledger   (strictly READ-ONLY: never reconciles / writes anything)
export const getCustomerLedger = asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Tenant / creator isolation
  const query = scoped(req, { _id: id });
  const customer = await Customer.findOne(query);
  if (!customer) {
    throw new apiError(404, "Customer not found");
  }

  const entries = await buildCustomerLedgerEntries(id, visibilityFilter(req));

  // Live balance kept on the customer document: (remaining opening + sales due) - advance
  const liveNet = r2(
    (Number(customer.openingBalance) || 0) + (Number(customer.salesDue) || 0) - (Number(customer.advanceBalance) || 0)
  );
  // TRUE opening position (stored, never consumed by payments). Customers saved before this field
  // existed fall back to their stored remaining opening until the repair script has run.
  const openingAmount = r2(customer.initialOpeningBalance ?? customer.openingBalance ?? 0);

  const { ledger, closingBalance } = finalizeLedger({
    entries,
    openingAmount,
    positiveSide: "debit",
    openingEntry: {
      date: customer.createdAt,
      type: "Opening Due",
      category: "Initial",
      code: customer.customerCode,
      description: "সাবেক বাকি (Opening Previous Due)",
      note: "Customer Opening Due",
    },
  });

  return res.status(200).json(
    new apiResponse(200, "Customer ledger retrieved successfully", {
      customer,
      ledger,
      closingBalance,
      // Diagnostics: ledger running balance vs. the balance stored on the customer (should be 0)
      balanceCheck: { ledgerNet: closingBalance, liveNet, difference: r2(closingBalance - liveNet) },
      initialOpeningBalance: openingAmount,
      salesDue: customer.salesDue,
      openingBalance: customer.openingBalance,
      advanceBalance: customer.advanceBalance,
      totalDue: customer.totalDue !== undefined ? customer.totalDue : (customer.openingBalance || 0) + (customer.salesDue || 0),
    })
  );
});

// POST /api/v1/customers/:id/discount   (Overall Discount / সার্বিক ছাড়)
// Pure customer credit: reduces the Due first (opening -> oldest open memos), any remainder becomes
// Customer Balance / Advance. It NEVER records an account transaction, so the Cash Box is untouched.
export const applyCustomerDiscount = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { amount, paymentDate } = req.body;
  const reason = String(req.body.reason ?? req.body.description ?? req.body.note ?? "").trim();

  const discountAmount = r2(amount);
  if (!discountAmount || discountAmount <= 0) {
    throw new apiError(400, "ছাড়ের পরিমাণ ০ এর বেশি হতে হবে (Discount amount must be greater than zero)");
  }
  if (!reason) {
    throw new apiError(400, "কারণ / বিবরণ লিখুন (Description / Reason is required)");
  }

  const query = scoped(req, { _id: id });
  const customer = await Customer.findOne(query);
  if (!customer) throw new apiError(404, "Customer not found");

  const owner = await resolvePartyOwner(req, customer, "Customer");
  const dueBefore = Math.max(0, await getCustomerLedgerNet(customer));

  // The ledger row is written first; if the balance rebuild fails it is removed again
  const paymentCode = await generatePaymentCode();
  const paymentRecord = await PartyPayment.create(withOwner(req, owner, {
    paymentCode,
    paymentDate: toBDDate(paymentDate),
    partyType: "Customer",
    partyId: customer._id,
    partyName: customer.name || customer.customerName,
    businessType: customer.businessType || "both",
    paymentCategory: "Discount",
    direction: "In", // credit to the customer (no money received)
    amount: discountAmount,
    paymentTypeId: null,
    paymentTypeName: "Discount",
    accountId: null,
    accountName: "",
    note: reason,
  }));

  let freshCustomer;
  try {
    freshCustomer = await rebuildCustomerBalance(customer._id); // opening -> oldest memos -> advance
  } catch (err) {
    await PartyPayment.findByIdAndDelete(paymentRecord._id);
    await rebuildCustomerBalance(customer._id).catch(() => {});
    throw err;
  }

  const appliedToDue = r2(Math.min(dueBefore, discountAmount));
  return res.status(201).json(
    new apiResponse(201, `Overall discount of ৳ ${discountAmount} applied for ${customer.name || customer.customerName}`, {
      customer: freshCustomer || customer,
      payment: paymentRecord,
      appliedToDue,
      appliedToAdvance: r2(discountAmount - appliedToDue),
    })
  );
});

// POST /api/v1/customers/:id/add-balance
export const addCustomerBalance = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { amount, accountId, paymentTypeId, note, paymentDate } = req.body;

  const parsedAmount = Number(amount);
  if (!parsedAmount || parsedAmount <= 0) {
    throw new apiError(400, "Valid amount greater than 0 is required");
  }

  const query = scoped(req, { _id: id });
  const customer = await Customer.findOne(query);
  if (!customer) throw new apiError(404, "Customer not found");

  const owner = await resolvePartyOwner(req, customer, "Customer");
  const accountResult = await recordAccountTransaction({
    req,
    accountId,
    amount: parsedAmount,
    direction: "In",
    warehouseId: owner.warehouseId,
  });

  const paymentCode = await generatePaymentCode();
  const paymentRecord = await PartyPayment.create(withOwner(req, owner, {
    paymentCode,
    paymentDate: toBDDate(paymentDate),
    partyType: "Customer",
    partyId: customer._id,
    partyName: customer.name || customer.customerName,
    businessType: customer.businessType || "both",
    paymentCategory: "BalanceAdd",
    direction: "In",
    amount: parsedAmount,
    accountId: accountResult.accountId,
    accountName: accountResult.accountName,
    paymentTypeId: paymentTypeId || null,
    paymentTypeName: "Deposit / Add Balance",
    note: note || "Customer Balance Added / জমার ব্যালেন্স যোগ",
  }));
  // Credit: offsets the due first (opening -> oldest memos), remainder is advance - from the ledger
  const freshCustomer = (await rebuildCustomerBalance(customer._id)) || customer;

  return res.status(200).json(
    new apiResponse(200, "Customer balance added successfully", {
      customer: freshCustomer,
      paymentRecord,
    })
  );
});

// POST /api/v1/customers/:id/withdraw
export const withdrawCustomerBalance = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { amount, accountId, paymentTypeId, note, paymentDate } = req.body;

  const parsedAmount = Number(amount);
  if (!parsedAmount || parsedAmount <= 0) {
    throw new apiError(400, "Valid amount greater than 0 is required");
  }

  const query = scoped(req, { _id: id });
  const customer = await Customer.findOne(query);
  if (!customer) throw new apiError(404, "Customer not found");

  // A withdrawal is allowed even when the customer has no balance (0) or is already in Due.
  // Cash leaves the selected Cash Box; the customer's advance is consumed first and whatever exceeds
  // it is ADDED to the customer's Due (not tied to any memo -> `openingBalance`). Ledger:
  // BalanceWithdraw = Debit (+amount); the stored figures are rebuilt from the ledger afterwards.
  const currentAdvance = Math.max(0, -(await getCustomerLedgerNet(customer)));
  const fromAdvance = Math.min(currentAdvance, parsedAmount);
  const addedToDue = Math.round((parsedAmount - fromAdvance) * 100) / 100;

  const owner = await resolvePartyOwner(req, customer, "Customer");
  const accountResult = await recordAccountTransaction({
    req,
    accountId,
    amount: parsedAmount,
    direction: "Out",
    warehouseId: owner.warehouseId,
  });

  const paymentCode = await generatePaymentCode();
  const paymentRecord = await PartyPayment.create(withOwner(req, owner, {
    paymentCode,
    paymentDate: toBDDate(paymentDate),
    partyType: "Customer",
    partyId: customer._id,
    partyName: customer.name || customer.customerName,
    businessType: customer.businessType || "both",
    paymentCategory: "BalanceWithdraw",
    direction: "Out",
    amount: parsedAmount,
    accountId: accountResult.accountId,
    accountName: accountResult.accountName,
    paymentTypeId: paymentTypeId || null,
    paymentTypeName: "Cash Refund / Withdraw",
    note: note || (addedToDue > 0
      ? `Customer Withdraw — ৳${addedToDue} বাকিতে যোগ হয়েছে (added to Due)`
      : "Customer Balance Withdrawn / জমার টাকা ফেরত"),
  }));
  const freshCustomer = (await rebuildCustomerBalance(customer._id)) || customer;

  return res.status(200).json(
    new apiResponse(200, addedToDue > 0
      ? `Withdrawn ৳${parsedAmount}: ৳${fromAdvance} from balance, ৳${addedToDue} added to Due`
      : "Customer balance withdrawn successfully", {
      customer: freshCustomer,
      paymentRecord,
      fromAdvance,
      addedToDue,
    })
  );
});

// POST /api/v1/customers/transfer
export const transferCustomerBalance = asyncHandler(async (req, res) => {
  const { fromCustomerId, toCustomerId, amount, note, transferDate } = req.body;

  if (!fromCustomerId || !toCustomerId) {
    throw new apiError(400, "প্রেরক কাস্টমার এবং প্রাপক কাস্টমার উভয়টি নির্বাচন করা আবশ্যক");
  }

  if (String(fromCustomerId) === String(toCustomerId)) {
    throw new apiError(400, "একই কাস্টমারের মধ্যে ট্রান্সফার সম্ভব নয়। ভিন্ন প্রাপক নির্বাচন করুন।");
  }

  const parsedAmount = Number(amount);
  if (!parsedAmount || parsedAmount <= 0) {
    throw new apiError(400, "সঠিক ট্রান্সফার পরিমাণ দিন (০ এর বেশি হতে হবে)");
  }

  const fromQuery = scoped(req, { _id: fromCustomerId });
  const toQuery = scoped(req, { _id: toCustomerId });

  const fromCustomer = await Customer.findOne(fromQuery);
  if (!fromCustomer) throw new apiError(404, "Source customer not found or access denied");

  const toCustomer = await Customer.findOne(toQuery);
  if (!toCustomer) throw new apiError(404, "Destination customer not found or access denied");

  // D5: a transfer never crosses warehouses - both legs live in the (shared) warehouse
  const owner = await resolvePartyOwner(req, fromCustomer, "Customer");
  if (String(toCustomer.warehouseId || "") !== String(owner.warehouseId)) {
    throw new apiError(
      400,
      "ভিন্ন গুদামের গ্রাহকের মধ্যে ট্রান্সফার করা যাবে না। (Customers of different warehouses cannot transfer balance.)"
    );
  }

  // Sender can only pass on advance it really holds (ledger figure - the one every screen shows)
  const fromAdvance = r2(Math.max(0, -(await getCustomerLedgerNet(fromCustomer))));
  if (fromAdvance + 0.005 < parsedAmount) {
    throw new apiError(
      400,
      `প্রেরক কাস্টমার "${fromCustomer.name}" এর জমার ব্যালেন্স (৳${fromAdvance}) কম রয়েছে। সর্বোচ্চ ৳${fromAdvance} ট্রান্সফার করা সম্ভব।`
    );
  }

  // Both legs are ledger rows; the balances of both customers are rebuilt from them afterwards
  const transferCode = `TRF${Date.now().toString().slice(-6)}`;
  // Safely generate 2 guaranteed unique, distinct payment codes for Out & In legs
  const [pCode1, pCode2] = await generatePaymentCodes(2);

  let outPayment, inPayment;
  try {
    outPayment = await PartyPayment.create(withOwner(req, owner, {
      paymentCode: pCode1,
      paymentDate: toBDDate(transferDate),
      partyType: "Customer",
      partyId: fromCustomer._id,
      partyName: fromCustomer.name || fromCustomer.customerName,
      businessType: fromCustomer.businessType || "both",
      paymentCategory: "CustomerTransferOut",
      direction: "Out",
      amount: parsedAmount,
      relatedPartyId: toCustomer._id,
      relatedPartyName: toCustomer.name || toCustomer.customerName,
      transferCode,
      paymentTypeName: "Internal Transfer",
      note: note ? `${note} (Transferred to ${toCustomer.name})` : `Transferred to ${toCustomer.name}`,
    }));

    inPayment = await PartyPayment.create(withOwner(req, owner, {
      paymentCode: pCode2,
      paymentDate: toBDDate(transferDate),
      partyType: "Customer",
      partyId: toCustomer._id,
      partyName: toCustomer.name || toCustomer.customerName,
      businessType: toCustomer.businessType || "both",
      paymentCategory: "CustomerTransferIn",
      direction: "In",
      amount: parsedAmount,
      relatedPartyId: fromCustomer._id,
      relatedPartyName: fromCustomer.name || fromCustomer.customerName,
      transferCode,
      paymentTypeName: "Internal Transfer",
      note: note ? `${note} (Transferred from ${fromCustomer.name})` : `Transferred from ${fromCustomer.name}`,
    }));
  } catch (err) {
    // A half-written transfer is removed again (no balance was touched yet)
    if (outPayment?._id) {
      await PartyPayment.findByIdAndDelete(outPayment._id);
    }
    throw err;
  }

  // Receiver: open memos settled oldest first, remainder advance. Sender: advance reduced.
  const [freshTo, freshFrom] = await rebuildCustomerBalances(toCustomer._id, fromCustomer._id);

  return res.status(200).json(
    new apiResponse(200, "Customer balance transferred successfully", {
      transferCode,
      fromCustomer: freshFrom || fromCustomer,
      toCustomer: freshTo || toCustomer,
      outPayment,
      inPayment,
    })
  );
});

// GET /api/v1/customers/all-history
export const getAllCustomerHistory = asyncHandler(async (req, res) => {
  const { customerId, type, startDate, endDate, search, businessType, limit = 200 } = req.query;
  // Same business rule as every list / report (utils/businessFilterHelper.js); a locked user stays locked
  const histBiz = requestBusiness(req, businessType);
  const qtyText = (n) => String(Math.round((Number(n) || 0) * 1000) / 1000);

  const dateFilter = {};
  if (startDate) dateFilter.$gte = bdStartOfDay(startDate);
  if (endDate) dateFilter.$lte = bdEndOfDay(endDate);
  const hasDateFilter = Boolean(startDate || endDate);

  // 1. Fetch Sales
  const scopeFilter = visibilityFilter(req, { warehouseId: req.query.warehouseId });
  const saleQuery = {};
  if (customerId && mongoose.Types.ObjectId.isValid(customerId)) saleQuery.customerId = customerId;
  if (hasDateFilter) saleQuery.salesDate = dateFilter;
  if (search && search.trim()) {
    const sRegex = new RegExp(escapeRegex(search.trim()), "i");
    saleQuery.$or = [{ salesCode: sRegex }, { customerName: sRegex }];
  }
  const finalSaleQuery = andConditions(saleQuery, await buildBusinessDocCondition(histBiz), scopeFilter);
  const sales = await Sale.find(finalSaleQuery)
    .select("salesCode salesDate customerId customerName grandTotal paidAmount dueAmount paymentStatus businessType createdAt createdBy totalQuantity items.itemName items.quantity items.unitName payments adminId")
    .lean();

  // 2. Fetch Party Payments
  const ppQuery = { partyType: "Customer" };
  if (customerId && mongoose.Types.ObjectId.isValid(customerId)) ppQuery.partyId = customerId;
  if (hasDateFilter) ppQuery.paymentDate = dateFilter;
  if (search && search.trim()) {
    const sRegex = new RegExp(escapeRegex(search.trim()), "i");
    ppQuery.$or = [
      { paymentCode: sRegex },
      { partyName: sRegex },
      { relatedPartyName: sRegex },
      { note: sRegex },
      { referenceInvoiceNo: sRegex },
    ];
  }
  // Money Add / Withdraw / Transfer entries ignore the business toggle (warehouse + role only)
  const finalPpQuery = andConditions(ppQuery, partyPaymentBusinessCondition(histBiz), scopeFilter);
  const partyPayments = await PartyPayment.find(finalPpQuery).lean();

  const items = [];

  // Add Sales
  for (const s of sales) {
    const lines = s.items || [];
    const totalQty = Number(s.totalQuantity) || lines.reduce((t, it) => t + (Number(it.quantity) || 0), 0);
    const itemsText = lines
      .map((it) => `${it.itemName || "Item"} × ${qtyText(it.quantity)}${it.unitName ? ` ${it.unitName}` : ""}`)
      .join(", ");
    items.push({
      _id: s._id,
      source: "Sale",
      sourceId: s._id,
      adminId: s.adminId || null, // company -> its memo header on print
      quantity: totalQty,
      quantityText: totalQty > 0 ? qtyText(totalQty) : "",
      details: itemsText,
      date: s.salesDate || s.createdAt,
      createdAt: s.createdAt || null, // Created at
      createdById: s.createdBy || null, // -> createdBy (name) before the response
      type: "Sale",
      categoryText: "Sales Memo",
      code: s.salesCode,
      partyName: s.customerName,
      partyId: s.customerId,
      description: `বিক্রয় মেমো (${s.salesCode}) - ${s.paymentStatus || "Due"}`,
      method: salePaymentType(s), // same Payment Type as the Sale Memo List & ledger
      debit: Number(s.grandTotal) || 0,
      credit: 0,
      amount: Number(s.grandTotal) || 0,
      paidAmount: Number(s.paidAmount) || 0,
      dueAmount: Number(s.dueAmount) || 0,
      note: `Paid ৳${Number(s.paidAmount) || 0}, Due ৳${Number(s.dueAmount) || 0}`,
    });
  }

  // Add Payments (with Edit / Delete / memo-link flags)
  const paymentLinks = await findPaymentLinks(partyPayments);
  for (const pp of partyPayments) {
    let typeLabel = "Due Payment";
    let categoryText = "Due Collection";
    let desc = `নগদ আদায় (${pp.paymentTypeName || "Cash"})`;
    let isDebit = false;

    if (pp.paymentCategory === "BalanceAdd") {
      typeLabel = "Balance Add";
      categoryText = "Deposit Top-up";
      desc = `ব্যালেন্স যোগ (${pp.accountName || "Account"})`;
    } else if (pp.paymentCategory === "BalanceWithdraw") {
      typeLabel = "Balance Withdraw";
      categoryText = "Deposit Refund";
      desc = `ব্যালেন্স উত্তোলন/ফেরত (${pp.accountName || "Account"})`;
      isDebit = true;
    } else if (pp.paymentCategory === "CustomerTransferIn") {
      typeLabel = "Transfer In";
      categoryText = "Transfer";
      desc = `ট্রান্সফার গ্রহণ (${pp.relatedPartyName || "Customer"})`;
    } else if (pp.paymentCategory === "CustomerTransferOut") {
      typeLabel = "Transfer Out";
      categoryText = "Transfer";
      desc = `ট্রান্সফার প্রদান (${pp.relatedPartyName || "Customer"})`;
      isDebit = true;
    } else if (pp.paymentCategory === "AdvancePayment") {
      typeLabel = "Advance Booking";
      categoryText = "Advance";
      desc = `অগ্রিম বুকিং (${pp.paymentTypeName || "Cash"})`;
    } else if (pp.paymentCategory === "ReturnDuePayment") {
      typeLabel = "Return Refund";
      categoryText = "Return Due";
      desc = `ফেরত সমন্বয় (${pp.accountName || "Account"})`;
      isDebit = true;
    } else if (pp.paymentCategory === "Discount") {
      typeLabel = "Discount";
      categoryText = "Overall Discount";
      desc = "সার্বিক ছাড় (Overall Discount)";
    }

    items.push({
      ...describePayment(pp, paymentLinks),
      _id: pp._id,
      source: "PartyPayment",
      sourceId: pp._id,
      adminId: pp.adminId || null, // company -> its memo header on print
      accountId: pp.accountId || null,
      paymentTypeId: pp.paymentTypeId || null,
      paymentTypeName: pp.paymentTypeName || "",
      paymentCategory: pp.paymentCategory,
      direction: pp.direction,
      accountName: pp.accountName || "",
      relatedPartyName: pp.relatedPartyName || "",
      referenceInvoiceNo: pp.referenceInvoiceNo || "",
      date: pp.paymentDate || pp.createdAt,
      createdAt: pp.createdAt || null, // Created at
      createdById: pp.createdBy || null, // -> createdBy (name) before the response
      type: typeLabel,
      categoryText,
      code: pp.paymentCode,
      partyName: pp.partyName,
      partyId: pp.partyId,
      description: desc,
      method: pp.paymentCategory === "Discount" ? "Discount" : pp.paymentTypeName || pp.accountName || "Cash",
      debit: isDebit ? Number(pp.amount) || 0 : 0,
      credit: isDebit ? 0 : Number(pp.amount) || 0,
      amount: Number(pp.amount) || 0,
      transferCode: pp.transferCode,
      note: pp.note || "",
    });
  }

  // Add Sales Returns (credit to customer) so this feed matches the per-customer ledger
  const srQuery = { returnStatus: { $in: ["Return", "Returned"] } };
  if (customerId && mongoose.Types.ObjectId.isValid(customerId)) srQuery.customerId = customerId;
  if (hasDateFilter) srQuery.returnDate = dateFilter;
  if (search && search.trim()) {
    const sRegex = new RegExp(escapeRegex(search.trim()), "i");
    srQuery.$or = [{ returnCode: sRegex }, { customerName: sRegex }];
  }
  const finalSrQuery = andConditions(srQuery, await buildBusinessDocCondition(histBiz), scopeFilter);
  const salesReturnDocs = await SalesReturn.find(finalSrQuery)
    .select("returnCode returnDate createdAt createdBy customerId customerName grandTotal adminId")
    .lean();
  for (const r of salesReturnDocs) {
    const total = Number(r.grandTotal) || 0;
    if (total <= 0) continue;
    items.push({
      _id: r._id,
      source: "SalesReturn",
      sourceId: r._id,
      adminId: r.adminId || null, // company -> its memo header on print
      date: r.returnDate || r.createdAt,
      createdAt: r.createdAt || null, // Created at
      createdById: r.createdBy || null, // -> createdBy (name) before the response
      type: "Sales Return",
      categoryText: "Return",
      code: r.returnCode,
      partyName: r.customerName,
      partyId: r.customerId,
      description: `পণ্য ফেরত (${r.returnCode})`,
      method: "Return Credit",
      debit: 0,
      credit: total,
      amount: total,
      note: `Return total ৳${total}`,
    });
  }

  // Add Big Chick vouchers (credit to customer)
  const bcQuery = {};
  if (customerId && mongoose.Types.ObjectId.isValid(customerId)) bcQuery.customerId = customerId;
  if (hasDateFilter) bcQuery.bigChickDate = dateFilter;
  if (search && search.trim()) {
    const sRegex = new RegExp(escapeRegex(search.trim()), "i");
    bcQuery.$or = [{ bigChickCode: sRegex }, { customerName: sRegex }, { customerMobile: sRegex }, { note: sRegex }];
  }
  const finalBcQuery = andConditions(bcQuery, bigChickBusinessCondition(histBiz), scopeFilter);
  const bigChickDocs = await BigChick.find(finalBcQuery).lean();
  for (const bc of bigChickDocs) {
    const total = Number(bc.grandTotal) || 0;
    if (total <= 0) continue;
    items.push({
      _id: bc._id,
      source: "BigChick",
      sourceId: bc._id,
      adminId: bc.adminId || null, // company -> its memo header on print
      quantity: Number(bc.totalPieces) || 0,
      quantityText: `${Number(bc.totalPieces) || 0} পিস / ${Number(bc.totalKg) || 0} কেজি`,
      bigChick: bigChickDetails(bc),
      date: bc.bigChickDate || bc.createdAt,
      createdAt: bc.createdAt || null, // Created at
      createdById: bc.createdBy || null, // -> createdBy (name) before the response
      type: "Big Chick",
      categoryText: "Big Chick",
      code: bc.bigChickCode,
      partyName: bc.customerName,
      partyId: bc.customerId,
      description: bigChickSummary(bc),
      method: "Big Chick",
      debit: 0,
      credit: total,
      amount: total,
      note: bc.note || "",
    });
  }

  let filtered = items;
  if (type && type !== "all" && type !== "All") {
    filtered = items.filter(
      (i) => i.type.toLowerCase() === type.toLowerCase() || i.categoryText.toLowerCase() === type.toLowerCase()
    );
  }

  filtered.sort((a, b) => new Date(b.date) - new Date(a.date));

  const totalSales = items.filter((i) => i.type === "Sale").reduce((sum, i) => sum + i.amount, 0);
  const totalReceived = items
    .filter((i) => i.type === "Due Payment" || i.type === "Balance Add" || i.type === "Advance Booking" || i.type === "Big Chick")
    .reduce((sum, i) => sum + i.amount, 0);
  const totalDiscount = items.filter((i) => i.type === "Discount").reduce((sum, i) => sum + i.amount, 0);
  const totalWithdrawn = items.filter((i) => i.type === "Balance Withdraw").reduce((sum, i) => sum + i.amount, 0);
  const totalTransferred = items.filter((i) => i.type === "Transfer Out").reduce((sum, i) => sum + i.amount, 0);

  return res.status(200).json(
    new apiResponse(200, "All customer transaction history fetched successfully", {
      stats: {
        totalSales,
        totalReceived,
        totalWithdrawn,
        totalTransferred,
        totalDiscount,
        totalTransactions: filtered.length,
      },
      // limit=all -> the complete filtered list (used by Print / PDF / CSV export)
      // Created by (name) + Created at on every row
      history: await attachCreatorNames(String(limit) === "all" ? filtered : filtered.slice(0, Number(limit) || 200)),
    })
  );
});

/**
 * READ-ONLY data integrity check (Phase 6).
 *
 *   1. OWNERSHIP  every business record has adminId (company); warehouse-bound records have warehouseId
 *   2. WAREHOUSE  a memo / voucher / payment lives in its party's warehouse (and company); a linked
 *                 return lives with its memo; cashboxes used on a memo belong to that warehouse
 *   3. LEDGER     per party: ledger closing balance == the balance the party list shows, memo list
 *                 dues add up to the party's due, and the ledger rebuild would change nothing
 *
 * It NEVER writes: index builds are off and every driver write method throws.
 *
 *   node scripts/verifyIntegrity.js --uri mongodb://127.0.0.1:27099/role_matrix
 *   (no --uri -> MONGODB_URI from the environment; the URI must be given explicitly either way)
 * Exit code 0 = clean, 1 = problems found, 2 = could not run.
 */
import mongoose from "mongoose";

const argUri = (() => {
  const i = process.argv.indexOf("--uri");
  return i > 0 ? process.argv[i + 1] : null;
})();
const URI = argUri || process.env.MONGODB_URI;
if (!URI) {
  console.error("Usage: node scripts/verifyIntegrity.js --uri <mongodb uri>");
  process.exit(2);
}

// ---- read-only guard -------------------------------------------------------------------------
mongoose.set("autoIndex", false);
mongoose.set("autoCreate", false);
const WRITE_METHODS = [
  "insertOne", "insertMany", "updateOne", "updateMany", "replaceOne", "deleteOne", "deleteMany",
  "findOneAndUpdate", "findOneAndReplace", "findOneAndDelete", "bulkWrite", "createIndex", "createIndexes",
  "dropIndex", "dropIndexes", "drop", "rename",
];
for (const m of WRITE_METHODS) {
  const proto = mongoose.mongo.Collection.prototype;
  if (typeof proto[m] === "function") {
    proto[m] = function blockedWrite() {
      throw new Error(`verifyIntegrity is read-only: blocked ${m} on ${this.collectionName}`);
    };
  }
}

const { Customer } = await import("../src/models/customer.model.js");
const { Supplier } = await import("../src/models/supplier.model.js");
const { Sale } = await import("../src/models/sale.model.js");
const { SalesReturn } = await import("../src/models/salesReturn.model.js");
const { Purchase } = await import("../src/models/purchase.model.js");
const { PurchaseReturn } = await import("../src/models/purchaseReturn.model.js");
const { Quotation } = await import("../src/models/quotation.model.js");
const { BigChick } = await import("../src/models/bigChick.model.js");
const { CustomerAdvance } = await import("../src/models/customerAdvance.model.js");
const { PartyPayment } = await import("../src/models/partyPayment.model.js");
const { Account } = await import("../src/models/account.model.js");
const { MoneyDeposit } = await import("../src/models/moneyDeposit.model.js");
const { MoneyWithdrawal } = await import("../src/models/moneyWithdrawal.model.js");
const { MoneyTransfer } = await import("../src/models/moneyTransfer.model.js");
const { Expense } = await import("../src/models/expense.model.js");
const { StockAdjustment } = await import("../src/models/stockAdjustment.model.js");
const { StockTransfer } = await import("../src/models/stockTransfer.model.js");
const { Warehouse } = await import("../src/models/warehouse.model.js");
const { Item } = await import("../src/models/item.model.js");
const { Category } = await import("../src/models/category.model.js");
const { Brand } = await import("../src/models/brand.model.js");
const { Unit } = await import("../src/models/unit.model.js");
const { User } = await import("../src/models/user.model.js");
const { computeCustomerLedgerBalances, planCustomerRebuild } = await import("../src/utils/customerLedger.js");
const { computeSupplierLedgerBalances } = await import("../src/controllers/supplier.controller.js");

await mongoose.connect(URI);
console.log(`Read-only check of database "${mongoose.connection.db.databaseName}"\n`);

const problems = []; // { check, where, detail }
const add = (check, where, detail) => problems.push({ check, where, detail });
const idOf = (v) => String(v?._id || v || "");
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const codeOf = (d) => d.salesCode || d.returnCode || d.purchaseCode || d.quotationCode || d.bigChickCode || d.advanceCode || d.paymentCode || d.depositCode || d.withdrawalCode || d.transferCode || d.expenseCode || d.adjustmentCode || d.customerCode || d.supplierCode || d.accountNumber || d.name || d.email || idOf(d._id);

// ---- 1. OWNERSHIP ----------------------------------------------------------------------------
const WAREHOUSE_BOUND = [Customer, Supplier, Sale, SalesReturn, Purchase, PurchaseReturn, Quotation, BigChick, CustomerAdvance, PartyPayment, StockAdjustment];
const COMPANY_LEVEL = [Account, Warehouse, Item, Category, Brand, Unit, Expense, MoneyDeposit, MoneyWithdrawal, MoneyTransfer, StockTransfer];
const counts = {};
for (const Model of [...WAREHOUSE_BOUND, ...COMPANY_LEVEL]) {
  const docs = await Model.find({}).lean();
  counts[Model.modelName] = docs.length;
  for (const d of docs) {
    if (!d.adminId) add("ownership", `${Model.modelName} ${codeOf(d)}`, "no adminId (company)");
    if (WAREHOUSE_BOUND.includes(Model) && !d.warehouseId) add("ownership", `${Model.modelName} ${codeOf(d)}`, "no warehouseId");
  }
}
for (const u of await User.find({}).lean()) {
  const role = String(u.roleName || "").toLowerCase();
  if (role === "super admin" || role === "superadmin") continue;
  if (!u.adminId) add("ownership", `User ${u.email}`, "no adminId (company)");
  if (role !== "admin" && !u.warehouseId) add("ownership", `User ${u.email}`, "manager / staff without warehouseId");
}

// ---- 2. WAREHOUSE consistency ----------------------------------------------------------------
const byId = async (Model) => new Map((await Model.find({}).lean()).map((d) => [idOf(d._id), d]));
const customers = await byId(Customer);
const suppliers = await byId(Supplier);
const accounts = await byId(Account);
const sales = await byId(Sale);
const purchases = await byId(Purchase);
const sameHome = (check, label, docWh, docAdmin, party, partyLabel) => {
  if (!party) return add(check, label, `${partyLabel} not found`);
  if (idOf(party.warehouseId) !== idOf(docWh)) add(check, label, `${partyLabel} ${party.customerCode || party.supplierCode || party.name} is in another warehouse`);
  if (party.adminId && docAdmin && idOf(party.adminId) !== idOf(docAdmin)) add(check, label, `${partyLabel} belongs to another company`);
};
const cashboxesOk = (label, d) => {
  for (const p of d.payments || []) {
    if (!p?.accountId) continue;
    const acc = accounts.get(idOf(p.accountId));
    if (!acc) add("warehouse", label, `payment ${p.paymentCode || ""} uses a cashbox that no longer exists`);
    else if (acc.warehouseId && idOf(acc.warehouseId) !== idOf(d.warehouseId)) add("warehouse", label, `payment ${p.paymentCode || ""} used cashbox "${acc.accountName}" of another warehouse`);
  }
};
for (const [label, Model, partyKey, partyMap] of [
  ["Sale", Sale, "customerId", customers],
  ["Sales Return", SalesReturn, "customerId", customers],
  ["Quotation", Quotation, "customerId", customers],
  ["Big Chick", BigChick, "customerId", customers],
  ["Advance", CustomerAdvance, "customerId", customers],
  ["Purchase", Purchase, "supplierId", suppliers],
  ["Purchase Return", PurchaseReturn, "supplierId", suppliers],
]) {
  for (const d of await Model.find({}).lean()) {
    const where = `${label} ${codeOf(d)}`;
    sameHome("warehouse", where, d.warehouseId, d.adminId, partyMap.get(idOf(d[partyKey])), partyKey === "customerId" ? "customer" : "supplier");
    cashboxesOk(where, d);
    if (label === "Big Chick") {
      for (const [i, row] of (d.rows || []).entries()) {
        if (row.supplierId) sameHome("warehouse", `${where} row ${i + 1}`, d.warehouseId, d.adminId, suppliers.get(idOf(row.supplierId)), "buyer");
      }
    }
    if (label === "Sales Return" && d.saleId) {
      const s = sales.get(idOf(d.saleId));
      if (!s) add("warehouse", where, "linked sale no longer exists");
      else if (idOf(s.warehouseId) !== idOf(d.warehouseId) || idOf(s.customerId) !== idOf(d.customerId)) add("warehouse", where, `linked sale ${s.salesCode} is another customer / warehouse`);
    }
    if (label === "Purchase Return" && d.purchaseId) {
      const p = purchases.get(idOf(d.purchaseId));
      if (!p) add("warehouse", where, "linked purchase no longer exists");
      else if (idOf(p.warehouseId) !== idOf(d.warehouseId) || idOf(p.supplierId) !== idOf(d.supplierId)) add("warehouse", where, `linked purchase ${p.purchaseCode} is another supplier / warehouse`);
    }
    if (label === "Sales Return" && !d.saleId && d.originalSalesCode) add("warehouse", where, `names memo ${d.originalSalesCode} but is not linked to it`);
  }
}
for (const p of await PartyPayment.find({}).lean()) {
  const party = p.partyType === "Customer" ? customers.get(idOf(p.partyId)) : suppliers.get(idOf(p.partyId));
  if (p.warehouseId) sameHome("warehouse", `Payment ${p.paymentCode}`, p.warehouseId, p.adminId, party, p.partyType.toLowerCase());
  const acc = p.accountId ? accounts.get(idOf(p.accountId)) : null;
  if (acc?.warehouseId && p.warehouseId && idOf(acc.warehouseId) !== idOf(p.warehouseId)) add("warehouse", `Payment ${p.paymentCode}`, `cashbox "${acc.accountName}" is in another warehouse`);
}
for (const [label, Model, key] of [["Deposit", MoneyDeposit, "creditAccountId"], ["Withdrawal", MoneyWithdrawal, "accountId"]]) {
  for (const d of await Model.find({}).lean()) {
    const acc = accounts.get(idOf(d[key]));
    if (!acc) add("warehouse", `${label} ${codeOf(d)}`, "cashbox not found");
    else if (idOf(acc.adminId) !== idOf(d.adminId)) add("warehouse", `${label} ${codeOf(d)}`, "cashbox of another company");
    else if (acc.warehouseId && d.warehouseId && idOf(acc.warehouseId) !== idOf(d.warehouseId)) add("warehouse", `${label} ${codeOf(d)}`, "cashbox of another warehouse");
  }
}

// ---- 3. LEDGER == LIST ------------------------------------------------------------------------
const custList = [...customers.values()];
const custLedger = await computeCustomerLedgerBalances(custList);
const salesDueBy = new Map();
for (const s of sales.values()) salesDueBy.set(idOf(s.customerId), r2((salesDueBy.get(idOf(s.customerId)) || 0) + (Number(s.dueAmount) || 0)));
for (const c of custList) {
  const where = `Customer ${c.customerCode || c.name}`;
  const listNet = r2((Number(c.openingBalance) || 0) + (Number(c.salesDue) || 0) - (Number(c.advanceBalance) || 0));
  const ledgerNet = r2(custLedger.get(idOf(c._id)) || 0);
  if (Math.abs(listNet - ledgerNet) > 0.01) add("ledger", where, `list balance ${listNet} != ledger closing ${ledgerNet}`);
  const memoDue = salesDueBy.get(idOf(c._id)) || 0;
  if (Math.abs(memoDue - r2(c.salesDue)) > 0.01) add("ledger", where, `memo list due total ${memoDue} != customer sales due ${r2(c.salesDue)}`);
  const plan = await planCustomerRebuild(c._id);
  if (plan) {
    const custDrift = plan.customer && ["openingBalance", "salesDue", "advanceBalance", "salesReturnDue"].some((k) => r2(plan.customer.before[k]) !== r2(plan.customer.after[k]));
    if (custDrift) add("ledger", where, `stored balances differ from the ledger: ${JSON.stringify(plan.customer.before)} -> ${JSON.stringify(plan.customer.after)}`);
    for (const s of plan.sales) add("ledger", `${where} / ${s.code}`, `memo paid/due differs from the ledger: ${JSON.stringify(s.before)} -> ${JSON.stringify(s.after)}`);
    for (const r of plan.returns) add("ledger", `${where} / ${r.code}`, "return credit not applied yet");
  }
}
const supList = [...suppliers.values()];
const supLedger = await computeSupplierLedgerBalances(supList);
const purchaseDueBy = new Map();
for (const p of purchases.values()) purchaseDueBy.set(idOf(p.supplierId), r2((purchaseDueBy.get(idOf(p.supplierId)) || 0) + (Number(p.dueAmount) || 0)));
for (const s of supList) {
  const where = `${s.supplierType === "big_chick" ? "Big Chick Buyer" : "Supplier"} ${s.supplierCode || s.name}`;
  const listNet = r2((Number(s.openingBalance) || 0) + (Number(s.purchaseDue) || 0) - (Number(s.advanceBalance) || 0));
  const ledgerNet = r2(supLedger.get(idOf(s._id)) || 0);
  if (Math.abs(listNet - ledgerNet) > 0.01) add("ledger", where, `list balance ${listNet} != ledger closing ${ledgerNet}`);
  if (s.supplierType !== "big_chick") {
    const memoDue = purchaseDueBy.get(idOf(s._id)) || 0;
    if (Math.abs(memoDue - r2(s.purchaseDue)) > 0.01) add("ledger", where, `memo list due total ${memoDue} != supplier purchase due ${r2(s.purchaseDue)}`);
  }
}

// ---- report ----------------------------------------------------------------------------------
console.log("Records checked:", Object.entries(counts).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(", ") || "none");
console.log(`Parties checked: ${custList.length} customer(s), ${supList.length} supplier(s) / buyer(s)\n`);
for (const check of ["ownership", "warehouse", "ledger"]) {
  const list = problems.filter((p) => p.check === check);
  console.log(`${list.length ? "FAIL" : "PASS"}  ${check.toUpperCase()}: ${list.length} problem(s)`);
  for (const p of list.slice(0, 50)) console.log(`      - ${p.where}: ${p.detail}`);
  if (list.length > 50) console.log(`      ... ${list.length - 50} more`);
}
await mongoose.disconnect();
process.exit(problems.length ? 1 : 0);

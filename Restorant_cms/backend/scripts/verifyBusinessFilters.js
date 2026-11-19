/**
 * READ-ONLY: do Reports, Dashboard and the list pages agree for Poultry / Medicine / All Business?
 *
 *   node scripts/verifyBusinessFilters.js
 *
 * Calls the real controllers (GET handlers only) with a Super Admin request against the configured
 * database, once per business, and compares the figures each screen would show. Also checks that a
 * user locked to one business cannot read the other one through ?businessType=. Writes NOTHING.
 */
import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { User } from "../src/models/user.model.js";
import "../src/app.js"; // registers every model exactly as the server does
import { getBusinessSummaryReport, getPartiesDueReport, getStockHealthReport } from "../src/controllers/report.controller.js";
import { getDashboardStats } from "../src/controllers/dashboard.controller.js";
import { getAllSales } from "../src/controllers/sale.controller.js";
import { getAllPurchases } from "../src/controllers/purchase.controller.js";
import { getAllSalesReturns } from "../src/controllers/salesReturn.controller.js";
import { getAllPurchaseReturns } from "../src/controllers/purchaseReturn.controller.js";
import { getAllItems } from "../src/controllers/item.controller.js";
import { getAllCustomers, getAllCustomerHistory } from "../src/controllers/customer.controller.js";
import { getCustomerDiscounts } from "../src/controllers/partyTransaction.controller.js";
import { getAllExpenses } from "../src/controllers/expense.controller.js";
import { getAllBigChick } from "../src/controllers/bigChick.controller.js";
import { requestBusiness } from "../src/utils/businessFilterHelper.js";

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
let failures = 0;
const check = (name, a, b) => {
  const ok = Math.abs(r2(a) - r2(b)) < 0.005;
  if (!ok) failures++;
  console.log(`  ${ok ? "✓" : "✗"} ${name}: ${r2(a)}${ok ? "" : `  ≠  ${r2(b)}`}`);
};

/** Runs an Express handler and resolves with the JSON body's data */
const call = (handler, user, business, query = {}, locked = false) =>
  new Promise((resolve, reject) => {
    const req = {
      user,
      query: { ...query },
      params: {},
      headers: { "x-business-type": business },
      businessType: business,
      businessLocked: locked,
    };
    const res = {
      status() {
        return this;
      },
      json(body) {
        resolve(body?.data);
        return this;
      },
    };
    handler(req, res, (err) => (err ? reject(err) : resolve(undefined)));
  });

const sum = (rows, f) => r2((rows || []).reduce((t, r) => t + (Number(r[f]) || 0), 0));

const run = async () => {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");
  const user = await User.findOne({ roleName: /^super\s*admin$/i }).populate("role");
  if (!user) throw new Error("No Super Admin user found");
  console.log(`db: ${mongoose.connection.name}  (as ${user.roleName}, read-only)`);

  const result = {};
  for (const biz of ["poultry", "medicine", "all"]) {
    console.log(`\n━━ ${biz.toUpperCase()} ━━`);
    const rep = await call(getBusinessSummaryReport, user, biz);
    const dash = await call(getDashboardStats, user, biz, { period: "all" });
    const sales = await call(getAllSales, user, biz, { salesStatus: "Final", limit: 10000 });
    const purchases = await call(getAllPurchases, user, biz, { purchaseStatus: "Received", limit: 10000 });
    const sret = await call(getAllSalesReturns, user, biz, { limit: 10000 });
    const pret = await call(getAllPurchaseReturns, user, biz, { limit: 10000 });
    const items = await call(getAllItems, user, biz, { limit: 10000 });
    const disc = await call(getCustomerDiscounts, user, biz);
    const exp = await call(getAllExpenses, user, biz, { limit: 10000 });
    const due = await call(getPartiesDueReport, user, biz);
    const cust = await call(getAllCustomers, user, biz, { limit: 10000 });
    const stock = await call(getStockHealthReport, user, biz);
    const hist = await call(getAllCustomerHistory, user, biz, { limit: 10000 });
    const bc = await call(getAllBigChick, user, biz);

    const repSales = rep.salesSummary.totalSales;
    result[biz] = repSales;
    console.log(`  Reports sales ৳${repSales}  (${rep.salesSummary.count} memos)`);
    check("Reports sales = Sales List (Final)", repSales, sales.summary.totalSalesAmount);
    check("Reports sales = Dashboard sales", repSales, dash.summaryCards.totalSales);
    check("Reports purchases = Purchase List (Received)", rep.purchaseSummary.totalPurchases, purchases.summary.totalPurchaseAmount);
    check("Reports sales returns = Sales Return List", rep.salesSummary.totalReturns, sret.summary.totalInvoicesAmount);
    check("Reports purchase returns = Purchase Return List", rep.purchaseSummary.totalReturns, pret.summary.totalReturnAmount);
    check("Reports overall discounts = Overall Discounts page", rep.profitAndLoss?.overallDiscounts ?? rep.salesSummary.overallDiscounts, sum(disc.discounts, "amount"));
    check("Reports expenses = Expense List", rep.expenseSummary.totalExpenses, sum(exp.expenses || exp.data || [], "amount"));
    check("Reports product count = Items List", rep.inventoryOverview.totalItemsCount, items.total ?? (items.items || []).length);
    check("Stock Health product count = Items List", stock.totalItems ?? stock.summary?.totalItems ?? 0, items.total ?? (items.items || []).length);
    const custIds = new Set((cust.customers || []).map((c) => String(c._id)));
    const dueOutside = (due.customers || []).filter((c) => !custIds.has(String(c._id))).length;
    check("Dues Ledger customers all visible in Customer List", dueOutside, 0);
    const histSales = (hist.history || hist.rows || hist.entries || []).filter((h) => /sale/i.test(h.type || h.category || "") && !/return/i.test(h.type || "")).length;
    console.log(`  (history rows ${(hist.history || hist.rows || hist.entries || []).length}, sale rows ${histSales}; Big Chick entries ${(bc.records || bc.bigChicks || bc.docs || bc.list || []).length ?? "-"})`);
  }

  console.log("\n━━ Business lock ━━");
  const fakeLocked = { businessLocked: true, businessType: "medicine", query: { businessType: "poultry" } };
  check("locked medicine user asking ?businessType=poultry resolves to medicine", requestBusiness(fakeLocked) === "medicine" ? 1 : 0, 1);
  const lockedRep = await call(getBusinessSummaryReport, user, "medicine", { businessType: "poultry" }, true);
  check("locked medicine user's report = medicine report", lockedRep.salesSummary.totalSales, result.medicine);

  console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll checks passed");
  return failures ? 1 : 0;
};

run()
  .then(async (code) => {
    await mongoose.disconnect();
    process.exit(code);
  })
  .catch(async (e) => {
    console.error(e);
    await mongoose.disconnect();
    process.exit(1);
  });

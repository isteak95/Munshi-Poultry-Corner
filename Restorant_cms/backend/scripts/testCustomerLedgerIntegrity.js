/**
 * Integration test: customer balances are ALWAYS the ledger.
 *
 * Runs the real Express app over HTTP against an isolated LOCAL database
 * ("ledger_integrity_test_temp", dropped before and after - never the live DB).
 *
 *   node scripts/testCustomerLedgerIntegrity.js
 *
 * After every customer-affecting write it asserts, for every customer:
 *   stored (opening + salesDue - advance) === ledger closing balance   (balanceCheck.difference === 0)
 *   salesDue === sum of memo dueAmount, never Due and Advance at the same time
 *   Customer List ledgerBalance === Party Ledger closingBalance
 * Scenarios: over-paid memo deletion (CU0002), return deletion (CU0001), memo / payment / return
 * code never reused, deleteSale never touching another company's PartyPayment, previousDue of a new
 * memo = ledger balance, receipts / discount / add / withdraw / transfer / advance / memo edit.
 */
import mongoose from "mongoose";

const TEMP_DB = "ledger_integrity_test_temp";
process.env.MONGODB_URI = `mongodb://127.0.0.1:27017/${TEMP_DB}`; // BEFORE the app is imported
process.env.ACCESS_TOKEN_SECRET = "ledger-integrity-test-secret";
if (!process.env.MONGODB_URI.endsWith(`/${TEMP_DB}`)) throw new Error("temp DB guard failed");

let failures = 0;
let passes = 0;
const check = (name, ok, detail = "") => {
  if (ok) passes++;
  else failures++;
  console.log(`${ok ? "  ✓" : "  ✗"} ${name}${!ok && detail ? `\n      → ${detail}` : ""}`);
  return !!ok;
};
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const eq = (name, actual, expected) => check(name, Math.abs(r2(actual) - r2(expected)) < 0.005, `expected ${expected}, got ${actual}`);
const num = (code) => parseInt(String(code).replace(/\D/g, ""), 10);

let server;
let BASE;
const api = async (token, method, url, body) => {
  const res = await fetch(`${BASE}${url}`, {
    method,
    headers: { "Content-Type": "application/json", "x-business-type": "poultry", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = {};
  try {
    json = await res.json();
  } catch {
    /* non-json */
  }
  return { status: res.status, data: json?.data, msg: json?.message || "" };
};
const must = (label, res, status = [200, 201]) => {
  if (!status.includes(res.status)) throw new Error(`${label} failed: ${res.status} ${res.msg}`);
  return res.data;
};

try {
  const { default: connectDB } = await import("../src/config/db.js");
  const { app } = await import("../src/app.js");
  await connectDB();
  if (mongoose.connection.name !== TEMP_DB) throw new Error(`Connected to wrong DB: ${mongoose.connection.name}`);
  await mongoose.connection.dropDatabase();
  server = app.listen(0);
  BASE = `http://127.0.0.1:${server.address().port}/api/v1`;

  const { User } = await import("../src/models/user.model.js");
  const { Role } = await import("../src/models/role.model.js");
  const { Customer } = await import("../src/models/customer.model.js");
  const { Sale } = await import("../src/models/sale.model.js");
  const { PartyPayment } = await import("../src/models/partyPayment.model.js");
  const { planCustomerRebuild } = await import("../src/utils/customerLedger.js");

  // ── Two companies (Admin A, Admin B), each with a warehouse + cashbox ──
  const role = await Role.create({ roleName: "Admin", permissions: ["all"] });
  const company = async (tag) => {
    await User.create({ name: `Admin ${tag}`, email: `admin_${tag}@ledger.test`, password: "Test@12345", roleName: "Admin", role: role._id });
    const tok = (await api(null, "POST", "/auth/login", { email: `admin_${tag}@ledger.test`, password: "Test@12345" })).data?.token;
    if (!tok) throw new Error(`login ${tag} failed`);
    const wh = must(`warehouse ${tag}`, await api(tok, "POST", "/warehouses", { name: `WH ${tag}` }));
    const cb = must(
      `cashbox ${tag}`,
      await api(tok, "POST", "/accounts", { accountNumber: `CB-${tag}`, accountName: `Cashbox ${tag}`, warehouseId: wh._id, warehouseName: wh.name, businessType: "poultry" })
    );
    const cat = must(`category ${tag}`, await api(tok, "POST", "/categories", { name: `Feed ${tag}`, description: "test", businessType: "poultry" }));
    const unit = must(`unit ${tag}`, await api(tok, "POST", "/units", { name: `Kg ${tag}`, shortName: `kg${tag}`, businessType: "poultry" }));
    const item = must(
      `item ${tag}`,
      await api(tok, "POST", "/items", { name: `Feed Item ${tag}`, categoryId: cat._id, unitId: unit._id, salesPrice: 100, purchasePrice: 50, businessType: "poultry", warehouseId: wh._id })
    );
    return { tok, wh, cb, item };
  };
  const A = await company("A");
  const B = await company("B");

  const newCustomer = async (co, name, extra = {}) => must(`customer ${name}`, await api(co.tok, "POST", "/customers", { name, businessType: "poultry", warehouseId: co.wh._id, ...extra }));
  // Non-stock chick line: no stock needed, total = qty * rate
  const sale = async (co, customer, total, paid = 0, extra = {}) =>
    must(
      `sale ${total}/${paid}`,
      await api(co.tok, "POST", "/sales", {
        customerId: customer._id,
        warehouseId: co.wh._id,
        salesDate: new Date().toISOString(),
        items: [{ isBabyChick: true, itemName: "Broiler Chick", quantity: 1, unitPrice: total }],
        paidAmount: paid,
        accountId: co.cb._id,
        ...extra,
      })
    );

  /** The invariants, for every customer of a company */
  const assertLedger = async (co, label) => {
    const list = must("customer list", await api(co.tok, "GET", "/customers?withLedger=true&limit=500"));
    let ok = true;
    const problems = [];
    for (const row of list.customers) {
      const led = must("ledger", await api(co.tok, "GET", `/customers/${row._id}/ledger`));
      const c = await Customer.findById(row._id).lean();
      const memos = await Sale.find({ customerId: row._id }).lean();
      const memoDue = r2(memos.reduce((t, s) => t + (s.dueAmount || 0), 0));
      const plan = await planCustomerRebuild(row._id);
      const pending = (plan.customer ? 1 : 0) + plan.sales.length + plan.returns.length;
      const conds = {
        difference0: Math.abs(led.balanceCheck.difference) < 0.005,
        listEqLedger: Math.abs(r2(row.ledgerBalance) - r2(led.closingBalance)) < 0.005,
        memoDueEqSalesDue: Math.abs(memoDue - r2(c.salesDue)) < 0.005,
        notDueAndAdvance: !((c.openingBalance || 0) + (c.salesDue || 0) > 0.005 && (c.advanceBalance || 0) > 0.005),
        idempotent: pending === 0,
      };
      const bad = Object.entries(conds).filter(([, v]) => !v).map(([k]) => k);
      if (bad.length) {
        ok = false;
        problems.push(`${c.customerCode}: ${bad.join(",")} (stored ${led.balanceCheck.liveNet}, ledger ${led.closingBalance}, list ${row.ledgerBalance}, memoDue ${memoDue}/${c.salesDue})`);
      }
    }
    check(`[invariants] ${label}`, ok, problems.join(" | "));
  };
  const net = async (customer) => {
    const c = await Customer.findById(customer._id).lean();
    return r2((c.openingBalance || 0) + (c.salesDue || 0) - (c.advanceBalance || 0));
  };
  const memo = (id) => Sale.findById(id).lean();

  // ═══ 1. Over-paid memo deletion (CU0002 scenario) ═══
  console.log("\n━━ 1. Over-paid memo deletion ━━");
  const X = await newCustomer(A, "Over Paid X");
  const S1 = await sale(A, X, 1000, 0);
  await assertLedger(A, "after due memo S1");
  const S2 = await sale(A, X, 500, 1500); // ৳1000 over-payment settles S1
  eq("S1 settled by S2 surplus (due 0)", (await memo(S1._id)).dueAmount, 0);
  eq("customer net 0 after over-payment", await net(X), 0);
  await assertLedger(A, "after over-paid memo S2");
  must("delete S2", await api(A.tok, "DELETE", `/sales/${S2._id}`));
  eq("S1 reopens with full due after S2 deleted", (await memo(S1._id)).dueAmount, 1000);
  check("S1 status back to Unpaid", (await memo(S1._id)).paymentStatus === "Unpaid", (await memo(S1._id)).paymentStatus);
  eq("customer net back to 1000 (no phantom credit)", await net(X), 1000);
  eq("customer advance 0", (await Customer.findById(X._id).lean()).advanceBalance, 0);
  check("S2's own PartyPayment removed", !(await PartyPayment.exists({ referenceInvoiceNo: S2.salesCode, partyId: X._id })));
  await assertLedger(A, "after deleting over-paid memo");

  // ═══ 2. Codes never reused ═══
  console.log("\n━━ 2. Memo / payment codes never reused ━━");
  const s2PayCode = (S2.payments || []).find((p) => p.amount > 0)?.paymentCode;
  const S3 = await sale(A, X, 200, 200);
  check(`new memo code ${S3.salesCode} > deleted ${S2.salesCode}`, num(S3.salesCode) > num(S2.salesCode));
  const s3PayCode = (S3.payments || [])[0]?.paymentCode;
  check(`new payment code ${s3PayCode} > deleted ${s2PayCode}`, !!s2PayCode && !!s3PayCode && num(s3PayCode) > num(s2PayCode));
  const S3b = await sale(A, X, 100, 0, { salesCode: S2.salesCode }); // client re-sends the deleted number
  check(`client-sent deleted code ${S2.salesCode} is not reused (got ${S3b.salesCode})`, S3b.salesCode !== S2.salesCode);
  await assertLedger(A, "after new memos");

  // ═══ 3. deleteSale scoped by customer / company ═══
  console.log("\n━━ 3. deleteSale never touches another company's payment ━━");
  const Y = await newCustomer(B, "Company B Customer");
  await sale(B, Y, 800, 0);
  const S4 = await sale(A, X, 300, 300);
  // Company B records a receipt that quotes the SAME invoice number (codes are global strings)
  const foreign = must(
    "B receipt",
    await api(B.tok, "POST", `/customers/${Y._id}/receive-due`, { amount: 250, accountId: B.cb._id, referenceInvoiceNo: S4.salesCode })
  ).payment;
  // Company A's own customer receipt quoting the invoice is a separate event (kept)
  const ownRef = must(
    "A receipt",
    await api(A.tok, "POST", `/customers/${X._id}/receive-due`, { amount: 100, accountId: A.cb._id, referenceInvoiceNo: S4.salesCode })
  ).payment;
  must("delete S4", await api(A.tok, "DELETE", `/sales/${S4._id}`));
  check("company B payment with same invoice no. survives", !!(await PartyPayment.exists({ _id: foreign._id })));
  check("customer's separate receipt quoting the invoice survives", !!(await PartyPayment.exists({ _id: ownRef._id })));
  check("S4's own cash PartyPayment removed", !(await PartyPayment.exists({ partyId: X._id, referenceInvoiceNo: S4.salesCode, _id: { $nin: [ownRef._id] } })));
  await assertLedger(A, "company A after scoped delete");
  await assertLedger(B, "company B untouched");

  // ═══ 4. Return create -> delete (CU0001 scenario) ═══
  console.log("\n━━ 4. Sales return deletion ━━");
  const Z = await newCustomer(A, "Return Z");
  const S5 = await sale(A, Z, 1000, 0);
  const R1 = must(
    "return",
    await api(A.tok, "POST", "/sales-returns", {
      customerId: Z._id,
      warehouseId: A.wh._id,
      saleId: S5._id,
      originalSalesCode: S5.salesCode,
      returnDate: new Date().toISOString(),
      items: [{ itemId: A.item._id, itemName: A.item.name, quantity: 3, unitPrice: 100 }],
    })
  );
  eq("return credits linked memo (due 700)", (await memo(S5._id)).dueAmount, 700);
  await assertLedger(A, "after return");
  must("delete return", await api(A.tok, "DELETE", `/sales-returns/${R1._id}`));
  const s5 = await memo(S5._id);
  eq("memo due back to 1000 after return deleted", s5.dueAmount, 1000);
  check("no leftover 'Sales Return Adjustment' row", !(s5.payments || []).some((p) => /Sales Return Adjustment/.test(p.paymentTypeName || "")));
  eq("no phantom advance after return deleted", (await Customer.findById(Z._id).lean()).advanceBalance, 0);
  const R2 = must(
    "return 2",
    await api(A.tok, "POST", "/sales-returns", {
      customerId: Z._id,
      warehouseId: A.wh._id,
      returnDate: new Date().toISOString(),
      items: [{ itemId: A.item._id, itemName: A.item.name, quantity: 1, unitPrice: 100 }],
    })
  );
  check(`return code ${R2.returnCode} not reusing deleted ${R1.returnCode}`, num(R2.returnCode) > num(R1.returnCode));
  await assertLedger(A, "after return deleted + new return");

  // ═══ 5. Every other customer-affecting write ═══
  console.log("\n━━ 5. Receipts, discount, add / withdraw, transfer, advance, memo edit ━━");
  must("receive due", await api(A.tok, "POST", `/customers/${Z._id}/receive-due`, { amount: 400, accountId: A.cb._id }));
  await assertLedger(A, "after due receipt");
  must("discount", await api(A.tok, "POST", `/customers/${Z._id}/discount`, { amount: 50, reason: "test" }));
  await assertLedger(A, "after overall discount");
  must("add balance", await api(A.tok, "POST", `/customers/${Z._id}/add-balance`, { amount: 2000, accountId: A.cb._id }));
  check("Z now in advance, all memos paid", (await net(Z)) < 0 && (await Sale.find({ customerId: Z._id, dueAmount: { $gt: 0 } })).length === 0);
  await assertLedger(A, "after add balance");
  const zAdv = -(await net(Z));
  must("withdraw beyond advance", await api(A.tok, "POST", `/customers/${Z._id}/withdraw`, { amount: zAdv + 100, accountId: A.cb._id }));
  eq("withdraw beyond advance becomes due", await net(Z), 100);
  await assertLedger(A, "after withdraw");
  must("add balance 2", await api(A.tok, "POST", `/customers/${Z._id}/add-balance`, { amount: 600, accountId: A.cb._id }));
  const blocked = await api(A.tok, "POST", "/customers/transfer", { fromCustomerId: Z._id, toCustomerId: X._id, amount: 999999 });
  check("transfer above ledger advance blocked", blocked.status === 400, `${blocked.status} ${blocked.msg}`);
  const xBefore = await net(X);
  must("transfer", await api(A.tok, "POST", "/customers/transfer", { fromCustomerId: Z._id, toCustomerId: X._id, amount: 500 }));
  eq("receiver net reduced by transfer", await net(X), xBefore - 500);
  await assertLedger(A, "after transfer");
  const adv = must("advance", await api(A.tok, "POST", "/advances", { customerId: X._id, amount: 700, accountId: A.cb._id }));
  await assertLedger(A, "after advance booking (spent on open memos)");
  const spentDel = await api(A.tok, "DELETE", `/advances/${adv._id || adv.advance?._id}`);
  check("deleting an advance already spent on memos is blocked (business rule)", spentDel.status === 400, `${spentDel.status} ${spentDel.msg}`);
  const W = await newCustomer(A, "Advance W");
  const advW = must("advance W", await api(A.tok, "POST", "/advances", { customerId: W._id, amount: 700, accountId: A.cb._id }));
  eq("unspent advance held as advance", await net(W), -700);
  const S7 = await sale(A, W, 300, 0);
  eq("new memo paid from advance", (await memo(S7._id)).dueAmount, 0);
  must("delete S7", await api(A.tok, "DELETE", `/sales/${S7._id}`));
  eq("advance fully restored after memo delete", await net(W), -700);
  must("delete unspent advance", await api(A.tok, "DELETE", `/advances/${advW._id || advW.advance?._id}`));
  eq("advance removed", await net(W), 0);
  await assertLedger(A, "after advance deleted");
  must("edit memo total", await api(A.tok, "PUT", `/sales/${S1._id}`, {
    customerId: X._id,
    warehouseId: A.wh._id,
    salesDate: new Date().toISOString(),
    items: [{ isBabyChick: true, itemName: "Broiler Chick", quantity: 1, unitPrice: 1200 }],
  }));
  eq("edited memo total", (await memo(S1._id)).grandTotal, 1200);
  await assertLedger(A, "after memo edit");

  // ═══ 6. New memo snapshot = ledger balance ═══
  console.log("\n━━ 6. New memo's সাবেক বাকি = ledger balance ━━");
  const before6 = must("ledger", await api(A.tok, "GET", `/customers/${X._id}/ledger`)).closingBalance;
  const S6 = await sale(A, X, 250, 0);
  eq("previousDue = ledger due before memo", S6.previousDue, Math.max(0, before6));
  eq("previousAdvance = ledger advance before memo", S6.previousAdvance, Math.max(0, -before6));
  eq("totalDueAfterSale = ledger after memo", S6.totalDueAfterSale, before6 + 250);
  await assertLedger(A, "final");
  await assertLedger(B, "final company B");

  // ═══ 7. Saving rule: business comes from the memo's products ═══
  console.log("\n━━ 7. businessType derived from products (topbar = poultry) ━━");
  const medCat = must("medicine category", await api(A.tok, "POST", "/categories", { name: "Midicin A", description: "test", businessType: "poultry" }));
  const unitM = must("unit", await api(A.tok, "POST", "/units", { name: "Bottle A", shortName: "btlA", businessType: "poultry" }));
  const medItem = must(
    "medicine item",
    await api(A.tok, "POST", "/items", { name: "Vet Tonic A", categoryId: medCat._id, unitId: unitM._id, salesPrice: 50, purchasePrice: 30, businessType: "poultry", warehouseId: A.wh._id })
  );
  const supp = must("supplier", await api(A.tok, "POST", "/suppliers", { name: "Pharma Supplier A", businessType: "poultry", warehouseId: A.wh._id }));
  const pur = must(
    "medicine purchase",
    await api(A.tok, "POST", "/purchases", {
      supplierId: supp._id,
      warehouseId: A.wh._id,
      purchaseDate: new Date().toISOString(),
      items: [{ itemId: medItem._id, itemName: medItem.name, quantity: 10, purchasePrice: 30, expiryDate: new Date(Date.now() + 90 * 864e5).toISOString() }],
    })
  );
  check(`medicine purchase saved as "medicine" (got ${pur.businessType})`, pur.businessType === "medicine");
  check("poultry-saved supplier buying medicine becomes \"both\"", (await (await import("../src/models/supplier.model.js")).Supplier.findById(supp._id).lean()).businessType === "both");
  const M = await newCustomer(A, "Medicine Buyer");
  const medSale = must(
    "medicine sale",
    await api(A.tok, "POST", "/sales", {
      customerId: M._id,
      warehouseId: A.wh._id,
      salesDate: new Date().toISOString(),
      items: [{ itemId: medItem._id, itemName: medItem.name, quantity: 2, unitPrice: 50 }],
      accountId: A.cb._id,
    })
  );
  check(`medicine sale saved as "medicine" although topbar is poultry (got ${medSale.businessType})`, medSale.businessType === "medicine");
  const mixed = must(
    "mixed sale",
    await api(A.tok, "POST", "/sales", {
      customerId: M._id,
      warehouseId: A.wh._id,
      salesDate: new Date().toISOString(),
      items: [
        { itemId: medItem._id, itemName: medItem.name, quantity: 1, unitPrice: 50 },
        { isBabyChick: true, itemName: "Broiler Chick", quantity: 1, unitPrice: 100 },
      ],
      accountId: A.cb._id,
    })
  );
  check(`mixed sale saved as "both" (got ${mixed.businessType})`, mixed.businessType === "both");
  check("customer trading in both businesses becomes \"both\"", (await Customer.findById(M._id).lean()).businessType === "both");
  const medList = must("medicine sales list", await api(A.tok, "GET", "/sales?businessType=medicine&limit=500"));
  const medCodes = (medList.sales || []).map((s) => s.salesCode);
  check("Medicine Sales List shows the medicine and the mixed memo", medCodes.includes(medSale.salesCode) && medCodes.includes(mixed.salesCode));
  const repMed = must("medicine report", await api(A.tok, "GET", "/reports/summary?businessType=medicine"));
  eq("Medicine report sales = medicine + mixed memo", repMed.salesSummary.totalSales, 100 + 150);
  await assertLedger(A, "after business-rule memos");
} catch (err) {
  failures++;
  console.error("\nTEST CRASHED:", err);
} finally {
  try {
    if (mongoose.connection.readyState === 1 && mongoose.connection.name === TEMP_DB) await mongoose.connection.dropDatabase();
  } catch {
    /* ignore */
  }
  if (server) server.close();
  await mongoose.disconnect().catch(() => {});
  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

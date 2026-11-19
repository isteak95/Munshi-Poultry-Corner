/**
 * Big Chick "আলাদা রেট" (separate customer / buyer rate) — 2026-11-18.
 *   OFF (default / old entries): one rate, customer credit = buyer debit = row total.
 *   ON : customer credited at the customer rate, buyer charged at the buyer rate, Charge / Deduct
 *        taken off on both sides as before. Profit = (buyer rate − customer rate) × KG (pieces when
 *        no KG), shown only in the Poultry P&L ("বড় মুরগি রেট পার্থক্যের লাভ").
 * Covers: create OFF + ON (2 rows), customer + buyer ledgers, Sell List, report (poultry / medicine /
 * date / warehouse), memo-wise line payment, edit (rates change, ON -> OFF), delete, legacy rows.
 *
 * SAFETY: LOCAL MongoDB only, the database is DROPPED first.
 *   TEST_MONGODB_URI=mongodb://127.0.0.1:27099/big_chick_rates node tests/bigChickSeparateRate.test.mjs
 */
import mongoose from "mongoose";

const URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27099/big_chick_rates";
{
  const u = new URL(URI.replace(/^mongodb(\+srv)?:/, "http:"));
  const db = u.pathname.replace(/^\//, "");
  if (/^mongodb\+srv:/i.test(URI) || !["127.0.0.1", "localhost"].includes(u.hostname) || !db || db === "test") {
    console.error(`REFUSED: ${URI} is not a local throwaway test database.`);
    process.exit(2);
  }
}
process.env.ACCESS_TOKEN_SECRET = process.env.ACCESS_TOKEN_SECRET || "big-chick-rates-test-secret";

const { User } = await import("../src/models/user.model.js");
const { Role } = await import("../src/models/role.model.js");
const { Supplier } = await import("../src/models/supplier.model.js");
const { Customer } = await import("../src/models/customer.model.js");
const { BigChick } = await import("../src/models/bigChick.model.js");

await mongoose.connect(URI);
await mongoose.connection.db.dropDatabase();
const { app } = await import("../src/app.js");
const server = app.listen(0);
const BASE = `http://127.0.0.1:${server.address().port}/api/v1`;

let pass = 0, fail = 0;
const near = (a, b) => Math.abs((Number(a) || 0) - (Number(b) || 0)) < 0.01;
const check = (label, ok, info = "") => {
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${!ok && info !== "" ? `  -> ${JSON.stringify(info)}` : ""}`);
};
const eq = (label, got, want) => check(`${label} = ${want}`, near(got, want), got);
const call = async (token, method, p, body, biz = "all") => {
  const res = await fetch(BASE + p, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "x-business-type": biz },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = {};
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, message: json.message || "", data: json.data };
};
const login = async (email) => {
  const res = await fetch(BASE + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "123456" }) });
  const j = await res.json();
  if (!j.data?.token) throw new Error(`login failed for ${email}: ${j.message}`);
  return j.data.token;
};
const must = (label, r) => {
  if (r.status >= 300) throw new Error(`SETUP FAILED: ${label} -> ${r.status} ${r.message}`);
  const d = r.data;
  return d?.supplier || d?.customer || d?.payment || d;
};

// ---------------------------------------------------------------- setup
const saRole = await Role.create({ roleName: "Super Admin", permissions: ["all"] });
await Role.create({ roleName: "Admin", permissions: ["all"], description: "system" });
await User.create({ name: "Super Admin", email: "sa@test.local", password: "123456", role: saRole._id, roleName: "Super Admin" });
const SA = await login("sa@test.local");
must("admin", await call(SA, "POST", "/users", { name: "Poultry Admin", email: "admin@test.local", password: "123456", assignedBusiness: "both" }));
const AD = await login("admin@test.local");
const WH1 = must("WH1", await call(AD, "POST", "/warehouses", { name: "WH1", businessType: "both" }));
const WH2 = must("WH2", await call(AD, "POST", "/warehouses", { name: "WH2", businessType: "both" }));
const CASH = must("cash", await call(AD, "POST", "/accounts", { accountName: "Cash WH1", accountNumber: "C-1", warehouseId: WH1._id, openingBalance: 0 }));

const cust = must("customer", await call(AD, "POST", "/customers", { name: "Farmer Karim", mobile: "01711111111", businessType: "poultry", warehouseId: WH1._id }));
const B1 = must("buyer1", await call(AD, "POST", "/suppliers", { name: "Buyer One", mobile: "01811111111", supplierType: "big_chick", businessType: "poultry", warehouseId: WH1._id }));
const B2 = must("buyer2", await call(AD, "POST", "/suppliers", { name: "Buyer Two", mobile: "01822222222", supplierType: "big_chick", businessType: "poultry", warehouseId: WH1._id }));

const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });

// State readers ------------------------------------------------------------
const custCredit = async () => {
  const c = await Customer.findById(cust._id).lean();
  return -((Number(c.openingBalance) || 0) + (Number(c.salesDue) || 0) - (Number(c.advanceBalance) || 0)); // + = we owe the customer
};
const buyerOwes = async (b) => {
  const s = await Supplier.findById(b._id).lean();
  return (Number(s.advanceBalance) || 0) - (Number(s.openingBalance) || 0) - (Number(s.purchaseDue) || 0); // + = buyer owes us
};
const ledgerOk = async (label, path) => {
  const r = await call(AD, "GET", path);
  check(`${label}: ledger matches live balance`, r.status === 200 && near(r.data?.balanceCheck?.difference, 0), r.data?.balanceCheck || r.message);
  return r.data;
};
const report = async (biz, extra = "") => (await call(AD, "GET", `/reports/summary?businessType=${biz}${extra}`, null, biz)).data?.profitAndLoss || {};
const lines = async () => (await call(AD, "GET", "/big-chick/lines")).data?.lines || [];

// ---------------------------------------------------------------- 1. Entry OFF (old behaviour)
console.log("\n--- 1. Entry with one rate (checkbox OFF)");
const A = must("entry A", await call(AD, "POST", "/big-chick", {
  bigChickDate: today, warehouseId: WH1._id, customerId: cust._id,
  rows: [{ supplierId: B1._id, description: "Broiler", pieces: 50, weightKg: 100, rate: 50, charge: 100 }],
}));
eq("A grand total (customer)", A.grandTotal, 4900);
check("A row separateRate is false", A.rows[0].separateRate === false);
eq("customer credited", await custCredit(), 4900);
eq("Buyer One charged", await buyerOwes(B1), 4900);
eq("report poultry rate profit (no ON rows)", (await report("poultry")).bigChickRateProfit, 0);

// ---------------------------------------------------------------- 2. Entry ON with 2 rows
console.log("\n--- 2. Entry with আলাদা রেট (2 rows)");
const B = must("entry B", await call(AD, "POST", "/big-chick", {
  bigChickDate: today, warehouseId: WH1._id, customerId: cust._id,
  rows: [
    // 200 kg: customer ৳150, buyer ৳160, charge ৳50 -> customer 29950, buyer 31950, profit 2000
    { supplierId: B1._id, description: "Sonali", pieces: 120, weightKg: 200, rate: 150, separateRate: true, buyerRate: 160, charge: 50 },
    // 10 pieces (no KG): customer ৳300, buyer ৳280 -> customer 3000, buyer 2800, profit -200
    { supplierId: B2._id, description: "Deshi", pieces: 10, weightKg: 0, rate: 300, separateRate: true, buyerRate: 280 },
  ],
}));
eq("B grand total (customer side)", B.grandTotal, 32950);
eq("B row1 customer total", B.rows[0].total, 29950);
eq("B row1 buyer total", B.rows[0].buyerTotal, 31950);
eq("B row2 buyer total (pieces basis)", B.rows[1].buyerTotal, 2800);
eq("customer credited at customer rate (4900+29950+3000)", await custCredit(), 37850);
eq("Buyer One charged at buyer rate (4900+31950)", await buyerOwes(B1), 36850);
eq("Buyer Two charged at buyer rate", await buyerOwes(B2), 2800);
await ledgerOk("customer", `/customers/${cust._id}/ledger`);
const l1 = await ledgerOk("Buyer One", `/suppliers/${B1._id}/ledger`);
const bLine = (l1?.ledger || []).find((e) => e.bigChick && String(e.bigChick.bigChickId) === String(B._id));
check("Buyer One ledger row carries the buyer amount", bLine && near(bLine.debit, 31950), bLine?.debit);
check("Buyer One ledger row shows customer / buyer rate", bLine?.bigChick?.customerRate === 150 && bLine?.bigChick?.buyerRate === 160, bLine?.bigChick);
await ledgerOk("Buyer Two", `/suppliers/${B2._id}/ledger`);

let L = await lines();
const lineOf = (doc, n) => L.find((x) => String(x.bigChickId) === String(doc._id) && x.line === n);
check("Sell List line B#1: total = buyer amount, both rates", near(lineOf(B, 1)?.total, 31950) && lineOf(B, 1)?.separateRate && lineOf(B, 1)?.customerRate === 150 && lineOf(B, 1)?.buyerRate === 160, lineOf(B, 1));
check("Sell List line A#1 unchanged (single rate)", near(lineOf(A, 1)?.total, 4900) && !lineOf(A, 1)?.separateRate && lineOf(A, 1)?.rate === 50, lineOf(A, 1));

let P = await report("poultry");
eq("report poultry: বড় মুরগি রেট পার্থক্যের লাভ (2000 − 200)", P.bigChickRateProfit, 1800);
check("report poultry: field applies", P.bigChickRateProfitApplies === true);
eq("report poultry: gross profit includes it", P.grossProfit, 1800);
eq("report poultry: net profit includes it", P.netProfit, 1800);
eq("report all businesses: included", (await report("all")).bigChickRateProfit, 1800);
const M = await report("medicine");
check("report medicine: not shown / not counted", M.bigChickRateProfitApplies === false && near(M.bigChickRateProfit, 0) && near(M.grossProfit, 0), M);
eq("report: date range before the entry", (await report("poultry", "&startDate=2020-01-01&endDate=2020-01-31")).bigChickRateProfit, 0);
eq("report: date range with the entry", (await report("poultry", `&startDate=${today}&endDate=${today}`)).bigChickRateProfit, 1800);
eq("report: other warehouse (WH2)", (await report("poultry", `&warehouseId=${WH2._id}`)).bigChickRateProfit, 0);
eq("report: own warehouse (WH1)", (await report("poultry", `&warehouseId=${WH1._id}`)).bigChickRateProfit, 1800);

// ---------------------------------------------------------------- 3. Memo-wise line payment
console.log("\n--- 3. Line payment on B#2 (Buyer Two pays ৳1000)");
const pay = must("line pay", await call(AD, "POST", "/big-chick/lines/pay", { bigChickId: B._id, line: 2, amount: 1000, accountId: CASH._id, paymentDate: today }));
eq("Buyer Two owes", await buyerOwes(B2), 1800);
L = await lines();
check("B#2 Partial: paid 1000, due 1800", near(lineOf(B, 2)?.paidAmount, 1000) && near(lineOf(B, 2)?.dueAmount, 1800) && lineOf(B, 2)?.paymentStatus === "Partial", lineOf(B, 2));

// ---------------------------------------------------------------- 4. Edit (rates change, row 2 ON -> OFF)
console.log("\n--- 4. Edit B: row1 customer 140 / buyer 165, row2 checkbox OFF");
const B_ = must("edit B", await call(AD, "PUT", `/big-chick/${B._id}`, {
  bigChickDate: today, warehouseId: WH1._id, customerId: cust._id,
  rows: [
    { supplierId: B1._id, description: "Sonali", pieces: 120, weightKg: 200, rate: 140, separateRate: true, buyerRate: 165, charge: 50 }, // cust 27950, buyer 32950, profit 5000
    { supplierId: B2._id, description: "Deshi", pieces: 10, weightKg: 0, rate: 300, separateRate: false, buyerRate: 999 }, // OFF: buyer = 3000
  ],
}));
check("row2 OFF: separateRate false, buyerRate ignored", B_.rows[1].separateRate === false && near(B_.rows[1].buyerRate, 0) && near(B_.rows[1].buyerTotal, 3000), B_.rows[1]);
eq("customer credit after edit (4900+27950+3000)", await custCredit(), 35850);
eq("Buyer One after edit (4900+32950)", await buyerOwes(B1), 37850);
eq("Buyer Two after edit (3000 − 1000 paid)", await buyerOwes(B2), 2000);
await ledgerOk("customer (after edit)", `/customers/${cust._id}/ledger`);
await ledgerOk("Buyer One (after edit)", `/suppliers/${B1._id}/ledger`);
await ledgerOk("Buyer Two (after edit)", `/suppliers/${B2._id}/ledger`);
L = await lines();
check("B#2 line payment still applied: paid 1000, due 2000", near(lineOf(B, 2)?.paidAmount, 1000) && near(lineOf(B, 2)?.dueAmount, 2000), lineOf(B, 2));
check("B#1 Sell List shows 140 / 165, total 32950", lineOf(B, 1)?.customerRate === 140 && lineOf(B, 1)?.buyerRate === 165 && near(lineOf(B, 1)?.total, 32950), lineOf(B, 1));
eq("report poultry after edit ((165−140)×200)", (await report("poultry")).bigChickRateProfit, 5000);
const list = (await call(AD, "GET", "/big-chick")).data;
eq("All Big Chick Entries total (customer side)", list?.summary?.totalAmount, 4900 + 30950);

// ---------------------------------------------------------------- 5. Delete
console.log("\n--- 5. Delete B");
const blocked = await call(AD, "DELETE", `/big-chick/${B._id}`);
check("delete blocked while a line payment exists (as before)", blocked.status === 400, blocked.status);
const payId = pay?._id || pay?.payment?._id;
must("delete line payment", await call(AD, "DELETE", `/suppliers/payments/${payId}`));
must("delete B", await call(AD, "DELETE", `/big-chick/${B._id}`));
eq("customer back to entry A only", await custCredit(), 4900);
eq("Buyer One back to entry A only", await buyerOwes(B1), 4900);
eq("Buyer Two back to 0", await buyerOwes(B2), 0);
await ledgerOk("customer (after delete)", `/customers/${cust._id}/ledger`);
await ledgerOk("Buyer One (after delete)", `/suppliers/${B1._id}/ledger`);
await ledgerOk("Buyer Two (after delete)", `/suppliers/${B2._id}/ledger`);
L = await lines();
check("Sell List: only entry A's line remains", L.length === 1 && String(L[0].bigChickId) === String(A._id), L.length);
eq("report poultry after delete", (await report("poultry")).bigChickRateProfit, 0);

// ---------------------------------------------------------------- 6. Legacy row (saved before the fields existed)
console.log("\n--- 6. Legacy entry without the new fields");
await BigChick.collection.updateOne({ _id: new mongoose.Types.ObjectId(String(A._id)) }, { $unset: { "rows.$[].separateRate": "", "rows.$[].buyerRate": "", "rows.$[].buyerTotal": "" } });
L = await lines();
check("legacy line: buyer total = row total", near(L[0]?.total, 4900) && L[0]?.rate === 50 && !L[0]?.separateRate, L[0]);
await ledgerOk("Buyer One (legacy)", `/suppliers/${B1._id}/ledger`);
const editA = must("edit legacy A (no row change)", await call(AD, "PUT", `/big-chick/${A._id}`, { note: "edited" }));
check("legacy edit keeps one rate", editA.rows[0].separateRate === false && near(editA.rows[0].total, 4900));
eq("Buyer One after legacy edit", await buyerOwes(B1), 4900);
eq("customer after legacy edit", await custCredit(), 4900);

// ---------------------------------------------------------------- 7. Validation
console.log("\n--- 7. Validation");
const noBuyerRate = await call(AD, "POST", "/big-chick", { bigChickDate: today, warehouseId: WH1._id, customerId: cust._id, rows: [{ supplierId: B1._id, pieces: 5, rate: 100, separateRate: true }] });
check("ON without a buyer rate is rejected", noBuyerRate.status === 400, noBuyerRate.status);
const negBuyer = await call(AD, "POST", "/big-chick", { bigChickDate: today, warehouseId: WH1._id, customerId: cust._id, rows: [{ supplierId: B1._id, pieces: 5, rate: 100, separateRate: true, buyerRate: 1, charge: 100 }] });
check("ON with buyer total ≤ 0 is rejected", negBuyer.status === 400, negBuyer.status);

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
if (fail) process.exit(1);

/**
 * Client cash rules (2026-11-17):
 *   1. Every cash / money record is visible by WAREHOUSE + ROLE only: Super Admin all, Admin own company,
 *      Manager own warehouse (+ company-wide cash boxes). Created by ANY of them in a warehouse ->
 *      visible to all three for that warehouse.
 *   2. NOT by business type: the Poultry / Medicine toggle / ?businessType never hides cash records.
 *   3. Cash Box rights through the Manager's role; Manager edits / deletes only own-warehouse boxes,
 *      company-wide boxes only Admin / Super Admin.
 *   4. Created by + Created at on every cash list row.
 * Actors: Super Admin, Admin, Manager WH1, Manager WH2.
 *
 * SAFETY: LOCAL MongoDB only, the database is DROPPED first.
 *   TEST_MONGODB_URI=mongodb://127.0.0.1:27099/cash_rules node tests/cashRules.test.mjs
 */
import mongoose from "mongoose";

const URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27099/cash_rules";
{
  const u = new URL(URI.replace(/^mongodb(\+srv)?:/, "http:"));
  const db = u.pathname.replace(/^\//, "");
  if (/^mongodb\+srv:/i.test(URI) || !["127.0.0.1", "localhost"].includes(u.hostname) || !db || db === "test") {
    console.error(`REFUSED: ${URI} is not a local throwaway test database.`);
    process.exit(2);
  }
}
process.env.ACCESS_TOKEN_SECRET = process.env.ACCESS_TOKEN_SECRET || "cash-rules-test-secret";

const { User } = await import("../src/models/user.model.js");
const { Role } = await import("../src/models/role.model.js");
const { MoneyWithdrawal } = await import("../src/models/moneyWithdrawal.model.js");
const { MoneyDeposit } = await import("../src/models/moneyDeposit.model.js");
const { PartyPayment } = await import("../src/models/partyPayment.model.js");

await mongoose.connect(URI);
await mongoose.connection.db.dropDatabase();
const { app } = await import("../src/app.js");
const server = app.listen(0);
const BASE = `http://127.0.0.1:${server.address().port}/api/v1`;

let pass = 0, fail = 0;
const check = (label, ok, info = "") => {
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${info && !ok ? `  -> ${info}` : ""}`);
};
const idOf = (v) => String(v?._id || v || "");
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
  return d?.deposit || d?.withdrawal || d?.transfer || d?.paymentRecord || d?.payment || d;
};
const listOf = (d) => (Array.isArray(d) ? d : Object.values(d || {}).find((v) => Array.isArray(v)) || []);
const has = (list, id) => list.some((r) => [r._id, r.sourceId, r.paymentId].some((x) => idOf(x) === idOf(id)));
const isName = (v) => typeof v === "string" && v.trim() !== "" && v !== "-" && !/^[0-9a-f]{24}$/i.test(v) && v !== "Administrator";

// ---------------------------------------------------------------- setup
const saRole = await Role.create({ roleName: "Super Admin", permissions: ["all"] });
await Role.create({ roleName: "Admin", permissions: ["all"], description: "system" });
await User.create({ name: "Super Admin", email: "sa@test.local", password: "123456", role: saRole._id, roleName: "Super Admin" });
const SA = await login("sa@test.local");
must("admin", await call(SA, "POST", "/users", { name: "Company Admin", email: "admin@test.local", password: "123456", assignedBusiness: "both" }));
const AD = await login("admin@test.local");
const WH1 = must("WH1", await call(AD, "POST", "/warehouses", { name: "WH1", businessType: "both" }));
const WH2 = must("WH2", await call(AD, "POST", "/warehouses", { name: "WH2", businessType: "both" }));

// Rule 3: cash box rights come from the Manager's own role (one role per Manager)
const perms = ["accounts_view", "accounts_add", "accounts_edit", "accounts_delete", "customers_view", "customers_add",
  "customer_money_add", "customer_money_withdraw", "customer_money_transfer", "suppliers_view", "suppliers_add", "supplier_money_add"];
const r1 = must("role m1", await call(AD, "POST", "/users/roles", { roleName: "Manager - WH1", permissions: perms }));
const r2 = must("role m2", await call(AD, "POST", "/users/roles", { roleName: "Manager - WH2", permissions: perms }));
must("M1", await call(AD, "POST", "/users", { name: "Manager One", email: "m1@test.local", password: "123456", roleId: r1._id, warehouseId: WH1._id, assignedBusiness: "both" }));
must("M2", await call(AD, "POST", "/users", { name: "Manager Two", email: "m2@test.local", password: "123456", roleId: r2._id, warehouseId: WH2._id, assignedBusiness: "both" }));
const M1 = await login("m1@test.local");
const M2 = await login("m2@test.local");

const C1 = must("C1", await call(AD, "POST", "/accounts", { accountName: "Cash WH1", accountNumber: "C-1", warehouseId: WH1._id, openingBalance: 10000 }));
const C2 = must("C2", await call(AD, "POST", "/accounts", { accountName: "Cash WH2", accountNumber: "C-2", warehouseId: WH2._id, openingBalance: 10000 }));
const HQ = must("HQ", await call(AD, "POST", "/accounts", { accountName: "Head Office", accountNumber: "C-HQ", warehouseId: null, openingBalance: 0 }));
const M1box = must("M1 box", await call(M1, "POST", "/accounts", { accountName: "M1 Petty", accountNumber: "C-M1", openingBalance: 0 }));

// WH1 records by all three roles, WH2 records by Manager Two
const depSA = must("dep SA", await call(SA, "POST", "/accounts/deposits", { creditAccountId: C1._id, amount: 100, warehouseId: WH1._id, sourceName: "Owner" }));
const depM1 = must("dep M1", await call(M1, "POST", "/accounts/deposits", { creditAccountId: C1._id, amount: 50, warehouseId: WH1._id, sourceName: "Owner" }));
const wdAD = must("wd AD", await call(AD, "POST", "/accounts/withdrawals", { accountId: C1._id, amount: 30, warehouseId: WH1._id, recipientName: "Owner" }));
const wdM1 = must("wd M1", await call(M1, "POST", "/accounts/withdrawals", { accountId: C1._id, amount: 20, warehouseId: WH1._id, recipientName: "Owner" }));
const mvM1 = must("move M1", await call(M1, "POST", "/accounts/transfers", { debitAccountId: C1._id, creditAccountId: C2._id, amount: 10, fromWarehouseId: WH1._id, toWarehouseId: WH2._id }));
const depM2 = must("dep M2", await call(M2, "POST", "/accounts/deposits", { creditAccountId: C2._id, amount: 70, warehouseId: WH2._id, sourceName: "Owner" }));
const wdM2 = must("wd M2", await call(M2, "POST", "/accounts/withdrawals", { accountId: C2._id, amount: 5, warehouseId: WH2._id, recipientName: "Owner" }));
// Legacy single-business cash records (saved before the cash area became business-neutral)
await MoneyWithdrawal.updateOne({ _id: wdAD._id }, { $set: { businessType: "medicine" } });
await MoneyDeposit.updateOne({ _id: depSA._id }, { $set: { businessType: "poultry" } });

// Party money: a MEDICINE customer in WH1, a POULTRY supplier in WH1, a customer in WH2
const cust1 = must("cust1", await call(M1, "POST", "/customers", { name: "Karim", mobile: "01711111111", businessType: "medicine", warehouseId: WH1._id }));
const cust1b = must("cust1b", await call(M1, "POST", "/customers", { name: "Rahim", mobile: "01711111112", businessType: "medicine", warehouseId: WH1._id }));
const sup1 = must("sup1", await call(AD, "POST", "/suppliers", { name: "Feed Co", mobile: "01811111111", businessType: "poultry", warehouseId: WH1._id }));
const cust2 = must("cust2", await call(M2, "POST", "/customers", { name: "Jamal", mobile: "01722222222", businessType: "poultry", warehouseId: WH2._id }));
const ppSA = must("pp SA add", await call(SA, "POST", `/customers/${cust1._id}/add-balance`, { amount: 100, accountId: C1._id }));
const ppAD = must("pp AD withdraw", await call(AD, "POST", `/customers/${cust1._id}/withdraw`, { amount: 30, accountId: C1._id }));
must("pp M1 transfer", await call(M1, "POST", "/customers/transfer", { fromCustomerId: cust1._id, toCustomerId: cust1b._id, amount: 10 }));
const ppT = await PartyPayment.findOne({ partyId: cust1._id, paymentCategory: "CustomerTransferOut" }).lean();
const ppSup = must("pp M1 supplier add", await call(M1, "POST", `/suppliers/${sup1._id}/add-balance`, { amount: 40, accountId: C1._id }));
const ppM2 = must("pp M2 add", await call(M2, "POST", `/customers/${cust2._id}/add-balance`, { amount: 60, accountId: C2._id }));

const WH1_DOCS = { deposits: [depSA, depM1], withdrawals: [wdAD, wdM1], transfers: [mvM1] };
const WH2_DOCS = { deposits: [depM2], withdrawals: [wdM2], transfers: [mvM1] }; // a move is visible on both sides

// ---------------------------------------------------------------- Rule 1 + 4: visibility and creator info
const viewers = [
  { name: "Super Admin", T: SA, wh1: true, wh2: true },
  { name: "Admin", T: AD, wh1: true, wh2: true },
  { name: "Manager WH1", T: M1, wh1: true, wh2: false },
  { name: "Manager WH2", T: M2, wh1: false, wh2: true },
];
const endpoints = { deposits: "/accounts/deposits", withdrawals: "/accounts/withdrawals", transfers: "/accounts/transfers" };

for (const v of viewers) {
  console.log(`\n--- ${v.name}`);
  for (const [k, ep] of Object.entries(endpoints)) {
    const list = listOf((await call(v.T, "GET", ep)).data);
    const sees1 = WH1_DOCS[k].every((d) => has(list, d._id));
    const sees2 = WH2_DOCS[k].every((d) => has(list, d._id));
    if (k === "transfers") {
      // a WH1 -> WH2 move belongs to BOTH warehouses: visible to both Managers
      check(`${v.name}: move WH1 -> WH2 visible (either side)`, sees1 && sees2);
    } else {
      check(`${v.name}: ${k} - WH1 records ${v.wh1 ? "visible" : "hidden"}`, sees1 === v.wh1);
      check(`${v.name}: ${k} - WH2 records ${v.wh2 ? "visible" : "hidden"}`, sees2 === v.wh2);
    }
    if (k !== "transfers") {
      const leaked = list.filter((r) => (v.wh1 ? false : WH1_DOCS[k].some((d) => idOf(d._id) === idOf(r._id))) || (v.wh2 ? false : WH2_DOCS[k].some((d) => idOf(d._id) === idOf(r._id))));
      check(`${v.name}: ${k} - no other-warehouse record leaked`, leaked.length === 0);
    }
    check(`${v.name}: ${k} - every row has Created by (name) + Created at`, list.length > 0 && list.every((r) => isName(r.createdBy) && !!r.createdAt), JSON.stringify(list.map((r) => [r.createdBy, r.createdAt])));
  }
  // Cash boxes
  const boxes = listOf((await call(v.T, "GET", "/accounts")).data);
  check(`${v.name}: cash boxes - WH1 box ${v.wh1 ? "visible" : "hidden"}`, has(boxes, C1._id) === v.wh1);
  check(`${v.name}: cash boxes - WH2 box ${v.wh2 ? "visible" : "hidden"}`, has(boxes, C2._id) === v.wh2);
  check(`${v.name}: cash boxes - company-wide box visible`, has(boxes, HQ._id));
  check(`${v.name}: cash boxes - Created by + Created at on every row`, boxes.every((r) => isName(r.createdBy) && !!r.createdAt));
  // Cash Transactions
  const tx = listOf((await call(v.T, "GET", "/accounts/cash-transactions")).data);
  check(`${v.name}: cash transactions - WH1 deposit ${v.wh1 ? "visible" : "hidden"}`, has(tx, depM1._id) === v.wh1);
  check(`${v.name}: cash transactions - WH1 withdraw ${v.wh1 ? "visible" : "hidden"}`, has(tx, wdAD._id) === v.wh1);
  check(`${v.name}: cash transactions - WH2 deposit ${v.wh2 ? "visible" : "hidden"}`, has(tx, depM2._id) === v.wh2);
  check(`${v.name}: cash transactions - Created by + Created at on every row`, tx.length > 0 && tx.every((r) => isName(r.createdBy) && !!r.createdAt), JSON.stringify(tx.filter((r) => !(isName(r.createdBy) && r.createdAt)).slice(0, 3)));
  // Account Book of the WH1 cash box
  const book = await call(v.T, "GET", `/accounts/${C1._id}/book`);
  if (v.wh1) {
    const ledger = book.data?.ledger || [];
    check(`${v.name}: account book (WH1) opens with entries of all three roles`, book.status === 200 && ["Super Admin", "Company Admin", "Manager One"].every((n) => ledger.some((e) => e.createdByName === n)), ledger.map((e) => e.createdByName).join(","));
    check(`${v.name}: account book - Created by + Created at on every entry`, ledger.every((e) => isName(e.createdByName) && !!e.createdAt));
  } else {
    check(`${v.name}: account book (WH1) blocked`, [403, 404].includes(book.status), String(book.status));
  }
  // Party money (All Customer / Supplier History)
  const ch = (await call(v.T, "GET", "/customers/all-history")).data?.history || [];
  check(`${v.name}: customer money (add/withdraw/transfer in WH1) ${v.wh1 ? "visible" : "hidden"}`, [ppSA, ppAD, ppT].every((p) => has(ch, p._id)) === v.wh1);
  check(`${v.name}: customer money in WH2 ${v.wh2 ? "visible" : "hidden"}`, has(ch, ppM2._id) === v.wh2);
  check(`${v.name}: customer history - Created by + Created at on money rows`, ch.filter((r) => r.source === "PartyPayment").every((r) => isName(r.createdBy) && !!r.createdAt));
  const sh = (await call(v.T, "GET", "/suppliers/all-history")).data?.history || [];
  check(`${v.name}: supplier money in WH1 ${v.wh1 ? "visible" : "hidden"}`, has(sh, ppSup._id) === v.wh1);
}

// ---------------------------------------------------------------- Rule 2: no business filter
console.log("\n--- Rule 2: Poultry / Medicine toggle never hides cash records");
for (const [k, ep] of Object.entries({ ...endpoints, boxes: "/accounts", tx: "/accounts/cash-transactions" })) {
  const all = listOf((await call(AD, "GET", ep, null, "all")).data).length;
  const p = listOf((await call(AD, "GET", `${ep}?businessType=poultry`, null, "poultry")).data).length;
  const m = listOf((await call(AD, "GET", `${ep}?businessType=medicine`, null, "medicine")).data).length;
  check(`Admin ${k}: same count under All / Poultry / Medicine (${all}/${p}/${m})`, all === p && p === m && all > 0);
}
const wdPoultry = listOf((await call(AD, "GET", "/accounts/withdrawals?businessType=poultry", null, "poultry")).data);
check("Legacy MEDICINE withdraw still listed under Poultry", has(wdPoultry, wdAD._id));
const depMed = listOf((await call(AD, "GET", "/accounts/deposits?businessType=medicine", null, "medicine")).data);
check("Legacy POULTRY deposit still listed under Medicine", has(depMed, depSA._id));
const chPoultry = (await call(AD, "GET", "/customers/all-history?businessType=poultry", null, "poultry")).data?.history || [];
check("Medicine customer's money add/withdraw/transfer visible under Poultry toggle", [ppSA, ppAD, ppT].every((p) => has(chPoultry, p._id)));
const shMed = (await call(AD, "GET", "/suppliers/all-history?businessType=medicine", null, "medicine")).data?.history || [];
check("Poultry supplier's money add visible under Medicine toggle", has(shMed, ppSup._id));

// ---------------------------------------------------------------- Rule 3
console.log("\n--- Rule 3: Cash Box rights (role) + own-warehouse edit/delete");
check("Manager WH1 (role with accounts_*) created a cash box", !!M1box._id);
check("Manager WH1 edits own WH1 box", (await call(M1, "PUT", `/accounts/${C1._id}`, { note: "ok" })).status === 200);
check("Manager WH1 cannot edit company-wide box", (await call(M1, "PUT", `/accounts/${HQ._id}`, { note: "x" })).status === 403);
check("Manager WH1 cannot delete company-wide box", (await call(M1, "DELETE", `/accounts/${HQ._id}`)).status === 403);
check("Manager WH1 cannot edit WH2 box", [403, 404].includes((await call(M1, "PUT", `/accounts/${C2._id}`, { note: "x" })).status));
check("Admin edits company-wide box", (await call(AD, "PUT", `/accounts/${HQ._id}`, { note: "ok" })).status === 200);
check("Super Admin edits company-wide box", (await call(SA, "PUT", `/accounts/${HQ._id}`, { note: "ok2" })).status === 200);
must("remove accounts_edit from M2's role", await call(AD, "PUT", `/users/roles/${r2._id}`, { permissions: perms.filter((p) => p !== "accounts_edit") }));
check("Manager WH2 without accounts_edit in role cannot edit own box", (await call(M2, "PUT", `/accounts/${C2._id}`, { note: "x" })).status === 403);

console.log(`\nTOTAL: ${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
process.exit(fail ? 1 : 0);

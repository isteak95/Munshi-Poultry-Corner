/**
 * Cashboxes + cash documents are business-neutral (2026-11-17 bug: medicine-only Manager could not
 * save a cash box: "You can only use the medicine business type").
 *
 * Actors: Super Admin, Both Admin, Poultry-only Admin, Medicine-only Admin, Medicine-only Manager
 * (own assignment "both", inherits Medicine from the Admin). Each one: create cash box (form sends
 * "both", and also a WRONG single business), Deposit, Withdraw, Move, edit the box - all must work and
 * be stored as "both". The business restriction must still hold everywhere else.
 *
 * SAFETY: LOCAL MongoDB only, the database is DROPPED first.
 *   TEST_MONGODB_URI=mongodb://127.0.0.1:27099/cash_neutral node tests/cashBusinessNeutral.test.mjs
 */
import mongoose from "mongoose";

const URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27099/cash_neutral";
{
  const u = new URL(URI.replace(/^mongodb(\+srv)?:/, "http:"));
  const db = u.pathname.replace(/^\//, "");
  if (/^mongodb\+srv:/i.test(URI) || !["127.0.0.1", "localhost"].includes(u.hostname) || !db || db === "test") {
    console.error(`REFUSED: ${URI} is not a local throwaway test database.`);
    process.exit(2);
  }
}
process.env.ACCESS_TOKEN_SECRET = process.env.ACCESS_TOKEN_SECRET || "cash-neutral-test-secret";

const { User } = await import("../src/models/user.model.js");
const { Role } = await import("../src/models/role.model.js");
const { Account } = await import("../src/models/account.model.js");
const { MoneyDeposit } = await import("../src/models/moneyDeposit.model.js");
const { MoneyWithdrawal } = await import("../src/models/moneyWithdrawal.model.js");
const { MoneyTransfer } = await import("../src/models/moneyTransfer.model.js");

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
const call = async (token, method, p, body, biz) => {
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
  return r.data;
};
const doc = (d) => d?.deposit || d?.withdrawal || d?.transfer || d;

// ---------------------------------------------------------------- setup
const saRole = await Role.create({ roleName: "Super Admin", permissions: ["all"] });
await Role.create({ roleName: "Admin", permissions: ["all"], description: "system" });
await User.create({ name: "Super Admin", email: "sa@test.local", password: "123456", role: saRole._id, roleName: "Super Admin" });
const SA = await login("sa@test.local");

const companies = {};
for (const biz of ["both", "poultry", "medicine"]) {
  must(`admin ${biz}`, await call(SA, "POST", "/users", { name: `Admin ${biz}`, email: `admin-${biz}@test.local`, password: "123456", assignedBusiness: biz }, "all"));
  const T = await login(`admin-${biz}@test.local`);
  const whBiz = biz;
  const WH = must("wh", await call(T, "POST", "/warehouses", { name: `WH ${biz} A`, businessType: whBiz }, biz === "both" ? "all" : biz));
  const WH2 = must("wh2", await call(T, "POST", "/warehouses", { name: `WH ${biz} B`, businessType: whBiz }, biz === "both" ? "all" : biz));
  companies[biz] = { T, WH, WH2 };
}
// Medicine-only Manager: own assignment "both" (inherits Medicine from the Admin)
const med = companies.medicine;
const mgrRole = must("mgr role", await call(med.T, "POST", "/users/roles", { roleName: "Manager - Med", permissions: ["all"] }, "medicine"));
must("med manager", await call(med.T, "POST", "/users", { name: "Med Manager", email: "m-med@test.local", password: "123456", roleId: mgrRole._id, warehouseId: med.WH._id }, "medicine"));
const MM = await login("m-med@test.local");

const actors = [
  { name: "Super Admin", T: SA, biz: "all", wh: companies.both.WH, other: companies.both.WH2, wrong: "medicine" },
  { name: "Both Admin", T: companies.both.T, biz: "all", wh: companies.both.WH, other: companies.both.WH2, wrong: "poultry" },
  { name: "Poultry-only Admin", T: companies.poultry.T, biz: "poultry", wh: companies.poultry.WH, other: companies.poultry.WH2, wrong: "medicine" },
  { name: "Medicine-only Admin", T: med.T, biz: "medicine", wh: med.WH, other: med.WH2, wrong: "poultry" },
  { name: "Medicine-only Manager", T: MM, biz: "medicine", wh: med.WH, other: med.WH2, wrong: "poultry" },
];

let n = 0;
for (const a of actors) {
  console.log(`\n--- ${a.name}`);
  n++;
  const W = a.wh._id;
  // the exact payload AccountForm sends now (businessType "both")
  const r1 = await call(a.T, "POST", "/accounts", { accountName: `Cash ${n}`, accountNumber: `N-${n}`, warehouseId: W, openingBalance: 1000, businessType: "both" }, a.biz);
  check(`${a.name}: create cash box (form sends "both")`, r1.status === 201, `${r1.status} ${r1.message}`);
  // an old frontend / wrong value must not block either
  const r2 = await call(a.T, "POST", "/accounts", { accountName: `Bank ${n}`, accountNumber: `NB-${n}`, warehouseId: W, openingBalance: 0, businessType: a.wrong }, a.biz);
  check(`${a.name}: create cash box (form sends "${a.wrong}")`, r2.status === 201, `${r2.status} ${r2.message}`);
  const C = r1.data;
  check(`${a.name}: both boxes stored as "both"`, (await Account.find({ _id: { $in: [C?._id, r2.data?._id] } }).lean()).every((x) => x.businessType === "both"));
  // Move Money goes to ANOTHER warehouse of the company (a Manager cannot create a box there -> the
  // Admin of that company does)
  const destToken = a.name === "Medicine-only Manager" ? med.T : a.T;
  const K = must("dest box", await call(destToken, "POST", "/accounts", { accountName: `Dest ${n}`, accountNumber: `ND-${n}`, warehouseId: a.other._id, openingBalance: 0, businessType: a.wrong }, a.biz));
  const e = await call(a.T, "PUT", `/accounts/${C?._id}`, { accountName: `Cash ${n} edited`, businessType: a.wrong }, a.biz);
  check(`${a.name}: edit cash box`, e.status === 200 && (await Account.findById(C?._id).lean()).businessType === "both", `${e.status} ${e.message}`);

  const dep = await call(a.T, "POST", "/accounts/deposits", { creditAccountId: C?._id, amount: 500, warehouseId: W, sourceName: "Owner", businessType: "both" }, a.biz);
  check(`${a.name}: deposit`, dep.status === 201, `${dep.status} ${dep.message}`);
  const wd = await call(a.T, "POST", "/accounts/withdrawals", { accountId: C?._id, amount: 100, warehouseId: W, recipientName: "Owner", businessType: "both" }, a.biz);
  check(`${a.name}: withdraw`, wd.status === 201, `${wd.status} ${wd.message}`);
  const mv = await call(a.T, "POST", "/accounts/transfers", { debitAccountId: C?._id, creditAccountId: K?._id, amount: 50, fromWarehouseId: W, toWarehouseId: a.other._id, businessType: a.wrong }, a.biz);
  check(`${a.name}: move money`, mv.status === 201, `${mv.status} ${mv.message}`);
  const ids = (d) => doc(d)?._id;
  const stored = [
    await MoneyDeposit.findById(ids(dep.data)).lean(),
    await MoneyWithdrawal.findById(ids(wd.data)).lean(),
    await MoneyTransfer.findById(ids(mv.data)).lean(),
  ];
  check(`${a.name}: deposit / withdraw / move stored as "both"`, stored.every((x) => x?.businessType === "both"), stored.map((x) => x?.businessType).join(","));
  const wdEdit = await call(a.T, "PUT", `/accounts/withdrawals/${ids(wd.data)}`, { amount: 90, businessType: a.wrong }, a.biz);
  check(`${a.name}: edit withdraw`, wdEdit.status === 200 && (await MoneyWithdrawal.findById(ids(wd.data)).lean())?.businessType === "both", `${wdEdit.status} ${wdEdit.message}`);
  const bal = (await Account.findById(C?._id).lean())?.currentBalance;
  check(`${a.name}: balance correct (1000 + 500 - 90 - 50 = 1360)`, bal === 1360, String(bal));
}

// ---------------------------------------------------------------- restriction kept elsewhere
console.log("\n--- Business restriction still applies outside cash");
const blocked = await call(med.T, "POST", "/customers", { name: "X", mobile: "01799999999", businessType: "poultry", warehouseId: med.WH._id }, "medicine");
check("Medicine Admin: customer with businessType poultry -> 403", blocked.status === 403, `${blocked.status} ${blocked.message}`);
const blockedM = await call(MM, "POST", "/expenses/categories", { name: "Fuel", businessType: "poultry" }, "medicine");
check("Medicine Manager: expense category poultry -> 403", blockedM.status === 403, `${blockedM.status} ${blockedM.message}`);
const okCust = await call(MM, "POST", "/customers", { name: "Y", mobile: "01788888888", businessType: "medicine", warehouseId: med.WH._id }, "medicine");
check("Medicine Manager: customer with medicine -> allowed", okCust.status < 300, `${okCust.status} ${okCust.message}`);

console.log(`\nTOTAL: ${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
process.exit(fail ? 1 : 0);

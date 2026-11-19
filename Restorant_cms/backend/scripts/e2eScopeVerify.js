/**
 * Admin <-> Manager scope + Cashbox <-> Warehouse link: real-user end-to-end simulation.
 *
 * SAFETY MODEL (same as scripts/e2eVerify.js)
 *  - Runs the real Express app against an isolated DB: "<originalDb>_e2e_scope_temp".
 *  - Refuses to run unless the DB name ends with that suffix (hard assertion before connect and before drop).
 *  - Takes a READ-ONLY per-collection document-count snapshot of the real DB before/after and asserts it is unchanged.
 *  - The temp DB is dropped in `finally`, even on failure -> no test record survives.
 *
 * Run:  node scripts/e2eScopeVerify.js        (from /backend)
 */
import dotenv from "dotenv";
import mongoose from "mongoose";

dotenv.config();
const SUFFIX = "_e2e_scope_temp";

const baseUri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp";
const splitUri = (uri) => {
  const m = uri.match(/^(mongodb(?:\+srv)?:\/\/[^/]+)\/?([^?]*)(\?.*)?$/);
  if (!m) throw new Error("Unrecognised MONGODB_URI shape");
  return { head: m[1], db: m[2] || "test", query: m[3] || "" };
};
const { head, db: realDbName, query } = splitUri(baseUri);
const TEMP_DB = `${realDbName}${SUFFIX}`;
const tempUri = `${head}/${TEMP_DB}${query}`;
const realUri = `${head}/${realDbName}${query}`;
if (!TEMP_DB.endsWith(SUFFIX) || TEMP_DB === realDbName) throw new Error("Temp DB guard failed");
process.env.MONGODB_URI = tempUri; // must be set BEFORE the app/db modules are imported
process.env.ACCESS_TOKEN_SECRET = process.env.ACCESS_TOKEN_SECRET || "e2e-secret";

const results = [];
let currentSection = "";
const section = (s) => {
  currentSection = s;
  console.log(`\n━━ ${s} ━━`);
};
const check = (name, ok, detail = "") => {
  results.push({ section: currentSection, name, ok: !!ok, detail });
  console.log(`${ok ? "  ✓" : "  ✗"} ${name}${!ok && detail ? `\n      → ${detail}` : ""}`);
  return !!ok;
};
const listOf = (body) => {
  const d = body?.data;
  if (Array.isArray(d)) return d;
  if (d && typeof d === "object") for (const v of Object.values(d)) if (Array.isArray(v)) return v;
  return [];
};
const ids = (rows) => rows.map((r) => String(r._id));
const idOf = (v) => String(v?._id || v || "");
const future = () => new Date(Date.now() + 30 * 864e5).toISOString();

let server, BASE;
const api = async (token, method, url, body) => {
  const res = await fetch(`${BASE}${url}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "x-business-type": "poultry",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = {};
  try { json = await res.json(); } catch { /* non-json */ }
  return { status: res.status, body: json, data: json?.data, msg: json?.message || "" };
};

const snapshotRealDb = async () => {
  const conn = await mongoose.createConnection(realUri, { serverSelectionTimeoutMS: 8000 }).asPromise();
  try {
    const cols = await conn.db.listCollections().toArray();
    const snap = {};
    for (const c of cols.sort((a, b) => a.name.localeCompare(b.name))) {
      snap[c.name] = await conn.db.collection(c.name).countDocuments();
    }
    return snap;
  } finally {
    await conn.close();
  }
};

let before = null;
let crashed = null;

try {
  before = await snapshotRealDb();
  console.log(`Real DB "${realDbName}" snapshot: ${Object.keys(before).length} collections (read-only).`);
  console.log(`Isolated test DB: "${TEMP_DB}"`);

  const { default: connectDB } = await import("../src/config/db.js");
  const { app } = await import("../src/app.js");
  await connectDB();
  if (mongoose.connection.name !== TEMP_DB) throw new Error(`Connected to wrong DB: ${mongoose.connection.name}`);
  await mongoose.connection.dropDatabase();

  server = app.listen(0);
  BASE = `http://127.0.0.1:${server.address().port}/api/v1`;

  const { User } = await import("../src/models/user.model.js");
  const { Role } = await import("../src/models/role.model.js");
  const { Account } = await import("../src/models/account.model.js");

  const login = async (email) => (await api(null, "POST", "/auth/login", { email, password: "Test@12345" })).data?.token;
  const mkAdmin = async (n) => {
    const role = (await Role.findOne({ roleName: "Admin" })) || (await Role.create({ roleName: "Admin", permissions: ["all"] }));
    await User.create({ name: `Admin ${n}`, email: `admin_${n}@e2e.test`, password: "Test@12345", roleName: "Admin", role: role._id });
    return login(`admin_${n}@e2e.test`);
  };

  // ───────────────────────── Tenant 1: two warehouses, three managers ─────────────────────────
  const adminTok = await mkAdmin("one");
  check("Admin (tenant 1) can log in", !!adminTok);
  const roleRes = await api(adminTok, "POST", "/users/roles", { roleName: "Store Manager", permissions: ["all"] });
  const mkMgr = async (n) =>
    (await api(adminTok, "POST", "/users", { name: `Mgr ${n}`, email: `mgr_${n}@e2e.test`, password: "Test@12345", roleId: roleRes.data?._id })).data;
  const m1 = await mkMgr("1");
  const m2 = await mkMgr("2");
  const m3 = await mkMgr("3");
  const whW1 = (await api(adminTok, "POST", "/warehouses", { name: "W1", managerId: m1._id })).data;
  const whW2 = (await api(adminTok, "POST", "/warehouses", { name: "W2", managerId: m3._id })).data;
  // M2 is a second manager in W1 (a warehouse colleague of M1)
  await User.updateOne({ _id: m2._id }, { $set: { warehouseId: whW1._id } });
  const t1 = await login("mgr_1@e2e.test");
  const t2 = await login("mgr_2@e2e.test");
  const t3 = await login("mgr_3@e2e.test");
  check("3 managers can log in (M1+M2 in W1, M3 in W2)", !!t1 && !!t2 && !!t3);

  // ═════════ 1. Manager creates a Cashbox -> sees it; Admin sees it; colleague sees it; other warehouse does not ═════════
  section("1. Manager-created Cashbox visibility");
  const cbM1Res = await api(t1, "POST", "/accounts", { accountNumber: "CB-M1", accountName: "M1 Cashbox", businessType: "poultry" }); // NO warehouseId sent
  check("Manager creates Cashbox with NO warehouseId in the form", cbM1Res.status === 201, `${cbM1Res.status} ${cbM1Res.msg}`);
  const cbM1 = cbM1Res.data;
  check("Cashbox is auto-bound to the Manager's warehouse (W1)", idOf(cbM1?.warehouseId) === idOf(whW1._id), String(cbM1?.warehouseId));
  check("Cashbox carries the parent Admin's adminId", !!cbM1?.adminId);
  check("Manager sees his own new Cashbox in /accounts", ids(listOf(await api(t1, "GET", "/accounts"))).includes(idOf(cbM1?._id)));
  check("Admin sees the Manager's Cashbox immediately", ids(listOf(await api(adminTok, "GET", "/accounts"))).includes(idOf(cbM1?._id)));
  check("Warehouse colleague (M2, W1) sees it", ids(listOf(await api(t2, "GET", "/accounts"))).includes(idOf(cbM1?._id)));
  check("Manager of another warehouse (M3, W2) does NOT see it", !ids(listOf(await api(t3, "GET", "/accounts"))).includes(idOf(cbM1?._id)));
  const cbList = listOf(await api(adminTok, "GET", "/accounts"));
  const shownCreator = cbList.find((a) => idOf(a._id) === idOf(cbM1?._id))?.createdBy;
  check("'Created by' shows the manager's NAME (not a raw ObjectId)", shownCreator === "Mgr 1", String(shownCreator));
  const wrongWh = await api(t1, "POST", "/accounts", { accountNumber: "CB-BAD", accountName: "Wrong WH", warehouseId: whW2._id });
  check("Manager cannot create a Cashbox for ANOTHER warehouse (403)", wrongWh.status === 403, `${wrongWh.status}`);

  // ═════════ 2. Admin Cashbox with blank warehouse (2 warehouses) = company-wide ═════════
  section("2. Admin Cashbox: blank warehouse => company-wide, usable by all warehouses");
  const cbAdminRes = await api(adminTok, "POST", "/accounts", { accountNumber: "CB-ADM", accountName: "Admin Company Cashbox", businessType: "poultry" });
  check("Admin creates Cashbox without warehouse (2 warehouses exist)", cbAdminRes.status === 201, cbAdminRes.msg);
  check("…stays company-wide (warehouseId null)", !cbAdminRes.data?.warehouseId);
  check("Manager M1 sees the Admin's company-wide Cashbox", ids(listOf(await api(t1, "GET", "/accounts"))).includes(idOf(cbAdminRes.data?._id)));
  check("Manager M3 (W2) sees it too", ids(listOf(await api(t3, "GET", "/accounts"))).includes(idOf(cbAdminRes.data?._id)));

  // Shared master data created by Admin
  const cat = (await api(adminTok, "POST", "/categories", { name: "E2E Feed", businessType: "poultry" })).data;
  const unit = (await api(adminTok, "POST", "/units", { name: "Kilogram", shortName: "kg", businessType: "poultry" })).data;
  const customer = (await api(adminTok, "POST", "/customers", { name: "Admin Customer", businessType: "poultry" })).data;
  const supplier = (await api(adminTok, "POST", "/suppliers", { name: "Admin Supplier", businessType: "poultry" })).data;
  const item = (await api(adminTok, "POST", "/items", {
    name: "E2E Feed Bag", categoryId: cat?._id, unitId: unit?._id, salesPrice: 100, purchasePrice: 50, businessType: "poultry", warehouseId: whW1._id,
  })).data;

  section("3. Shared company master data (Admin-created) is usable by Managers");
  check("Manager sees Admin's Category", ids(listOf(await api(t1, "GET", "/categories"))).includes(idOf(cat?._id)));
  check("Manager sees Admin's Unit", ids(listOf(await api(t1, "GET", "/units"))).includes(idOf(unit?._id)));
  check("Manager sees Admin's Customer", ids(listOf(await api(t1, "GET", "/customers"))).includes(idOf(customer?._id)));
  check("Manager sees Admin's Supplier", ids(listOf(await api(t1, "GET", "/suppliers"))).includes(idOf(supplier?._id)));
  check("Manager of the OTHER warehouse also sees Admin's Customer", ids(listOf(await api(t3, "GET", "/customers"))).includes(idOf(customer?._id)));
  const mgrCust = (await api(t1, "POST", "/customers", { name: "M1 Customer", businessType: "poultry" })).data;
  check("Manager-created Customer carries the Admin's adminId", !!mgrCust?.adminId);
  check("Admin sees Manager-created Customer", ids(listOf(await api(adminTok, "GET", "/customers"))).includes(idOf(mgrCust?._id)));
  check("Colleague M2 sees M1's Customer", ids(listOf(await api(t2, "GET", "/customers"))).includes(idOf(mgrCust?._id)));
  check("Manager sees Admin's Product that sits in W1", ids(listOf(await api(t1, "GET", "/items"))).includes(idOf(item?._id)));

  // Stock: Admin buys into W1 with the only (company-wide) cashbox
  section("4. Purchases / Sales with resilient Cashbox lookup");
  const adminBuy = await api(adminTok, "POST", "/purchases", {
    supplierId: supplier._id, warehouseId: whW1._id, purchaseDate: new Date().toISOString(), paidAmount: 0,
    items: [{ itemId: item._id, itemName: item.name, quantity: 100, purchasePrice: 50, expiryDate: future() }],
  });
  check("Admin purchase into W1", adminBuy.status === 201, `${adminBuy.status} ${adminBuy.msg}`);
  // cbM1 is the W1 cashbox: fund it first so the manager can pay a supplier from it
  const dep = await api(t1, "POST", "/accounts/deposits", { creditAccountId: cbM1._id, amount: 5000, note: "fund" });
  check("Manager Deposit into own Cashbox succeeds", dep.status === 201, `${dep.status} ${dep.msg}`);
  check("Deposit inherits W1 and Admin's adminId", idOf(dep.data?.warehouseId) === idOf(whW1._id) && !!dep.data?.adminId);
  check("Admin sees the Manager's Deposit", ids(listOf(await api(adminTok, "GET", "/accounts/deposits"))).includes(idOf(dep.data?._id)));
  check("Colleague M2 sees the Deposit", ids(listOf(await api(t2, "GET", "/accounts/deposits"))).includes(idOf(dep.data?._id)));
  check("Other-warehouse M3 does NOT see the Deposit", !ids(listOf(await api(t3, "GET", "/accounts/deposits"))).includes(idOf(dep.data?._id)));

  const mgrBuy2 = await api(t1, "POST", "/purchases", {
    supplierId: supplier._id, warehouseId: whW1._id, purchaseDate: new Date().toISOString(), paidAmount: 500,
    items: [{ itemId: item._id, itemName: item.name, quantity: 20, purchasePrice: 50, expiryDate: future() }],
  });
  check("Manager buys from Admin-created Supplier and pays from W1 cashbox", mgrBuy2.status === 201, `${mgrBuy2.status} ${mgrBuy2.msg}`);
  check("Admin sees Manager's Purchase", ids(listOf(await api(adminTok, "GET", "/purchases"))).includes(idOf(mgrBuy2.data?._id)));
  check("Colleague M2 sees Manager's Purchase", ids(listOf(await api(t2, "GET", "/purchases"))).includes(idOf(mgrBuy2.data?._id)));
  check("Colleague M2 sees the ADMIN's Purchase into W1", ids(listOf(await api(t2, "GET", "/purchases"))).includes(idOf(adminBuy.data?._id)));
  check("M3 (W2) sees neither", !ids(listOf(await api(t3, "GET", "/purchases"))).some((x) => [idOf(adminBuy.data?._id), idOf(mgrBuy2.data?._id)].includes(x)));

  // Sale where the ONLY cashbox for the warehouse is a company-wide one -> must NOT be blocked
  const saleByMgr = await api(t1, "POST", "/sales", {
    customerId: customer._id, warehouseId: whW1._id, salesDate: new Date().toISOString(), paidAmount: 100,
    paymentTypeName: "Cash", accountId: cbAdminRes.data._id,
    items: [{ itemId: item._id, itemName: item.name, quantity: 1, unitPrice: 100 }],
  });
  check("Sale: Manager + Admin-created customer + chosen company-wide Cashbox is NOT falsely blocked", saleByMgr.status === 201, `${saleByMgr.status} ${saleByMgr.msg}`);
  const saleNoAcc = await api(t1, "POST", "/sales", {
    customerId: customer._id, warehouseId: whW1._id, salesDate: new Date().toISOString(), paidAmount: 100,
    items: [{ itemId: item._id, itemName: item.name, quantity: 1, unitPrice: 100 }],
  });
  check("Sale: no account chosen -> server resolves W1 cashbox automatically", saleNoAcc.status === 201, `${saleNoAcc.status} ${saleNoAcc.msg}`);
  const cbM1After = await Account.findById(cbM1._id).lean();
  check("…and the W1 cashbox balance moved (5000 deposit -500 purchase +100 sale)", Math.abs(cbM1After.currentBalance - 4600) < 0.01, String(cbM1After.currentBalance));
  const saleByAdmin = await api(adminTok, "POST", "/sales", {
    customerId: customer._id, warehouseId: whW1._id, salesDate: new Date().toISOString(), paidAmount: 0,
    items: [{ itemId: item._id, itemName: item.name, quantity: 1, unitPrice: 100 }],
  });
  check("Admin sale in W1", saleByAdmin.status === 201, `${saleByAdmin.status} ${saleByAdmin.msg}`);
  const salesM2 = ids(listOf(await api(t2, "GET", "/sales")));
  check("Colleague M2 sees M1's Sale and the Admin's Sale in W1", salesM2.includes(idOf(saleByMgr.data?._id)) && salesM2.includes(idOf(saleByAdmin.data?._id)));
  check("Admin sees the Manager's Sale", ids(listOf(await api(adminTok, "GET", "/sales"))).includes(idOf(saleByMgr.data?._id)));
  check("M3 (W2) sees no W1 sale", !ids(listOf(await api(t3, "GET", "/sales"))).includes(idOf(saleByMgr.data?._id)));

  // ═════════ 5. Withdrawal / Expense / Big Chick / Stock transfer ═════════
  section("5. Withdrawal, Expense, Big Chick, Stock Transfer");
  const wd = await api(t1, "POST", "/accounts/withdrawals", { accountId: cbM1._id, amount: 100, purpose: "Owner Drawings" });
  check("Manager Withdrawal succeeds", wd.status === 201, `${wd.status} ${wd.msg}`);
  check("Admin + colleague see the Withdrawal",
    ids(listOf(await api(adminTok, "GET", "/accounts/withdrawals"))).includes(idOf(wd.data?._id)) &&
    ids(listOf(await api(t2, "GET", "/accounts/withdrawals"))).includes(idOf(wd.data?._id)));
  const exp = await api(t1, "POST", "/expenses", { amount: 50, expenseFor: "tea", businessType: "poultry" });
  check("Manager Expense succeeds", exp.status === 201, `${exp.status} ${exp.msg}`);
  check("Expense is pinned to W1 and visible to Admin",
    idOf(exp.data?.warehouseId) === idOf(whW1._id) && ids(listOf(await api(adminTok, "GET", "/expenses"))).includes(idOf(exp.data?._id)));
  const bc = await api(t1, "POST", "/big-chick", {
    warehouseId: whW1._id, customerId: customer._id, bigChickDate: new Date().toISOString(),
    rows: [{ description: "Broiler", pieces: 10, weightKg: 15, rate: 100 }],
  });
  check("Manager Big Chick for an ADMIN-created customer succeeds", bc.status === 201, `${bc.status} ${bc.msg}`);
  check("Admin sees the Manager's Big Chick", ids(listOf(await api(adminTok, "GET", "/big-chick"))).includes(idOf(bc.data?._id)));
  const bcAdmin = await api(adminTok, "POST", "/big-chick", {
    warehouseId: whW1._id, customerId: customer._id, bigChickDate: new Date().toISOString(),
    rows: [{ description: "Broiler", pieces: 1, weightKg: 2, rate: 100 }],
  });
  check("Colleague M2 sees Admin's Big Chick of W1", ids(listOf(await api(t2, "GET", "/big-chick"))).includes(idOf(bcAdmin.data?._id)));

  const destList = listOf(await api(t1, "GET", "/warehouses?scope=company")).map((w) => w.name);
  check("Manager's transfer DESTINATION list (scope=company) includes the other warehouse", destList.includes("W2") && destList.includes("W1"), JSON.stringify(destList));
  check("Manager's normal warehouse list is still only his own", listOf(await api(t1, "GET", "/warehouses")).map((w) => w.name).join() === "W1");
  const tr = await api(t1, "POST", "/stock-transfers", {
    fromWarehouseId: whW1._id, toWarehouseId: whW2._id, transferDate: new Date().toISOString(), businessType: "poultry",
    items: [{ itemId: item._id, quantity: 2 }],
  });
  check("Manager stock transfer W1 -> W2 succeeds", tr.status === 201, `${tr.status} ${tr.msg}`);
  check("Receiving manager (M3, W2) SEES the incoming transfer", ids(listOf(await api(t3, "GET", "/stock-transfers"))).includes(idOf(tr.data?._id)));
  check("Admin sees it too", ids(listOf(await api(adminTok, "GET", "/stock-transfers"))).includes(idOf(tr.data?._id)));

  // Deposit code stays unique after a deletion (count-based codes used to collide)
  const d1 = await api(adminTok, "POST", "/accounts/deposits", { creditAccountId: cbAdminRes.data._id, amount: 10 });
  const d2 = await api(adminTok, "POST", "/accounts/deposits", { creditAccountId: cbAdminRes.data._id, amount: 10 });
  await api(adminTok, "DELETE", `/accounts/deposits/${d1.data?._id}`);
  const d3 = await api(adminTok, "POST", "/accounts/deposits", { creditAccountId: cbAdminRes.data._id, amount: 10 });
  check("Deposit code does not collide after a delete (no duplicate-key 500)", d2.status === 201 && d3.status === 201, `${d2.status}/${d3.status} ${d3.msg}`);

  // ═════════ 6. Admin cashbox bound to ANOTHER warehouse: Admin sale falls back, never blocked ═════════
  section("6. Admin fallback when the only Cashbox belongs to a different warehouse");
  const adm2Tok = await mkAdmin("two");
  const w2a = (await api(adm2Tok, "POST", "/warehouses", { name: "Only WH" })).data;
  const w2b = (await api(adm2Tok, "POST", "/warehouses", { name: "Second WH" })).data;
  const cust2 = (await api(adm2Tok, "POST", "/customers", { name: "T2 Customer", businessType: "poultry" })).data;
  const item2 = (await api(adm2Tok, "POST", "/items", { name: "T2 Item", salesPrice: 10, purchasePrice: 5, businessType: "poultry", warehouseId: w2a._id })).data;
  const sup2 = (await api(adm2Tok, "POST", "/suppliers", { name: "T2 Supplier", businessType: "poultry" })).data;
  await api(adm2Tok, "POST", "/purchases", {
    supplierId: sup2._id, warehouseId: w2a._id, purchaseDate: new Date().toISOString(),
    items: [{ itemId: item2._id, itemName: item2.name, quantity: 50, purchasePrice: 5, expiryDate: future() }],
  });
  const noCash = await api(adm2Tok, "POST", "/sales", {
    customerId: cust2._id, warehouseId: w2a._id, salesDate: new Date().toISOString(), paidAmount: 0,
    items: [{ itemId: item2._id, itemName: item2.name, quantity: 1, unitPrice: 10 }],
  });
  check("Company with NO Cashbox at all is still correctly blocked (400)", noCash.status === 400, `${noCash.status} ${noCash.msg}`);
  const cbOther = await api(adm2Tok, "POST", "/accounts", { accountNumber: "T2-CB", accountName: "T2 Cashbox", warehouseId: w2b._id });
  check("Admin binds a Cashbox to the OTHER warehouse", cbOther.status === 201 && idOf(cbOther.data?.warehouseId) === idOf(w2b._id));
  const fb = await api(adm2Tok, "POST", "/sales", {
    customerId: cust2._id, warehouseId: w2a._id, salesDate: new Date().toISOString(), paidAmount: 10,
    items: [{ itemId: item2._id, itemName: item2.name, quantity: 1, unitPrice: 10 }],
  });
  check("Admin sale in a warehouse WITHOUT its own cashbox falls back to the company Cashbox (not blocked)", fb.status === 201, `${fb.status} ${fb.msg}`);
  check("…money landed in the Admin's own cashbox", Math.abs((await Account.findById(cbOther.data._id).lean()).currentBalance - 10) < 0.01);

  // Single-warehouse Admin: blank warehouse on Cashbox/Item gets that warehouse automatically
  const adm3Tok = await mkAdmin("three");
  const only = (await api(adm3Tok, "POST", "/warehouses", { name: "Solo WH" })).data;
  const soloCb = await api(adm3Tok, "POST", "/accounts", { accountNumber: "SOLO-CB", accountName: "Solo Cashbox" });
  check("Admin with ONE warehouse: blank-warehouse Cashbox is auto-bound to it", idOf(soloCb.data?.warehouseId) === idOf(only._id), String(soloCb.data?.warehouseId));
  const soloItem = await api(adm3Tok, "POST", "/items", { name: "Solo Item", salesPrice: 1, purchasePrice: 1, businessType: "poultry" });
  check("Admin with ONE warehouse: blank-warehouse Product is auto-bound to it", idOf(soloItem.data?.warehouseId) === idOf(only._id), String(soloItem.data?.warehouseId));

  // ═════════ 7. Tenant isolation ═════════
  section("7. Tenant isolation (no cross-company leakage)");
  check("Admin 2 cannot see tenant 1 Cashboxes", !ids(listOf(await api(adm2Tok, "GET", "/accounts"))).includes(idOf(cbM1._id)));
  check("Admin 2 cannot edit tenant 1 Cashbox (403)", (await api(adm2Tok, "PUT", `/accounts/${cbM1._id}`, { accountName: "hacked" })).status === 403);
  check("Admin 2 cannot delete tenant 1 Cashbox (403)", (await api(adm2Tok, "DELETE", `/accounts/${cbM1._id}`)).status === 403);
  check("Tenant 1 Cashbox name unchanged", (await Account.findById(cbM1._id).lean()).accountName === "M1 Cashbox");
  const leak = await api(adm3Tok, "POST", "/accounts/deposits", { creditAccountId: cbM1._id, amount: 1 });
  check("Admin 3 cannot deposit into tenant 1 Cashbox (403)", leak.status === 403, `${leak.status}`);
  const crossSale = await api(adm3Tok, "POST", "/sales", {
    customerId: customer._id, warehouseId: only._id, salesDate: new Date().toISOString(),
    items: [{ itemId: soloItem.data?._id, itemName: "Solo Item", quantity: 1, unitPrice: 1 }],
  });
  check("Admin 3 cannot sell to tenant 1's customer (404)", crossSale.status === 404, `${crossSale.status} ${crossSale.msg}`);
} catch (err) {
  crashed = err;
  console.error("\n✗✗ HARNESS CRASH:", err?.stack || err);
} finally {
  try { if (server) await new Promise((r) => server.close(r)); } catch { /* ignore */ }
  try {
    if (mongoose.connection.readyState === 1) {
      if (mongoose.connection.name !== TEMP_DB || !mongoose.connection.name.endsWith(SUFFIX))
        throw new Error("REFUSING to drop: not the temp DB");
      await mongoose.connection.dropDatabase();
      console.log(`\n🧹 Dropped temporary database "${TEMP_DB}".`);
    }
    await mongoose.disconnect();
  } catch (e) {
    console.error("Cleanup error:", e.message);
  }
  try {
    if (before) {
      const after = await snapshotRealDb();
      const same = JSON.stringify(before) === JSON.stringify(after);
      section("Production isolation");
      check(`Real DB "${realDbName}" untouched (all ${Object.keys(before).length} collection counts identical)`, same,
        same ? "" : JSON.stringify({ before, after }));
    }
  } catch (e) {
    console.error("Post-run snapshot failed:", e.message);
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n════════ SUMMARY: ${results.length - failed.length}/${results.length} passed, ${failed.length} failed ════════`);
  failed.forEach((f) => console.log(`  ✗ [${f.section}] ${f.name}${f.detail ? ` — ${f.detail}` : ""}`));
  process.exit(failed.length || crashed ? 1 : 0);
}

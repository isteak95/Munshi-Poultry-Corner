/**
 * A→Z end-to-end verification of the 6 client requirement sections.
 *
 * SAFETY MODEL
 *  - Runs the real Express app against an isolated DB: "<originalDb>_e2e_verify_temp".
 *  - Refuses to run unless the DB name ends with that suffix (hard assertion before connect and before drop).
 *  - Takes a READ-ONLY per-collection document-count snapshot of the real DB before/after and asserts it is unchanged.
 *  - The temp DB is dropped in `finally`, even on failure.
 *
 * Run:  node scripts/e2eVerify.js        (from /backend)
 */
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";

dotenv.config();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SUFFIX = "_e2e_verify_temp";

// ───────────────────────── isolated DB URI ─────────────────────────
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

// ───────────────────────── tiny test kit ─────────────────────────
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
const eq = (name, actual, expected) =>
  check(name, Math.abs(Number(actual) - Number(expected)) < 0.005, `expected ${expected}, got ${actual}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const listOf = (body) => {
  const d = body?.data;
  if (Array.isArray(d)) return d;
  if (d && typeof d === "object") for (const v of Object.values(d)) if (Array.isArray(v)) return v;
  return [];
};

const bdParts = (input) => {
  const d = new Date(input);
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(d).reduce((a, p) => ((a[p.type] = p.value), a), {});
  return { date: `${f.year}-${f.month}-${f.day}`, h: +f.hour, m: +f.minute, s: +f.second };
};
const secOfDay = (p) => p.h * 3600 + p.m * 60 + p.s;

// ───────────────────────── main ─────────────────────────
let server, BASE;
const api = async (token, method, url, body, extraHeaders = {}) => {
  const res = await fetch(`${BASE}${url}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "x-business-type": "poultry",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...extraHeaders,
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
  // ── 0. Safety snapshot of production DB (read-only) ──
  before = await snapshotRealDb();
  console.log(`Real DB "${realDbName}" snapshot: ${Object.keys(before).length} collections (read-only).`);
  console.log(`Isolated test DB: "${TEMP_DB}"`);

  const { default: connectDB } = await import("../src/config/db.js");
  const { app } = await import("../src/app.js");
  await connectDB();
  if (mongoose.connection.name !== TEMP_DB) throw new Error(`Connected to wrong DB: ${mongoose.connection.name}`);
  await mongoose.connection.dropDatabase(); // guarantee clean slate (temp DB only)

  server = app.listen(0);
  BASE = `http://127.0.0.1:${server.address().port}/api/v1`;

  const { User } = await import("../src/models/user.model.js");
  const { Role } = await import("../src/models/role.model.js");
  const { Item } = await import("../src/models/item.model.js");
  const { Sale } = await import("../src/models/sale.model.js");
  const { Customer } = await import("../src/models/customer.model.js");
  const { Supplier } = await import("../src/models/supplier.model.js");
  const { Account } = await import("../src/models/account.model.js");
  const bd = await import("../src/utils/bdTime.js");

  // ═════════════ GLOBAL RULE: BD time + A4 memo coverage ═════════════
  section("1. Global Rule — BD Time (UTC+6) & A4 Memo");
  {
    const bare = bd.toBDDate("2026-11-08");
    const p = bdParts(bare);
    check("toBDDate('YYYY-MM-DD') keeps the Bangladesh calendar date", p.date === "2026-11-08", p.date);
    const nowP = bdParts(new Date());
    check("toBDDate attaches CURRENT Bangladesh clock time to a bare date",
      Math.abs(secOfDay(p) - secOfDay(nowP)) < 120 || Math.abs(Math.abs(secOfDay(p) - secOfDay(nowP)) - 86400) < 120,
      `${p.h}:${p.m} vs now ${nowP.h}:${nowP.m}`);
    const fixed = new Date("2026-01-01T00:00:00Z");
    check("formatBD() renders UTC+6 wall-clock", bd.formatBD(fixed).startsWith("2026-01-01 06:00:00"), bd.formatBD(fixed));
    check("toBDDate passes full ISO instants through unchanged",
      bd.toBDDate("2026-01-01T10:00:00.000Z").toISOString() === "2026-01-01T10:00:00.000Z");

    // Frontend static coverage
    const fe = path.resolve(__dirname, "../../frontend/src");
    const read = (f) => fs.readFileSync(path.join(fe, f), "utf8");
    const brand = read("utils/printBrand.js");
    const exportUtils = read("utils/exportUtils.js");
    const feBd = read("utils/bdTime.js");
    check("frontend bdTime.js is pinned to Asia/Dhaka", /Asia\/Dhaka/.test(feBd));
    check("printBrand.js stamps dates in Asia/Dhaka", /timeZone:\s*"Asia\/Dhaka"/.test(brand));
    check("PrintDoc.jsx uses shared printBrand header/footer", /buildDocHeaderHtml/.test(read("components/print/PrintDoc.jsx")));
    check("printA4Memo is exported from exportUtils.js", /export function printA4Memo/.test(exportUtils));

    const required = [
      "deposit", "withdrawal", "transfer", "customer_payment", "customer_refund", "customer_adjustment",
      "supplier_payment", "supplier_receive", "purchase", "purchase_return", "sales", "sales_return", "adjustment",
    ];
    for (const t of required) check(`PRINT_DOC_TYPES defines "${t}"`, new RegExp(`\\b${t}:\\s*\\{`).test(brand));

    // Which doc types are actually WIRED to an A4 printout (PrintDoc / printA4Memo)?
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
    const files = walk(path.join(fe, "pages")).filter((f) => f.endsWith(".jsx"));
    const wired = new Set();
    for (const f of files) {
      const src = fs.readFileSync(f, "utf8");
      for (const m of src.matchAll(/<PrintDoc[^>]*?type=["{']+([a-z_]+)/g)) wired.add(m[1]);
      for (const m of src.matchAll(/printA4Memo\(\{[\s\S]{0,300}?type:\s*["']([a-z_]+)["']/g)) wired.add(m[1]);
    }
    for (const t of required)
      check(`A4 print is wired for transaction type "${t}"`, wired.has(t), "type defined but no page prints it through PrintDoc/printA4Memo");
  }

  // ═════════════ BOOTSTRAP: admin, manager, warehouses ═════════════
  const adminRole = await Role.create({ roleName: "Admin", permissions: ["all"] });
  const admin = await User.create({
    name: "E2E Admin", email: "e2e_admin@e2e.test", password: "Test@12345",
    roleName: "Admin", role: adminRole._id,
  });
  const login = async (email) => (await api(null, "POST", "/auth/login", { email, password: "Test@12345" })).data?.token;
  let adminTok = await login("e2e_admin@e2e.test");
  check("Test Admin can log in", !!adminTok);

  section("2. Section 1 — Warehouse, Role Isolation & Cashbox");

  const roleRes = await api(adminTok, "POST", "/users/roles", { roleName: "Store Manager", permissions: ["all"] });
  check("Admin creates Manager role", roleRes.status === 201, roleRes.msg);
  const mgrRes = await api(adminTok, "POST", "/users", {
    name: "E2E Manager", email: "e2e_mgr@e2e.test", password: "Test@12345", roleId: roleRes.data?._id,
  });
  check("Admin creates test Manager", mgrRes.status === 201, mgrRes.msg);
  const mgrId = mgrRes.data?._id;

  const whA = (await api(adminTok, "POST", "/warehouses", { name: "E2E Warehouse A", managerId: mgrId })).data;
  const whB = (await api(adminTok, "POST", "/warehouses", { name: "E2E Warehouse B" })).data;
  check("Warehouses A and B created", !!whA?._id && !!whB?._id);

  const mgrAfter = await User.findById(mgrId).lean();
  check("User.warehouseId auto-syncs to Warehouse A when Manager assigned",
    String(mgrAfter.warehouseId) === String(whA._id), `got ${mgrAfter.warehouseId}`);

  // re-assign through warehouse B then back, verify exclusive binding
  await api(adminTok, "PUT", `/warehouses/${whB._id}`, { name: "E2E Warehouse B", managerId: mgrId });
  check("Re-assigning Manager to Warehouse B moves User.warehouseId",
    String((await User.findById(mgrId).lean()).warehouseId) === String(whB._id));
  await api(adminTok, "PUT", `/warehouses/${whA._id}`, { name: "E2E Warehouse A", managerId: mgrId });
  check("…and back to Warehouse A",
    String((await User.findById(mgrId).lean()).warehouseId) === String(whA._id));

  const mgrTok = await login("e2e_mgr@e2e.test");

  // seed catalogue as Admin
  const cat = await api(adminTok, "POST", "/categories", { name: "E2E Feed", description: "E2E category description", businessType: "poultry" });
  const unitR = await api(adminTok, "POST", "/units", { name: "Kilogram", shortName: "kg", businessType: "poultry" });
  const unitNoShort = await api(adminTok, "POST", "/units", { name: "Sack", businessType: "poultry" });
  const supplier = (await api(adminTok, "POST", "/suppliers", { name: "E2E Supplier", businessType: "poultry" })).data;
  check("Supplier created", !!supplier?._id);

  // Isolation fixtures: stock sitting ONLY in Warehouse B
  const itemB = (await api(adminTok, "POST", "/items", {
    name: "E2E B-Only Item", categoryId: cat.data?._id, unitId: unitR.data?._id, salesPrice: 10, purchasePrice: 5, businessType: "poultry",
  })).data;
  const pB = await api(adminTok, "POST", "/purchases", {
    supplierId: supplier._id, warehouseId: whB._id, purchaseDate: new Date().toISOString(),
    items: [{ itemId: itemB._id, itemName: itemB.name, quantity: 5, purchasePrice: 5, expiryDate: new Date(Date.now() + 5 * 864e5).toISOString() }],
  });
  check("Admin can purchase into Warehouse B", pB.status === 201, pB.msg);

  const mWh = await api(mgrTok, "GET", "/warehouses");
  const mWhNames = listOf(mWh.body).map((w) => w.name);
  check("Manager sees ONLY Warehouse A in /warehouses", mWhNames.includes("E2E Warehouse A") && !mWhNames.includes("E2E Warehouse B"), JSON.stringify(mWhNames));
  check("Manager GET Warehouse B → 404", (await api(mgrTok, "GET", `/warehouses/${whB._id}`)).status === 404);
  check("Manager GET Warehouse B stock → 404", (await api(mgrTok, "GET", `/warehouses/${whB._id}/stock`)).status === 404);
  const mPurch = listOf((await api(mgrTok, "GET", "/purchases")).body);
  check("Manager sees no Warehouse B purchases", !mPurch.some((p) => String(p.warehouseId?._id || p.warehouseId) === String(whB._id)));
  const mItems = listOf((await api(mgrTok, "GET", "/items")).body).map((i) => i.name);
  check("Manager cannot see items stocked only in Warehouse B", !mItems.includes("E2E B-Only Item"), JSON.stringify(mItems));
  const mgrBuyB = await api(mgrTok, "POST", "/purchases", {
    supplierId: supplier._id, warehouseId: whB._id, purchaseDate: new Date().toISOString(),
    items: [{ itemId: itemB._id, quantity: 1, purchasePrice: 5, expiryDate: new Date(Date.now() + 5 * 864e5).toISOString() }],
  });
  check("Manager purchase into Warehouse B is blocked (403)", mgrBuyB.status === 403, `status ${mgrBuyB.status}`);

  // ── Cashbox guard ──
  const customerS = (await api(mgrTok, "POST", "/customers", { name: "E2E Customer S", businessType: "poultry" })).data;
  const itemMain = (await api(adminTok, "POST", "/items", {
    name: "E2E Chicken Feed", categoryId: cat.data?._id, unitId: unitR.data?._id, salesPrice: 100, purchasePrice: 50,
    businessType: "poultry", openingStock: 0,
  }));
  const item = itemMain.data;

  const noCashSale = await api(mgrTok, "POST", "/sales", {
    customerId: customerS._id, warehouseId: whA._id, salesDate: new Date().toISOString(),
    items: [{ itemId: item._id, itemName: item.name, quantity: 1, unitPrice: 100 }],
  });
  check("Sale on Warehouse A blocked while it has NO active Cashbox", noCashSale.status === 400 && /ক্যাশবক্স|cashbox/i.test(noCashSale.msg), `${noCashSale.status} ${noCashSale.msg}`);

  // ── Cashbox A / B ──
  const cbA = (await api(adminTok, "POST", "/accounts", {
    accountNumber: "E2E-A", accountName: "Cashbox A", warehouseId: whA._id, warehouseName: "E2E Warehouse A", businessType: "poultry",
  })).data;
  const cbB = (await api(adminTok, "POST", "/accounts", {
    accountNumber: "E2E-B", accountName: "Cashbox B", warehouseId: whB._id, warehouseName: "E2E Warehouse B", businessType: "poultry",
  })).data;
  check("Cashboxes created for A and B", !!cbA?._id && !!cbB?._id);
  const bal = async (id) => (await api(adminTok, "GET", `/accounts/${id}`)).data?.currentBalance;

  const dep = await api(adminTok, "POST", "/accounts/deposits", {
    creditAccountId: cbA._id, amount: 10000, sourceName: "Mr. Owner", warehouseId: whA._id, warehouseName: "E2E Warehouse A",
    depositDate: "2026-11-08",
  });
  check("Deposit (+10000) created", dep.status === 201, dep.msg);
  check("Deposit stores sourceName", dep.data?.sourceName === "Mr. Owner", dep.data?.sourceName);
  eq("Cashbox A balance after deposit", await bal(cbA._id), 10000);
  {
    const p = bdParts(dep.data?.depositDate);
    check("Deposit bare date saved as Bangladesh date 2026-11-08 with BD time attached", p.date === "2026-11-08", p.date);
  }
  await sleep(15);
  const wd = await api(adminTok, "POST", "/accounts/withdrawals", {
    accountId: cbA._id, amount: 2000, recipientName: "Mr. Receiver", purpose: "Owner Drawings", warehouseId: whA._id, warehouseName: "E2E Warehouse A",
  });
  check("Withdrawal (-2000) created", wd.status === 201, wd.msg);
  check("Withdrawal stores recipientName", wd.data?.recipientName === "Mr. Receiver", wd.data?.recipientName);
  eq("Cashbox A balance after withdrawal", await bal(cbA._id), 8000);
  check("Over-withdrawal blocked", (await api(adminTok, "POST", "/accounts/withdrawals", { accountId: cbA._id, amount: 999999 })).status === 400);
  await sleep(15);
  const mv = await api(adminTok, "POST", "/accounts/transfers", { debitAccountId: cbA._id, creditAccountId: cbB._id, amount: 1500 });
  check("Move Money A → B created", mv.status === 201, mv.msg);
  check("Transfer carries from/to warehouse names", mv.data?.fromWarehouseName === "E2E Warehouse A" && mv.data?.toWarehouseName === "E2E Warehouse B",
    `${mv.data?.fromWarehouseName} → ${mv.data?.toWarehouseName}`);
  eq("Cashbox A after Move Money", await bal(cbA._id), 6500);
  eq("Cashbox B after Move Money", await bal(cbB._id), 1500);
  check("Move Money within the SAME warehouse is blocked",
    (await api(adminTok, "POST", "/accounts/transfers", { debitAccountId: cbA._id, creditAccountId: cbA._id, amount: 1 })).status === 400);
  check("Move Money with insufficient balance is blocked",
    (await api(adminTok, "POST", "/accounts/transfers", { debitAccountId: cbA._id, creditAccountId: cbB._id, amount: 9e6 })).status === 400);
  check("Manager (Warehouse A) cannot deposit into Cashbox B",
    (await api(mgrTok, "POST", "/accounts/deposits", { creditAccountId: cbB._id, amount: 5 })).status === 403);
  const mAcc = listOf((await api(mgrTok, "GET", "/accounts")).body).map((a) => a.accountName);
  check("Manager sees ONLY Cashbox A", mAcc.length === 1 && mAcc[0] === "Cashbox A", JSON.stringify(mAcc));

  const dList = listOf((await api(adminTok, "GET", "/accounts/deposits")).body).find((d) => d.depositCode === dep.data?.depositCode);
  check("Deposit list returns sourceName", dList?.sourceName === "Mr. Owner");
  const wList = listOf((await api(adminTok, "GET", "/accounts/withdrawals")).body).find((d) => d.withdrawalCode === wd.data?.withdrawalCode);
  check("Withdrawal list returns recipientName", wList?.recipientName === "Mr. Receiver");

  // ═════════════ SECTION 2 & 6 ═════════════
  section("3. Section 2 & 6 — Product, Blank Product, Batch Expiry & Purchase");
  check("Category saved with description", cat.status === 201 && cat.data?.description === "E2E category description", cat.msg);
  check("Blank product created with 0 opening stock", itemMain.status === 201 && item.currentStock === 0 && (item.openingStock || 0) === 0, itemMain.msg);
  check("Blank product has no warehouse stock/batches", (item.warehouseStocks || []).length === 0 && (item.batches || []).length === 0);
  check("Item response populates unit name + shortName",
    item.unitId?.name === "Kilogram" && item.unitId?.shortName === "kg", JSON.stringify(item.unitId));
  check("Unit without shortName falls back to its name", unitNoShort.data?.shortName === "Sack", unitNoShort.data?.shortName);
  const stockEmpty = await api(adminTok, "GET", `/warehouses/${whA._id}/stock`);
  check("Warehouse stock endpoint works (no 500)", stockEmpty.status === 200, `${stockEmpty.status} ${stockEmpty.msg}`);

  const tomorrow = new Date(Date.now() + 864e5);
  const nextMonth = new Date(Date.now() + 30 * 864e5);
  const baseItems = (qty, price, exp) => [{ itemId: item._id, itemName: item.name, quantity: qty, purchasePrice: price, expiryDate: exp }];
  const goodDate = new Date().toISOString();

  check("Purchase WITHOUT Supplier is blocked",
    (await api(adminTok, "POST", "/purchases", { warehouseId: whA._id, purchaseDate: goodDate, items: baseItems(1, 1, tomorrow) })).status === 400);
  check("Purchase WITHOUT Purchase Date is blocked",
    (await api(adminTok, "POST", "/purchases", { supplierId: supplier._id, warehouseId: whA._id, purchaseDate: "", items: baseItems(1, 1, tomorrow) })).status === 400);
  check("Purchase WITHOUT Batch Expiry Date is blocked",
    (await api(adminTok, "POST", "/purchases", { supplierId: supplier._id, warehouseId: whA._id, purchaseDate: goodDate, items: baseItems(1, 1, undefined) })).status === 400);
  eq("Rejected purchases left stock untouched", (await Item.findById(item._id).lean()).currentStock, 0);

  const cbBefore = await bal(cbA._id);
  const supDue0 = (await Supplier.findById(supplier._id).lean()).purchaseDue || 0; // includes the Warehouse-B fixture purchase
  const t1 = new Date(Date.now()).toISOString();
  const P1 = await api(adminTok, "POST", "/purchases", {
    supplierId: supplier._id, warehouseId: whA._id, purchaseDate: t1,
    items: baseItems(10, 50, tomorrow.toISOString()), paidAmount: 200, accountId: cbA._id,
  });
  check("Purchase #1 (Batch 1, expires tomorrow) created", P1.status === 201, P1.msg);
  eq("Purchase #1 total = 500", P1.data?.grandTotal, 500);
  eq("Purchase #1 initial cash paid deducted (-) from Cashbox A", cbBefore - (await bal(cbA._id)), 200);
  eq("Purchase #1 remaining → Supplier Due (+300)", (await Supplier.findById(supplier._id).lean()).purchaseDue - supDue0, 300);
  await sleep(1100);
  const P2 = await api(adminTok, "POST", "/purchases", {
    supplierId: supplier._id, warehouseId: whA._id, purchaseDate: new Date().toISOString(),
    items: baseItems(10, 55, nextMonth.toISOString()), paidAmount: 0,
  });
  check("Purchase #2 (Batch 2, expires next month) created", P2.status === 201, P2.msg);
  eq("Supplier Due after both purchases (+300 +550)", (await Supplier.findById(supplier._id).lean()).purchaseDue - supDue0, 850);

  const hist = async () => (await api(adminTok, "GET", `/items/${item._id}/stock-history?warehouseId=${whA._id}`)).data;
  let h = await hist();
  check("getItemStockHistory returns BOTH batches", h?.batches?.length === 2, `got ${h?.batches?.length}`);
  const [b1, b2] = h?.batches || [];
  check("Batch 1 expiryDate ≈ tomorrow", b1 && Math.abs(new Date(b1.expiryDate) - tomorrow) < 2000);
  check("Batch 2 expiryDate ≈ next month", b2 && Math.abs(new Date(b2.expiryDate) - nextMonth) < 2000);
  check("Batch createdAt matches purchase date (BD-correct instants)",
    b1 && Math.abs(new Date(b1.createdDate) - new Date(t1)) < 2000 && b2 && new Date(b2.createdDate) > new Date(b1.createdDate));
  check("Batch added qty (10 / 10) and remaining qty (10 / 10)",
    b1?.addedQuantity === 10 && b1?.remainingQuantity === 10 && b2?.addedQuantity === 10 && b2?.remainingQuantity === 10);
  check("Batch rows carry purchase code", b1?.purchaseCode === P1.data?.purchaseCode && b2?.purchaseCode === P2.data?.purchaseCode);
  eq("Item stock = 20", h?.currentStock, 20);

  // ═════════════ SECTION 3 ═════════════
  section("4. Section 3 — Sales, FEFO, Stock Guard, Due Date, Adjustment & Returns");
  const sItems = (q) => [{ itemId: item._id, itemName: item.name, quantity: q, unitPrice: 100 }];
  check("Sale WITHOUT Customer is blocked",
    (await api(mgrTok, "POST", "/sales", { warehouseId: whA._id, items: sItems(1) })).status === 400);
  const over = await api(mgrTok, "POST", "/sales", { customerId: customerS._id, warehouseId: whA._id, items: sItems(25) });
  check("Sale exceeding warehouse stock (25 > 20) is blocked", over.status === 400, `${over.status} ${over.msg}`);
  eq("Blocked sales left stock untouched", (await Item.findById(item._id).lean()).currentStock, 20);

  const due1 = new Date(Date.now() + 7 * 864e5);
  const cbPre = await bal(cbA._id);
  const S1 = await api(mgrTok, "POST", "/sales", {
    customerId: customerS._id, warehouseId: whA._id, salesDate: new Date().toISOString(),
    dueDate: due1.toISOString(), items: sItems(4), paidAmount: 100, accountId: cbA._id,
  });
  check("Sale #1 (4 × 100) created by Manager", S1.status === 201, S1.msg);
  eq("Sale #1 grandTotal 400 / due 300", S1.data?.dueAmount, 300);
  eq("Sale #1 cash received credited to Cashbox A", (await bal(cbA._id)) - cbPre, 100);
  check("Due Date saved on the Sale",
    S1.data?.dueDate && Math.abs(new Date(S1.data.dueDate) - due1) < 1000, String(S1.data?.dueDate));
  const sGet = await api(mgrTok, "GET", `/sales/${S1.data?._id}`);
  check("Due Date round-trips via GET /sales/:id", sGet.data && Math.abs(new Date(sGet.data.dueDate) - due1) < 1000);
  h = await hist();
  check("FEFO: first 4 units deducted from Batch 1 (10 → 6), Batch 2 untouched (10)",
    h.batches[0].remainingQuantity === 6 && h.batches[1].remainingQuantity === 10,
    JSON.stringify(h.batches.map((b) => b.remainingQuantity)));

  const S2 = await api(mgrTok, "POST", "/sales", {
    customerId: customerS._id, warehouseId: whA._id, salesDate: new Date().toISOString(),
    dueDate: due1.toISOString(), items: sItems(8), paidAmount: 0,
  });
  check("Sale #2 (8 × 100) rolls over Batch 1 → Batch 2", S2.status === 201, S2.msg);
  h = await hist();
  check("FEFO roll-over: Batch 1 = 0 (Finished), Batch 2 = 8",
    h.batches[0].remainingQuantity === 0 && h.batches[0].status === "Finished" && h.batches[1].remainingQuantity === 8,
    JSON.stringify(h.batches.map((b) => [b.remainingQuantity, b.status])));
  eq("Item warehouse A stock = 8", (await Item.findById(item._id).lean()).warehouseStocks.find((w) => String(w.warehouseId) === String(whA._id)).quantity, 8);
  check("Item.expiryDate mirrors the active batch (Batch 2)", Math.abs(new Date((await Item.findById(item._id).lean()).expiryDate) - nextMonth) < 2000);
  check("Stock-history movements list Purchases & Sales with codes",
    h.movements.filter((m) => m.type === "Purchase").length === 2 && h.movements.filter((m) => m.type === "Sale").length === 2);

  // True FEFO (earliest EXPIRY first, not earliest purchase first)
  const itemF = (await api(adminTok, "POST", "/items", {
    name: "E2E FEFO Item", categoryId: cat.data?._id, unitId: unitR.data?._id, salesPrice: 10, purchasePrice: 5, businessType: "poultry",
  })).data;
  await api(adminTok, "POST", "/purchases", { supplierId: supplier._id, warehouseId: whA._id, purchaseDate: new Date(Date.now() - 2000).toISOString(),
    items: [{ itemId: itemF._id, itemName: itemF.name, quantity: 5, purchasePrice: 5, expiryDate: nextMonth.toISOString() }] });
  await api(adminTok, "POST", "/purchases", { supplierId: supplier._id, warehouseId: whA._id, purchaseDate: new Date().toISOString(),
    items: [{ itemId: itemF._id, itemName: itemF.name, quantity: 5, purchasePrice: 5, expiryDate: tomorrow.toISOString() }] });
  await api(mgrTok, "POST", "/sales", { customerId: customerS._id, warehouseId: whA._id,
    items: [{ itemId: itemF._id, itemName: itemF.name, quantity: 3, unitPrice: 10 }], paidAmount: 30, accountId: cbA._id });
  const fDoc = await Item.findById(itemF._id).lean();
  const earlyBatch = fDoc.batches.find((b) => Math.abs(new Date(b.expiryDate) - tomorrow) < 2000);
  const lateBatch = fDoc.batches.find((b) => Math.abs(new Date(b.expiryDate) - nextMonth) < 2000);
  check("TRUE FEFO: batch bought LATER but expiring EARLIER is consumed first",
    earlyBatch?.remainingQuantity === 2 && lateBatch?.remainingQuantity === 5,
    `early=${earlyBatch?.remainingQuantity} late=${lateBatch?.remainingQuantity}`);

  // ── Customer Adjustment / Receive Due ──
  const cust = async () => (await Customer.findById(customerS._id).lean());
  const saleDoc = async (id) => (await Sale.findById(id).lean());
  let c0 = await cust();
  eq("Customer sales due before adjustment (300 + 800 + 0)", c0.salesDue, 1100);
  const cbPreRecv = await bal(cbA._id);
  const recv = await api(mgrTok, "POST", `/customers/${customerS._id}/receive-due`, { amount: 500, accountId: cbA._id });
  check("Receive Due 500 recorded", recv.status === 201, recv.msg);
  eq("Receive Due credited to Cashbox A", (await bal(cbA._id)) - cbPreRecv, 500);
  let s1 = await saleDoc(S1.data._id), s2 = await saleDoc(S2.data._id);
  check("Open memo #1 auto-updates to Paid", s1.paymentStatus === "Paid" && s1.dueAmount === 0, `${s1.paymentStatus}/${s1.dueAmount}`);
  check("Open memo #2 auto-updates to Partial (due 600)", s2.paymentStatus === "Partial" && Math.abs(s2.dueAmount - 600) < 0.01, `${s2.paymentStatus}/${s2.dueAmount}`);
  c0 = await cust();
  eq("Customer due = sum of open memos (600)", c0.salesDue, 600);

  const dbl = await api(mgrTok, "POST", `/sales/${S1.data._id}/payments`, { amount: 50, accountId: cbA._id });
  check("Manual payment on an already-Paid memo is BLOCKED (no double count)", dbl.status === 400, `${dbl.status} ${dbl.msg}`);
  eq("Cashbox unchanged by the blocked payment", (await bal(cbA._id)) - cbPreRecv, 500);
  const partial = await api(mgrTok, "POST", `/sales/${S2.data._id}/payments`, { amount: 100, accountId: cbA._id });
  check("Manual payment on a Partial memo works", partial.status === 200, partial.msg);
  const tooMuch = await api(mgrTok, "POST", `/sales/${S2.data._id}/payments`, { amount: 99999, accountId: cbA._id });
  check("Payment above remaining memo due is blocked", tooMuch.status === 400);
  c0 = await cust();
  eq("Customer due after manual payment = 500", c0.salesDue, 500);
  s2 = await saleDoc(S2.data._id);
  eq("Memo #2 due = customer due (no drift)", s2.dueAmount, c0.salesDue);

  // ── Sales Return ──
  const wsA = async () => (await Item.findById(item._id).lean()).warehouseStocks.find((w) => String(w.warehouseId) === String(whA._id)).quantity;
  const stockPre = await wsA();
  const netPre = (await cust()).salesDue - ((await cust()).advanceBalance || 0);
  const SR = await api(mgrTok, "POST", "/sales-returns", {
    customerId: customerS._id, warehouseId: whA._id, saleId: S2.data._id, originalSalesCode: S2.data.salesCode,
    returnDate: new Date().toISOString(), items: [{ itemId: item._id, itemName: item.name, quantity: 2, unitPrice: 100 }],
  });
  check("Sales Return (2 × 100) created", SR.status === 201, SR.msg);
  eq("Returned qty added back to Warehouse A stock", (await wsA()) - stockPre, 2);
  const cAfter = await cust();
  eq("Return Amount credits Customer Balance (net due −200)", netPre - (cAfter.salesDue - (cAfter.advanceBalance || 0)), 200);
  check("Sales return date within BD-correct window", Math.abs(new Date(SR.data?.returnDate) - Date.now()) < 5 * 60e3);

  // ═════════════ SECTION 4 ═════════════
  section("5. Section 4 — Customer Ledger & Customer-to-Customer Transfer");
  const custA = (await api(mgrTok, "POST", "/customers", { name: "E2E Customer A", businessType: "poultry" })).data;
  const custB = (await api(mgrTok, "POST", "/customers", { name: "E2E Customer B", businessType: "poultry" })).data;
  const cbPre4 = await bal(cbA._id);
  const add = await api(mgrTok, "POST", `/customers/${custA._id}/add-balance`, { amount: 1000, accountId: cbA._id });
  check("Customer Balance Add (+1000)", add.status === 200, add.msg);
  eq("Add Balance paid into Cashbox A", (await bal(cbA._id)) - cbPre4, 1000);
  await sleep(15);
  const wdC = await api(mgrTok, "POST", `/customers/${custA._id}/withdraw`, { amount: 200, accountId: cbA._id });
  check("Customer Balance Withdraw (−200)", wdC.status === 200, wdC.msg);
  check("Withdraw above balance blocked", (await api(mgrTok, "POST", `/customers/${custA._id}/withdraw`, { amount: 9999, accountId: cbA._id })).status === 400);
  await sleep(15);
  const trf = await api(mgrTok, "POST", "/customers/transfer", { fromCustomerId: custA._id, toCustomerId: custB._id, amount: 300 });
  check("Customer A → Customer B transfer (300)", trf.status === 200, trf.msg);
  check("Transfer to self blocked", (await api(mgrTok, "POST", "/customers/transfer", { fromCustomerId: custA._id, toCustomerId: custA._id, amount: 1 })).status === 400);
  const cA = await Customer.findById(custA._id).lean(), cB = await Customer.findById(custB._id).lean();
  eq("Customer A balance decreased (1000 − 200 − 300 = 500)", cA.advanceBalance, 500);
  eq("Customer B balance increased (+300)", cB.advanceBalance, 300);

  const ledA = (await api(mgrTok, "GET", `/customers/${custA._id}/ledger`)).data;
  const ledB = (await api(mgrTok, "GET", `/customers/${custB._id}/ledger`)).data;
  const rowsA = ledA?.ledger || [], rowsB = ledB?.ledger || [];
  check("Customer A ledger has 3 entries (add / withdraw / transfer-out)", rowsA.length === 3, `got ${rowsA.length}`);
  check("Customer B ledger has 1 entry (transfer-in)", rowsB.length === 1, `got ${rowsB.length}`);
  const chrono = [...rowsA].reverse();
  check("A: Add → Credit 1000", chrono[0]?.credit === 1000 && chrono[0]?.debit === 0, JSON.stringify(chrono[0]));
  check("A: Withdraw → Debit 200", chrono[1]?.debit === 200 && chrono[1]?.credit === 0, JSON.stringify(chrono[1]));
  check("A: Transfer-out → Debit 300", chrono[2]?.debit === 300, JSON.stringify(chrono[2]));
  check("A: running balance −1000 → −800 → −500 (credit side)",
    chrono[0]?.runningBalance === -1000 && chrono[1]?.runningBalance === -800 && chrono[2]?.runningBalance === -500,
    JSON.stringify(chrono.map((r) => r.runningBalance)));
  check("B: Transfer-in → Credit 300, running −300", rowsB[0]?.credit === 300 && rowsB[0]?.runningBalance === -300, JSON.stringify(rowsB[0]));
  check("A ledger closing balance equals −advanceBalance", -rowsA[0]?.runningBalance === cA.advanceBalance);
  const allTsOk = [...rowsA, ...rowsB].every((r) => Math.abs(new Date(r.date) - Date.now()) < 5 * 60e3);
  check("Ledger timestamps are real instants renderable as UTC+6", allTsOk && rowsA.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(bdParts(r.date).date)));
  const hist2 = await api(mgrTok, "GET", "/customers/all-history");
  check("Customers 'Full Account History' endpoint responds", hist2.status === 200, `${hist2.status} ${hist2.msg}`);

  // ═════════════ SECTION 5 & 6 ═════════════
  section("6. Section 5 & 6 — Supplier Payment/Receive & Purchase Return");
  const supBefore = await Supplier.findById(supplier._id).lean();
  const cbPre6 = await bal(cbA._id);
  const pay = await api(adminTok, "POST", `/suppliers/${supplier._id}/pay-due`, { amount: 400, accountId: cbA._id });
  check("Supplier Payment (pay-due 400)", pay.status === 201, pay.msg);
  eq("Supplier due reduced by 400", (await Supplier.findById(supplier._id).lean()).purchaseDue, supBefore.purchaseDue - 400);
  eq("Cashbox A reduced by supplier payment", cbPre6 - (await bal(cbA._id)), 400);
  const adv = await api(adminTok, "POST", `/suppliers/${supplier._id}/add-balance`, { amount: 100, accountId: cbA._id, paymentDate: "2026-11-08" });
  check("Supplier Balance Add (advance / pay) works", adv.status === 200, adv.msg);
  {
    const p = bdParts(adv.data?.paymentRecord?.paymentDate);
    check("Supplier Add-Balance payment date is Bangladesh-date correct", p.date === "2026-11-08", p.date);
  }
  const cbMid = await bal(cbA._id);
  const wdS = await api(adminTok, "POST", `/suppliers/${supplier._id}/withdraw`, { amount: 10, accountId: cbA._id });
  check("Supplier Receive (withdraw/refund) — blocked or applied consistently", [200, 400].includes(wdS.status), wdS.msg);
  if (wdS.status === 200) eq("Supplier Receive credited to Cashbox A", (await bal(cbA._id)) - cbMid, 10);

  // Purchase return
  const wsAfterSales = await wsA();
  const supPre = await Supplier.findById(supplier._id).lean();
  const overRet = await api(adminTok, "POST", "/purchase-returns", {
    supplierId: supplier._id, warehouseId: whA._id, returnDate: new Date().toISOString(),
    items: [{ itemId: item._id, itemName: item.name, quantity: 9999, purchasePrice: 55 }],
  });
  check("Purchase Return above available stock is blocked", overRet.status === 400, `${overRet.status} ${overRet.msg}`);
  const PR = await api(adminTok, "POST", "/purchase-returns", {
    supplierId: supplier._id, warehouseId: whA._id, purchaseId: P2.data._id, originalPurchaseCode: P2.data.purchaseCode,
    returnDate: new Date().toISOString(), items: [{ itemId: item._id, itemName: item.name, quantity: 2, purchasePrice: 55 }],
  });
  check("Purchase Return (2 × 55) created", PR.status === 201, PR.msg);
  eq("Returned qty deducted from Warehouse A stock", wsAfterSales - (await wsA()), 2);
  const supPost = await Supplier.findById(supplier._id).lean();
  check("Return Amount recorded in supplier account (return-due 110 OR due reduced 110)",
    Math.abs((supPost.purchaseReturnDue || 0) - (supPre.purchaseReturnDue || 0) - 110) < 0.01 ||
    Math.abs((supPre.purchaseDue || 0) - (supPost.purchaseDue || 0) - 110) < 0.01 ||
    Math.abs((supPost.advanceBalance || 0) - (supPre.advanceBalance || 0) - 110) < 0.01,
    JSON.stringify({ pre: [supPre.purchaseDue, supPre.purchaseReturnDue, supPre.advanceBalance], post: [supPost.purchaseDue, supPost.purchaseReturnDue, supPost.advanceBalance] }));
  if ((supPost.purchaseReturnDue || 0) > 0) {
    const cbPre7 = await bal(cbA._id);
    const rr = await api(adminTok, "POST", `/suppliers/${supplier._id}/pay-return-due`, { amount: supPost.purchaseReturnDue, accountId: cbA._id });
    check("Supplier refund for return received (pay-return-due)", rr.status === 201, rr.msg);
    eq("Refund credited to Cashbox A", (await bal(cbA._id)) - cbPre7, supPost.purchaseReturnDue);
  }
  const supLedger = await api(adminTok, "GET", `/suppliers/${supplier._id}/ledger`);
  check("Supplier ledger responds with entries", supLedger.status === 200 && (supLedger.data?.ledger || []).length > 0, `${supLedger.status} ${supLedger.msg}`);
  check("Supplier all-history responds", (await api(adminTok, "GET", "/suppliers/all-history")).status === 200);

  // ═════════════ CASHBOX CROSS-CHECK ═════════════
  section("7. Cross-check — Cashbox running balance == stored balance");
  for (const [label, acc] of [["A", cbA], ["B", cbB]]) {
    const stored = await bal(acc._id);
    const book = (await api(adminTok, "GET", `/accounts/${acc._id}/book`)).data;
    const last = book?.ledger?.[book.ledger.length - 1];
    check(`Cashbox ${label}: Account Book closing balance (${last?.runningBalance}) == stored currentBalance (${stored})`,
      last && Math.abs(last.runningBalance - stored) < 0.005);
    const r = book?.ledger || [];
    let run = 0, ok = true;
    r.forEach((e, i) => { run += (e.credit || 0) - (e.debit || 0); if (Math.abs(run - e.runningBalance) > 0.005) ok = false; });
    check(`Cashbox ${label}: every row's running balance == Σ(credit − debit)`, ok);
  }
} catch (err) {
  crashed = err;
  console.error("\n✗✗ HARNESS CRASH:", err?.stack || err);
} finally {
  // ───────────────────────── cleanup (always) ─────────────────────────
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

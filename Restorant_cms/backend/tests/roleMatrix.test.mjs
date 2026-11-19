/**
 * ROLE x OPERATION test (Phase 6).
 *
 *   Actors : Super Admin, Admin (company with 2 warehouses), Manager WH1, Manager WH2
 *   Flow   : every actor runs the full flow in its home warehouse - party create, Purchase, Sell,
 *            Sales Return, Purchase Return, Quotation switched off (410), Big Chick, customer / supplier
 *            Add / Withdraw / Transfer, Advance, cashbox Deposit / Withdraw / Move, memo delete
 *   Negative: cross-warehouse party blocked, Manager cannot use another warehouse / its cashbox,
 *            Manager cannot list / open (= print) / change / delete another warehouse's records
 *
 * SAFETY: runs ONLY against a LOCAL MongoDB and DROPS that database first.
 *   TEST_MONGODB_URI=mongodb://127.0.0.1:27099/role_matrix node tests/roleMatrix.test.mjs
 *   (SKIP_DELETES=1 skips the memo-delete phase, so the memos stay for scripts/verifyIntegrity.js)
 * Refuses mongodb+srv / any non-localhost host / a database called "test" (the Atlas app DB name).
 */
import mongoose from "mongoose";

const URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27099/role_matrix";
{
  const u = new URL(URI.replace(/^mongodb(\+srv)?:/, "http:"));
  const db = u.pathname.replace(/^\//, "");
  if (/^mongodb\+srv:/i.test(URI) || !["127.0.0.1", "localhost"].includes(u.hostname) || !db || db === "test") {
    console.error(`REFUSED: ${URI} is not a local throwaway test database (localhost, db name not "test").`);
    process.exit(2);
  }
}
process.env.ACCESS_TOKEN_SECRET = process.env.ACCESS_TOKEN_SECRET || "role-matrix-test-secret";

const { User } = await import("../src/models/user.model.js");
const { Role } = await import("../src/models/role.model.js");
const { Item } = await import("../src/models/item.model.js");
const { Account } = await import("../src/models/account.model.js");

await mongoose.connect(URI);
await mongoose.connection.db.dropDatabase();
const { app } = await import("../src/app.js");
const server = app.listen(0);
const BASE = `http://127.0.0.1:${server.address().port}/api/v1`;

// ---------------------------------------------------------------- helpers
const results = []; // { group, actor, op, ok, info }
const record = (group, actor, op, ok, info = "") => {
  results.push({ group, actor, op, ok, info });
  console.log(`${ok ? "PASS" : "FAIL"}  [${actor}] ${op}${info ? `  -> ${info}` : ""}`);
  return ok;
};
const idOf = (v) => String(v?._id || v || "");
const call = async (token, method, path, body) => {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, "x-business-type": "all" },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = {};
  try {
    json = await res.json();
  } catch {
    /* empty body */
  }
  return { status: res.status, message: json.message || "", data: json.data };
};
const login = async (email) => {
  const res = await fetch(BASE + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "123456" }) });
  const j = await res.json();
  if (!j.data?.token) throw new Error(`login failed for ${email}: ${j.message}`);
  return j.data;
};
const doc = (d) => d?.sale || d?.purchase || d?.returnDoc || d?.salesReturn || d?.purchaseReturn || d?.quotation || d?.advance || d?.deposit || d?.withdrawal || d?.transfer || d?.payment || d?.record || d;
const listOf = (d) => (Array.isArray(d) ? d : Object.values(d || {}).find((v) => Array.isArray(v)) || []);
const setup = (label, r) => {
  if (r.status >= 300) throw new Error(`SETUP FAILED: ${label} -> ${r.status} ${r.message}`);
  return doc(r.data);
};
const stockIn = async (itemId, wh) => {
  const it = await Item.findById(itemId).lean();
  const row = (it?.warehouseStocks || []).find((w) => idOf(w.warehouseId) === idOf(wh));
  return Number(row?.quantity) || 0;
};
const balanceOf = async (id) => Number((await Account.findById(id).lean())?.currentBalance) || 0;

// ---------------------------------------------------------------- setup
const saRole = await Role.create({ roleName: "Super Admin", permissions: ["all"] });
await Role.create({ roleName: "Admin", permissions: ["all"], description: "system" });
await User.create({ name: "Super Admin", email: "sa@test.local", password: "123456", role: saRole._id, roleName: "Super Admin" });
const SA = (await login("sa@test.local")).token;

setup("admin", await call(SA, "POST", "/users", { name: "Company Admin", email: "admin@test.local", password: "123456", assignedBusiness: "both" }));
const AD = (await login("admin@test.local")).token;

const WH1 = setup("WH1", await call(AD, "POST", "/warehouses", { name: "WH1", businessType: "both" }));
const WH2 = setup("WH2", await call(AD, "POST", "/warehouses", { name: "WH2", businessType: "both" }));
const cash = {}, bank = {};
for (const [w, n] of [[WH1, 1], [WH2, 2]]) {
  cash[idOf(w)] = setup(`cash${n}`, await call(AD, "POST", "/accounts", { accountName: `Cash WH${n}`, accountNumber: `C-${n}`, warehouseId: w._id, openingBalance: 100000 }));
  bank[idOf(w)] = setup(`bank${n}`, await call(AD, "POST", "/accounts", { accountName: `Bank WH${n}`, accountNumber: `B-${n}`, warehouseId: w._id, openingBalance: 0 }));
}
const mgrRole = setup("manager role", await call(AD, "POST", "/users/roles", { roleName: "Store Manager", permissions: ["all"] }));
setup("M1", await call(AD, "POST", "/users", { name: "Manager WH1", email: "m1@test.local", password: "123456", roleId: mgrRole._id, warehouseId: WH1._id, assignedBusiness: "both" }));
setup("M2", await call(AD, "POST", "/users", { name: "Manager WH2", email: "m2@test.local", password: "123456", roleId: mgrRole._id, warehouseId: WH2._id, assignedBusiness: "both" }));
const M1 = (await login("m1@test.local")).token;
const M2 = (await login("m2@test.local")).token;

const cat = setup("category", await call(AD, "POST", "/categories", { name: "Poultry Feed", businessType: "poultry", warehouseId: WH1._id }));
const unit = setup("unit", await call(AD, "POST", "/units", { unitName: "Bag", name: "Bag", businessType: "poultry", warehouseId: WH1._id }));
// One product per actor: two actors share a warehouse, and FEFO would otherwise let one actor's sale
// consume the other's purchase batch (that purchase can then rightly no longer be deleted).
const itemFor = {};
for (const n of ["Super Admin", "Admin", "Manager WH1", "Manager WH2"]) {
  itemFor[n] = setup(`item ${n}`, await call(AD, "POST", "/items", { name: `Feed ${n}`, itemName: `Feed ${n}`, categoryId: cat._id, unitId: unit._id, businessType: "poultry", purchasePrice: 100, salesPrice: 150, warehouseId: WH1._id, openingStock: 0 }));
}
let item = itemFor["Manager WH1"]; // current actor's product (set per actor below)
const line = (q) => [{ itemId: item._id, itemName: item.name, quantity: q, purchasePrice: 100, unitCost: 100, salesPrice: 150, price: 150, unitPrice: 150, expiryDate: "2031-01-01" }];

// ---------------------------------------------------------------- positive flow per actor
const actors = [
  { name: "Super Admin", token: SA, wh: WH1 },
  { name: "Admin", token: AD, wh: WH2 },
  { name: "Manager WH1", token: M1, wh: WH1 },
  { name: "Manager WH2", token: M2, wh: WH2 },
];
const made = {}; // actor -> created ids (used by the negative tests)

for (const a of actors) {
  const T = a.token, W = idOf(a.wh), C = cash[W], K = bank[W];
  const m = (made[a.name] = {});
  item = itemFor[a.name];
  const step = async (op, fn) => {
    try {
      const info = await fn();
      return record("flow", a.name, op, true, info || "");
    } catch (e) {
      return record("flow", a.name, op, false, e.message);
    }
  };
  const ok = (r, label) => {
    if (r.status >= 300) throw new Error(`${label}: ${r.status} ${r.message}`);
    const d = doc(r.data);
    if (d && d.warehouseId !== undefined && idOf(d.warehouseId) !== W) throw new Error(`${label}: saved in warehouse ${idOf(d.warehouseId)}, expected ${W}`);
    if (d && d.adminId !== undefined && !d.adminId) throw new Error(`${label}: saved without adminId`);
    return d;
  };
  const tag = a.name.replace(/\W/g, "");

  await step("party create (2 customers, 2 suppliers, 1 big chick buyer)", async () => {
    m.c1 = ok(await call(T, "POST", "/customers", { name: `Cust1 ${tag}`, mobile: `0170${Math.floor(1e7 + Math.random() * 9e7)}`, businessType: "poultry", warehouseId: W }), "customer 1");
    m.c2 = ok(await call(T, "POST", "/customers", { name: `Cust2 ${tag}`, mobile: `0171${Math.floor(1e7 + Math.random() * 9e7)}`, businessType: "poultry", warehouseId: W }), "customer 2");
    m.s1 = ok(await call(T, "POST", "/suppliers", { name: `Sup1 ${tag}`, mobile: `0180${Math.floor(1e7 + Math.random() * 9e7)}`, businessType: "poultry", warehouseId: W }), "supplier 1");
    m.s2 = ok(await call(T, "POST", "/suppliers", { name: `Sup2 ${tag}`, mobile: `0181${Math.floor(1e7 + Math.random() * 9e7)}`, businessType: "poultry", warehouseId: W }), "supplier 2");
    m.bb = ok(await call(T, "POST", "/suppliers", { name: `Buyer ${tag}`, mobile: `0190${Math.floor(1e7 + Math.random() * 9e7)}`, businessType: "poultry", supplierType: "big_chick", warehouseId: W }), "big chick buyer");
  });
  await step("Purchase (20 bags, ৳500 paid)", async () => {
    const before = await stockIn(item._id, W), cb = await balanceOf(C._id);
    m.pu = ok(await call(T, "POST", "/purchases", { warehouseId: W, supplierId: m.s1._id, purchaseStatus: "Received", items: line(20), paidAmount: 500, accountId: C._id }), "purchase");
    if ((await stockIn(item._id, W)) !== before + 20) throw new Error("stock not +20 in own warehouse");
    if ((await balanceOf(C._id)) !== cb - 500) throw new Error("cashbox not -500");
    return m.pu.purchaseCode;
  });
  await step("Sell (5 bags, ৳300 paid)", async () => {
    const before = await stockIn(item._id, W), cb = await balanceOf(C._id);
    m.sale = ok(await call(T, "POST", "/sales", { warehouseId: W, customerId: m.c1._id, salesStatus: "Final", items: line(5), paidAmount: 300, accountId: C._id }), "sale");
    if ((await stockIn(item._id, W)) !== before - 5) throw new Error("stock not -5");
    if ((await balanceOf(C._id)) !== cb + 300) throw new Error("cashbox not +300");
    return m.sale.salesCode;
  });
  await step("Sales Return (1 bag, linked)", async () => {
    m.sr = ok(await call(T, "POST", "/sales-returns", { warehouseId: W, customerId: m.c1._id, saleId: m.sale._id, returnStatus: "Return", items: line(1), paidAmount: 0 }), "sales return");
    if (idOf(m.sr.saleId) !== idOf(m.sale._id)) throw new Error("not linked to the sale");
    return m.sr.returnCode;
  });
  await step("Purchase Return (1 bag, linked)", async () => {
    m.pr = ok(await call(T, "POST", "/purchase-returns", { warehouseId: W, supplierId: m.s1._id, purchaseId: m.pu._id, returnStatus: "Return", items: line(1), paidAmount: 0 }), "purchase return");
    if (idOf(m.pr.purchaseId) !== idOf(m.pu._id)) throw new Error("not linked to the purchase");
    return m.pr.returnCode;
  });
  // Price Estimate (Quote) is switched off (hidden, data kept): every way to create one answers 410
  await step("Quotation switched off (410)", async () => {
    const gone = (r, label) => {
      if (r.status !== 410) throw new Error(`${label}: expected 410, got ${r.status} ${r.message}`);
    };
    gone(await call(T, "POST", "/quotations", { warehouseId: W, customerId: m.c1._id, items: line(3) }), "create quotation");
    gone(await call(T, "PUT", "/quotations/000000000000000000000000", { note: "x" }), "edit quotation");
    gone(await call(T, "POST", "/sales", { warehouseId: W, customerId: m.c1._id, salesStatus: "Quotation", items: line(1), paidAmount: 0 }), "draft Quotation sale");
    gone(await call(T, "POST", "/sales", { warehouseId: W, customerId: m.c1._id, salesStatus: "Final", quotationId: "000000000000000000000000", items: line(1), paidAmount: 0 }), "quote -> sale");
    gone(await call(T, "POST", "/services", { name: "Farm visit", salesPrice: 100 }), "create service");
    gone(await call(T, "POST", "/services/import", { services: [{ name: "Visit" }] }), "import services");
    gone(await call(T, "PUT", `/sales/${m.sale._id}`, { salesStatus: "Quotation" }), "Final sale -> Quotation");
    return "410 x7";
  });
  await step("Big Chick", async () => {
    m.bc = ok(await call(T, "POST", "/big-chick", { warehouseId: W, customerId: m.c1._id, rows: [{ pieces: 10, rate: 50, supplierId: m.bb._id }] }), "big chick");
    return m.bc.bigChickCode;
  });
  await step("Customer Add / Withdraw / Transfer", async () => {
    ok(await call(T, "POST", `/customers/${m.c1._id}/add-balance`, { amount: 100, accountId: C._id }), "customer add");
    ok(await call(T, "POST", `/customers/${m.c1._id}/withdraw`, { amount: 50, accountId: C._id }), "customer withdraw");
    ok(await call(T, "POST", "/customers/transfer", { fromCustomerId: m.c1._id, toCustomerId: m.c2._id, amount: 20 }), "customer transfer");
  });
  await step("Supplier Add / Withdraw / Transfer", async () => {
    // Sup2 has no purchase due, so the added money becomes its credit; only credit can be moved
    ok(await call(T, "POST", `/suppliers/${m.s2._id}/add-balance`, { amount: 100, accountId: C._id }), "supplier add");
    ok(await call(T, "POST", `/suppliers/${m.s2._id}/withdraw`, { amount: 50, accountId: C._id }), "supplier withdraw");
    ok(await call(T, "POST", "/suppliers/transfer", { fromSupplierId: m.s2._id, toSupplierId: m.s1._id, amount: 20 }), "supplier transfer");
  });
  await step("Advance (৳200)", async () => {
    m.adv = ok(await call(T, "POST", "/advances", { customerId: m.c2._id, amount: 200, accountId: C._id }), "advance");
    return m.adv.advanceCode;
  });
  await step("Cashbox Deposit / Withdraw / Move (to the other warehouse)", async () => {
    // Move Money is warehouse -> warehouse (same company); never between two boxes of one warehouse
    const OTHER = idOf(a.wh) === idOf(WH1) ? idOf(WH2) : idOf(WH1);
    const K = cash[OTHER];
    const cb = await balanceOf(C._id), kb = await balanceOf(K._id);
    m.dep = ok(await call(T, "POST", "/accounts/deposits", { creditAccountId: C._id, amount: 1000, warehouseId: W, sourceName: "Owner" }), "deposit");
    m.wd = ok(await call(T, "POST", "/accounts/withdrawals", { accountId: C._id, amount: 100, warehouseId: W, recipientName: "Owner" }), "withdrawal");
    const mv = await call(T, "POST", "/accounts/transfers", { debitAccountId: C._id, creditAccountId: K._id, amount: 50, fromWarehouseId: W, toWarehouseId: OTHER });
    if (mv.status >= 300) throw new Error(`move: ${mv.status} ${mv.message}`);
    m.tr = doc(mv.data);
    if ((await balanceOf(C._id)) !== cb + 1000 - 100 - 50) throw new Error(`own cashbox ${cb} -> ${await balanceOf(C._id)} (expected +850)`);
    if ((await balanceOf(K._id)) !== kb + 50) throw new Error("other warehouse cashbox not +50");
  });
}

// ---------------------------------------------------------------- negative tests
const neg = async (actor, op, fn) => {
  try {
    const info = await fn();
    return record("negative", actor, op, true, info || "");
  } catch (e) {
    return record("negative", actor, op, false, e.message);
  }
};
const expectBlocked = (r, label) => {
  if (r.status < 400) throw new Error(`${label} was ALLOWED (${r.status})`);
  return `${r.status} ${r.message.slice(0, 90)}`;
};
const w1 = made["Manager WH1"], w2 = made["Manager WH2"];

await neg("Manager WH1", "Sell to a WH2 customer -> blocked", async () =>
  expectBlocked(await call(M1, "POST", "/sales", { warehouseId: WH1._id, customerId: w2.c1._id, salesStatus: "Final", items: line(1), paidAmount: 0 }), "cross-warehouse sale"));
await neg("Admin", "Sell in WH1 to a WH2 customer -> blocked", async () =>
  expectBlocked(await call(AD, "POST", "/sales", { warehouseId: WH1._id, customerId: w2.c1._id, salesStatus: "Final", items: line(1), paidAmount: 0 }), "cross-warehouse sale"));
await neg("Admin", "Purchase in WH1 from a WH2 supplier -> blocked", async () =>
  expectBlocked(await call(AD, "POST", "/purchases", { warehouseId: WH1._id, supplierId: w2.s1._id, purchaseStatus: "Received", items: line(1), paidAmount: 0 }), "cross-warehouse purchase"));
await neg("Admin", "Big Chick in WH1 with a WH2 buyer -> blocked", async () =>
  expectBlocked(await call(AD, "POST", "/big-chick", { warehouseId: WH1._id, customerId: w1.c1._id, rows: [{ pieces: 1, rate: 10, supplierId: w2.bb._id }] }), "cross-warehouse buyer"));
await neg("Admin", "Customer transfer WH1 -> WH2 customer -> blocked", async () =>
  expectBlocked(await call(AD, "POST", "/customers/transfer", { fromCustomerId: w1.c1._id, toCustomerId: w2.c1._id, amount: 1 }), "cross-warehouse transfer"));
await neg("Manager WH1", "Create a sale in WH2 -> blocked", async () =>
  expectBlocked(await call(M1, "POST", "/sales", { warehouseId: WH2._id, customerId: w2.c1._id, salesStatus: "Final", items: line(1), paidAmount: 0 }), "other warehouse"));
await neg("Manager WH1", "Create a customer in WH2 -> blocked", async () =>
  expectBlocked(await call(M1, "POST", "/customers", { name: "Sneaky", mobile: "01799999999", businessType: "poultry", warehouseId: WH2._id }), "other warehouse"));
await neg("Manager WH1", "Use the WH2 cashbox -> blocked", async () =>
  expectBlocked(await call(M1, "POST", `/customers/${w1.c1._id}/add-balance`, { amount: 10, accountId: cash[idOf(WH2)]._id }), "other cashbox"));
await neg("Manager WH1", "Move money OUT of the WH2 cashbox -> blocked", async () =>
  expectBlocked(await call(M1, "POST", "/accounts/transfers", { debitAccountId: cash[idOf(WH2)]._id, creditAccountId: cash[idOf(WH1)]._id, amount: 1 }), "other cashbox as source"));
await neg("Manager WH1", "Deposit into the WH2 cashbox -> blocked", async () =>
  expectBlocked(await call(M1, "POST", "/accounts/deposits", { creditAccountId: cash[idOf(WH2)]._id, amount: 1, warehouseId: WH2._id }), "other cashbox deposit"));
await neg("Manager WH1", "Cannot create users", async () =>
  expectBlocked(await call(M1, "POST", "/users", { name: "x", email: "x@test.local", password: "123456" }), "user create"));

// Manager WH2 must not see / open (print) / change / delete anything of WH1
const lists = ["/sales", "/sales-returns", "/purchases", "/purchase-returns", "/quotations", "/big-chick", "/customers", "/suppliers?supplierType=all", "/advances", "/accounts/deposits", "/accounts/withdrawals", "/accounts/transfers", "/trash"];
for (const path of lists) {
  await neg("Manager WH2", `List ${path} shows no WH1 record`, async () => {
    const r = await call(M2, "GET", path + (path.includes("?") ? "&" : "?") + "limit=500");
    if (r.status >= 400) throw new Error(`${r.status} ${r.message}`);
    const rows = listOf(r.data);
    // A record is visible when it belongs to WH2; a cashbox move when WH2 is one of its two sides
    const own = idOf(WH2);
    const leak = rows.filter((x) =>
      x.fromWarehouseId || x.toWarehouseId
        ? ![x.fromWarehouseId, x.toWarehouseId].some((v) => v && idOf(v) === own)
        : x.warehouseId && idOf(x.warehouseId) !== own
    );
    if (leak.length) throw new Error(`${leak.length} record(s) of another warehouse visible`);
    return `${rows.length} row(s), all own warehouse`;
  });
}
const opens = [
  ["Sale", `/sales/${w1.sale._id}`],
  ["Sales Return", `/sales-returns/${w1.sr._id}`],
  ["Purchase", `/purchases/${w1.pu._id}`],
  ["Purchase Return", `/purchase-returns/${w1.pr._id}`],
  ["Big Chick", `/big-chick/${w1.bc._id}`],
  ["Customer", `/customers/${w1.c1._id}`],
  ["Customer ledger", `/customers/${w1.c1._id}/ledger`],
  ["Supplier", `/suppliers/${w1.s1._id}`],
  ["Supplier ledger", `/suppliers/${w1.s1._id}/ledger`],
  ["Advance", `/advances/${w1.adv._id}`],
];
for (const [label, path] of opens) {
  await neg("Manager WH2", `Open / print WH1 ${label} -> not found`, async () => {
    const r = await call(M2, "GET", path);
    if (r.status < 400) throw new Error(`opened (${r.status})`);
    return String(r.status);
  });
}
await neg("Manager WH2", "Edit a WH1 customer -> blocked", async () => expectBlocked(await call(M2, "PUT", `/customers/${w1.c1._id}`, { name: "hacked" }), "edit"));
await neg("Manager WH2", "Delete a WH1 sale -> blocked", async () => expectBlocked(await call(M2, "DELETE", `/sales/${w1.sale._id}`), "delete"));
await neg("Super Admin", "Sees records of both warehouses", async () => {
  const rows = listOf((await call(SA, "GET", "/sales?limit=500")).data);
  const whs = new Set(rows.map((x) => idOf(x.warehouseId)));
  if (!(whs.has(idOf(WH1)) && whs.has(idOf(WH2)))) throw new Error(`warehouses seen: ${[...whs].join(", ")}`);
});
await neg("Admin", "Sees records of both own warehouses", async () => {
  const rows = listOf((await call(AD, "GET", "/sales?limit=500")).data);
  const whs = new Set(rows.map((x) => idOf(x.warehouseId)));
  if (!(whs.has(idOf(WH1)) && whs.has(idOf(WH2)))) throw new Error(`warehouses seen: ${[...whs].join(", ")}`);
});

// ---------------------------------------------------------------- memo delete per actor
// SKIP_DELETES=1 keeps every memo (e.g. to run scripts/verifyIntegrity.js on a full data set)
for (const a of process.env.SKIP_DELETES === "1" ? [] : actors) {
  const T = a.token, W = idOf(a.wh), m = made[a.name];
  item = itemFor[a.name];
  const step = async (op, fn) => {
    try {
      return record("delete", a.name, op, true, (await fn()) || "");
    } catch (e) {
      return record("delete", a.name, op, false, e.message);
    }
  };
  const del = async (path, label) => {
    const r = await call(T, "DELETE", path);
    if (r.status >= 300) throw new Error(`${label}: ${r.status} ${r.message}`);
  };
  await step("Sale with a return cannot be deleted", async () => expectBlocked(await call(T, "DELETE", `/sales/${m.sale._id}`), "sale delete"));
  await step("Delete Sales Return, then Sale (stock back)", async () => {
    const before = await stockIn(item._id, W);
    await del(`/sales-returns/${m.sr._id}`, "sales return");
    await del(`/sales/${m.sale._id}`, "sale");
    if ((await stockIn(item._id, W)) !== before - 1 + 5) throw new Error(`stock ${before} -> ${await stockIn(item._id, W)}`);
  });
  await step("Delete Purchase Return, then Purchase (stock back)", async () => {
    const before = await stockIn(item._id, W);
    await del(`/purchase-returns/${m.pr._id}`, "purchase return");
    await del(`/purchases/${m.pu._id}`, "purchase");
    if ((await stockIn(item._id, W)) !== before + 1 - 20) throw new Error(`stock ${before} -> ${await stockIn(item._id, W)}`);
  });
  await step("Delete Big Chick", async () => del(`/big-chick/${m.bc._id}`, "big chick"));
}

// ---------------------------------------------------------------- summary
const failed = results.filter((r) => !r.ok);
console.log("\n================ ROLE x OPERATION MATRIX ================");
const ops = [...new Set(results.filter((r) => r.group !== "negative").map((r) => `${r.group}: ${r.op}`))];
const cols = actors.map((a) => a.name);
console.log(["operation".padEnd(58), ...cols.map((c) => c.padEnd(12))].join(" "));
for (const op of ops) {
  const cells = cols.map((c) => {
    const r = results.find((x) => `${x.group}: ${x.op}` === op && x.actor === c);
    return (r ? (r.ok ? "ok" : "FAIL") : "-").padEnd(12);
  });
  console.log([op.slice(0, 58).padEnd(58), ...cells].join(" "));
}
const negs = results.filter((r) => r.group === "negative");
console.log(`\nnegative tests: ${negs.filter((r) => r.ok).length}/${negs.length} passed`);
console.log(`\nTOTAL: ${results.length - failed.length} passed, ${failed.length} failed`);
for (const f of failed) console.log(`  FAIL [${f.actor}] ${f.op}: ${f.info}`);

server.close();
await mongoose.disconnect();
process.exit(failed.length ? 1 : 0);

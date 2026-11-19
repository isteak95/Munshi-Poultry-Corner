/**
 * Permission split test (2026-11-17).
 *   1. Cash Box (accounts_*) vs Payment Types (payment_types_*) are separate - no alias
 *   2. Role edits are logged in Edit History (shared Admin role note)
 *   3. Manager edits / deletes only own-warehouse cashboxes; company-wide = Admin only (canManage flag)
 *   4. Cashbox list ignores the business filter; new cashboxes saved as "both"
 *   5. Created by / Created at on cashbox rows (every role)
 *   6. Customer / Supplier money entries need customer_money_* / supplier_money_* keys
 *   7. scripts/migratePermissionSplit.js tops up old roles (dry run, apply, run-once marker)
 *
 * SAFETY: runs ONLY against a LOCAL MongoDB and DROPS that database first.
 *   TEST_MONGODB_URI=mongodb://127.0.0.1:27099/perm_split node tests/permissionSplit.test.mjs
 */
import mongoose from "mongoose";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const URI = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27099/perm_split";
{
  const u = new URL(URI.replace(/^mongodb(\+srv)?:/, "http:"));
  const db = u.pathname.replace(/^\//, "");
  if (/^mongodb\+srv:/i.test(URI) || !["127.0.0.1", "localhost"].includes(u.hostname) || !db || db === "test") {
    console.error(`REFUSED: ${URI} is not a local throwaway test database (localhost, db name not "test").`);
    process.exit(2);
  }
}
process.env.ACCESS_TOKEN_SECRET = process.env.ACCESS_TOKEN_SECRET || "perm-split-test-secret";

const { User } = await import("../src/models/user.model.js");
const { Role } = await import("../src/models/role.model.js");
const { Account } = await import("../src/models/account.model.js");
const { EditLog } = await import("../src/models/editLog.model.js");

await mongoose.connect(URI);
await mongoose.connection.db.dropDatabase();
const { app } = await import("../src/app.js");
const server = app.listen(0);
const BASE = `http://127.0.0.1:${server.address().port}/api/v1`;

let pass = 0, fail = 0;
const check = (label, ok, info = "") => {
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${info ? `  -> ${info}` : ""}`);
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
  return r.data;
};
const is403 = (r) => r.status === 403;

// ---------------------------------------------------------------- setup
const saRole = await Role.create({ roleName: "Super Admin", permissions: ["all"] });
const adminRole = await Role.create({ roleName: "Admin", permissions: ["all"], description: "system" });
await User.create({ name: "Super Admin", email: "sa@test.local", password: "123456", role: saRole._id, roleName: "Super Admin" });
const SA = await login("sa@test.local");
must("admin", await call(SA, "POST", "/users", { name: "Company Admin", email: "admin@test.local", password: "123456", assignedBusiness: "both" }));
const AD = await login("admin@test.local");
const WH1 = must("WH1", await call(AD, "POST", "/warehouses", { name: "WH1", businessType: "both" }));
const WH2 = must("WH2", await call(AD, "POST", "/warehouses", { name: "WH2", businessType: "both" }));

const boxWH1 = must("box WH1", await call(AD, "POST", "/accounts", { accountName: "Cash WH1", accountNumber: "C-1", warehouseId: WH1._id, openingBalance: 5000, businessType: "poultry" }));
const boxWH1b = must("box WH1 zero", await call(AD, "POST", "/accounts", { accountName: "Spare WH1", accountNumber: "C-1b", warehouseId: WH1._id, openingBalance: 0 }));
const boxWH2 = must("box WH2", await call(AD, "POST", "/accounts", { accountName: "Cash WH2", accountNumber: "C-2", warehouseId: WH2._id, openingBalance: 0 }));
const boxAll = must("box company-wide", await call(AD, "POST", "/accounts", { accountName: "Head Office", accountNumber: "C-HQ", warehouseId: null, openingBalance: 0 }));
// A legacy cashbox saved for ONE business before this change
await Account.updateOne({ _id: boxWH2._id }, { $set: { businessType: "medicine" } });

// Manager roles: one per Manager (decision: per-Manager permissions = a separate Role per Manager)
const cashRole = must("cash role", await call(AD, "POST", "/users/roles", {
  roleName: "Manager - WH1",
  permissions: ["accounts_view", "accounts_add", "accounts_edit", "accounts_delete", "customers_view", "customers_add", "customers_edit", "customers_delete", "suppliers_view", "suppliers_add"],
}));
const ptRole = must("pt role", await call(AD, "POST", "/users/roles", {
  roleName: "Manager - WH2",
  permissions: ["payment_types_view", "payment_types_add", "payment_types_edit", "payment_types_delete", "customers_view"],
}));
must("M1", await call(AD, "POST", "/users", { name: "Manager One", email: "m1@test.local", password: "123456", roleId: cashRole._id, warehouseId: WH1._id, assignedBusiness: "both" }));
must("M2", await call(AD, "POST", "/users", { name: "Manager Two", email: "m2@test.local", password: "123456", roleId: ptRole._id, warehouseId: WH2._id, assignedBusiness: "both" }));
const M1 = await login("m1@test.local");
const M2 = await login("m2@test.local");

// ---------------------------------------------------------------- 1. separate permissions
console.log("\n--- 1. Cash Box vs Payment Types (no alias)");
check("M2 (payment_types only) cannot list cashboxes", is403(await call(M2, "GET", "/accounts")));
check("M2 (payment_types only) cannot list deposits", is403(await call(M2, "GET", "/accounts/deposits")));
check("M2 (payment_types only) can add a payment type", (await call(M2, "POST", "/payment-types", { name: "bKash" })).status === 201);
check("M1 (accounts only) can list cashboxes", (await call(M1, "GET", "/accounts")).status === 200);
check("M1 (accounts only) can list deposits (cash box operation)", (await call(M1, "GET", "/accounts/deposits")).status === 200);
check("M1 (accounts only) cannot add a payment type", is403(await call(M1, "POST", "/payment-types", { name: "Nagad" })));
check("M1 can still READ payment types (dropdowns)", (await call(M1, "GET", "/payment-types")).status === 200);
const grant = must("grantable", await call(AD, "GET", "/users/roles/grantable"));
check("matrix offers customer_money_withdraw / supplier_money_pay", grant.keys.includes("customer_money_withdraw") && grant.keys.includes("supplier_money_pay"));

// ---------------------------------------------------------------- 3 + 5. cashbox manage rule, created by / at
console.log("\n--- 3/5. Manager edit/delete rule + Created by / at");
const m1List = must("m1 list", await call(M1, "GET", "/accounts"));
const row = (list, id) => list.find((a) => idOf(a._id) === idOf(id));
check("M1 sees own WH1 box with canManage=true", row(m1List, boxWH1._id)?.canManage === true);
check("M1 sees company-wide box with canManage=false", row(m1List, boxAll._id)?.canManage === false);
check("M1 does not see WH2 box", !row(m1List, boxWH2._id));
check("M1 sees Created by = Company Admin", row(m1List, boxWH1._id)?.createdBy === "Company Admin", row(m1List, boxWH1._id)?.createdBy);
check("Created by role + createdAt present", row(m1List, boxWH1._id)?.createdByRole === "Admin" && !!row(m1List, boxWH1._id)?.createdAt);
check("M1 can edit own WH1 box", (await call(M1, "PUT", `/accounts/${boxWH1._id}`, { accountName: "Cash WH1 (edited)" })).status === 200);
check("M1 cannot edit company-wide box", is403(await call(M1, "PUT", `/accounts/${boxAll._id}`, { accountName: "hack" })));
check("M1 cannot delete company-wide box", is403(await call(M1, "DELETE", `/accounts/${boxAll._id}`)));
const crossEdit = await call(M1, "PUT", `/accounts/${boxWH2._id}`, { accountName: "hack" });
check("M1 cannot edit WH2 box", [403, 404].includes(crossEdit.status), String(crossEdit.status));
check("M1 can delete own zero-balance WH1 box", (await call(M1, "DELETE", `/accounts/${boxWH1b._id}`)).status === 200);
const adList = must("admin list", await call(AD, "GET", "/accounts"));
check("Admin: canManage=true on every box", adList.every((a) => a.canManage === true));
check("Admin can edit company-wide box", (await call(AD, "PUT", `/accounts/${boxAll._id}`, { accountName: "Head Office Cash" })).status === 200);
const m1Box = must("m1 create", await call(M1, "POST", "/accounts", { accountName: "M1 Petty", accountNumber: "C-M1", openingBalance: 0 }));
const m1Row = row(must("ad list 2", await call(AD, "GET", "/accounts")), m1Box._id);
check("Box created by Manager shows Created by = Manager One for Admin", m1Row?.createdBy === "Manager One", m1Row?.createdBy);

// ---------------------------------------------------------------- 4. business filter ignored
console.log("\n--- 4. Business filter ignored");
const pList = must("poultry list", await call(AD, "GET", "/accounts?businessType=poultry", null, "poultry"));
check("Poultry toggle still lists the legacy MEDICINE box", !!row(pList, boxWH2._id));
const mList = must("medicine list", await call(AD, "GET", "/accounts?businessType=medicine", null, "medicine"));
check("Medicine toggle lists the poultry-sent box", !!row(mList, boxWH1._id) && mList.length === pList.length);
check("New box sent as poultry is saved as both", (await Account.findById(boxWH1._id).lean()).businessType === "both");
check("Editing a legacy medicine box heals it to both", (await call(AD, "PUT", `/accounts/${boxWH2._id}`, { note: "x" })).status === 200 && (await Account.findById(boxWH2._id).lean()).businessType === "both");

// ---------------------------------------------------------------- 6. party money keys
console.log("\n--- 6. Customer / Supplier money keys");
const cust = must("customer", await call(M1, "POST", "/customers", { name: "Karim", mobile: "01711111111", businessType: "poultry", warehouseId: WH1._id }));
const cust2 = must("customer 2", await call(M1, "POST", "/customers", { name: "Rahim", mobile: "01722222222", businessType: "poultry", warehouseId: WH1._id }));
const sup = must("supplier", await call(M1, "POST", "/suppliers", { name: "Feed Co", mobile: "01811111111", businessType: "poultry", warehouseId: WH1._id }));
check("customers_add alone: add-balance blocked", is403(await call(M1, "POST", `/customers/${cust._id}/add-balance`, { amount: 10, accountId: boxWH1._id })));
check("customers_add alone: withdraw blocked", is403(await call(M1, "POST", `/customers/${cust._id}/withdraw`, { amount: 10, accountId: boxWH1._id })));
check("customers_add alone: transfer blocked", is403(await call(M1, "POST", "/customers/transfer", { fromCustomerId: cust._id, toCustomerId: cust2._id, amount: 1 })));
check("customers_add alone: receive-due blocked", is403(await call(M1, "POST", `/customers/${cust._id}/receive-due`, { amount: 1, accountId: boxWH1._id })));
check("customers_add alone: pay-return-due blocked", is403(await call(M1, "POST", `/customers/${cust._id}/pay-return-due`, { amount: 1, accountId: boxWH1._id })));
check("customers_add alone: discount blocked", is403(await call(M1, "POST", `/customers/${cust._id}/discount`, { amount: 1 })));
check("suppliers_add alone: supplier add-balance blocked", is403(await call(M1, "POST", `/suppliers/${sup._id}/add-balance`, { amount: 10, accountId: boxWH1._id })));
check("suppliers_add alone: supplier pay-due blocked", is403(await call(M1, "POST", `/suppliers/${sup._id}/pay-due`, { amount: 1, accountId: boxWH1._id })));
check("customers_add still creates customers", !!cust._id);

const addRes = await call(AD, "POST", `/customers/${cust._id}/add-balance`, { amount: 100, accountId: boxWH1._id });
check("Admin (full) can add customer money", addRes.status < 300, `${addRes.status} ${addRes.message}`);
const paymentId = idOf(addRes.data?.payment || addRes.data?.record || addRes.data?.paymentRecord || addRes.data?.transaction);
check("got the money entry id", /^[0-9a-f]{24}$/.test(paymentId), JSON.stringify(Object.keys(addRes.data || {})));
check("customers_edit alone: edit money entry blocked", is403(await call(M1, "PUT", `/customers/payments/${paymentId}`, { amount: 90 })));
check("customers_delete alone: delete money entry blocked", is403(await call(M1, "DELETE", `/customers/payments/${paymentId}`)));

must("grant money keys", await call(AD, "PUT", `/users/roles/${cashRole._id}`, {
  permissions: [...cashRole.permissions, "customer_money_add", "customer_money_edit", "supplier_money_add"],
}));
const m1Add = await call(M1, "POST", `/customers/${cust._id}/add-balance`, { amount: 10, accountId: boxWH1._id });
check("with customer_money_add: add-balance works", m1Add.status < 300, `${m1Add.status} ${m1Add.message}`);
check("with customer_money_add only: withdraw still blocked", is403(await call(M1, "POST", `/customers/${cust._id}/withdraw`, { amount: 5, accountId: boxWH1._id })));
const m1Edit = await call(M1, "PUT", `/customers/payments/${paymentId}`, { amount: 90 });
check("with customer_money_edit: edit entry passes the permission check", !is403(m1Edit), `${m1Edit.status} ${m1Edit.message}`);
check("without customer_money_delete: delete still blocked", is403(await call(M1, "DELETE", `/customers/payments/${paymentId}`)));
const supAdd = await call(M1, "POST", `/suppliers/${sup._id}/add-balance`, { amount: 10, accountId: boxWH1._id });
check("with supplier_money_add: supplier add-balance works", supAdd.status < 300, `${supAdd.status} ${supAdd.message}`);

// ---------------------------------------------------------------- 2. role changes logged
console.log("\n--- 2. Role changes in Edit History");
const roleLog = await EditLog.findOne({ module: "Role", recordId: idOf(cashRole._id) }).sort({ editedAt: -1 }).lean();
check("Admin's role edit logged with Added: keys", !!roleLog && /Added: .*customer_money_add/.test(roleLog.note), roleLog?.note);
must("toggle", await call(AD, "PATCH", `/users/roles/${ptRole._id}/status`));
check("Role status toggle logged", !!(await EditLog.findOne({ module: "Role", recordId: idOf(ptRole._id) }).lean()));
must("sa edits admin role", await call(SA, "PUT", `/users/roles/${adminRole._id}`, { permissions: ["restricted", "accounts_view", "customers_view"] }));
const adminLog = await EditLog.findOne({ module: "Role", recordId: idOf(adminRole._id) }).lean();
check("Shared Admin role edit logged with warning note", !!adminLog && /Shared Admin role/.test(adminLog.note) && adminLog.editedByRole === "Super Admin", adminLog?.note);
const saHist = must("sa edit history", await call(SA, "GET", "/edit-history?module=Role"));
check("Super Admin sees Role entries in Edit History", (saHist.logs || []).length >= 3, String((saHist.logs || []).length));

// ---------------------------------------------------------------- 7. migration script
console.log("\n--- 7. Migration script");
const legacy = await Role.create({ roleName: "Legacy Clerk", adminId: null, permissions: ["payment_types_view", "payment_types_add", "customers_add", "customers_edit", "suppliers_delete"] });
await Role.updateOne({ _id: adminRole._id }, { $set: { permissions: ["restricted", "payment_types_view", "customers_add"] } });
const fullTemplate = await Role.create({ roleName: "Gold Admin", isAdminRole: true, permissions: ["all"] });
const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts", "migratePermissionSplit.js");
const runScript = (...args) => execFileSync(process.execPath, [script, ...args], { env: { ...process.env, MONGODB_URI: URI }, encoding: "utf8" });
const dry = runScript();
check("Dry run changes nothing", (await Role.findById(legacy._id).lean()).permissions.length === 5 && /Would update/.test(dry));
runScript("--apply");
const lp = (await Role.findById(legacy._id).lean()).permissions;
const want = ["accounts_view", "accounts_add", "customer_money_add", "customer_money_withdraw", "customer_money_transfer", "customer_money_receive", "customer_money_pay", "customer_money_discount", "customer_money_edit", "supplier_money_delete"];
check("Legacy role topped up", want.every((k) => lp.includes(k)), lp.join(","));
check("Legacy role kept old keys, got no extras", ["payment_types_view", "customers_add"].every((k) => lp.includes(k)) && !lp.includes("accounts_edit") && !lp.includes("supplier_money_add"));
const ap = (await Role.findById(adminRole._id).lean()).permissions;
check("Restricted Admin role topped up (keeps its Managers working)", ap.includes("accounts_view") && ap.includes("customer_money_add") && ap.includes("restricted"), ap.join(","));
check("'all' template untouched", JSON.stringify((await Role.findById(fullTemplate._id).lean()).permissions) === '["all"]');
const again = runScript("--apply");
check("Second run refuses (run-once marker)", /Already applied/.test(again));

console.log(`\nTOTAL: ${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
process.exit(fail ? 1 : 0);

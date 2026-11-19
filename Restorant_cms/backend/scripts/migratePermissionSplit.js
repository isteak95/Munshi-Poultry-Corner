/**
 * ONE-TIME role permission migration (2026-11-17): keeps every existing role's access after the
 * permission split.
 *
 *   1. Cash Box and Payment Types are separate permissions now (no alias). Roles that had
 *      payment_types_<x> get accounts_<x> (that is how they reached the Cash Box menu before).
 *   2. Customer / Supplier money entries have their own keys now:
 *        customers_add    -> customer_money_add / _withdraw / _transfer / _receive / _pay / _discount
 *        customers_edit   -> customer_money_edit,   customers_delete -> customer_money_delete
 *        suppliers_add    -> supplier_money_add / _withdraw / _transfer / _pay / _receive
 *        suppliers_edit   -> supplier_money_edit,   suppliers_delete -> supplier_money_delete
 *
 * Only ADDS keys, never removes one. Skipped: Super Admin, roles holding "all" / "*", and the system
 * "Admin" role while it is NOT restricted (it already has All Access). A restricted Admin role IS
 * topped up, otherwise its Admins - and, through the ceiling, all their Managers - would lose access.
 *
 * Usage (from the backend folder; uses MONGODB_URI from .env unless set in the environment):
 *   node scripts/migratePermissionSplit.js            -> dry run: prints what would change
 *   node scripts/migratePermissionSplit.js --apply    -> writes the changes once
 * After --apply a marker (collection app_migrations) stops a second run, so a key an Admin removes
 * later is never re-added. --force ignores the marker.
 */
import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { Role } from "../src/models/role.model.js";

const MIGRATION_ID = "2026-11-17-permission-split-cashbox-party-money";
const APPLY = process.argv.includes("--apply");
const FORCE = process.argv.includes("--force");

const ACTIONS = {
  view: ["view", "list", "read", "get"],
  add: ["add", "create", "new", "post"],
  edit: ["edit", "update", "put", "patch"],
  delete: ["delete", "remove", "destroy"],
};
const PAYMENT_TYPE_MODS = ["payment_types", "payment_type", "paymenttypes", "paymenttype"];
const CUSTOMER_MODS = ["customers", "customer"];
const SUPPLIER_MODS = ["suppliers", "supplier"];

const variants = (mods, act) =>
  mods.flatMap((m) =>
    ACTIONS[act].flatMap((a) => [`${m}_${a}`, `${a}_${m}`, `${m}.${a}`, `${a}.${m}`])
  ).concat(act === "view" ? mods : []);

/** Keys a role must gain so it keeps the access it had before the split. */
export const keysToAdd = (permissions) => {
  const have = new Set((permissions || []).map((p) => String(p).toLowerCase().trim()));
  const holds = (mods, act) => variants(mods, act).some((v) => have.has(v));
  const want = [];

  for (const act of Object.keys(ACTIONS)) {
    if (holds(PAYMENT_TYPE_MODS, act)) want.push(`accounts_${act}`);
  }
  if (holds(CUSTOMER_MODS, "add")) {
    want.push("customer_money_add", "customer_money_withdraw", "customer_money_transfer",
      "customer_money_receive", "customer_money_pay", "customer_money_discount");
  }
  if (holds(CUSTOMER_MODS, "edit")) want.push("customer_money_edit");
  if (holds(CUSTOMER_MODS, "delete")) want.push("customer_money_delete");
  if (holds(SUPPLIER_MODS, "add")) {
    want.push("supplier_money_add", "supplier_money_withdraw", "supplier_money_transfer",
      "supplier_money_pay", "supplier_money_receive");
  }
  if (holds(SUPPLIER_MODS, "edit")) want.push("supplier_money_edit");
  if (holds(SUPPLIER_MODS, "delete")) want.push("supplier_money_delete");

  return [...new Set(want)].filter((k) => !have.has(k));
};

const skipReason = (role) => {
  const name = String(role.roleName || "").toLowerCase().trim();
  const perms = (role.permissions || []).map((p) => String(p).toLowerCase().trim());
  if (name === "super admin" || name === "superadmin") return "Super Admin";
  if (perms.includes("all") || perms.includes("*")) return 'holds "all"';
  if (name === "admin" && !role.isAdminRole && !perms.includes("restricted")) return "Admin role not restricted (All Access)";
  return null;
};

const run = async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  await mongoose.connect(uri);
  const markers = mongoose.connection.db.collection("app_migrations");

  const done = await markers.findOne({ _id: MIGRATION_ID });
  if (done && !FORCE) {
    console.log(`Already applied on ${done.appliedAt?.toISOString?.() || done.appliedAt} - nothing to do (use --force to run again).`);
    return;
  }

  console.log(APPLY ? "APPLYING changes" : "DRY RUN (add --apply to write)");
  const roles = await Role.find({}).lean();
  let changed = 0;
  for (const role of roles) {
    const label = `${role.roleName}${role.adminId ? ` [company ${role.adminId}]` : ""}`;
    const skip = skipReason(role);
    if (skip) {
      console.log(`  - ${label}: skipped (${skip})`);
      continue;
    }
    const add = keysToAdd(role.permissions);
    if (add.length === 0) {
      console.log(`  - ${label}: nothing to add`);
      continue;
    }
    changed++;
    console.log(`  + ${label}: ${add.join(", ")}`);
    if (APPLY) {
      await Role.updateOne({ _id: role._id }, { $addToSet: { permissions: { $each: add } } });
    }
  }

  if (APPLY) {
    await markers.updateOne(
      { _id: MIGRATION_ID },
      { $set: { appliedAt: new Date(), rolesChanged: changed } },
      { upsert: true }
    );
  }
  console.log(`${APPLY ? "Updated" : "Would update"} ${changed} role(s).`);
};

run()
  .catch((err) => {
    console.error("Migration failed:", err?.message || err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());

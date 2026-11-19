/**
 * Business-type data repair (Poultry / Medicine / both).
 *
 *   node scripts/repairBusinessTypes.js            -> DRY RUN (default, writes nothing)
 *   node scripts/repairBusinessTypes.js --apply    -> backup snapshot + write + verify
 *
 * Same rule the API now applies on every save (utils/businessFilterHelper.js):
 *   1. Category  : a decisive name ("Medicine", misspelt "Midicin", "Feed" ...) sets its business
 *   2. Product   : business of its category (then its own); products saved as "both" are kept
 *   3. Memos     : sale / purchase / sales return / purchase return / quotation = business of their
 *                  product lines (all poultry / all medicine / mixed -> "both")
 *   4. Payments  : the memo's own PartyPayments (cash on memo, bird buyback, refunds) = memo business
 *   5. Parties   : customer / supplier trading in both businesses -> "both"; trading in only one
 *                  business that differs from its saved single business -> that business
 *   6. Logs      : Trash / Edit History entries of memos follow their snapshot's product lines
 *   7. Big Chick : always "poultry" (poultry-only module)
 * Category documents are NOT merged (same-named categories belong to different companies).
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

import { BUSINESS_CATEGORY_PATTERNS } from "../src/utils/businessFilterHelper.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APPLY = process.argv.includes("--apply");
const TYPES = ["poultry", "medicine"];

const nameBusiness = (name) => {
  const n = String(name || "");
  if (BUSINESS_CATEGORY_PATTERNS.medicine.test(n)) return "medicine";
  if (BUSINESS_CATEGORY_PATTERNS.poultry.test(n)) return "poultry";
  return null;
};

const plan = async (db) => {
  const changes = []; // { col, _id, label, field, from, to, kind }
  const add = (col, doc, label, to, kind, field = "businessType") => {
    const from = doc[field] ?? null;
    if (to && from !== to) changes.push({ col, _id: doc._id, label, field, from, to, kind });
  };

  // 1. Categories
  const cats = await db.collection("categories").find({}).toArray();
  const catBiz = new Map();
  for (const c of cats) {
    const decided = nameBusiness(c.name) || (TYPES.includes(c.businessType) ? c.businessType : null);
    catBiz.set(String(c._id), decided);
    add("categories", c, `category "${c.name}"`, nameBusiness(c.name), "category");
  }

  // 2. Products
  const items = await db.collection("items").find({}).toArray();
  const itemBiz = new Map();
  for (const it of items) {
    const decided = (it.categoryId && catBiz.get(String(it.categoryId))) || (TYPES.includes(it.businessType) ? it.businessType : null);
    itemBiz.set(String(it._id), decided);
    if (it.businessType !== "both") add("items", it, `item "${it.name || it.itemName}"`, decided, "item");
  }

  // Lines -> business (same as deriveBusinessFromLines, with the repaired products)
  const linesBusiness = (lines) => {
    const found = new Set();
    for (const l of lines || []) {
      if (!l) continue;
      let b = l.itemId ? itemBiz.get(String(l.itemId)) : null;
      if (!b && l.isBabyChick) b = "poultry";
      if (!b && l.categoryName) b = nameBusiness(l.categoryName);
      if (b) found.add(b);
    }
    return found.size === 2 ? "both" : found.size === 1 ? [...found][0] : null;
  };

  // 3. Memos  +  4. their own payments  +  5. party trading
  const traded = { customers: new Map(), suppliers: new Map() };
  const trade = (kind, id, b) => {
    if (!id || !b) return;
    const k = String(id);
    const set = traded[kind].get(k) || new Set();
    if (b === "both") TYPES.forEach((t) => set.add(t));
    else set.add(b);
    traded[kind].set(k, set);
  };
  const memoSpecs = [
    ["sales", "salesCode", "customers", "customerId"],
    ["purchases", "purchaseCode", "suppliers", "supplierId"],
    ["salesreturns", "returnCode", "customers", "customerId"],
    ["purchasereturns", "returnCode", "suppliers", "supplierId"],
    ["quotations", "quotationCode", null, null],
  ];
  const paymentTarget = new Map(); // PartyPayment _id -> { to, label }
  for (const [col, codeField, partyKind, partyField] of memoSpecs) {
    const docs = await db.collection(col).find({}).toArray();
    for (const d of docs) {
      const b = linesBusiness(d.items) || d.businessType;
      add(col, d, `${d[codeField]}`, b, "memo");
      if (partyKind) trade(partyKind, d[partyField], b);
      for (const p of d.payments || []) {
        if (p.partyPaymentId) paymentTarget.set(String(p.partyPaymentId), { to: b, label: `${d[codeField]}` });
      }
      if (col === "sales" && d.birdBuyback?.enabled) {
        const helper = await db
          .collection("partypayments")
          .find({ partyId: d.customerId, referenceInvoiceNo: d.salesCode, paymentTypeName: /Murgi Bikroy|মুরগী বিক্রয়/i })
          .project({ _id: 1 })
          .toArray();
        for (const h of helper) paymentTarget.set(String(h._id), { to: b, label: `${d.salesCode} buyback` });
      }
    }
  }
  const pps = await db.collection("partypayments").find({ _id: { $in: [...paymentTarget.keys()].map((x) => new mongoose.Types.ObjectId(x)) } }).toArray();
  for (const p of pps) {
    const t = paymentTarget.get(String(p._id));
    add("partypayments", p, `${p.paymentCode} (of ${t.label})`, t.to, "payment");
  }

  // 5. Parties
  for (const [col, codeField] of [["customers", "customerCode"], ["suppliers", "supplierCode"]]) {
    const parties = await db.collection(col).find({ supplierType: { $ne: "big_chick" } }).toArray();
    for (const p of parties) {
      const set = traded[col].get(String(p._id));
      if (!set || set.size === 0) continue;
      const tradedBiz = set.size === 2 ? "both" : [...set][0];
      const next = tradedBiz === "both" ? "both" : p.businessType === "both" ? "both" : tradedBiz;
      add(col, p, `${p[codeField]} ${p.name || ""}`.trim(), next, "party");
    }
  }

  // 6. Trash / Edit history entries of memos
  const memoModules = ["Sale", "Purchase", "Sales Return", "Purchase Return", "Quotation"];
  for (const d of await db.collection("trashlogs").find({ module: { $in: memoModules } }).toArray()) {
    add("trashlogs", d, `trash ${d.module} ${d.code}`, linesBusiness(d.snapshot?.items), "log");
  }
  for (const d of await db.collection("editlogs").find({ module: { $in: memoModules } }).toArray()) {
    add("editlogs", d, `edit ${d.module} ${d.code}`, linesBusiness(d.after?.items) || linesBusiness(d.before?.items), "log");
  }

  // 7. Big Chick
  for (const d of await db.collection("bigchicks").find({}).toArray()) add("bigchicks", d, d.bigChickCode, "poultry", "bigchick");

  return changes;
};

const run = async () => {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");
  const db = mongoose.connection.db;
  console.log(`${APPLY ? "=== APPLY MODE ===" : "=== DRY RUN (nothing is written) ==="}  db: ${mongoose.connection.name}`);

  const changes = await plan(db);
  const byKind = {};
  for (const c of changes) (byKind[c.kind] ||= []).push(c);
  for (const [kind, list] of Object.entries(byKind)) {
    console.log(`\n${kind.toUpperCase()} (${list.length})`);
    for (const c of list) console.log(`  ${c.col.padEnd(15)} ${c.label.padEnd(34)} ${c.from} -> ${c.to}`);
  }
  if (!changes.length) console.log("\nNothing to change.");
  if (!APPLY) {
    console.log("\nDry run only. Re-run with --apply to back up and write.");
    return 0;
  }
  if (!changes.length) return 0;

  // Backup: full documents that will change
  const snapshot = { createdAt: new Date().toISOString(), database: mongoose.connection.name, changes, documents: {} };
  for (const col of [...new Set(changes.map((c) => c.col))]) {
    const ids = [...new Set(changes.filter((c) => c.col === col).map((c) => String(c._id)))].map((x) => new mongoose.Types.ObjectId(x));
    snapshot.documents[col] = await db.collection(col).find({ _id: { $in: ids } }).toArray();
  }
  const dir = path.join(__dirname, "..", "backups");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `business-type-repair-${snapshot.createdAt.replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(file, JSON.stringify(snapshot, null, 2));
  console.log(`\nBackup written: ${file}`);

  for (const c of changes) await db.collection(c.col).updateOne({ _id: c._id }, { $set: { [c.field]: c.to } });
  console.log(`Applied ${changes.length} change(s).`);

  const again = await plan(db);
  console.log(again.length ? `VERIFY FAILED: ${again.length} change(s) still pending` : "VERIFY: re-plan finds nothing left to change");
  return again.length ? 1 : 0;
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

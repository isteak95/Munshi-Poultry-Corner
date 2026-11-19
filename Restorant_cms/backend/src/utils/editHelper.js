import { EditLog } from "../models/editLog.model.js";
import { companyOf } from "./access.js";
import {
  CODE_FIELDS,
  TITLE_FIELDS,
  PARTY_FIELDS,
  AMOUNT_FIELDS,
  pick,
  idOf,
  toSnapshot,
  resolveWarehouseName,
} from "./trashHelper.js";

/**
 * Edit History Section helper (mirrors trashHelper.logDeletion).
 *
 *   const before = editSnapshot(doc);   // BEFORE mutating the record
 *   ... update + save ...
 *   await logEdit(req, "Sale", before, doc);
 *
 * logEdit() is purely additive: it never changes the record, never touches stock / ledger /
 * cashbox, and NEVER throws - a failed log write is reported on the console and the update
 * response goes out exactly as before. An edit that changed nothing is not logged.
 */

// Bookkeeping fields that change on every save and say nothing about the edit
const IGNORED_FIELDS = new Set(["_id", "id", "__v", "createdAt", "updatedAt"]);
const MAX_CHANGES = 200;
const MAX_VALUE_CHARS = 3000;
// record -> field (1) -> product line (2) -> line field (3)
const MAX_DEPTH = 3;

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isIdString = (v) => typeof v === "string" && /^[0-9a-fA-F]{24}$/.test(v);

/** JSON snapshot of a record, taken immediately (call it BEFORE you mutate the document). */
export const editSnapshot = (doc) => toSnapshot(doc);

// A populated reference ({ _id, name ... }) equals its plain id
const sameValue = (a, b) => {
  if (a === b) return true;
  if (a === undefined || a === null) return b === undefined || b === null || b === "";
  if (b === undefined || b === null) return a === "";
  if (isPlainObject(a) && a._id !== undefined && isIdString(b)) return String(a._id) === b;
  if (isPlainObject(b) && b._id !== undefined && isIdString(a)) return String(b._id) === a;
  if (isPlainObject(a) && isPlainObject(b) && a._id !== undefined && b._id !== undefined) {
    // populated on one side only -> compare ids, otherwise full content
    const aKeys = Object.keys(a).length;
    const bKeys = Object.keys(b).length;
    if ((aKeys === 1 || bKeys === 1) && String(a._id) === String(b._id)) return true;
  }
  return JSON.stringify(a) === JSON.stringify(b);
};

// Keeps a value readable and bounded (the full record is always in the before/after snapshots)
const clip = (v) => {
  if (v === undefined) return null;
  if (isPlainObject(v) && v._id !== undefined) {
    const label = pick(v, [...TITLE_FIELDS, ...CODE_FIELDS]);
    if (label) return String(label);
  }
  const json = JSON.stringify(v);
  if (json && json.length > MAX_VALUE_CHARS) {
    return Array.isArray(v) ? `[${v.length} entries]` : `${json.slice(0, MAX_VALUE_CHARS)}…`;
  }
  return v;
};

// Stable key + human label of an array element (product line, payment row ...)
const lineKey = (o, i) => String(idOf(o.itemId) || idOf(o.serviceId) || idOf(o._id) || i);
const lineLabel = (o, i) =>
  String(
    o.itemName || o.serviceName || o.name || o.title || o.accountName || o.paymentTypeName || o.supplierName || `#${i + 1}`
  );

// An added / removed line is shown as its readable essentials (name, qty, price, total ...)
const LINE_FIELDS = [
  "itemName", "serviceName", "name", "quantity", "qty", "unitName", "unit", "unitPrice", "salesPrice",
  "purchasePrice", "price", "rate", "discount", "taxAmount", "total", "totalAmount", "subtotal", "amount",
];
const lineSummary = (o) => {
  const out = {};
  for (const f of LINE_FIELDS) if (o[f] !== undefined && o[f] !== null && o[f] !== "") out[f] = o[f];
  return Object.keys(out).length ? out : clip(o);
};

const diffValues = (path, before, after, out, depth) => {
  if (out.length >= MAX_CHANGES || sameValue(before, after)) return;

  if (depth < MAX_DEPTH && isPlainObject(before) && isPlainObject(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    for (const k of keys) {
      if (IGNORED_FIELDS.has(k)) continue;
      diffValues(path ? `${path}.${k}` : k, before[k], after[k], out, depth + 1);
    }
    return;
  }

  // Arrays of objects (sale / purchase lines ...): line-by-line, matched by item, not by position
  if (
    depth < MAX_DEPTH &&
    Array.isArray(before) &&
    Array.isArray(after) &&
    [...before, ...after].every(isPlainObject) &&
    before.length + after.length > 0
  ) {
    const index = (arr) => {
      const m = new Map();
      arr.forEach((o, i) => {
        let k = lineKey(o, i);
        while (m.has(k)) k += "+";
        m.set(k, { o, label: lineLabel(o, i) });
      });
      return m;
    };
    const b = index(before);
    const a = index(after);
    for (const [k, { o, label }] of b) {
      if (!a.has(k)) out.push({ field: `${path} › ${label}`, before: lineSummary(o), after: null, kind: "removed" });
    }
    for (const [k, { o, label }] of a) {
      const prev = b.get(k);
      if (!prev) out.push({ field: `${path} › ${label}`, before: null, after: lineSummary(o), kind: "added" });
      else diffValues(`${path} › ${label}`, prev.o, o, out, depth + 1);
      if (out.length >= MAX_CHANGES) return;
    }
    return;
  }

  out.push({ field: path, before: clip(before), after: clip(after), kind: "changed" });
};

/** Field-level differences between two JSON snapshots. */
export const diffSnapshots = (before, after) => {
  const out = [];
  diffValues("", before || {}, after || {}, out, 0);
  return out;
};

const toAmount = (v) => (v === undefined || v === null || v === "" || isNaN(Number(v)) ? null : Number(v));

/**
 * @param {Object} req         Express request (req.user = who edited)
 * @param {string} moduleName  Human module label, e.g. "Sale", "Customer", "Money Deposit"
 * @param {Object} beforeDoc   editSnapshot(doc) taken before the change (or a lean / plain copy)
 * @param {Object} afterDoc    The record after the change (mongoose document or plain object)
 * @param {Object} [meta]
 *   - code, title, partyName, warehouseName, note: explicit values overriding the automatic ones
 *   - amountBefore / amountAfter: explicit money figures
 *   - force: log even when no field changed
 * @returns {Promise<Object|null>} the EditLog entry, or null (nothing changed / logging failed)
 */
export const logEdit = async (req, moduleName, beforeDoc, afterDoc, meta = {}) => {
  try {
    if (!afterDoc && !beforeDoc) return null;
    const before = toSnapshot(beforeDoc || {});
    const after = toSnapshot(afterDoc || {});
    const changes = diffSnapshots(before, after);
    if (changes.length === 0 && !meta.force) return null;

    const src = Object.keys(after).length ? after : before;
    const code = meta.code ?? pick(after, CODE_FIELDS) ?? pick(before, CODE_FIELDS) ?? "";
    const title =
      meta.title ?? pick(after, TITLE_FIELDS) ?? pick(before, TITLE_FIELDS) ?? pick(src, PARTY_FIELDS) ?? "";

    let warehouseName = meta.warehouseName || "";
    if (!warehouseName) {
      try {
        warehouseName = (await resolveWarehouseName(after)) || (await resolveWarehouseName(before)) || "";
      } catch {
        warehouseName = "";
      }
    }

    const user = req?.user || {};
    const adminId = idOf(after.adminId) || idOf(before.adminId) || idOf(companyOf(req)) || "";

    return await EditLog.create({
      module: moduleName,
      recordId: String(after._id || before._id || ""),
      code: String(code || ""),
      title: String(title || ""),
      partyName: String(meta.partyName ?? pick(after, PARTY_FIELDS) ?? pick(before, PARTY_FIELDS) ?? ""),
      amountBefore: toAmount(meta.amountBefore ?? pick(before, AMOUNT_FIELDS)),
      amountAfter: toAmount(meta.amountAfter ?? pick(after, AMOUNT_FIELDS)),
      warehouseId:
        idOf(after.warehouseId) || idOf(before.warehouseId) || idOf(after.fromWarehouseId) || idOf(before.fromWarehouseId),
      warehouseName,
      businessType: String(after.businessType || before.businessType || ""),
      adminId: adminId || null,
      before,
      after,
      changes,
      changeCount: changes.length,
      note: String(meta.note || ""),
      editedBy: user._id || null,
      editedByName: user.name || user.username || user.email || "",
      editedByRole: user.roleName || user.role?.roleName || "",
      editedByEmail: user.email || "",
      editedAt: new Date(),
    });
  } catch (err) {
    console.error(`[EditLog] Could not log edited ${moduleName}:`, err?.message || err);
    return null;
  }
};

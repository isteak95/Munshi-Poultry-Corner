import { Counter } from "../models/counter.model.js";
import { TrashLog } from "../models/trashLog.model.js";

/**
 * Never-reused document numbers (SL0001, PAY0001, SR0001 ...).
 *
 * The old generators returned "highest number still in the database + 1", so deleting the newest
 * memo / payment handed its number to the next one (SL0011 and PAY0004 were each used twice).
 * Now a persistent counter remembers the highest number ever issued and only moves forward.
 * It is floored on every call by the live documents (codes saved by imports / older builds) and,
 * the first time a counter is created, also by every number recorded in the Trash log.
 */

const numberOf = (code, prefix) => {
  const m = new RegExp(`^${prefix}(\\d+)$`, "i").exec(String(code || "").trim());
  return m ? parseInt(m[1], 10) : 0;
};

export const maxCodeNumber = (codes, prefix) => codes.reduce((max, c) => Math.max(max, numberOf(c, prefix)), 0);

/** Highest number with this prefix found anywhere in the Trash log (deleted records + their rows). */
const trashMax = async (prefix) => {
  const rx = new RegExp(`^${prefix}\\d+$`, "i");
  const logs = await TrashLog.find({
    $or: [{ code: rx }, { "snapshot.paymentCode": rx }, { "snapshot.payments.paymentCode": rx }],
  })
    .select("code snapshot.paymentCode snapshot.payments.paymentCode")
    .lean();
  const codes = [];
  for (const l of logs) {
    codes.push(l.code, l.snapshot?.paymentCode);
    for (const p of l.snapshot?.payments || []) codes.push(p?.paymentCode);
  }
  return maxCodeNumber(codes, prefix);
};

/**
 * Issues `count` consecutive new codes.
 * @param {string}   key        counter id, e.g. "sales"
 * @param {string}   prefix     e.g. "SL"
 * @param {Function} liveMax    async () => highest number currently used by live documents
 */
/**
 * Creates / raises the counter to the highest number known to be used: live documents, and (when the
 * counter does not exist yet) every number in the Trash log. Never lowers it.
 */
export const ensureCounter = async ({ key, prefix, liveMax }) => {
  const isNew = !(await Counter.exists({ _id: key }));
  let floor = await liveMax();
  if (isNew) floor = Math.max(floor, await trashMax(prefix));

  try {
    await Counter.updateOne({ _id: key }, { $max: { seq: floor } }, { upsert: true });
  } catch (err) {
    if (err?.code !== 11000) throw err; // two first-time upserts raced: the other one created it
    await Counter.updateOne({ _id: key }, { $max: { seq: floor } });
  }
};

export const issueCodes = async ({ key, prefix, liveMax, count = 1, pad = 4 }) => {
  await ensureCounter({ key, prefix, liveMax });
  const counter = await Counter.findOneAndUpdate({ _id: key }, { $inc: { seq: count } }, { returnDocument: "after" });
  const last = counter.seq;
  return Array.from({ length: count }, (_, i) => `${prefix}${String(last - count + 1 + i).padStart(pad, "0")}`);
};

export const issueCode = async (opts) => (await issueCodes({ ...opts, count: 1 }))[0];

/** Next code WITHOUT consuming it (for "next code" previews in forms). */
export const peekCode = async ({ key, prefix, liveMax, pad = 4 }) => {
  const counter = await Counter.findById(key).lean();
  const floor = counter ? counter.seq : Math.max(await liveMax(), await trashMax(prefix));
  return `${prefix}${String(Math.max(floor, await liveMax()) + 1).padStart(pad, "0")}`;
};

/** True for a code in this generator's own pattern (those are always issued by the server). */
export const isSequenceCode = (code, prefix) => numberOf(code, prefix) > 0;

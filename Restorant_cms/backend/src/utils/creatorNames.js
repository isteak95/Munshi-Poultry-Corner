import { User } from "../models/user.model.js";

const isUserId = (v) => /^[0-9a-fA-F]{24}$/.test(String(v || ""));

/**
 * Created by on list rows: each row carries `createdById` (a user id, or an old free-text name);
 * this sets `createdBy` to the user's readable name (never a raw id). Rows are changed in place.
 */
export const attachCreatorNames = async (rows) => {
  const ids = [...new Set(rows.map((r) => String(r.createdById?._id || r.createdById || "")).filter(isUserId))];
  const users = ids.length ? await User.find({ _id: { $in: ids } }).select("name username").lean() : [];
  const names = new Map(users.map((u) => [String(u._id), u.name || u.username || ""]));
  for (const r of rows) {
    const raw = String(r.createdById?._id || r.createdById || "");
    r.createdBy = names.get(raw) || (raw && !isUserId(raw) ? raw : "");
    delete r.createdById;
  }
  return rows;
};

/**
 * Documents whose `createdBy` is a String path holding a user id (set by `withOwner`): turn it into
 * the creator user `{ _id, name, username, roleName }` - the same shape a populated ref has - so the
 * UI shows the name and role, never the raw id. Old free-text names are kept as they are.
 */
export const populateCreatorUsers = async (docs) => {
  const plain = docs.map((d) => (d?.toObject ? d.toObject() : { ...d }));
  const ids = [...new Set(plain.map((d) => String(d.createdBy || "")).filter(isUserId))];
  const users = ids.length ? await User.find({ _id: { $in: ids } }).select("name username roleName").lean() : [];
  const byId = new Map(users.map((u) => [String(u._id), u]));
  return plain.map((d) => {
    const raw = String(d.createdBy || "");
    if (!isUserId(raw)) return d;
    return { ...d, createdBy: byId.get(raw) || null };
  });
};

/** User ids whose name / username matches `regex` - lets a list search by the creator's name. */
export const userIdsMatching = async (regex) => {
  const users = await User.find({ $or: [{ name: regex }, { username: regex }] }).select("_id").limit(200).lean();
  return users.map((u) => String(u._id));
};

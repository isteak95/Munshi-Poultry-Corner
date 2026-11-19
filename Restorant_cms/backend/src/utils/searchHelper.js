/**
 * Shared list-search helpers.
 * - escapeRegex: user text is never interpreted as a regex (no ReDoS / "Invalid regular expression" 500s)
 * - buildSearchCondition: returns a single `{ $or: [...] }` clause meant to be pushed into `$and`,
 *   so a text search can never overwrite another `$or` (e.g. the sales category filter).
 */
export const escapeRegex = (str = "") => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Finds party (Customer / Supplier) ids whose name, mobile, phone or code match the term.
 * Only ids are returned and they are always AND-ed with the caller's scope filter,
 * so this cannot leak other tenants' documents.
 */
export const findPartyIds = async (Model, term, codeField) => {
  const rx = new RegExp(escapeRegex(term), "i");
  const or = [{ name: rx }, { mobile: rx }, { phone: rx }];
  if (codeField) or.push({ [codeField]: rx });
  const rows = await Model.find({ $or: or }).select("_id").limit(500).lean();
  return rows.map((r) => r._id);
};

/**
 * @param {string} search      raw search text
 * @param {string[]} fields    document fields to regex-match
 * @param {Object} [party]     { Model, codeField, idField } -> also match docs by party name/mobile/code
 * @returns {Promise<Object|null>} `{ $or: [...] }` or null when nothing to search
 */
export const buildSearchCondition = async (search, fields, party) => {
  const term = String(search || "").trim();
  if (!term) return null;
  const rx = new RegExp(escapeRegex(term), "i");
  const or = fields.map((f) => ({ [f]: rx }));
  if (party?.Model && party.idField) {
    const ids = await findPartyIds(party.Model, term, party.codeField);
    if (ids.length) or.push({ [party.idField]: { $in: ids } });
  }
  return { $or: or };
};

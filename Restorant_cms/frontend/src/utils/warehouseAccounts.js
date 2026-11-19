const idOf = (v) => String(v?._id || v || "");

/**
 * Cashboxes a transaction of `warehouseId` may use (same rule as the backend): the cashboxes of that
 * warehouse, plus company-wide cashboxes (no warehouse) of the same company. Never another
 * warehouse's or another company's cashbox. Without a warehouse nothing is offered.
 */
export const accountsForWarehouse = (accounts, warehouseId, companyId = "") => {
  const wh = idOf(warehouseId);
  if (!wh) return [];
  const company = idOf(companyId);
  return (Array.isArray(accounts) ? accounts : []).filter((a) => {
    if (String(a?.status || "Active").toLowerCase() !== "active") return false;
    const accWh = idOf(a?.warehouseId);
    if (accWh) return accWh === wh;
    return !company || idOf(a?.adminId) === company;
  });
};

/** The warehouse of a party / document (populated or plain id) */
export const warehouseIdOf = (doc) => idOf(doc?.warehouseId);

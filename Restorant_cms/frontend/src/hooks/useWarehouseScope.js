import { useMemo } from "react";
import { useSelector } from "react-redux";
import usePermissions from "./usePermissions.js";

const idOf = (v) => String(v?._id || v || "");

/**
 * THE warehouse scope of the signed-in user (one hook for every page - mirrors backend utils/access.js).
 *
 *  - Manager / Staff: locked to their ONE warehouse (lockedId)
 *  - Admin: the warehouses of their company
 *  - Super Admin: every company's warehouses, grouped by company
 *
 * Defaults: soleWarehouseId / soleCompanyId are set ONLY when there is exactly one choice (a Manager's
 * own warehouse, a company with a single warehouse). With several choices the user must pick - never
 * a silent "first one".
 */
export default function useWarehouseScope() {
  const { isAdmin, isSuperAdmin } = usePermissions();
  const user = useSelector((state) => state.auth?.user);
  const allWarehouses = useSelector((state) => state.catalog?.warehouses);

  return useMemo(() => {
    const list = Array.isArray(allWarehouses) ? allWarehouses : [];
    const assigned = idOf(user?.warehouseId);
    const lockedId = !isAdmin && assigned ? assigned : "";
    const warehouses = lockedId ? list.filter((w) => idOf(w._id) === lockedId) : list;

    // Companies = the owners (adminId) of the visible warehouses
    const companyMap = new Map();
    for (const w of warehouses) {
      const cid = idOf(w.adminId);
      if (!cid) continue;
      if (!companyMap.has(cid)) {
        const a = w.adminId && typeof w.adminId === "object" ? w.adminId : {};
        companyMap.set(cid, { _id: cid, name: a.name || a.username || a.email || "Company", warehouses: [] });
      }
      companyMap.get(cid).warehouses.push(w);
    }
    const companies = [...companyMap.values()].sort((a, b) => a.name.localeCompare(b.name));

    const byId = new Map(warehouses.map((w) => [idOf(w._id), w]));
    const warehouseName = (id) => {
      const w = byId.get(idOf(id));
      return w ? w.name || w.warehouseName || "" : "";
    };
    const companyOfWarehouse = (id) => idOf(byId.get(idOf(id))?.adminId);

    return {
      isSuperAdmin,
      isLocked: !!lockedId,
      lockedId,
      warehouses,
      companies,
      // grouped option list for Super Admin (one group per company)
      groupByCompany: isSuperAdmin && companies.length > 1,
      soleWarehouseId: lockedId || (warehouses.length === 1 ? idOf(warehouses[0]._id) : ""),
      soleCompanyId: companies.length === 1 ? companies[0]._id : "",
      warehouseName,
      companyOfWarehouse,
    };
  }, [isAdmin, isSuperAdmin, user, allWarehouses]);
}

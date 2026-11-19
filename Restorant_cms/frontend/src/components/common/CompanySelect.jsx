import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";

/**
 * Company picker for company-level master data (Category, Brand, Unit, Variant, Tax, Service,
 * Expense Category, company-wide cashbox, imports). Shown ONLY to the Super Admin - an Admin /
 * Manager always works in their own company (the backend fills it in).
 * With exactly one company it is pre-selected; with several the Super Admin must choose.
 * The value is sent to the API as `adminId`.
 */
export default function CompanySelect({ value, onChange, className = "", label = "Company (কোম্পানি)", showLabel = true }) {
  const dispatch = useDispatch();
  const loaded = useSelector((state) => Array.isArray(state.catalog?.warehouses) && state.catalog.warehouses.length > 0);
  const { isSuperAdmin, companies, soleCompanyId } = useWarehouseScope();

  useEffect(() => {
    if (isSuperAdmin && !loaded) dispatch(fetchWarehouses());
  }, [isSuperAdmin, loaded, dispatch]);

  useEffect(() => {
    if (isSuperAdmin && soleCompanyId && !value) onChange?.(soleCompanyId);
  }, [isSuperAdmin, soleCompanyId, value, onChange]);

  if (!isSuperAdmin) return null;
  return (
    <div>
      {showLabel && (
        <label className="block text-xs font-bold text-gray-700 mb-1">
          {label} <span className="text-rose-500">*</span>
        </label>
      )}
      <select
        value={value || ""}
        onChange={(e) => onChange?.(e.target.value)}
        required
        className={className || "w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-[#3c8dbc]"}
      >
        <option value="">-Select Company-</option>
        {companies.map((c) => (
          <option key={c._id} value={c._id}>
            {c.name}
          </option>
        ))}
      </select>
    </div>
  );
}

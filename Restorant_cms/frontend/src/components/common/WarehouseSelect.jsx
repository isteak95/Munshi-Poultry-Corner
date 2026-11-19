import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import { fetchWarehouses } from "../../store/slices/catalogSlice.js";

const idOf = (v) => String(v?._id || v || "");

/**
 * THE warehouse picker (one rule for every form):
 *  - Manager: locked to their own warehouse
 *  - Admin: the company's warehouses
 *  - Super Admin: every warehouse, grouped by company
 * `autoSelect` picks the value only when there is exactly ONE choice; with several the user must
 * choose (no silent "first warehouse" default).
 *
 * onChange(id, warehouse) receives the id string and the warehouse document.
 */
export default function WarehouseSelect({
  value,
  onChange,
  autoSelect = true,
  required = true,
  disabled = false,
  className = "",
  placeholder = "-Select Warehouse-",
  allowEmpty = false,
  emptyLabel = "All Warehouses",
  name = "warehouseId",
  id,
}) {
  const dispatch = useDispatch();
  const loaded = useSelector((state) => Array.isArray(state.catalog?.warehouses) && state.catalog.warehouses.length > 0);
  const { isLocked, lockedId, warehouses, companies, groupByCompany, soleWarehouseId } = useWarehouseScope();

  useEffect(() => {
    if (!loaded) dispatch(fetchWarehouses());
  }, [loaded, dispatch]);

  // Locked Manager / single choice: pre-select (only when nothing is chosen yet)
  useEffect(() => {
    if (!autoSelect || disabled) return;
    const target = lockedId || soleWarehouseId;
    if (target && idOf(value) !== target && (isLocked || !value)) {
      const w = warehouses.find((x) => idOf(x._id) === target);
      onChange?.(target, w);
    }
  }, [autoSelect, disabled, lockedId, soleWarehouseId, isLocked, value, warehouses, onChange]);

  const handle = (e) => {
    const v = e.target.value;
    onChange?.(v, warehouses.find((x) => idOf(x._id) === v));
  };
  const label = (w) => w.name || w.warehouseName || "Warehouse";

  return (
    <select
      id={id}
      name={name}
      value={idOf(value)}
      onChange={handle}
      disabled={disabled || isLocked}
      required={required}
      className={`${className} ${disabled || isLocked ? "bg-gray-100 cursor-not-allowed" : ""}`}
    >
      {allowEmpty ? <option value="">{emptyLabel}</option> : <option value="">{placeholder}</option>}
      {groupByCompany
        ? companies.map((c) => (
            <optgroup key={c._id} label={c.name}>
              {c.warehouses.map((w) => (
                <option key={idOf(w._id)} value={idOf(w._id)}>
                  {label(w)}
                </option>
              ))}
            </optgroup>
          ))
        : warehouses.map((w) => (
            <option key={idOf(w._id)} value={idOf(w._id)}>
              {label(w)}
            </option>
          ))}
    </select>
  );
}

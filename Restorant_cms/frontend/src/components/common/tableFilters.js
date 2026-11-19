// Reusable filter presets for ERPDataTable's `filters` prop
export const statusFilter = {
  key: "status",
  label: "Status",
  type: "select",
  options: [
    { value: "Active", label: "Active" },
    { value: "Inactive", label: "Inactive" },
  ],
  getValue: (row) => (String(row.status || "").toLowerCase() === "active" ? "Active" : "Inactive"),
};

// Builds a select-type filter whose options are derived from the loaded rows.
export const buildSelectFilter = (key, label, data = [], getValue) => {
  const seen = new Set();
  (Array.isArray(data) ? data : []).forEach((row) => {
    const v = getValue(row);
    if (v !== undefined && v !== null && String(v).trim() !== "") seen.add(String(v));
  });
  return {
    key,
    label,
    type: "select",
    options: [...seen].sort((a, b) => a.localeCompare(b)).map((v) => ({ value: v, label: v })),
    getValue: (row) => {
      const v = getValue(row);
      return v === undefined || v === null ? "" : String(v);
    },
  };
};

export const businessTypeFilter = {
  key: "businessType",
  label: "Business",
  type: "select",
  options: [
    { value: "poultry", label: "Poultry" },
    { value: "medicine", label: "Medicine" },
    { value: "both", label: "Both" },
  ],
  getValue: (row) => row.businessType || "",
};

// Business filter limited to the business types the signed-in user may see
// (useBusinessScope().allowed: single-business Admin / Manager -> only theirs; Super Admin -> all).
export const buildBusinessTypeFilter = (allowed) => ({
  ...businessTypeFilter,
  options: businessTypeFilter.options.filter((o) => !Array.isArray(allowed) || allowed.includes(o.value)),
});


// Balance status for customers / suppliers: net = due - advance
export const buildBalanceFilter = (getDue, getAdvance) => ({
  key: "balanceStatus",
  label: "Balance Status",
  type: "select",
  options: [
    { value: "due", label: "Has Due" },
    { value: "advance", label: "Has Advance" },
    { value: "settled", label: "Settled / 0" },
  ],
  getValue: (row) => {
    const net = Math.round(((Number(getDue(row)) || 0) - (Number(getAdvance(row)) || 0)) * 100) / 100;
    return net > 0 ? "due" : net < 0 ? "advance" : "settled";
  },
});

/**
 * Role & Permission matrix: every permission key a role can be granted.
 *
 * KEEP IN SYNC with backend/src/utils/permissionMatrix.js (same rows, same keys).
 * Which of these keys the current user may grant comes from GET /users/roles/grantable.
 * A row only lists the columns it supports (Trash Box has View + Delete only). `extra` lists further
 * actions of a row (e.g. Customer Money: Withdraw / Transfer ...) shown in the "Other actions" column.
 */
export const PERMISSION_COLUMNS = ["view", "add", "edit", "delete"];

export const MODULES_MATRIX = [
  { id: "users", name: "Users", keys: { view: "users_view", add: "users_add", edit: "users_edit", delete: "users_delete" } },
  { id: "roles", name: "Roles & Permissions", keys: { view: "roles_view", add: "roles_add", edit: "roles_edit", delete: "roles_delete" } },
  { id: "taxes", name: "Tax Rates & Groups", keys: { view: "tax_view", add: "tax_add", edit: "tax_edit", delete: "tax_delete" } },
  { id: "units", name: "Units of Measure", keys: { view: "units_view", add: "units_add", edit: "units_edit", delete: "units_delete" } },
  { id: "paymentTypes", name: "Payment Types", keys: { view: "payment_types_view", add: "payment_types_add", edit: "payment_types_edit", delete: "payment_types_delete" } },
  { id: "cashBox", name: "Cash Box / Accounts (ক্যাশ বক্স)", keys: { view: "accounts_view", add: "accounts_add", edit: "accounts_edit", delete: "accounts_delete" } },
  { id: "warehouse", name: "Warehouse / Stores", keys: { view: "warehouse_view", add: "warehouse_add", edit: "warehouse_edit", delete: "warehouse_delete" } },
  { id: "places", name: "Places (Countries & States)", keys: { view: "places_view", add: "places_add", edit: "places_edit", delete: "places_delete" } },
  { id: "brands", name: "Brands", keys: { view: "brands_view", add: "brands_add", edit: "brands_edit", delete: "brands_delete" } },
  { id: "variants", name: "Variants & Attributes", keys: { view: "variants_view", add: "variants_add", edit: "variants_edit", delete: "variants_delete" } },
  { id: "categories", name: "Categories", keys: { view: "categories_view", add: "categories_add", edit: "categories_edit", delete: "categories_delete" } },
  { id: "items", name: "Items & Inventory", keys: { view: "items_view", add: "items_add", edit: "items_edit", delete: "items_delete" } },
  // "Services" row removed: Services & Visits is switched off (old services_* keys on roles are harmless)
  { id: "customers", name: "Customers & Baki Ledger", keys: { view: "customers_view", add: "customers_add", edit: "customers_edit", delete: "customers_delete" } },
  // Customer money entries: own keys (customers_* no longer covers them). Add / Edit / Delete use the
  // normal columns; the other actions are listed under "Other actions".
  {
    id: "customerMoney",
    name: "Customer Money (কাস্টমার টাকা লেনদেন)",
    keys: { add: "customer_money_add", edit: "customer_money_edit", delete: "customer_money_delete" },
    extra: [
      { key: "customer_money_withdraw", label: "Withdraw (টাকা ফেরত/উত্তোলন)" },
      { key: "customer_money_transfer", label: "Transfer (ট্রান্সফার)" },
      { key: "customer_money_receive", label: "Receive Due (বকেয়া আদায়)" },
      { key: "customer_money_pay", label: "Pay Return Due (ফেরত বাকি পরিশোধ)" },
      { key: "customer_money_discount", label: "Discount (সার্বিক ছাড়)" },
    ],
  },
  { id: "advances", name: "Advance Money (অগ্রিম)", keys: { view: "advances_view", add: "advances_add", edit: "advances_edit", delete: "advances_delete" } },
  { id: "bigChick", name: "Big Chick (বড় মুরগি জমা)", keys: { view: "big_chick_view", add: "big_chick_add", edit: "big_chick_edit", delete: "big_chick_delete" } },
  { id: "suppliers", name: "Suppliers & Payable Ledger", keys: { view: "suppliers_view", add: "suppliers_add", edit: "suppliers_edit", delete: "suppliers_delete" } },
  // Supplier money entries: own keys (suppliers_* no longer covers them)
  {
    id: "supplierMoney",
    name: "Supplier Money (মহাজন টাকা লেনদেন)",
    keys: { add: "supplier_money_add", edit: "supplier_money_edit", delete: "supplier_money_delete" },
    extra: [
      { key: "supplier_money_withdraw", label: "Withdraw (টাকা উত্তোলন)" },
      { key: "supplier_money_transfer", label: "Transfer (ট্রান্সফার)" },
      { key: "supplier_money_pay", label: "Pay Due (বকেয়া পরিশোধ)" },
      { key: "supplier_money_receive", label: "Receive Return Due (ফেরত বাকি আদায়)" },
    ],
  },
  { id: "purchases", name: "Purchase Invoices", keys: { view: "purchase_view", add: "purchase_add", edit: "purchase_edit", delete: "purchase_delete" } },
  { id: "purchaseReturns", name: "Purchase Returns", keys: { view: "purchase_return_view", add: "purchase_return_add", edit: "purchase_return_edit", delete: "purchase_return_delete" } },
  { id: "sales", name: "Detailed Sales Invoices", keys: { view: "sales_view", add: "sales_add", edit: "sales_edit", delete: "sales_delete" } },
  { id: "salesReturns", name: "Sales Returns & Refunds", keys: { view: "sales_return_view", add: "sales_return_add", edit: "sales_return_edit", delete: "sales_return_delete" } },
  // "Quotations & Estimates" row removed: Price Estimate (Quote) is switched off (old quotation_* keys are harmless)
  { id: "stockTransfers", name: "Stock Transfers", keys: { view: "stock_transfer_view", add: "stock_transfer_add", edit: "stock_transfer_edit", delete: "stock_transfer_delete" } },
  { id: "stockAdjustments", name: "Stock Adjustments & Mortality", keys: { view: "stock_adjustment_view", add: "stock_adjustment_add", edit: "stock_adjustment_edit", delete: "stock_adjustment_delete" } },
  { id: "expenses", name: "Expenses & Categories", keys: { view: "expenses_view", add: "expenses_add", edit: "expenses_edit", delete: "expenses_delete" } },
  { id: "sms", name: "SMS Messaging & Templates", keys: { view: "sms_view", add: "sms_send", edit: "sms_templates", delete: "sms_api" } },
  { id: "settings", name: "Company & Site Settings", keys: { view: "settings_view", add: "settings_add", edit: "settings_edit", delete: "settings_delete" } },
  { id: "reports", name: "Executive Business Reports", keys: { view: "reports_view", add: "reports_add", edit: "reports_edit", delete: "reports_delete" } },
  // Deleted History / Trash Box: View + Delete only (a trash entry is a read-only snapshot)
  { id: "trash", name: "Delete Section (Trash Box)", keys: { view: "trash_view", delete: "trash_delete" } },
  // Edit History Section: View + Delete only (an entry is a read-only before / after record)
  { id: "editHistory", name: "Edit History Section", keys: { view: "edit_history_view", delete: "edit_history_delete" } },
];

/** Every permission key the matrix can grant. */
export const ALL_MATRIX_KEYS = Array.from(
  new Set(MODULES_MATRIX.flatMap((m) => [...Object.values(m.keys), ...(m.extra || []).map((e) => e.key)]))
);

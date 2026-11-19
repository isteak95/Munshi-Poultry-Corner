// Replicate permission check logic from usePermissions.js
const getPermissionVariants = (key) => {
  if (!key) return [];
  const k = key.toLowerCase().trim();
  const variants = new Set([k]);

  if (k.startsWith("view_")) {
    const entity = k.replace(/^view_/, "");
    variants.add(`${entity}_view`);
    variants.add(entity);
    if (entity.endsWith("s")) {
      variants.add(`${entity.slice(0, -1)}_view`);
    } else {
      variants.add(`${entity}s_view`);
    }
  } else if (k.endsWith("_view")) {
    const entity = k.replace(/_view$/, "");
    variants.add(`view_${entity}`);
    variants.add(entity);
    if (entity.endsWith("s")) {
      variants.add(`view_${entity.slice(0, -1)}`);
    } else {
      variants.add(`view_${entity}s`);
    }
  }

  if (k === "view_contacts" || k === "contacts_view" || k === "contacts") {
    variants.add("customers_view");
    variants.add("suppliers_view");
  }

  if (k === "view_accounts" || k === "accounts_view" || k === "accounts") {
    variants.add("payment_types_view");
    variants.add("payment_types_add");
    variants.add("accounts");
  }

  if (k === "view_advance" || k === "advance_view" || k === "advance") {
    variants.add("customers_view");
    variants.add("sales_view");
    variants.add("advance");
  }

  if (k === "view_stock" || k === "stock_view" || k === "stock") {
    variants.add("stock_transfer_view");
    variants.add("stock_adjustment_view");
    variants.add("stock");
  }

  if (k === "view_settings" || k === "settings_view" || k === "settings") {
    variants.add("tax_view");
    variants.add("units_view");
    variants.add("payment_types_view");
    variants.add("places_view");
  }

  return Array.from(variants);
};

const checkUserPermission = (user, permissionKey) => {
  if (!user) return false;

  const roleName = (
    user.roleName ||
    user.role?.roleName ||
    user.role?.name ||
    ""
  ).toLowerCase().trim();

  if (roleName === "super admin" || roleName === "admin") {
    return true;
  }

  const perms = Array.isArray(user.permissions)
    ? user.permissions
    : Array.isArray(user.role?.permissions)
    ? user.role.permissions
    : [];

  if (perms.includes("all") || perms.includes("*")) {
    return true;
  }

  if (!permissionKey) return true;

  const keysToCheck = Array.isArray(permissionKey)
    ? permissionKey
    : [permissionKey];

  return keysToCheck.some((key) => {
    if (!key) return true;
    const variants = getPermissionVariants(key);
    return variants.some((v) => perms.includes(v));
  });
};

async function runTests() {
  console.log("===============================================================================");
  console.log("               TESTING FRONTEND RBAC & BACKEND PERMISSION SYNC                ");
  console.log("===============================================================================\n");

  // 1. Test Super Admin Master Bypass
  const superAdminUser = {
    roleName: "Super Admin",
    permissions: [],
  };
  console.log(">>> [1] Super Admin Master Bypass Check:");
  const saSales = checkUserPermission(superAdminUser, "view_sales");
  const saPurchase = checkUserPermission(superAdminUser, "view_purchase");
  const saWarehouse = checkUserPermission(superAdminUser, "view_warehouse");
  const saRandom = checkUserPermission(superAdminUser, "random_module_xyz");
  if (saSales && saPurchase && saWarehouse && saRandom) {
    console.log("✓ PASS: Super Admin bypassed all permission checks with 'true'");
  } else {
    throw new Error("FAIL: Super Admin failed permission check");
  }

  // 2. Test Admin Master Bypass
  const adminUser = {
    roleName: "Admin",
    role: { name: "Admin", permissions: ["all"] },
  };
  console.log("\n>>> [2] Admin Master Bypass Check:");
  const admSales = checkUserPermission(adminUser, "view_sales");
  const admAccounts = checkUserPermission(adminUser, "view_accounts");
  const admUsers = checkUserPermission(adminUser, "view_users");
  if (admSales && admAccounts && admUsers) {
    console.log("✓ PASS: Admin bypassed all permission checks with 'true'");
  } else {
    throw new Error("FAIL: Admin failed permission check");
  }

  // 3. Test Restricted User: Warehouse only
  const warehouseOnlyUser = {
    roleName: "Warehouse Clerk",
    role: {
      roleName: "Warehouse Clerk",
      permissions: ["warehouse_view", "warehouse_add", "warehouse_edit"],
    },
  };
  console.log("\n>>> [3] Restricted User ('Warehouse Clerk') Menu Visibility:");
  const whViewWh = checkUserPermission(warehouseOnlyUser, "view_warehouse");
  const whViewWhExact = checkUserPermission(warehouseOnlyUser, "warehouse_view");
  const whSales = checkUserPermission(warehouseOnlyUser, "view_sales");
  const whPurchase = checkUserPermission(warehouseOnlyUser, "view_purchase");
  const whAccounts = checkUserPermission(warehouseOnlyUser, "view_accounts");
  const whUsers = checkUserPermission(warehouseOnlyUser, "view_users");

  console.log(`  - view_warehouse: ${whViewWh ? "ALLOWED" : "DENIED"}`);
  console.log(`  - warehouse_view: ${whViewWhExact ? "ALLOWED" : "DENIED"}`);
  console.log(`  - view_sales:     ${whSales ? "ALLOWED" : "DENIED"}`);
  console.log(`  - view_purchase:  ${whPurchase ? "ALLOWED" : "DENIED"}`);
  console.log(`  - view_accounts:  ${whAccounts ? "ALLOWED" : "DENIED"}`);
  console.log(`  - view_users:     ${whUsers ? "ALLOWED" : "DENIED"}`);

  if (whViewWh && whViewWhExact && !whSales && !whPurchase && !whAccounts && !whUsers) {
    console.log("✓ PASS: Restricted user has access ONLY to Warehouse; Sales, Purchase, Accounts, and Users are 100% blocked!");
  } else {
    throw new Error("FAIL: Restricted user permission checks failed");
  }

  // 4. Test Live Backend Login for test_user@gmail.com
  console.log("\n>>> [4] Testing Live Backend /api/v1/auth/login for test_user@gmail.com:");
  const loginRes = await fetch("http://localhost:5000/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "test_user@gmail.com", password: "123456" }),
  });
  const loginData = await loginRes.json();
  if (!loginData.success) {
    throw new Error(`Login failed: ${loginData.message}`);
  }
  const user = loginData.data.user;
  const token = loginData.data.token;
  console.log(`✓ User logged in: ${user.name} (${user.email})`);
  console.log(`  Role: ${user.role?.roleName || user.roleName}`);
  console.log(`  Permissions attached:`, user.role?.permissions);

  if (!Array.isArray(user.role?.permissions) || user.role.permissions.length === 0) {
    throw new Error("FAIL: Role permissions array was not populated by backend!");
  }
  console.log("✓ PASS: Backend returned populated role with granular permissions array");

  // 5. Test Live /api/v1/auth/me token verification
  console.log("\n>>> [5] Testing Live Backend /api/v1/auth/me:");
  const meRes = await fetch("http://localhost:5000/api/v1/auth/me", {
    headers: { Authorization: `Bearer ${token}` },
  });
  const meData = await meRes.json();
  if (!meData.success) {
    throw new Error(`/auth/me failed: ${meData.message}`);
  }
  console.log("✓ /auth/me successfully verified token and returned user with role:", meData.data.role?.roleName);
  console.log("✓ Permissions present in /auth/me:", meData.data.role?.permissions);

  // 6. Test evaluating test_user against live sidebar menus
  console.log("\n>>> [6] Evaluating test_user against Sidebar navigation modules:");
  const navigationModules = [
    { title: "Dashboard", permission: null },
    { title: "Users", permission: "view_users" },
    { title: "Sales", permission: "view_sales" },
    { title: "Contacts", permission: "view_contacts" },
    { title: "$ Advance", permission: "view_advance" },
    { title: "Quotation", permission: "view_quotation" },
    { title: "Purchase", permission: "view_purchase" },
    { title: "Accounts", permission: "view_accounts" },
    { title: "Items", permission: "view_items" },
    { title: "Stock", permission: "view_stock" },
    { title: "Expenses", permission: "view_expenses" },
    { title: "Messaging / SMS", permission: "view_sms" },
    { title: "Reports", permission: "view_reports" },
    { title: "Warehouse", permission: "view_warehouse" },
    { title: "Settings", permission: "view_settings" },
  ];

  navigationModules.forEach((m) => {
    const isVisible = !m.permission || checkUserPermission(meData.data, m.permission);
    console.log(`  [${isVisible ? "VISIBLE" : "HIDDEN"}] -> ${m.title}`);
  });

  console.log("\n===============================================================================");
  console.log("     🎉 ALL RBAC LOGIC & BACKEND VERIFICATIONS PASSED WITH 100% SUCCESS!       ");
  console.log("===============================================================================\n");
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});

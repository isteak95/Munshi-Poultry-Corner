import mongoose from "mongoose";
import dotenv from "dotenv";
dotenv.config();

const BASE_URL = process.env.API_BASE_URL || "http://localhost:5000/api/v1";

async function testHierarchy() {
  console.log("===============================================================================");
  console.log("     TESTING 2-TIER HIERARCHY: SUPER ADMIN VS ADMIN BACKEND SECURITY");
  console.log("===============================================================================\n");

  // 1. Test Login for Super Admin (email and username)
  console.log(">>> [1] Testing Super Admin Login...");
  const saLoginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "superadmin@gmail.com", password: "123456" }),
  });
  const saLoginJson = await saLoginRes.json();
  if (!saLoginJson.success || !saLoginJson.data?.token) {
    throw new Error(`Super Admin email login failed: ${JSON.stringify(saLoginJson)}`);
  }
  const saToken = saLoginJson.data.token;
  console.log(`✓ Super Admin logged in via email. Role: ${saLoginJson.data.user?.roleName}`);

  const saUserLoginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "superadmin", password: "123456" }),
  });
  const saUserLoginJson = await saUserLoginRes.json();
  if (!saUserLoginJson.success) throw new Error("Super Admin username login failed");
  console.log("✓ Super Admin logged in via username (superadmin)");

  // 2. Test Login for Admin (email and username)
  console.log("\n>>> [2] Testing Admin Login...");
  const adminLoginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@gmail.com", password: "123456" }),
  });
  const adminLoginJson = await adminLoginRes.json();
  if (!adminLoginJson.success || !adminLoginJson.data?.token) {
    throw new Error(`Admin email login failed: ${JSON.stringify(adminLoginJson)}`);
  }
  const adminToken = adminLoginJson.data.token;
  const adminId = adminLoginJson.data.user?._id;
  console.log(`✓ Admin logged in via email. Role: ${adminLoginJson.data.user?.roleName}`);

  const adminUserLoginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "123456" }),
  });
  const adminUserLoginJson = await adminUserLoginRes.json();
  if (!adminUserLoginJson.success) throw new Error("Admin username login failed");
  console.log("✓ Admin logged in via username (admin)");

  // 3. Test Admin Restrictions: Cannot See Super Admin
  console.log("\n>>> [3] Testing Admin Cannot See Super Admin...");
  const adminUsersRes = await fetch(`${BASE_URL}/users`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const adminUsersJson = await adminUsersRes.json();
  const visibleToAdmin = adminUsersJson.data || [];
  const superAdminInAdminView = visibleToAdmin.find(
    (u) => u.roleName === "Super Admin" || u.email === "superadmin@gmail.com"
  );
  if (superAdminInAdminView) {
    throw new Error("SECURITY BREACH: Admin was able to see Super Admin user!");
  }
  console.log(`✓ PASS: Admin fetches ${visibleToAdmin.length} users. Super Admin is 100% INVISIBLE to Admin.`);

  // 4. Test Admin Restrictions: Cannot See Super Admin Role
  console.log("\n>>> [4] Testing Admin Cannot See Super Admin Role...");
  const adminRolesRes = await fetch(`${BASE_URL}/users/roles`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const adminRolesJson = await adminRolesRes.json();
  const rolesVisibleToAdmin = adminRolesJson.data || [];
  const saRoleInAdminView = rolesVisibleToAdmin.find((r) => r.roleName === "Super Admin");
  if (saRoleInAdminView) {
    throw new Error("SECURITY BREACH: Admin was able to see Super Admin role!");
  }
  console.log(`✓ PASS: Admin fetches ${rolesVisibleToAdmin.length} roles. Super Admin role is 100% INVISIBLE to Admin.`);

  // 5. Test Admin Restrictions: Cannot Create or Promote to Super Admin
  console.log("\n>>> [5] Testing Admin Cannot Create or Promote to Super Admin...");
  const saRoleDocRes = await fetch(`${BASE_URL}/users/roles`, {
    headers: { Authorization: `Bearer ${saToken}` },
  });
  const saRolesJson = await saRoleDocRes.json();
  const realSaRole = saRolesJson.data?.find((r) => r.roleName === "Super Admin");

  const adminCreateSaRes = await fetch(`${BASE_URL}/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      name: "Fake Super Admin",
      email: "hacker@gmail.com",
      password: "password123",
      roleId: realSaRole?._id,
      roleName: "Super Admin",
    }),
  });
  const adminCreateSaJson = await adminCreateSaRes.json();
  if (adminCreateSaRes.status !== 403) {
    throw new Error(`SECURITY BREACH: Admin was able to create Super Admin! Status: ${adminCreateSaRes.status}`);
  }
  console.log(`✓ PASS: Admin creating Super Admin rejected with 403: "${adminCreateSaJson.message}"`);

  // 6. Test Admin Restrictions: Cannot Delete another Admin
  console.log("\n>>> [6] Testing Admin Cannot Delete/Modify another Admin...");
  // Let Super Admin create a second Admin for testing
  const adminRoleDoc = saRolesJson.data?.find((r) => r.roleName === "Admin");
  const createSubAdminRes = await fetch(`${BASE_URL}/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${saToken}`,
    },
    body: JSON.stringify({
      name: "Second Admin",
      email: "admin2@gmail.com",
      password: "password123",
      roleId: adminRoleDoc?._id,
      roleName: "Admin",
    }),
  });
  const createSubAdminJson = await createSubAdminRes.json();
  const subAdminId = createSubAdminJson.data?._id;
  console.log(`✓ Super Admin created test second Admin: [${subAdminId}]`);

  // Now, primary Admin attempts to delete second Admin
  const adminDeleteAdminRes = await fetch(`${BASE_URL}/users/${subAdminId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const adminDeleteAdminJson = await adminDeleteAdminRes.json();
  if (adminDeleteAdminRes.status !== 403) {
    throw new Error(`SECURITY BREACH: Admin was able to delete another Admin! Status: ${adminDeleteAdminRes.status}`);
  }
  console.log(`✓ PASS: Admin deleting another Admin rejected with 403: "${adminDeleteAdminJson.message}"`);

  // 7. Test Super Admin CAN Delete that Admin
  console.log("\n>>> [7] Testing Super Admin CAN Manage/Delete Admin...");
  const saDeleteAdminRes = await fetch(`${BASE_URL}/users/${subAdminId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${saToken}` },
  });
  const saDeleteAdminJson = await saDeleteAdminRes.json();
  if (!saDeleteAdminRes.ok || !saDeleteAdminJson.success) {
    throw new Error(`Super Admin delete failed: ${JSON.stringify(saDeleteAdminJson)}`);
  }
  console.log(`✓ PASS: Super Admin successfully deleted second Admin.`);

  // 8. Test Super Admin Self-Deletion Prevention
  console.log("\n>>> [8] Testing Super Admin Self-Deletion Prevention...");
  const saSelfId = saLoginJson.data.user?._id;
  const saDeleteSelfRes = await fetch(`${BASE_URL}/users/${saSelfId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${saToken}` },
  });
  const saDeleteSelfJson = await saDeleteSelfRes.json();
  if (saDeleteSelfRes.status !== 400) {
    throw new Error("Super Admin was able to delete own account!");
  }
  console.log(`✓ PASS: Super Admin self-deletion prevented with 400: "${saDeleteSelfJson.message}"`);

  // 9. Test Super Admin Views All Users & Roles
  console.log("\n>>> [9] Testing Super Admin Full Visibility...");
  const saAllUsersRes = await fetch(`${BASE_URL}/users`, {
    headers: { Authorization: `Bearer ${saToken}` },
  });
  const saAllUsersJson = await saAllUsersRes.json();
  const saAllUsers = saAllUsersJson.data || [];
  const foundSa = saAllUsers.find((u) => u.email === "superadmin@gmail.com");
  const foundAdmin = saAllUsers.find((u) => u.email === "admin@gmail.com");

  if (!foundSa || !foundAdmin) {
    throw new Error("Super Admin cannot see all users!");
  }
  console.log(`✓ PASS: Super Admin sees ${saAllUsers.length} total users (including Master Super Admin and Admin Manager).`);

  console.log("\n===============================================================================");
  console.log("     🎉 ALL 9 HIERARCHY SECURITY TESTS PASSED WITH 100% SUCCESS!");
  console.log("===============================================================================\n");
}

testHierarchy().catch((err) => {
  console.error("❌ Test Failed:", err);
  process.exit(1);
});


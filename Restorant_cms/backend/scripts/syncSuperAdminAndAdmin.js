import mongoose from "mongoose";
import bcrypt from "bcrypt";
import dotenv from "dotenv";
dotenv.config();

import { User } from "../src/models/user.model.js";
import { Role } from "../src/models/role.model.js";

async function syncUsers() {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/billing_book_erp");
  console.log("Connected to MongoDB");

  // 1. Ensure Super Admin Role
  let superAdminRole = await Role.findOne({ roleName: "Super Admin" });
  if (!superAdminRole) {
    superAdminRole = await Role.create({
      roleName: "Super Admin",
      description: "Master system controller and ghost administrator",
      permissions: ["all"],
      status: "Active",
    });
    console.log("Created Role: Super Admin");
  } else {
    superAdminRole.permissions = ["all"];
    superAdminRole.status = "Active";
    await superAdminRole.save();
    console.log("Updated Role: Super Admin");
  }

  // 2. Ensure Admin Role
  let adminRole = await Role.findOne({ roleName: "Admin" });
  if (!adminRole) {
    adminRole = await Role.create({
      roleName: "Admin",
      description: "Operational Administrator with full ERP business management access",
      permissions: ["all"],
      status: "Active",
    });
    console.log("Created Role: Admin");
  } else {
    // Never undo a restriction Super Admin deliberately applied to the Admin role
    const isRestricted = (adminRole.permissions || []).some(
      (p) => String(p).toLowerCase().trim() === "restricted"
    );
    if (isRestricted) {
      console.log('Role: Admin is restricted by Super Admin - permissions left unchanged');
    } else {
      adminRole.permissions = ["all"];
    }
    adminRole.status = "Active";
    await adminRole.save();
    console.log("Updated Role: Admin");
  }

  // 3. Ensure superadmin@gmail.com User
  const hashedPassword = await bcrypt.hash("123456", 10);

  let superAdminUser = await User.findOne({ email: "superadmin@gmail.com" });
  if (!superAdminUser) {
    superAdminUser = await User.create({
      name: "Master Super Admin",
      username: "superadmin",
      email: "superadmin@gmail.com",
      password: "123456", // Pre-save will hash
      role: superAdminRole._id,
      roleName: "Super Admin",
      mobile: "01700000001",
      assignedBusiness: "both",
      businessType: "both",
      status: "Active",
    });
    console.log("Created User: superadmin@gmail.com (Super Admin)");
  } else {
    superAdminUser.name = "Master Super Admin";
    superAdminUser.username = "superadmin";
    superAdminUser.role = superAdminRole._id;
    superAdminUser.roleName = "Super Admin";
    superAdminUser.password = "123456";
    superAdminUser.status = "Active";
    await superAdminUser.save();
    console.log("Updated User: superadmin@gmail.com (Super Admin)");
  }

  // 4. Ensure admin@gmail.com User
  let adminUser = await User.findOne({ email: "admin@gmail.com" });
  if (!adminUser) {
    adminUser = await User.create({
      name: "Admin Manager",
      username: "admin",
      email: "admin@gmail.com",
      password: "123456", // Pre-save will hash
      role: adminRole._id,
      roleName: "Admin",
      mobile: "01700000000",
      assignedBusiness: "both",
      businessType: "both",
      status: "Active",
    });
    console.log("Created User: admin@gmail.com (Admin)");
  } else {
    adminUser.name = "Admin Manager";
    adminUser.username = "admin";
    adminUser.role = adminRole._id;
    adminUser.roleName = "Admin";
    adminUser.password = "123456";
    adminUser.status = "Active";
    await adminUser.save();
    console.log("Updated User: admin@gmail.com (Admin)");
  }

  console.log("\nSync Completed Successfully!");
  await mongoose.disconnect();
}

syncUsers().catch(err => {
  console.error("Sync Error:", err);
  process.exit(1);
});


import mongoose from "mongoose";

const roleSchema = new mongoose.Schema(
  {
    roleName: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
    },
    permissions: {
      type: [String],
      default: ["all"],
    },
    status: {
      type: String,
      enum: ["Active", "Inactive", "active", "inactive"],
      default: "Active",
    },
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    // Per-Admin role template created by Super Admin: assignable only to Admin users (who keep
    // roleName "Admin"); invisible to and untouchable by Admins / Managers.
    isAdminRole: {
      type: Boolean,
      default: false,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
  },
  { timestamps: true }
);

export const Role = mongoose.model("Role", roleSchema);

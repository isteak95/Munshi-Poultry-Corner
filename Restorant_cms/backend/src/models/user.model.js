import mongoose from "mongoose";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";

const userSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
      lowercase: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    mobile: {
      type: String,
      default: "",
      trim: true,
    },
    password: {
      type: String,
      required: true,
    },
    role: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Role",
    },
    roleName: {
      type: String,
      default: "Super Admin",
    },
    warehouseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Warehouse",
    },
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    assignedBusiness: {
      type: String,
      enum: ["poultry", "medicine", "both"],
      default: "both",
    },
    businessType: {
      type: String,
      enum: ["poultry", "medicine", "both"],
      default: "both",
    },
    avatar: {
      type: String,
      default: "",
    },
    profileImage: {
      type: String,
      default: "",
    },
    status: {
      type: String,
      enum: ["Active", "Inactive", "active", "inactive"],
      default: "Active",
    },
  },
  { timestamps: true }
);

userSchema.pre("save", async function () {
  if (!this.username && this.email) {
    this.username = this.email.split("@")[0].toLowerCase().trim();
  }
  if (!this.businessType && this.assignedBusiness) {
    this.businessType = this.assignedBusiness;
  }
  if (!this.assignedBusiness && this.businessType) {
    this.assignedBusiness = this.businessType;
  }
  if (this.roleName === "Admin" && !this.adminId) {
    this.adminId = this._id;
  }
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, 10);
});

userSchema.methods.isCorrectPassword = async function (password) {
  return await bcrypt.compare(password, this.password);
};

userSchema.methods.generateAccessToken = function () {
  return jwt.sign(
    {
      _id: this._id,
      email: this.email,
      name: this.name,
      username: this.username,
      roleName: this.roleName,
      assignedBusiness: this.assignedBusiness || this.businessType,
      businessType: this.businessType || this.assignedBusiness,
      adminId: this.adminId || (this.roleName === "Admin" ? this._id : null),
      warehouseId: this.warehouseId || null,
    },
    process.env.ACCESS_TOKEN_SECRET || "supersecretkey123",
    {
      expiresIn: process.env.ACCESS_TOKEN_EXPIRY || "30d",
    }
  );
};

export const User = mongoose.model("User", userSchema);

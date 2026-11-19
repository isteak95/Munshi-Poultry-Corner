import mongoose from "mongoose";

/**
 * Memo / voucher header of ONE company (company = an Admin user, `adminId`).
 * Edited by Super Admin only. A company without a document prints the built-in default header.
 */
const memoBrandSchema = new mongoose.Schema(
  {
    adminId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
    nameBn: { type: String, default: "", trim: true, maxlength: 120 },
    nameEn: { type: String, default: "", trim: true, maxlength: 120 },
    // proprietor / description / address: one printed line per entry (first line is bold)
    lines: { type: [String], default: [] },
    mobiles: { type: String, default: "", trim: true, maxlength: 200 },
    logo: { type: String, default: "" }, // resized image as data-URL ("" = no logo)
    logoPosition: { type: String, enum: ["left", "right"], default: "left" },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true }
);

export const MemoBrand = mongoose.model("MemoBrand", memoBrandSchema);

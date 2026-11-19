import mongoose from "mongoose";

/**
 * Deleted History / Trash Box.
 * One document per deleted record: a read-only snapshot taken just before the delete.
 * Nothing in the ERP (ledger, stock, cashbox, reports) ever reads this collection.
 */
const trashLogSchema = new mongoose.Schema(
  {
    // Human-readable module, e.g. "Sale", "Purchase Payment", "Customer"
    module: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    // _id of the deleted record (string so sub-documents and any id type fit)
    recordId: {
      type: String,
      default: "",
      index: true,
    },
    code: {
      type: String,
      default: "",
      trim: true,
    },
    title: {
      type: String,
      default: "",
      trim: true,
    },
    partyName: {
      type: String,
      default: "",
      trim: true,
    },
    amount: {
      type: Number,
      default: null,
    },
    warehouseId: {
      type: String,
      default: "",
    },
    warehouseName: {
      type: String,
      default: "",
      trim: true,
    },
    businessType: {
      type: String,
      default: "",
    },
    // Company (tenant) the deleted record belonged to
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    // Full JSON copy of the deleted record
    snapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    deletedByName: {
      type: String,
      default: "",
      trim: true,
    },
    deletedByRole: {
      type: String,
      default: "",
      trim: true,
    },
    deletedByEmail: {
      type: String,
      default: "",
      trim: true,
    },
    deletedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { timestamps: true, minimize: false }
);

export const TrashLog = mongoose.model("TrashLog", trashLogSchema);

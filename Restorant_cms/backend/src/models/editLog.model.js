import mongoose from "mongoose";

/**
 * Edit History Section.
 * One document per saved edit of a record: read-only before / after snapshots plus a field-level
 * change list. Mirrors the Trash Box (trashLog.model.js). Nothing in the ERP (ledger, stock,
 * cashbox, reports) ever reads this collection.
 */
const editLogSchema = new mongoose.Schema(
  {
    // Human-readable module, e.g. "Sale", "Purchase", "Customer", "Money Deposit"
    module: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    // _id of the edited record (string so any id type fits)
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
    // Main money figure of the record before and after the edit (grandTotal / amount ...)
    amountBefore: {
      type: Number,
      default: null,
    },
    amountAfter: {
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
    // Company (tenant) the edited record belongs to
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    // Full JSON copies of the record before and after the edit
    before: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    after: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    // Field-level summary: [{ field, before, after, kind: "changed" | "added" | "removed" }]
    changes: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    changeCount: {
      type: Number,
      default: 0,
    },
    note: {
      type: String,
      default: "",
      trim: true,
    },
    editedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    editedByName: {
      type: String,
      default: "",
      trim: true,
    },
    editedByRole: {
      type: String,
      default: "",
      trim: true,
    },
    editedByEmail: {
      type: String,
      default: "",
      trim: true,
    },
    editedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { timestamps: true, minimize: false }
);

export const EditLog = mongoose.model("EditLog", editLogSchema);

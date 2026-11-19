import mongoose from "mongoose";

const smsTemplateSchema = new mongoose.Schema(
  {
    templateName: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    content: {
      type: String,
      required: true,
    },
    variables: {
      type: [String],
      default: ["customer_name", "total_due", "invoice_code", "invoice_total", "paid_amount", "shop_name"],
    },
    status: {
      type: String,
      enum: ["Active", "Inactive"],
      default: "Active",
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

const smsLogSchema = new mongoose.Schema(
  {
    recipientType: {
      type: String,
      default: "Customer",
    },
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      refPath: "recipientType",
    },
    recipientName: {
      type: String,
      default: "",
    },
    mobile: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
    },
    provider: {
      type: String,
      default: "Simulation",
    },
    status: {
      type: String,
      default: "Sent",
    },
    sentAt: {
      type: Date,
      default: Date.now,
    },
    businessType: {
      type: String,
      enum: ["poultry", "medicine", "both"],
      default: "poultry",
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

export const SmsTemplate = mongoose.model("SmsTemplate", smsTemplateSchema);
export const SmsLog = mongoose.model("SmsLog", smsLogSchema);

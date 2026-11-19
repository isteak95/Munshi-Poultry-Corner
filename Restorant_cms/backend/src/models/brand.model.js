import mongoose from "mongoose";

const brandSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      unique: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    businessType: {
      type: String,
      enum: ["poultry", "medicine", "both"],
      default: "both",
      index: true,
    },
    status: {
      type: String,
      enum: ["Active", "Inactive"],
      default: "Active",
    },
    adminId: {
      required: [function () { return this.isNew; }, "Company (adminId) is required"],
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
  },
  { timestamps: true }
);

brandSchema.pre("save", async function () {
  if (!this.code) {
    const count = await mongoose.model("Brand").countDocuments();
    this.code = `BR${String(count + 1).padStart(4, "0")}`;
  }
});

export const Brand = mongoose.model("Brand", brandSchema);

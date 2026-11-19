import mongoose from "mongoose";

const itemSchema = new mongoose.Schema(
  {
    itemCode: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    name: {
      type: String,
      trim: true,
    },
    // Backward compatibility alias getter
    itemName: {
      type: String,
      trim: true,
    },
    businessType: {
      type: String,
      enum: ["poultry", "medicine", "both"],
      default: "poultry",
      index: true,
    },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      default: null,
    },
    brandId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Brand",
      default: null,
    },
    unitId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Unit",
      default: null,
    },
    variantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Variant",
      default: null,
    },
    warehouseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Warehouse",
      default: null,
    },
    sku: {
      type: String,
      default: "",
      trim: true,
    },
    hsn: {
      type: String,
      default: "",
      trim: true,
    },
    alertQuantity: {
      type: Number,
      default: 5,
    },
    lotNumber: {
      type: String,
      default: "",
      trim: true,
    },
    expiryDate: {
      type: Date,
      default: null,
    },
    expiryAlertDays: {
      type: Number,
      default: 30,
    },
    description: {
      type: String,
      default: "",
      trim: true,
    },
    image: {
      type: String,
      default: "",
    },
    itemImage: {
      type: String,
      default: "",
    },
    // Pricing & Tax Fields
    priceWithoutTax: {
      type: Number,
      default: 0,
    },
    purchasePrice: {
      type: Number,
      default: 0,
    },
    taxId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tax",
      default: null,
    },
    taxType: {
      type: String,
      enum: ["Exclusive", "Inclusive"],
      default: "Exclusive",
    },
    profitMargin: {
      type: Number,
      default: 0,
    },
    salesPrice: {
      type: Number,
      default: 0,
    },
    mrp: {
      type: Number,
      default: 0,
    },
    discountType: {
      type: String,
      enum: ["Percentage", "Fixed"],
      default: "Percentage",
    },
    discount: {
      type: Number,
      default: 0,
    },
    // Stock Fields
    openingStock: {
      type: Number,
      default: 0,
    },
    currentStock: {
      type: Number,
      default: 0,
    },
    warehouseStocks: [
      {
        warehouseId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Warehouse",
        },
        quantity: {
          type: Number,
          default: 0,
        },
      },
    ],
    // FIFO stock batches — one per purchase receipt (per warehouse)
    batches: [
      {
        warehouseId: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", index: true },
        purchaseId: { type: mongoose.Schema.Types.ObjectId, ref: "Purchase", default: null },
        purchaseCode: { type: String, default: "" },
        lotNumber: { type: String, default: "" },
        createdDate: { type: Date, default: Date.now },
        expiryDate: { type: Date, default: null },
        addedQuantity: { type: Number, default: 0 },
        remainingQuantity: { type: Number, default: 0 },
        purchasePrice: { type: Number, default: 0 },
      },
    ],
    status: {
      type: String,
      enum: ["Active", "Inactive", "active", "inactive"],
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
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Ensure name and itemName remain synced before validation
itemSchema.pre("validate", function () {
  if (this.name && !this.itemName) {
    this.itemName = this.name;
  } else if (this.itemName && !this.name) {
    this.name = this.itemName;
  }
  if (this.image && !this.itemImage) {
    this.itemImage = this.image;
  } else if (this.itemImage && !this.image) {
    this.image = this.itemImage;
  }
  if (this.status) {
    this.status = this.status.charAt(0).toUpperCase() + this.status.slice(1).toLowerCase();
  }
});

itemSchema.pre("save", function () {
  if (this.name && !this.itemName) {
    this.itemName = this.name;
  } else if (this.itemName && !this.name) {
    this.name = this.itemName;
  }
});

export const Item = mongoose.model("Item", itemSchema);

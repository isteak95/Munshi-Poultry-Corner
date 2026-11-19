import mongoose from "mongoose";

const settingsSchema = new mongoose.Schema(
  {
    companyProfile: {
      companyName: { type: String, default: "মুন্সি পোল্ট্রি কর্ণার (Munshi Poultry Corner)" },
      proprietor: { type: String, default: "প্রোঃ এ.এস.এম. সুলতানুস সালেহীন (মামুন)" },
      description: {
        type: String,
        default: "এখানে ব্রয়লার, সোনালী, লেয়ার, কর্ক এর ১ দিনের বাচ্চা, ফিড ও ঔষধ সূলভ মূল্যে পাওয়া যায়।",
      },
      poultryBrandName: { type: String, default: "মুন্সি পোল্ট্রি কর্ণার" },
      medicineBrandName: { type: String, default: "মুন্সি ভেটেরিনারি ও মেডিসিন" },
      mobile: { type: String, default: "01718-773010, 01883-396432, 01614-092115 (ম্যানেজার)" },
      phone: { type: String, default: "01718-773010" },
      email: { type: String, default: "munshipoultry@gmail.com" },
      gstNumber: { type: String, default: "" },
      vatNumber: { type: String, default: "" },
      panNumber: { type: String, default: "" },
      website: { type: String, default: "" },
      bankDetails: {
        type: String,
        default: "Bank: Islami Bank Bangladesh Ltd, Poradah Branch, Kushtia",
      },
      country: { type: String, default: "Bangladesh" },
      state: { type: String, default: "Khulna" },
      city: { type: String, default: "Kushtia" },
      postcode: { type: String, default: "7030" },
      address: { type: String, default: "সারংদহ ব্রীজের পাশে, পোড়াদহ, মিরপুর, কুষ্টিয়া।" },
      logoUrl: { type: String, default: "" },
      upiId: { type: String, default: "smartagro@bkash" },
      signatureUrl: { type: String, default: "" },
      showSignatureOnInvoice: { type: Boolean, default: true },
      termsAndConditions: {
        type: String,
        default: "1. Goods once sold will be accepted for return within 3 days.\n2. Please preserve this invoice for warranty and returns.\n3. Live poultry weight measured at the time of delivery.",
      },
      invoicePrefixes: {
        item: { type: String, default: "ITM" },
        category: { type: String, default: "CAT" },
        purchase: { type: String, default: "PO" },
        purchaseReturn: { type: String, default: "PR" },
        sale: { type: String, default: "SL" },
        salesReturn: { type: String, default: "SR" },
        expense: { type: String, default: "EX" },
        customer: { type: String, default: "CUST" },
        supplier: { type: String, default: "SUP" },
        quotation: { type: String, default: "QT" },
      },
    },
    siteSettings: {
      siteName: { type: String, default: "Billing Book ERP" },
      currencyId: { type: mongoose.Schema.Types.ObjectId, ref: "Currency" },
      currencySymbol: { type: String, default: "৳" },
      currencyPlacement: { type: String, enum: ["Before", "After"], default: "Before" },
      timezone: { type: String, default: "Asia/Dhaka" },
      dateFormat: { type: String, default: "DD-MM-YYYY" },
      timeFormat: { type: String, default: "12" },
      enableRoundOff: { type: Boolean, default: true },
      defaultSalesDiscount: { type: Number, default: 0 },
      language: { type: String, default: "English" },
      themeSkin: { type: String, default: "blue" },
    },
    // ONE global memo header (all memos / vouchers / receipts / statements). Super Admin only.
    memoBrand: {
      configured: { type: Boolean, default: false },
      nameBn: { type: String, default: "" },
      nameEn: { type: String, default: "" },
      lines: { type: [String], default: [] },
      mobiles: { type: String, default: "" },
      logo: { type: String, default: "" },
      logoPosition: { type: String, enum: ["left", "right"], default: "left" },
      updatedAt: { type: Date, default: null },
    },
    // App branding (sidebar + login page). Super Admin only. "" = built-in default.
    branding: {
      appName: { type: String, default: "" },
      appTagline: { type: String, default: "" },
      logo: { type: String, default: "" }, // resized image as data-URL
    },
    smsConfig: {
      activeProvider: { type: String, default: "BulkSMSBD" },
      apiKey: { type: String, default: "" },
      senderId: { type: String, default: "" },
      apiUrl: { type: String, default: "https://api.bulksmsbd.net/smsapi" },
      isSimulation: { type: Boolean, default: true },
      isActive: { type: Boolean, default: true },
      httpGateway: {
        url: { type: String, default: "https://api.bulksmsbd.net/smsapi" },
        method: { type: String, enum: ["GET", "POST"], default: "POST" },
        mobileParam: { type: String, default: "number" },
        messageParam: { type: String, default: "message" },
        customParams: { type: String, default: "" },
      },
      twilio: {
        accountSid: { type: String, default: "" },
        authToken: { type: String, default: "" },
        fromNumber: { type: String, default: "" },
      },
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

export const Settings = mongoose.model("Settings", settingsSchema);

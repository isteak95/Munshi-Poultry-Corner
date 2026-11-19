import React, { useState, useEffect } from "react";
import ScrollTabs from "../../components/common/ScrollTabs.jsx";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchSettings,
  updateCompanyProfile,
} from "../../store/slices/settingsSlice.js";
import toast from "react-hot-toast";
import ImageUploader from "../../components/common/ImageUploader.jsx";
import {
  Building2,
  MapPin,
  Receipt,
  Save,
  CheckCircle,
} from "lucide-react";

export default function CompanyProfilePage() {
  const dispatch = useDispatch();
  const { settings } = useSelector((state) => state.settings);

  const [activeTab, setActiveTab] = useState("branding"); // 'branding' | 'contact' | 'prefixes'

  const [formData, setFormData] = useState({
    companyName: "স্মার্ট এগ্রো ও পোল্ট্রি ফিড",
    poultryBrandName: "বিসমিল্লাহ পোল্ট্রি ও ফিড সেন্টার",
    medicineBrandName: "আল-শিফা ভেটেরিনারি ও মেডিসিন কর্নার",
    mobile: "01711000000",
    phone: "",
    email: "agroerp@gmail.com",
    website: "",
    address: "বাজার রোড, সাভার, ঢাকা",
    city: "সাভার",
    state: "ঢাকা",
    country: "Bangladesh",
    postcode: "1340",
    gstNumber: "",
    vatNumber: "",
    panNumber: "",
    bankDetails: "ইসলামী ব্যাংক বাংলাদেশ লিমিটেড, হিসাব নং: ২০৫০১২৩৪৫৬৭৮৯০",
    upiId: "01711000000 (bKash Merchant)",
    logoUrl: "",
    signatureUrl: "",
    showSignatureOnInvoice: true,
    termsAndConditions:
      "১. বিক্রিত ফিড ও ওষুধ ৩ দিনের মধ্যে রসিদসহ পরিবর্তনযোগ্য।\n২. জীবিত বাচ্চার ওজন ডেলিভারির সময় নির্ধারণ করা হবে।\n৩. বকেয়া টাকা পরবর্তী চালানের পূর্বেই পরিশোধযোগ্য।",
    invoicePrefixes: {
      item: "ITM",
      category: "CAT",
      purchase: "PO",
      purchaseReturn: "PR",
      sale: "SL",
      salesReturn: "SR",
      expense: "EX",
      customer: "CUST",
      supplier: "SUP",
      quotation: "QT",
    },
  });

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    dispatch(fetchSettings());
  }, [dispatch]);

  useEffect(() => {
    if (settings?.companyProfile) {
      setFormData((prev) => ({
        ...prev,
        ...settings.companyProfile,
        invoicePrefixes: {
          ...prev.invoicePrefixes,
          ...(settings.companyProfile.invoicePrefixes || {}),
        },
      }));
    }
  }, [settings]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const handlePrefixChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      invoicePrefixes: {
        ...prev.invoicePrefixes,
        [name]: value.toUpperCase().trim(),
      },
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.companyName?.trim()) {
      toast.error("দোকান / প্রতিষ্ঠানের নাম লিখুন (Store name is required)");
      return;
    }

    setSaving(true);
    try {
      await dispatch(updateCompanyProfile(formData)).unwrap();
      toast.success("কোম্পানি প্রোফাইল সেটিংস সফলভাবে সংরক্ষিত হয়েছে");
    } catch (err) {
      toast.error(err || "কোম্পানি প্রোফাইল সংরক্ষণ ব্যর্থ হয়েছে");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[#3c8dbc]" />
            দোকান প্রোফাইল ও ব্র্যান্ডিং (Company Profile & Branding)
          </h1>
          <p className="text-xs text-gray-500">
            দোকানের নাম, ঠিকানা, ব্যাংক/বিকাশ বিবরণী, মেমো প্রিফিক্স ও প্রিন্ট ব্র্যান্ডিং নির্ধারণ করুন
          </p>
        </div>
      </div>

      {/* Main Tabs Card */}
      <div className="bg-white border border-gray-200 rounded-lg shadow-xs overflow-hidden">
        {/* Navigation Tabs */}
        <ScrollTabs className="border-b border-gray-200 bg-[#f9fafc] px-2 sm:px-4">
          <button
            type="button"
            data-active={activeTab === "branding"}
            onClick={() => setActiveTab("branding")}
            className={`py-3 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === "branding"
                ? "border-[#3c8dbc] text-[#3c8dbc] bg-white"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            <Building2 className="w-4 h-4" />
            ১. দোকান ও ব্র্যান্ডিং (Store & Dual-Branding)
          </button>
          <button
            type="button"
            data-active={activeTab === "contact"}
            onClick={() => setActiveTab("contact")}
            className={`py-3 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === "contact"
                ? "border-[#3c8dbc] text-[#3c8dbc] bg-white"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            <MapPin className="w-4 h-4" />
            ২. ঠিকানা ও আর্থিক তথ্য (Address & Banking)
          </button>
          <button
            type="button"
            data-active={activeTab === "prefixes"}
            onClick={() => setActiveTab("prefixes")}
            className={`py-3 px-4 text-xs font-bold border-b-2 flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === "prefixes"
                ? "border-[#3c8dbc] text-[#3c8dbc] bg-white"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            <Receipt className="w-4 h-4" />
            ৩. মেমো প্রিফিক্স ও বিক্রয় শর্তাবলী (Invoice Prefixes & Terms)
          </button>
        </ScrollTabs>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-5 max-w-4xl">
          {/* TAB 1: Identity & Branding */}
          {activeTab === "branding" && (
            <div className="space-y-4">
              <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wider border-b pb-2">
                দোকান ও দ্বৈত ব্যবসার ব্র্যান্ডিং নাম
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    মূল প্রতিষ্ঠান / দোকানের নাম <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    name="companyName"
                    value={formData.companyName}
                    onChange={handleChange}
                    placeholder="যেমন: স্মার্ট এগ্রো ও পোল্ট্রি ফিড"
                    className="w-full px-3 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] font-semibold outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    ওয়েবসাইট / অনলাইন পেজ (ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    name="website"
                    value={formData.website}
                    onChange={handleChange}
                    placeholder="https://facebook.com/your-shop"
                    className="w-full px-3 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
                  />
                </div>
              </div>

              {/* Dual Business Brands */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-3.5 bg-amber-50/60 rounded-lg border border-amber-200 space-y-2">
                  <span className="text-xs font-bold text-amber-900 block">
                    🐔 পোল্ট্রি ব্র্যান্ড নাম (Poultry Invoices)
                  </span>
                  <input
                    type="text"
                    name="poultryBrandName"
                    value={formData.poultryBrandName}
                    onChange={handleChange}
                    placeholder="যেমন: বিসমিল্লাহ পোল্ট্রি ও ফিড সেন্টার"
                    className="w-full px-3 py-1.5 text-xs bg-white border border-amber-300 rounded focus:ring-1 focus:ring-amber-500 outline-none"
                  />
                  <span className="text-[11px] text-amber-700 block">
                    পোল্ট্রি ফিড, বাচ্চা ও মুরগি বিক্রয়ের মেমোতে এই নাম প্রদর্শিত হবে।
                  </span>
                </div>

                <div className="p-3.5 bg-sky-50/60 rounded-lg border border-sky-200 space-y-2">
                  <span className="text-xs font-bold text-sky-900 block">
                    💊 ওষুধ ব্র্যান্ড নাম (Veterinary Medicine Invoices)
                  </span>
                  <input
                    type="text"
                    name="medicineBrandName"
                    value={formData.medicineBrandName}
                    onChange={handleChange}
                    placeholder="যেমন: আল-শিফা ভেটেরিনারি ও মেডিসিন কর্নার"
                    className="w-full px-3 py-1.5 text-xs bg-white border border-sky-300 rounded focus:ring-1 focus:ring-sky-500 outline-none"
                  />
                  <span className="text-[11px] text-sky-700 block">
                    ভেটেরিনারি ওষুধ ও ভ্যাক্সিনের মেমোতে এই নাম প্রদর্শিত হবে।
                  </span>
                </div>
              </div>

              {/* Visual Logo & Signature Upload */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-gray-100">
                <div>
                  <ImageUploader
                    label="দোকানের লোগো (Invoice Logo)"
                    currentImageUrl={formData.logoUrl}
                    onUploadSuccess={(url) => setFormData((prev) => ({ ...prev, logoUrl: url }))}
                    onRemove={() => setFormData((prev) => ({ ...prev, logoUrl: "" }))}
                  />
                </div>
                <div>
                  <ImageUploader
                    label="স্বাক্ষর / সীল মোহর (Authorized Seal / Signature)"
                    currentImageUrl={formData.signatureUrl}
                    onUploadSuccess={(url) => setFormData((prev) => ({ ...prev, signatureUrl: url }))}
                    onRemove={() => setFormData((prev) => ({ ...prev, signatureUrl: "" }))}
                  />
                  <label className="inline-flex items-center gap-2 mt-2 text-xs text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      name="showSignatureOnInvoice"
                      checked={formData.showSignatureOnInvoice}
                      onChange={handleChange}
                      className="rounded text-[#3c8dbc] focus:ring-[#3c8dbc]"
                    />
                    <span>চালান / ভাউচারে স্বাক্ষর প্রদর্শন করুন</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Address & Financial Info */}
          {activeTab === "contact" && (
            <div className="space-y-4">
              <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wider border-b pb-2">
                যোগাযোগ, ঠিকানা ও পেমেন্ট বিবরণী
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    মোবাইল নাম্বার <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    name="mobile"
                    value={formData.mobile}
                    onChange={handleChange}
                    placeholder="017xxxxxxxx"
                    className="w-full px-3 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    বিকল্প ফোন / টেলিফোন (ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    name="phone"
                    value={formData.phone}
                    onChange={handleChange}
                    placeholder="02-xxxxxxx"
                    className="w-full px-3 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    ইমেইল এড্রেস (ঐচ্ছিক)
                  </label>
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="shop@gmail.com"
                    className="w-full px-3 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  দোকানের ঠিকানা (Shop Address)
                </label>
                <input
                  type="text"
                  name="address"
                  value={formData.address}
                  onChange={handleChange}
                  placeholder="দোকান নং, বাজার রোড, উপজেলা, জেলা"
                  className="w-full px-3 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">শহর / উপজেলা</label>
                  <input
                    type="text"
                    name="city"
                    value={formData.city}
                    onChange={handleChange}
                    placeholder="যেমন: সাভার"
                    className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">জেলা</label>
                  <input
                    type="text"
                    name="state"
                    value={formData.state}
                    onChange={handleChange}
                    placeholder="যেমন: ঢাকা"
                    className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">পোস্টকোড</label>
                  <input
                    type="text"
                    name="postcode"
                    value={formData.postcode}
                    onChange={handleChange}
                    placeholder="যেমন: 1340"
                    className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
                  />
                </div>
              </div>

              {/* Legal & Banking Details */}
              <div className="p-4 bg-gray-50 rounded-lg border border-gray-200 space-y-3">
                <h4 className="text-xs font-bold text-gray-700 uppercase">
                  আইনি লাইসেন্স ও পেমেন্ট হিসাব বিবরণী (Invoice Footer)
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      ট্রেড লাইসেন্স নং (Trade License)
                    </label>
                    <input
                      type="text"
                      name="gstNumber"
                      value={formData.gstNumber}
                      onChange={handleChange}
                      placeholder="ট্রেড লাইসেন্স বা ড্রাগ লাইসেন্স নং"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      ভ্যাট / বিআইএন নং (BIN - Optional)
                    </label>
                    <input
                      type="text"
                      name="vatNumber"
                      value={formData.vatNumber}
                      onChange={handleChange}
                      placeholder="BIN-xxxxxxxxxxxx"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      ব্যাংক হিসাব তথ্য (Bank Account Info)
                    </label>
                    <input
                      type="text"
                      name="bankDetails"
                      value={formData.bankDetails}
                      onChange={handleChange}
                      placeholder="ব্যাংকের নাম, একাউন্ট নং ও ব্রাঞ্চ"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      বিকাশ / নগদ / রকেট মার্চেন্ট নাম্বার
                    </label>
                    <input
                      type="text"
                      name="upiId"
                      value={formData.upiId}
                      onChange={handleChange}
                      placeholder="যেমন: 017xxxxxxxx (bKash Merchant)"
                      className="w-full px-3 py-1.5 text-xs bg-white border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: Invoice Prefixes & Terms */}
          {activeTab === "prefixes" && (
            <div className="space-y-4">
              <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wider border-b pb-2">
                ভাউচার ও ইনভয়েস কোড প্রিফিক্স (Invoice Prefixes)
              </h3>
              <p className="text-xs text-gray-500">
                নতুন চালান, মেমো ও পার্টির কোড তৈরির সময় এই প্রিফিক্স যুক্ত হবে (যেমন: SL-0001, PO-0001):
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">বিক্রয় (Sale)</label>
                  <input
                    type="text"
                    name="sale"
                    value={formData.invoicePrefixes?.sale || "SL"}
                    onChange={handlePrefixChange}
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-bold uppercase border border-gray-300 rounded text-center outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">বিক্রয় ফেরত (Return)</label>
                  <input
                    type="text"
                    name="salesReturn"
                    value={formData.invoicePrefixes?.salesReturn || "SR"}
                    onChange={handlePrefixChange}
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-bold uppercase border border-gray-300 rounded text-center outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">ক্রয় (Purchase)</label>
                  <input
                    type="text"
                    name="purchase"
                    value={formData.invoicePrefixes?.purchase || "PO"}
                    onChange={handlePrefixChange}
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-bold uppercase border border-gray-300 rounded text-center outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">ক্রয় ফেরত (Return)</label>
                  <input
                    type="text"
                    name="purchaseReturn"
                    value={formData.invoicePrefixes?.purchaseReturn || "PR"}
                    onChange={handlePrefixChange}
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-bold uppercase border border-gray-300 rounded text-center outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">খরচ (Expense)</label>
                  <input
                    type="text"
                    name="expense"
                    value={formData.invoicePrefixes?.expense || "EX"}
                    onChange={handlePrefixChange}
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-bold uppercase border border-gray-300 rounded text-center outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">গ্রাহক (Customer)</label>
                  <input
                    type="text"
                    name="customer"
                    value={formData.invoicePrefixes?.customer || "CUST"}
                    onChange={handlePrefixChange}
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-bold uppercase border border-gray-300 rounded text-center outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">মহাজন (Supplier)</label>
                  <input
                    type="text"
                    name="supplier"
                    value={formData.invoicePrefixes?.supplier || "SUP"}
                    onChange={handlePrefixChange}
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-bold uppercase border border-gray-300 rounded text-center outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-gray-600 mb-1">পণ্য (Item)</label>
                  <input
                    type="text"
                    name="item"
                    value={formData.invoicePrefixes?.item || "ITM"}
                    onChange={handlePrefixChange}
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-bold uppercase border border-gray-300 rounded text-center outline-none"
                  />
                </div>
                {/* Quotation (QT) prefix hidden: Price Estimate (Quote) is switched off */}
              </div>

              {/* Invoice Terms */}
              <div className="pt-3 border-t border-gray-100">
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  চালানের ফুটারে বিক্রয় শর্তাবলী (Terms & Conditions on Invoice)
                </label>
                <textarea
                  rows={4}
                  name="termsAndConditions"
                  value={formData.termsAndConditions}
                  onChange={handleChange}
                  placeholder="চালানের নিচের শর্তাবলী লিখুন..."
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none"
                />
              </div>
            </div>
          )}

          {/* Submit Button */}
          <div className="pt-4 border-t border-gray-200 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-6 py-2 bg-[#00a65a] hover:bg-[#008d4c] text-white text-xs md:text-sm font-semibold rounded-md shadow-xs transition disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? "সংরক্ষণ হচ্ছে..." : "সংরক্ষণ করুন (Save Settings)"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

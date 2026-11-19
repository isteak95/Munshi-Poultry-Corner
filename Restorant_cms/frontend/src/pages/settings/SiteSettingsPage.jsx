import React, { useState, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchSettings,
  updateSiteSettings,
} from "../../store/slices/settingsSlice.js";
import api from "../../services/api.js";
import toast from "react-hot-toast";
import { Sliders, Save } from "lucide-react";

export default function SiteSettingsPage() {
  const dispatch = useDispatch();
  const { settings } = useSelector((state) => state.settings);
  const [currencies, setCurrencies] = useState([]);

  const [formData, setFormData] = useState({
    siteName: "স্মার্ট এগ্রো ও পোল্ট্রি ইআরপি",
    currencyId: "",
    currencySymbol: "৳",
    currencyPlacement: "Before",
    timezone: "Asia/Dhaka",
    dateFormat: "DD-MM-YYYY",
    timeFormat: "12",
    enableRoundOff: true,
    defaultSalesDiscount: 0,
    language: "English",
    themeSkin: "blue",
  });

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    dispatch(fetchSettings());
    api
      .get("/currencies")
      .then((res) => {
        if (res.data?.data) setCurrencies(res.data.data);
      })
      .catch(() => {});
  }, [dispatch]);

  useEffect(() => {
    if (settings?.siteSettings) {
      setFormData({
        siteName: settings.siteSettings.siteName || "স্মার্ট এগ্রো ও পোল্ট্রি ইআরপি",
        currencyId: settings.siteSettings.currencyId?._id || settings.siteSettings.currencyId || "",
        currencySymbol: settings.siteSettings.currencySymbol || "৳",
        currencyPlacement: settings.siteSettings.currencyPlacement || "Before",
        timezone: settings.siteSettings.timezone || "Asia/Dhaka",
        dateFormat: settings.siteSettings.dateFormat || "DD-MM-YYYY",
        timeFormat: settings.siteSettings.timeFormat || "12",
        enableRoundOff: settings.siteSettings.enableRoundOff !== undefined ? settings.siteSettings.enableRoundOff : true,
        defaultSalesDiscount: settings.siteSettings.defaultSalesDiscount || 0,
        language: settings.siteSettings.language || "English",
        themeSkin: settings.siteSettings.themeSkin || "blue",
      });
    }
  }, [settings]);

  const rawCurrencies = Array.isArray(currencies) ? currencies : [];

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    if (name === "currencyId") {
      const selected = rawCurrencies.find((c) => c._id === value);
      setFormData((prev) => ({
        ...prev,
        currencyId: value,
        currencySymbol: selected ? selected.symbol || selected.code : "৳",
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        [name]: type === "checkbox" ? checked : value,
      }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.siteName?.trim()) {
      toast.error("সিস্টেমের নাম প্রদান করুন (Site title is required)");
      return;
    }

    setSaving(true);
    try {
      await dispatch(updateSiteSettings(formData)).unwrap();
      toast.success("অ্যাপ্লিকেশন সেটিংস সফলভাবে সংরক্ষিত হয়েছে");
    } catch (err) {
      toast.error(err || "সেটিংস আপডেট ব্যর্থ হয়েছে");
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
            <Sliders className="w-5 h-5 text-[#3c8dbc]" />
            সিস্টেম প্রেফারেন্স ও সাইট সেটিংস (Site Settings)
          </h1>
          <p className="text-xs text-gray-500">
            মুদ্রার প্রতীক (৳), তারিখ ফরম্যাট এবং সিস্টেমের প্রাথমিক কনফিগারেশন নির্ধারণ করুন
          </p>
        </div>
      </div>

      {/* Main Settings Form */}
      <div className="bg-white border border-gray-200 rounded-lg shadow-xs overflow-hidden">
        <div className="px-5 py-3 border-b border-gray-200 bg-gray-50/70 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-800">সিস্টেম কনফিগারেশন</h2>
          <span className="text-xs text-gray-400">সকল পেজ ও ইনভয়েসে প্রযোজ্য</span>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4 max-w-3xl">
          {/* Site Name */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              সফটওয়্যার / সাইটের শিরোনাম <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              name="siteName"
              value={formData.siteName}
              onChange={handleChange}
              placeholder="স্মার্ট এগ্রো ও পোল্ট্রি ইআরপি"
              className="w-full px-3 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] outline-none font-medium"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Currency */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                প্রাথমিক কারেন্সি (Currency)
              </label>
              <select
                name="currencyId"
                value={formData.currencyId}
                onChange={handleChange}
                className="w-full px-3 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] bg-white outline-none"
              >
                <option value="">BDT - বাংলাদেশি টাকা (৳)</option>
                {currencies.map((curr) => (
                  <option key={curr._id} value={curr._id}>
                    {curr.code} - {curr.name} ({curr.symbol})
                  </option>
                ))}
              </select>
            </div>

            {/* Currency Placement */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                মুদ্রার প্রতীকের অবস্থান (Placement)
              </label>
              <select
                name="currencyPlacement"
                value={formData.currencyPlacement}
                onChange={handleChange}
                className="w-full px-3 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] bg-white outline-none"
              >
                <option value="Before">সংখ্যার আগে (Before - ৳ ১০০)</option>
                <option value="After">সংখ্যার পরে (After - ১০০ ৳)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Timezone */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                টাইম জোন (Timezone)
              </label>
              <select
                name="timezone"
                value={formData.timezone}
                onChange={handleChange}
                className="w-full px-3 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] bg-white outline-none"
              >
                <option value="Asia/Dhaka">Asia/Dhaka (GMT+6 - বাংলাদেশ সময়)</option>
                <option value="UTC">UTC</option>
              </select>
            </div>

            {/* Date Format */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                তারিখের ফরম্যাট (Date Format)
              </label>
              <select
                name="dateFormat"
                value={formData.dateFormat}
                onChange={handleChange}
                className="w-full px-3 py-2 text-xs md:text-sm border border-gray-300 rounded focus:ring-1 focus:ring-[#3c8dbc] bg-white outline-none"
              >
                <option value="DD-MM-YYYY">DD-MM-YYYY (দিন-মাস-বছর)</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD (বছর-মাস-দিন)</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY (মাস/দিন/বছর)</option>
              </select>
            </div>
          </div>

          {/* Round Off Calculation */}
          <div className="p-3 bg-gray-50 rounded border border-gray-200">
            <label className="inline-flex items-center gap-2 text-xs text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                name="enableRoundOff"
                checked={formData.enableRoundOff}
                onChange={handleChange}
                className="rounded text-[#3c8dbc] focus:ring-[#3c8dbc]"
              />
              <span className="font-semibold">
                বিক্রয় ও ক্রয় চালানে পূর্ণ সংখ্যা রাউন্ড-অফ (Round Off) সক্রিয় রাখুন
              </span>
            </label>
            <span className="block text-[11px] text-gray-400 ml-5 mt-0.5">
              চালানের মোট বিল ভগ্নাংশ (পয়সা) স্বয়ংক্রিয়ভাবে নিকটস্থ পূর্ণ টাকায় সমন্বিত হবে।
            </span>
          </div>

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

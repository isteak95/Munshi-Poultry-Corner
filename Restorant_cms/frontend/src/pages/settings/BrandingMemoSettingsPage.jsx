import { useEffect, useMemo, useRef, useState } from "react";
import ScrollTabs from "../../components/common/ScrollTabs.jsx";
import toast from "react-hot-toast";
import { FileText, Image as ImageIcon, Loader2, RotateCcw, Save, Trash2, Upload, Palette } from "lucide-react";
import api from "../../services/api.js";
import {
  PRINT_DOC_CSS,
  DEFAULT_MEMO_BRAND,
  buildBrandHeaderHtml,
  setMemoBrand,
} from "../../utils/printBrand.js";
import { setAppBranding, DEFAULT_APP_BRANDING } from "../../utils/branding.js";
import { resizeLogoToDataUrl } from "../../utils/imageResize.js";

// Super Admin ONLY (route guard + backend requireSuperAdmin).
// Tab 1: ONE global memo header + logo. Tab 2: app name / description / logo.

const emptyMemoForm = () => ({
  nameBn: DEFAULT_MEMO_BRAND.nameBn,
  nameEn: DEFAULT_MEMO_BRAND.nameEn,
  lines: DEFAULT_MEMO_BRAND.lines.join("\n"),
  mobiles: DEFAULT_MEMO_BRAND.mobiles,
  logo: "",
  logoPosition: "left",
});
const toForm = (b) => ({
  nameBn: b.nameBn || "",
  nameEn: b.nameEn || "",
  lines: (b.lines || []).join("\n"),
  mobiles: b.mobiles || "",
  logo: b.logo || "",
  logoPosition: b.logoPosition === "right" ? "right" : "left",
});

const inputCls =
  "w-full border border-gray-300 rounded px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#3c8dbc]/40 focus:border-[#3c8dbc]";

function LogoPicker({ value, onChange, maxSide, maxHeight = 0, hint }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      onChange(await resizeLogoToDataUrl(file, maxSide, { maxHeight }));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-center gap-3 flex-wrap">
      <div className="w-24 h-20 border border-dashed border-gray-300 rounded flex items-center justify-center bg-gray-50 overflow-hidden">
        {value ? <img src={value} alt="" className="max-w-full max-h-full object-contain" /> : <ImageIcon className="w-7 h-7 text-gray-300" />}
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => ref.current?.click()}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded bg-[#3c8dbc] text-white hover:bg-[#367fa9] disabled:opacity-60"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            লোগো আপলোড (Upload)
          </button>
          {value && (
            <button
              type="button"
              onClick={() => onChange("")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded border border-red-200 text-red-600 hover:bg-red-50"
            >
              <Trash2 className="w-3.5 h-3.5" /> সরান (Remove)
            </button>
          )}
        </div>
        <p className="text-[11px] text-gray-500">{hint}</p>
      </div>
      <input ref={ref} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={pick} />
    </div>
  );
}

function MemoTab() {
  // ONE global memo header for the whole system (every memo / voucher / receipt / statement, every user)
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false); // false = still showing the built-in default header
  const [form, setForm] = useState(emptyMemoForm());

  useEffect(() => {
    let alive = true;
    api
      .get("/settings/memo-brand", { params: { _: Date.now() } })
      .then((res) => {
        if (!alive) return;
        const brand = res.data?.data?.brand || null;
        setMemoBrand(brand);
        setSaved(Boolean(brand));
        setForm(brand ? toForm(brand) : emptyMemoForm());
      })
      .catch((err) => alive && toast.error(err.response?.data?.message || "মেমো সেটিংস লোড হয়নি"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const previewHtml = useMemo(
    () =>
      buildBrandHeaderHtml({
        nameBn: form.nameBn.trim(),
        nameEn: form.nameEn.trim(),
        lines: form.lines.split(/\r?\n/).map((l) => l.trim()).filter(Boolean),
        mobiles: form.mobiles.trim(),
        logo: form.logo,
        logoPosition: form.logoPosition,
      }),
    [form]
  );

  const save = async () => {
    if (!form.nameBn.trim() && !form.nameEn.trim()) return toast.error("দোকানের নাম দিন (Shop name required)");
    setSaving(true);
    try {
      const res = await api.put("/settings/memo-brand", { ...form, lines: form.lines.split(/\r?\n/) });
      const brand = res.data?.data?.brand || null;
      setMemoBrand(brand); // every open memo / print uses it immediately
      setSaved(true);
      toast.success("মেমো সেটিংস সংরক্ষিত — সব মেমোতে এখনই কার্যকর (Saved)");
    } catch (err) {
      toast.error(err.response?.data?.message || "সংরক্ষণ ব্যর্থ");
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    if (!saved) return;
    if (!window.confirm("মেমো হেডার ডিফল্টে ফেরত যাবে। নিশ্চিত?")) return;
    try {
      await api.delete("/settings/memo-brand");
      setMemoBrand(null);
      setSaved(false);
      setForm(emptyMemoForm());
      toast.success("ডিফল্টে ফেরত দেওয়া হয়েছে (Reset)");
    } catch (err) {
      toast.error(err.response?.data?.message || "রিসেট ব্যর্থ");
    }
  };

  if (loading) {
    return (
      <div className="py-16 flex justify-center text-gray-400">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <p className="text-xs text-gray-500">
        এটাই পুরো সিস্টেমের একটাই মেমো হেডার — সব মেমো, ভাউচার, রশিদ ও স্টেটমেন্টে, সব ইউজারের জন্য।
        {!saved && " এখনো সেভ করা হয়নি — ডিফল্ট হেডার দেখাচ্ছে।"}
      </p>

      <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">দোকানের নাম (বাংলা)</label>
              <input className={inputCls} value={form.nameBn} onChange={(e) => set("nameBn", e.target.value)} maxLength={120} />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Shop name (English)</label>
              <input className={inputCls} value={form.nameEn} onChange={(e) => set("nameEn", e.target.value)} maxLength={120} />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                প্রোপ্রাইটর / বিবরণ / ঠিকানা <span className="font-normal text-gray-500">(প্রতি লাইনে একটি, সর্বোচ্চ ৫ লাইন; প্রথম লাইন বোল্ড)</span>
              </label>
              <textarea className={inputCls} rows={4} value={form.lines} onChange={(e) => set("lines", e.target.value)} />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1">মোবাইল নম্বর</label>
              <input
                className={inputCls}
                value={form.mobiles}
                onChange={(e) => set("mobiles", e.target.value)}
                maxLength={200}
                placeholder="01XXX-XXXXXX, 01XXX-XXXXXX"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">মেমো লোগো</label>
              <LogoPicker
                value={form.logo}
                onChange={(v) => set("logo", v)}
                maxSide={400}
                maxHeight={300}
                hint="PNG / JPG / WebP — স্বয়ংক্রিয়ভাবে ছোট করা হবে (≤150KB)। লোগো না দিলে মেমোতে কিছু দেখাবে না।"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">লোগোর অবস্থান</label>
              <div className="flex gap-4 text-sm">
                {[
                  ["left", "উপরে বামে (Top-left)"],
                  ["right", "উপরে ডানে (Top-right)"],
                ].map(([v, l]) => (
                  <label key={v} className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" name="logoPosition" checked={form.logoPosition === v} onChange={() => set("logoPosition", v)} />
                    {l}
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div>
            <p className="text-sm font-semibold text-slate-700 mb-1">প্রিভিউ (সব মেমো / ভাউচারে এই হেডার)</p>
            <div className="border border-gray-200 rounded bg-white p-4 overflow-x-auto">
              <style>{PRINT_DOC_CSS}</style>
              <div className="pd-sheet" style={{ "--pd-accent": "#0f172a" }} dangerouslySetInnerHTML={{ __html: previewHtml }} />
            </div>
          </div>

          <div className="flex gap-2 flex-wrap">
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded bg-[#00a65a] text-white hover:bg-[#008d4c] disabled:opacity-60"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} সংরক্ষণ (Save)
            </button>
            {saved && (
              <button
                type="button"
                onClick={reset}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded border border-gray-300 text-gray-700 hover:bg-gray-50"
              >
                <RotateCcw className="w-4 h-4" /> ডিফল্টে ফেরত (Reset)
              </button>
            )}
          </div>
      </>
    </div>
  );
}

function AppBrandingTab() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ appName: "", appTagline: "", logo: "" });
  useEffect(() => {
    api
      .get("/settings/branding")
      .then((res) => {
        const d = res.data?.data || {};
        setForm({ appName: d.appName || "", appTagline: d.appTagline || "", logo: d.logo || "" });
      })
      .catch(() => toast.error("ব্র্যান্ডিং লোড হয়নি"))
      .finally(() => setLoading(false));
  }, []);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const save = async () => {
    setSaving(true);
    try {
      const res = await api.put("/settings/branding", form);
      setAppBranding(res.data?.data || form);
      toast.success("অ্যাপ ব্র্যান্ডিং সংরক্ষিত (Saved)");
    } catch (err) {
      toast.error(err.response?.data?.message || "সংরক্ষণ ব্যর্থ");
    } finally {
      setSaving(false);
    }
  };
  if (loading) {
    return (
      <div className="py-16 flex justify-center text-gray-400">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }
  const name = form.appName.trim() || DEFAULT_APP_BRANDING.appName;
  const tag = form.appTagline.trim() || "POULTRY & MEDICINE ERP";
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-1">অ্যাপের নাম (App name)</label>
          <input className={inputCls} value={form.appName} onChange={(e) => set("appName", e.target.value)} maxLength={60} placeholder="Billing Book" />
        </div>
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-1">বিবরণ (Description)</label>
          <input
            className={inputCls}
            value={form.appTagline}
            onChange={(e) => set("appTagline", e.target.value)}
            maxLength={80}
            placeholder="POULTRY & MEDICINE ERP"
          />
        </div>
      </div>
      <p className="text-xs text-gray-500 -mt-3">খালি রাখলে ডিফল্ট নাম / বিবরণ দেখাবে।</p>
      <div>
        <label className="block text-sm font-semibold text-slate-700 mb-1">অ্যাপ লোগো (Sidebar + Login)</label>
        <LogoPicker value={form.logo} onChange={(v) => set("logo", v)} maxSide={256} hint="PNG / JPG / WebP — স্বয়ংক্রিয়ভাবে ছোট করা হবে। না দিলে ‘BB’ দেখাবে।" />
      </div>
      <div>
        <p className="text-sm font-semibold text-slate-700 mb-1">প্রিভিউ (Sidebar)</p>
        <div className="inline-flex items-center gap-3 px-4 h-16 rounded bg-[#1a2226] max-w-full">
          <div className="flex items-center justify-center w-10 h-10 rounded bg-[#3c8dbc] text-white font-bold text-lg overflow-hidden shrink-0">
            {form.logo ? <img src={form.logo} alt="" className="w-full h-full object-contain bg-white" /> : "BB"}
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-bold text-base text-white truncate">{name}</span>
            <span className="text-xs text-sky-400 font-semibold uppercase tracking-wider truncate">{tag}</span>
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={save}
        disabled={saving}
        className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded bg-[#00a65a] text-white hover:bg-[#008d4c] disabled:opacity-60"
      >
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} সংরক্ষণ (Save)
      </button>
    </div>
  );
}

export default function BrandingMemoSettingsPage() {
  const [tab, setTab] = useState("memo");
  const tabs = [
    ["memo", "মেমো সেটিংস (Memo)", FileText],
    ["app", "অ্যাপ ব্র্যান্ডিং (App)", Palette],
  ];
  return (
    <div className="max-w-5xl mx-auto">
      <div className="mb-4">
        <h1 className="text-xl font-bold text-slate-800">মেমো ও ব্র্যান্ডিং সেটিংস</h1>
        <p className="text-xs text-gray-500">শুধুমাত্র সুপার অ্যাডমিন (Super Admin only)</p>
      </div>
      <div className="bg-white rounded border border-gray-200 shadow-xs">
        <ScrollTabs className="border-b border-gray-200">
          {tabs.map(([k, l, Icon]) => (
            <button
              key={k}
              type="button"
              data-active={tab === k}
              onClick={() => setTab(k)}
              className={`inline-flex items-center gap-1.5 px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 -mb-px ${
                tab === k ? "border-[#3c8dbc] text-[#3c8dbc]" : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              <Icon className="w-4 h-4" /> {l}
            </button>
          ))}
        </ScrollTabs>
        <div className="p-4 sm:p-6">{tab === "memo" ? <MemoTab /> : <AppBrandingTab />}</div>
      </div>
    </div>
  );
}

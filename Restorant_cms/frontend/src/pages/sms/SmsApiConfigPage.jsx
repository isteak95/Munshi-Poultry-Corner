import React, { useState, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchSmsConfig,
  updateSmsConfig,
  testSmsApi,
} from "../../store/slices/settingsSlice.js";
import toast from "react-hot-toast";
import {
  Sliders,
  Globe,
  Save,
  Send,
  CheckCircle,
  ShieldCheck,
  Key,
  Smartphone,
  Info,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Eye,
  EyeOff,
} from "lucide-react";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";

const BD_GATEWAY_PRESETS = {
  BulkSMSBD: {
    name: "BulkSMSBD",
    url: "https://api.bulksmsbd.net/smsapi",
    method: "POST",
    mobileParam: "number",
    messageParam: "message",
    note: "বাংলাদেশে সবচেয়ে জনপ্রিয় বাল্ক এসএমএস গেটওয়ে।",
  },
  Greenweb: {
    name: "Greenweb SMS",
    url: "http://api.greenweb.com.bd/api.php",
    method: "POST",
    mobileParam: "to",
    messageParam: "message",
    note: "গ্রীনওয়েব বিডি গেটওয়ে (Greenweb BD API)।",
  },
  MimSMS: {
    name: "MimSMS",
    url: "https://api.mimsms.com/api/v3/send-sms",
    method: "POST",
    mobileParam: "contacts",
    messageParam: "msg",
    note: "মিম এসএমএস ও ভয়েস প্ল্যাটফর্ম।",
  },
  AlphaSMS: {
    name: "Alpha Net SMS",
    url: "https://api.sms.net.bd/sendsms",
    method: "POST",
    mobileParam: "to",
    messageParam: "msg",
    note: "Alpha Net / SMS.NET.BD Gateway.",
  },
  Custom: {
    name: "Custom HTTP API",
    url: "https://your-custom-sms-gateway.com/api/send",
    method: "POST",
    mobileParam: "mobile",
    messageParam: "message",
    note: "যেকোনো কাস্টম HTTP/POST এসএমএস এপিআই এন্ডপয়েন্ট।",
  },
};

export default function SmsApiConfigPage() {
  const dispatch = useDispatch();
  const { smsConfig, smsLoading } = useSelector((state) => state.settings);

  const [provider, setProvider] = useState("BulkSMSBD");
  const [apiUrl, setApiUrl] = useState("https://api.bulksmsbd.net/smsapi");
  const [apiKey, setApiKey] = useState("");
  const [senderId, setSenderId] = useState("");
  const [method, setMethod] = useState("POST");
  const [isSimulation, setIsSimulation] = useState(true);
  const [isActive, setIsActive] = useState(true);

  const [showApiKey, setShowApiKey] = useState(false);
  const [saving, setSaving] = useState(false);

  // Test SMS Modal
  const [showTestModal, setShowTestModal] = useState(false);
  const [testMobile, setTestMobile] = useState("");
  const [testMessage, setTestMessage] = useState(
    "টেস্ট মেসেজ: আপনার এসএমএস গেটওয়ে সফলভাবে কনফিগার হয়েছে! - Bismillah Poultry & Feed"
  );
  const [testSending, setTestSending] = useState(false);

  useEffect(() => {
    dispatch(fetchSmsConfig());
  }, [dispatch]);

  useEffect(() => {
    if (smsConfig) {
      setProvider(smsConfig.activeProvider || "BulkSMSBD");
      setApiUrl(
        smsConfig.apiUrl ||
        smsConfig.httpGateway?.url ||
        "https://api.bulksmsbd.net/smsapi"
      );
      setApiKey(smsConfig.apiKey || "");
      setSenderId(smsConfig.senderId || "");
      setMethod(smsConfig.httpGateway?.method || "POST");
      setIsSimulation(smsConfig.isSimulation !== false);
      setIsActive(smsConfig.isActive !== false);
    }
  }, [smsConfig]);

  const handleProviderPresetChange = (presetKey) => {
    setProvider(presetKey);
    const preset = BD_GATEWAY_PRESETS[presetKey];
    if (preset) {
      setApiUrl(preset.url);
      setMethod(preset.method);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await dispatch(
        updateSmsConfig({
          activeProvider: provider,
          apiUrl: apiUrl.trim(),
          apiKey: apiKey.trim(),
          senderId: senderId.trim(),
          isSimulation,
          isActive,
          httpGateway: {
            url: apiUrl.trim(),
            method,
            mobileParam:
              BD_GATEWAY_PRESETS[provider]?.mobileParam || "number",
            messageParam:
              BD_GATEWAY_PRESETS[provider]?.messageParam || "message",
            customParams:
              provider === "AlphaSMS"
                ? (senderId.trim()
                  ? `sender_id=${encodeURIComponent(senderId.trim())}`
                  : "")
                : `api_key=${apiKey.trim()}&senderid=${senderId.trim()}`,
          },
        })
      ).unwrap();
      toast.success("এসএমএস গেটওয়ে কনফিগারেশন সফলভাবে সংরক্ষিত হয়েছে!");
    } catch (err) {
      toast.error(err || "কনফিগারেশন সংরক্ষণ করতে ব্যর্থ হয়েছে");
    } finally {
      setSaving(false);
    }
  };

  const handleSendTestSms = async (e) => {
    e.preventDefault();
    if (!testMobile.trim()) {
      toast.error("পরীক্ষামূলক মোবাইল নম্বর প্রদান করুন");
      return;
    }

    setTestSending(true);
    try {
      const res = await dispatch(
        testSmsApi({
          mobile: testMobile.trim(),
          message: testMessage.trim(),
        })
      ).unwrap();

      const status = res?.status || "Sent";
      if (status.includes("Simulated")) {
        toast.success(
          "টেস্ট এসএমএস সিমুলেশন মোডে সফলভাবে এক্সিকিউট ও লগ হয়েছে!"
        );
      } else {
        toast.success("টেস্ট এসএমএস সরাসরি নম্বরে প্রেরণ করা হয়েছে!");
      }
      setShowTestModal(false);
      setTestMobile("");
    } catch (err) {
      toast.error(err || "টেস্ট এসএমএস পাঠাতে ব্যর্থ হয়েছে");
    } finally {
      setTestSending(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <ERPPageHeader
        title="SMS Gateway API Configuration (এসএমএস গেটওয়ে কনফিগারেশন)"
        subtitle="বাংলাদেশের বাল্ক এসএমএস গেটওয়ে (BulkSMSBD, Greenweb, MimSMS) সংযুক্ত করুন"
        icon={Sliders}
        breadcrumbs={[
          { label: "Dashboard", href: "/" },
          { label: "Messaging / SMS", href: "/sms/send" },
          { label: "SMS Gateway API" },
        ]}
        actionButton={
          <button
            type="button"
            onClick={() => setShowTestModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#00a2d3] hover:bg-[#008cb8] text-white text-xs font-semibold rounded shadow-sm transition"
          >
            <Send className="w-3.5 h-3.5" />
            টেস্ট মেসেজ পাঠান (Send Test SMS)
          </button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Main Settings Form (2 cols) */}
        <div className="lg:col-span-2 bg-white border border-gray-200 rounded shadow-sm overflow-hidden">
          <div className="px-5 py-3 border-b border-gray-200 bg-gray-50 flex items-center justify-between">
            <h2 className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#00a2d3]" />
              বাংলাদেশি এসএমএস গেটওয়ে প্রোভাইডার সেটিংস
            </h2>
            <span className="text-[11px] text-gray-500 font-mono">
              HTTP POST/GET API Engine
            </span>
          </div>

          <form onSubmit={handleSave} noValidate className="p-5 space-y-4">
            {/* Quick Provider Preset Picker */}
            <div>
              <label className="block text-xs font-bold text-gray-800 mb-1.5">
                জনপ্রিয় গেটওয়ে প্রিসেট (Select Gateway Provider):
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {Object.keys(BD_GATEWAY_PRESETS).map((key) => {
                  const isSelected = provider === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleProviderPresetChange(key)}
                      className={`p-2 rounded text-left border transition text-xs ${isSelected
                        ? "border-[#00a2d3] bg-cyan-50/50 text-[#007b99] font-bold shadow-xs"
                        : "border-gray-200 hover:border-gray-300 text-gray-700 bg-white"
                        }`}
                    >
                      <div className="flex items-center justify-between">
                        <span>{BD_GATEWAY_PRESETS[key].name}</span>
                        {isSelected && (
                          <CheckCircle className="w-3.5 h-3.5 text-[#00a2d3]" />
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Provider Note */}
            {BD_GATEWAY_PRESETS[provider]?.note && (
              <div className="p-2.5 bg-blue-50/60 rounded border border-blue-200 flex items-start gap-2 text-xs text-blue-900">
                <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <span>{BD_GATEWAY_PRESETS[provider].note}</span>
              </div>
            )}

            {/* Gateway API URL */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                গেটওয়ে এপিআই ইউআরএল (Gateway API URL) <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={apiUrl}
                onChange={(e) => setApiUrl(e.target.value)}
                placeholder="https://api.bulksmsbd.net/smsapi"
                className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 font-mono"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* API Key / Token */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  এপিআই কি / টোকেন (API Key / Token)
                </label>
                <div className="relative">
                  <input
                    type={showApiKey ? "text" : "password"}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="আপনার প্রোভাইডার থেকে প্রাপ্ত API Key দিন"
                    className="w-full pl-3 pr-9 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    className="absolute right-2.5 top-2.5 text-gray-400 hover:text-gray-600 transition"
                  >
                    {showApiKey ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Sender ID / Masking */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  সেন্ডার আইডি / মাস্কিং নাম (Sender ID / Masking)
                </label>
                <input
                  type="text"
                  value={senderId}
                  onChange={(e) => setSenderId(e.target.value)}
                  placeholder="যেমন: 8809612... বা দোকানের নাম"
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 font-mono"
                />
              </div>
            </div>

            {/* HTTP Method & Simulation Mode */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  রিকোয়েস্ট মেথড (HTTP Method)
                </label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 bg-white font-mono"
                >
                  <option value="POST">POST (স্ট্যান্ডার্ড)</option>
                  <option value="GET">GET (ইউআরএল প্যারামিটার)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  সিমুলেশন ও সেফ মোড (Simulation / Demo Mode)
                </label>
                <div className="flex items-center justify-between p-2 bg-slate-50 border border-slate-200 rounded">
                  <span className="text-xs text-slate-700 font-medium">
                    {isSimulation
                      ? "সিমুলেশন চালু (ব্যালেন্স কাটবে না)"
                      : "লাইভ সেন্ডিং চালু (পেইড ব্যালেন্স)"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsSimulation(!isSimulation)}
                    className="text-[#00a2d3] hover:text-[#008cb8] transition"
                  >
                    {isSimulation ? (
                      <ToggleRight className="w-7 h-7 text-[#00a2d3]" />
                    ) : (
                      <ToggleLeft className="w-7 h-7 text-slate-400" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Save Button */}
            <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
              <span className="text-[11px] text-gray-500">
                সেটিংস সংরক্ষণ করার পর টেস্ট এসএমএস পাঠিয়ে যাচাই করুন
              </span>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-[#00a2d3] hover:bg-[#008cb8] rounded shadow-sm transition disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? "সংরক্ষণ হচ্ছে..." : "কনফিগারেশন সংরক্ষণ করুন (Save Config)"}
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: Safe Fallback & Guidelines (1 col) */}
        <div className="space-y-4">
          <div className="bg-white border border-gray-200 rounded shadow-sm p-4 space-y-3">
            <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5 border-b border-gray-100 pb-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              নিরাপদ সিমুলেশন গ্যারান্টি (Safe Fallback)
            </h3>
            <p className="text-xs text-gray-600 leading-relaxed">
              আপনার কাছে এখনও পেইড এসএমএস ব্যালেন্স বা API Key না থাকলেও সফটওয়্যার কখনোই ক্র্যাশ করবে না:
            </p>
            <ul className="space-y-2 text-xs text-gray-700">
              <li className="flex items-start gap-1.5">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  <strong>অটো লগিং:</strong> প্রতিটি এসএমএস{" "}
                  <code className="font-mono text-blue-700">Simulated (Logged)</code>{" "}
                  হিসেবে সংরক্ষিত হবে।
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  <strong>ইনভয়েস সেভ নির্বিঘ্ন:</strong> বিক্রয় করার সময় "Send SMS" চেকবক্স টিক দেওয়া থাকলে কোনো ত্রুটি ছাড়াই মেমো সেভ হবে।
                </span>
              </li>
              <li className="flex items-start gap-1.5">
                <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  <strong>বাংলা নোটিফিকেশন:</strong> স্ক্রিনে গ্রিন সাকসেস টোস্ট আসবে।
                </span>
              </li>
            </ul>
          </div>

          <div className="bg-white border border-gray-200 rounded shadow-sm p-4 space-y-2">
            <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5 border-b border-gray-100 pb-2">
              <Smartphone className="w-4 h-4 text-blue-600" />
              টেস্ট এসএমএস সুবিধা
            </h3>
            <p className="text-xs text-gray-600">
              উপরে <strong>"টেস্ট মেসেজ পাঠান"</strong> বাটনে ক্লিক করে যেকোনো বাংলালিংক, গ্রামীণফোন, রবি বা এয়ারটেল নম্বরে টেস্ট এসএমএস পাঠাতে পারবেন।
            </p>
          </div>
        </div>
      </div>

      {/* Test SMS Modal */}
      {showTestModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-3.5 border-b border-gray-200 bg-gray-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-800 flex items-center gap-2">
                <Send className="w-4 h-4 text-[#00a2d3]" />
                টেস্ট এসএমএস পাঠান (Send Test SMS)
              </h3>
              <button
                type="button"
                onClick={() => setShowTestModal(false)}
                className="text-gray-400 hover:text-gray-600"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSendTestSms} noValidate className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  মোবাইল নম্বর <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={testMobile}
                  onChange={(e) => setTestMobile(e.target.value)}
                  placeholder="01711000000"
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 font-mono"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  টেস্ট বার্তা (Test Message)
                </label>
                <textarea
                  rows={3}
                  value={testMessage}
                  onChange={(e) => setTestMessage(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 font-sans"
                />
              </div>

              <div className="pt-2 border-t border-gray-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowTestModal(false)}
                  className="px-3.5 py-1.5 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={testSending}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold text-white bg-[#00a2d3] hover:bg-[#008cb8] rounded shadow-sm transition disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {testSending ? "পাঠানো হচ্ছে..." : "টেস্ট এসএমএস পাঠান"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

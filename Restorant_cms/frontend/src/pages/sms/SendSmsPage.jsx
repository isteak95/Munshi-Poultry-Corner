import React, { useState, useEffect, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchSmsTemplates,
  sendSmsMessage,
  fetchSmsLogs,
  deleteSmsLog,
} from "../../store/slices/settingsSlice.js";
import { fetchCustomers, fetchSuppliers } from "../../store/slices/partySlice.js";
import { usePermissions } from "../../hooks/usePermissions.js";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import {
  Send,
  MessageSquare,
  RotateCcw,
  UserCheck,
  CheckCircle,
  FileText,
  Clock,
  Sparkles,
  Users,
  User,
  Phone,
  Trash2,
  RefreshCw,
  Search,
  AlertCircle,
} from "lucide-react";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";

export default function SendSmsPage() {
  const dispatch = useDispatch();
  const { can, hasPermission } = usePermissions();
  const { smsTemplates, smsLogs, smsLoading } = useSelector(
    (state) => state.settings
  );
  const { customers, suppliers } = useSelector((state) => state.party);
  const { activeBusiness } = useSelector((state) => state.business);

  const rawCustomers = Array.isArray(customers)
    ? customers
    : customers?.customers || [];
  const rawSuppliers = Array.isArray(suppliers)
    ? suppliers
    : suppliers?.suppliers || [];
  const rawTemplates = Array.isArray(smsTemplates) ? smsTemplates : [];
  const rawLogs = Array.isArray(smsLogs) ? smsLogs : [];

  // Recipient Modes: 'due_customers' | 'single' | 'custom'
  const [recipientMode, setRecipientMode] = useState("due_customers");

  // Due Customers selection
  const [selectedDueCustomerIds, setSelectedDueCustomerIds] = useState(new Set());
  const [dueSearchQuery, setDueSearchQuery] = useState("");

  // Single Contact selection
  const [singlePartyType, setSinglePartyType] = useState("Customer"); // 'Customer' | 'Supplier'
  const [singlePartyId, setSinglePartyId] = useState("");
  const [singleRecipientName, setSingleRecipientName] = useState("");
  const [singleMobile, setSingleMobile] = useState("");
  const [singleCurrentDue, setSingleCurrentDue] = useState(0);

  // Custom Phone Numbers
  const [customNumbers, setCustomNumbers] = useState("");
  const [customRecipientName, setCustomRecipientName] = useState("");

  // Message & Template
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    dispatch(fetchSmsTemplates());
    dispatch(fetchSmsLogs({ businessType: activeBusiness }));
    dispatch(fetchCustomers({ businessType: activeBusiness }));
    dispatch(fetchSuppliers({ businessType: activeBusiness }));
  }, [dispatch, activeBusiness]);

  // Filter customers with Due > 0
  const dueCustomers = useMemo(() => {
    return rawCustomers
      .map((c) => {
        const due = (Number(c.salesDue) || 0) + (Number(c.openingBalance) || 0);
        return {
          ...c,
          totalDue: Math.max(0, due),
          name: c.customerName || c.name || "গ্রাহক",
        };
      })
      .filter((c) => c.totalDue > 0);
  }, [rawCustomers]);

  // Filtered due customers by search
  const filteredDueCustomers = useMemo(() => {
    if (!dueSearchQuery.trim()) return dueCustomers;
    const q = dueSearchQuery.toLowerCase().trim();
    return dueCustomers.filter(
      (c) =>
        c.name?.toLowerCase().includes(q) ||
        c.mobile?.toLowerCase().includes(q) ||
        c.customerCode?.toLowerCase().includes(q)
    );
  }, [dueCustomers, dueSearchQuery]);

  // Auto-fill template content
  const handleTemplateSelect = (templateId) => {
    setSelectedTemplateId(templateId);
    if (!templateId) return;

    const tpl = rawTemplates.find((t) => t._id === templateId);
    if (tpl) {
      setMessage(tpl.content || "");
    }
  };

  // Due Customers: Select All / Deselect All
  const handleToggleSelectAllDue = () => {
    if (selectedDueCustomerIds.size === filteredDueCustomers.length) {
      setSelectedDueCustomerIds(new Set());
    } else {
      const allIds = new Set(filteredDueCustomers.map((c) => c._id));
      setSelectedDueCustomerIds(allIds);
    }
  };

  const handleToggleDueCustomer = (id) => {
    const updated = new Set(selectedDueCustomerIds);
    if (updated.has(id)) {
      updated.delete(id);
    } else {
      updated.add(id);
    }
    setSelectedDueCustomerIds(updated);
  };

  // Single Party Selector
  const handleSinglePartySelect = (id) => {
    setSinglePartyId(id);
    if (!id) {
      setSingleRecipientName("");
      setSingleMobile("");
      setSingleCurrentDue(0);
      return;
    }

    if (singlePartyType === "Customer") {
      const c = rawCustomers.find((item) => item._id === id);
      if (c) {
        setSingleRecipientName(c.customerName || c.name || "");
        setSingleMobile(c.mobile || "");
        const due = (Number(c.salesDue) || 0) + (Number(c.openingBalance) || 0);
        setSingleCurrentDue(Math.max(0, due));
      }
    } else {
      const s = rawSuppliers.find((item) => item._id === id);
      if (s) {
        setSingleRecipientName(s.supplierName || s.name || "");
        setSingleMobile(s.mobile || "");
        const due = (Number(s.purchaseDue) || 0) + (Number(s.openingBalance) || 0);
        setSingleCurrentDue(Math.max(0, due));
      }
    }
  };

  // Clear Form
  const handleClear = () => {
    setSelectedDueCustomerIds(new Set());
    setSinglePartyId("");
    setSingleRecipientName("");
    setSingleMobile("");
    setSingleCurrentDue(0);
    setCustomNumbers("");
    setCustomRecipientName("");
    setMessage("");
    setSelectedTemplateId("");
  };

  // Send SMS Handler
  const handleSend = async (e) => {
    e.preventDefault();
    if (!message.trim()) {
      toast.error("এসএমএস বার্তা লিখুন (Message content is required)");
      return;
    }

    setSending(true);
    try {
      if (recipientMode === "due_customers") {
        if (selectedDueCustomerIds.size === 0) {
          toast.error("অনুগ্রহ করে অন্তত একজন বকেয়া গ্রাহক সিলেক্ট করুন");
          setSending(false);
          return;
        }

        const selectedList = dueCustomers
          .filter((c) => selectedDueCustomerIds.has(c._id))
          .map((c) => ({
            recipientType: "Customer",
            recipientId: c._id,
            name: c.name,
            customerName: c.name,
            mobile: c.mobile,
            totalDue: c.totalDue,
            businessType: c.businessType || activeBusiness || "poultry",
          }));

        const res = await dispatch(
          sendSmsMessage({
            recipients: selectedList,
            message: message.trim(),
            businessType: activeBusiness !== "all" ? activeBusiness : "poultry",
          })
        ).unwrap();

        const count = res.count || selectedList.length;
        toast.success(
          `${count} জন বকেয়া গ্রাহকের কাছে এসএমএস সফলভাবে প্রেরণ/লগ করা হয়েছে!`
        );
        handleClear();
      } else if (recipientMode === "single") {
        if (!singleMobile.trim()) {
          toast.error("প্রাপকের মোবাইল নাম্বার প্রদান করুন");
          setSending(false);
          return;
        }

        await dispatch(
          sendSmsMessage({
            recipientType: singlePartyType,
            recipientId: singlePartyId || null,
            recipientName: singleRecipientName.trim(),
            mobile: singleMobile.trim(),
            message: message.trim(),
            businessType: activeBusiness !== "all" ? activeBusiness : "poultry",
          })
        ).unwrap();

        toast.success("এসএমএস সফলভাবে প্রেরণ ও লগ করা হয়েছে!");
        handleClear();
      } else {
        // Custom Numbers (comma or newline separated)
        if (!customNumbers.trim()) {
          toast.error("কমপক্ষে একটি মোবাইল নম্বর লিখুন");
          setSending(false);
          return;
        }

        const numbers = customNumbers
          .split(/[\n,;]+/)
          .map((n) => n.trim())
          .filter(Boolean);

        if (numbers.length === 0) {
          toast.error("সঠিক মোবাইল নম্বর লিখুন");
          setSending(false);
          return;
        }

        if (numbers.length === 1) {
          await dispatch(
            sendSmsMessage({
              recipientType: "Custom",
              recipientName: customRecipientName.trim() || "কাস্টম প্রাপক",
              mobile: numbers[0],
              message: message.trim(),
              businessType: activeBusiness !== "all" ? activeBusiness : "poultry",
            })
          ).unwrap();
        } else {
          const bulkCustom = numbers.map((num) => ({
            recipientType: "Custom",
            recipientName: customRecipientName.trim() || "কাস্টম প্রাপক",
            mobile: num,
            businessType: activeBusiness !== "all" ? activeBusiness : "poultry",
          }));
          await dispatch(
            sendSmsMessage({
              recipients: bulkCustom,
              message: message.trim(),
              businessType: activeBusiness !== "all" ? activeBusiness : "poultry",
            })
          ).unwrap();
        }

        toast.success("কাস্টম নম্বরে এসএমএস সফলভাবে প্রেরণ করা হয়েছে!");
        handleClear();
      }

      dispatch(fetchSmsLogs({ businessType: activeBusiness }));
    } catch (err) {
      toast.error(err || "এসএমএস প্রেরণে ত্রুটি ঘটেছে");
    } finally {
      setSending(false);
    }
  };

  // Delete Log
  const handleDeleteLog = (log) => {
    Swal.fire({
      title: "আপনি কি নিশ্চিত?",
      text: "এই এসএমএস লগ রেকর্ডটি মুছে ফেলা হবে!",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "হ্যাঁ, মুছুন",
      cancelButtonText: "বাতিল",
    }).then(async (result) => {
      if (result.isConfirmed) {
        try {
          await dispatch(deleteSmsLog(log._id)).unwrap();
          toast.success("লগ মুছে ফেলা হয়েছে");
          dispatch(fetchSmsLogs({ businessType: activeBusiness }));
        } catch (err) {
          toast.error(err || "লগ মুছতে ব্যর্থ হয়েছে");
        }
      }
    });
  };

  // Resend SMS
  const handleResendLog = (log) => {
    setRecipientMode("single");
    setSinglePartyType(log.recipientType === "Supplier" ? "Supplier" : "Customer");
    setSinglePartyId(log.recipientId || "");
    setSingleRecipientName(log.recipientName || "");
    setSingleMobile(log.mobile || "");
    setMessage(log.message || "");
    window.scrollTo({ top: 0, behavior: "smooth" });
    toast.success("লগ থেকে তথ্য ফর্মটিতে কপি করা হয়েছে!");
  };

  // Character & Segment Counter
  const isUnicode = /[^\u0000-\u007f]/.test(message);
  const charLimitPerSms = isUnicode ? 70 : 160;
  const charCount = message.length;
  const smsSegments = Math.max(1, Math.ceil(charCount / charLimitPerSms));

  // Logs Table Columns
  const logColumns = [
    {
      header: "#",
      accessor: "index",
      align: "center",
      render: (_, __, idx) => idx + 1,
    },
    {
      header: "তারিখ ও সময় (Date / Time)",
      accessor: "sentAt",
      render: (row) => (
        <span className="font-mono text-gray-700 whitespace-nowrap">
          {row.sentAt ? new Date(row.sentAt).toLocaleString("en-GB") : "—"}
        </span>
      ),
    },
    {
      header: "প্রাপক (Recipient)",
      accessor: "recipientName",
      render: (row) => (
        <div>
          <span className="font-bold text-gray-900 block font-sans">
            {row.recipientName || "Valued Contact"}
          </span>
          <span className="text-[10px] text-gray-500 font-mono">
            {row.recipientType || "Customer"}
          </span>
        </div>
      ),
    },
    {
      header: "মোবাইল (Mobile)",
      accessor: "mobile",
      render: (row) => (
        <span className="font-mono font-semibold text-blue-700">{row.mobile}</span>
      ),
    },
    {
      header: "বার্তা (Message Content)",
      accessor: "message",
      render: (row) => (
        <p className="text-gray-700 max-w-md text-xs leading-relaxed font-sans line-clamp-2">
          {row.message}
        </p>
      ),
    },
    {
      header: "গেটওয়ে (Provider)",
      accessor: "provider",
      align: "center",
      render: (row) => (
        <span className="font-mono text-gray-600 font-medium text-xs">
          {row.provider || "BulkSMSBD"}
        </span>
      ),
    },
    {
      header: "স্ট্যাটাস (Status)",
      accessor: "status",
      align: "center",
      render: (row) => {
        const isSim = typeof row.status === "string" && row.status.toLowerCase().includes("simulat");
        return (
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
              isSim
                ? "bg-amber-100 text-amber-800 border border-amber-200"
                : "bg-emerald-100 text-emerald-800 border border-emerald-200"
            }`}
          >
            <CheckCircle className="w-3 h-3" />
            {isSim ? "Simulated (Logged)" : row.status || "Sent"}
          </span>
        );
      },
    },
    {
      header: "অ্যাকশন (Actions)",
      accessor: "actions",
      align: "center",
      render: (row) => {
        const canSend = can("sms", "send") || hasPermission("sms.send");
        const canDelete = hasPermission("sms.delete");

        if (!canSend && !canDelete) {
          return <span className="text-gray-400 text-xs italic">—</span>;
        }

        return (
          <div className="flex items-center justify-center gap-1.5">
            {canSend && (
              <button
                type="button"
                onClick={() => handleResendLog(row)}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded transition"
                title="Resend / Copy to Compose"
              >
                <RefreshCw className="w-3 h-3" /> পুনরায় পাঠান
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => handleDeleteLog(row)}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded transition"
                title="Delete Log"
              >
                <Trash2 className="w-3 h-3" /> ডিলিট
              </button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <ERPPageHeader
        title="Send SMS (এসএমএস পাঠান)"
        subtitle="বকেয়া তাগাদা, পেমেন্ট কনফার্মেশন ও অফার বার্তা সরাসরি খামারিদের মোবাইলে পাঠান"
        icon={MessageSquare}
        breadcrumbs={[
          { label: "Dashboard", href: "/" },
          { label: "Messaging / SMS", href: "/sms/send" },
          { label: "Send SMS" },
        ]}
      />

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Left Column: Form & Recipient Selector (2 cols) */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white border border-gray-200 rounded shadow-sm overflow-hidden">
            {/* Mode Tabs Header */}
            <div className="p-3 bg-gray-50 border-b border-gray-200 flex flex-wrap gap-2 items-center justify-between">
              <span className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
                <Users className="w-4 h-4 text-[#00a2d3]" />
                প্রাপক নির্বাচন (Select Recipient Mode):
              </span>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setRecipientMode("due_customers")}
                  className={`px-3 py-1.5 text-xs font-semibold rounded transition flex items-center gap-1.5 ${
                    recipientMode === "due_customers"
                      ? "bg-[#00a2d3] text-white shadow-xs"
                      : "bg-white text-gray-700 border border-gray-300 hover:bg-gray-100"
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  বকেয়া গ্রাহক তালিকা ({dueCustomers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setRecipientMode("single")}
                  className={`px-3 py-1.5 text-xs font-semibold rounded transition flex items-center gap-1.5 ${
                    recipientMode === "single"
                      ? "bg-[#00a2d3] text-white shadow-xs"
                      : "bg-white text-gray-700 border border-gray-300 hover:bg-gray-100"
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  একক গ্রাহক / মহাজন
                </button>
                <button
                  type="button"
                  onClick={() => setRecipientMode("custom")}
                  className={`px-3 py-1.5 text-xs font-semibold rounded transition flex items-center gap-1.5 ${
                    recipientMode === "custom"
                      ? "bg-[#00a2d3] text-white shadow-xs"
                      : "bg-white text-gray-700 border border-gray-300 hover:bg-gray-100"
                  }`}
                >
                  <Phone className="w-3.5 h-3.5" />
                  ম্যানুয়াল / কাস্টম নাম্বার
                </button>
              </div>
            </div>

            <form onSubmit={handleSend} noValidate className="p-5 space-y-4">
              {/* TAB 1: Due Customers Table Picker */}
              {recipientMode === "due_customers" && (
                <div className="space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-amber-50/70 p-3 rounded border border-amber-200">
                    <div>
                      <h4 className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                        <Sparkles className="w-4 h-4 text-amber-600" />
                        বকেয়া খামারি তালিকা (Customers with Due &gt; 0)
                      </h4>
                      <p className="text-[11px] text-amber-800">
                        যাদের বকেয়া রয়েছে তাদেরকে এক ক্লিকে সিলেক্ট করে স্বয়ংক্রিয় বকেয়া তাগাদা এসএমএস পাঠান
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold font-mono text-blue-800 bg-blue-100 px-2 py-0.5 rounded">
                        সিলেক্টেড: {selectedDueCustomerIds.size} জন
                      </span>
                    </div>
                  </div>

                  {/* Search & Select All Toolbar */}
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-2.5" />
                      <input
                        type="text"
                        value={dueSearchQuery}
                        onChange={(e) => setDueSearchQuery(e.target.value)}
                        placeholder="নাম বা মোবাইল নম্বর দিয়ে খুঁজুন..."
                        className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 bg-white"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleToggleSelectAllDue}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded transition whitespace-nowrap"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-blue-600" />
                      {selectedDueCustomerIds.size === filteredDueCustomers.length &&
                      filteredDueCustomers.length > 0
                        ? "সব আনসিলেক্ট করুন"
                        : "সবাইকে সিলেক্ট করুন (Select All)"}
                    </button>
                  </div>

                  {/* Due Customer Mini-Table */}
                  <div className="max-h-56 overflow-y-auto border border-gray-200 rounded divide-y divide-gray-100 bg-white text-xs">
                    {filteredDueCustomers.length === 0 ? (
                      <div className="p-4 text-center text-gray-400">
                        কোনো বকেয়া গ্রাহক পাওয়া যায়নি।
                      </div>
                    ) : (
                      filteredDueCustomers.map((cust) => {
                        const isChecked = selectedDueCustomerIds.has(cust._id);
                        return (
                          <div
                            key={cust._id}
                            onClick={() => handleToggleDueCustomer(cust._id)}
                            className={`p-2.5 flex items-center justify-between hover:bg-blue-50/50 cursor-pointer transition ${
                              isChecked ? "bg-blue-50/70" : ""
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => handleToggleDueCustomer(cust._id)}
                                className="w-4 h-4 text-[#00a2d3] rounded border-gray-300 focus:ring-[#00a2d3]"
                              />
                              <div>
                                <span className="font-bold text-gray-900 block">
                                  {cust.name}
                                </span>
                                <span className="text-[11px] text-gray-500 font-mono">
                                  {cust.mobile || "নম্বর নেই"}
                                </span>
                              </div>
                            </div>
                            <div className="text-right">
                              <span className="font-mono font-bold text-rose-600 text-xs block">
                                ৳ {cust.totalDue.toLocaleString("en-IN")}
                              </span>
                              <span className="text-[10px] text-gray-400">
                                বকেয়া পরিমাণ
                              </span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: Single Contact */}
              {recipientMode === "single" && (
                <div className="space-y-3 bg-slate-50/80 p-3.5 rounded border border-slate-200">
                  <div className="flex items-center gap-4">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-800 cursor-pointer">
                      <input
                        type="radio"
                        name="singleType"
                        value="Customer"
                        checked={singlePartyType === "Customer"}
                        onChange={() => {
                          setSinglePartyType("Customer");
                          setSinglePartyId("");
                          setSingleRecipientName("");
                          setSingleMobile("");
                          setSingleCurrentDue(0);
                        }}
                        className="text-[#00a2d3] focus:ring-[#00a2d3]"
                      />
                      গ্রাহক (Customer)
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-800 cursor-pointer">
                      <input
                        type="radio"
                        name="singleType"
                        value="Supplier"
                        checked={singlePartyType === "Supplier"}
                        onChange={() => {
                          setSinglePartyType("Supplier");
                          setSinglePartyId("");
                          setSingleRecipientName("");
                          setSingleMobile("");
                          setSingleCurrentDue(0);
                        }}
                        className="text-[#00a2d3] focus:ring-[#00a2d3]"
                      />
                      মহাজন / সাপ্লায়ার (Supplier)
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        তালিকা থেকে নির্বাচন করুন
                      </label>
                      <select
                        value={singlePartyId}
                        onChange={(e) => handleSinglePartySelect(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 bg-white"
                      >
                        <option value="">-- {singlePartyType} নির্বাচন করুন --</option>
                        {(singlePartyType === "Customer"
                          ? rawCustomers
                          : rawSuppliers
                        ).map((p) => {
                          const name = p.customerName || p.supplierName || p.name;
                          return (
                            <option key={p._id} value={p._id}>
                              {name} {p.mobile ? `(${p.mobile})` : ""}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        মোবাইল নম্বর <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        value={singleMobile}
                        onChange={(e) => setSingleMobile(e.target.value)}
                        placeholder="01711000000"
                        className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 font-mono"
                        required
                      />
                    </div>
                  </div>

                  {singleCurrentDue > 0 && (
                    <div className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-3 py-1.5 rounded flex items-center justify-between">
                      <span>নির্বাচিত ব্যক্তির বর্তমান মোট বকেয়া:</span>
                      <span className="font-mono font-bold text-sm">
                        ৳ {singleCurrentDue.toLocaleString("en-IN")}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: Custom Numbers */}
              {recipientMode === "custom" && (
                <div className="space-y-3 bg-slate-50/80 p-3.5 rounded border border-slate-200">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      মোবাইল নম্বর লিখুন (কমা দিয়ে একাধিক নম্বর দিন) <span className="text-rose-500">*</span>
                    </label>
                    <textarea
                      rows={2}
                      value={customNumbers}
                      onChange={(e) => setCustomNumbers(e.target.value)}
                      placeholder="01711000000, 01811000000, 01911000000"
                      className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 font-mono"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      গ্রাহক / প্রাপকের নাম (ঐচ্ছিক)
                    </label>
                    <input
                      type="text"
                      value={customRecipientName}
                      onChange={(e) => setCustomRecipientName(e.target.value)}
                      placeholder="যেমন: হাজী খামারি ভাই"
                      className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </div>
              )}

              {/* Template Select Dropdown */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  সংরক্ষিত টেমপ্লেট নির্বাচন করুন (Select Template to Pre-fill)
                </label>
                <select
                  value={selectedTemplateId}
                  onChange={(e) => handleTemplateSelect(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 bg-white"
                >
                  <option value="">-- টেমপ্লেট বেছে নিন (Choose Template) --</option>
                  {rawTemplates.map((tpl) => (
                    <option key={tpl._id} value={tpl._id}>
                      {tpl.templateName}
                    </option>
                  ))}
                </select>
              </div>

              {/* Message Body */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-gray-700">
                    এসএমএস বার্তা (Message Text) <span className="text-rose-500">*</span>
                  </label>
                  <span className="text-xs text-gray-500 font-mono">
                    {charCount} Characters | {smsSegments} SMS ({isUnicode ? "বাংলা/ইউনিকোড" : "GSM"})
                  </span>
                </div>
                <textarea
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="প্রিয় {customer_name}, আমাদের দোকানে আপনার বর্তমান মোট বকেয়া ৳{total_due}। অনুগ্রহ করে দ্রুত বকেয়া পরিশোধ করার অনুরোধ করা হলো। - {shop_name}"
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 font-sans leading-relaxed"
                  required
                />
              </div>

              {/* Action Buttons */}
              <div className="pt-2 border-t border-gray-100 flex items-center justify-between">
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> রিসেট / ক্লিয়ার (Clear)
                </button>

                {(can("sms", "send") || hasPermission("sms.send")) ? (
                  <button
                    type="submit"
                    disabled={sending}
                    className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold text-white bg-[#00a2d3] hover:bg-[#008cb8] rounded shadow-sm transition disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sending
                      ? "বার্তা পাঠানো হচ্ছে..."
                      : recipientMode === "due_customers"
                      ? `এসএমএস পাঠান (${selectedDueCustomerIds.size} জন গ্রাহক)`
                      : "এসএমএস পাঠান (Send SMS)"}
                  </button>
                ) : (
                  <span className="text-xs text-rose-600 font-semibold bg-rose-50 px-3 py-1.5 rounded border border-rose-200">
                    এসএমএস প্রেরণের অনুমতি নেই
                  </span>
                )}
              </div>
            </form>
          </div>
        </div>

        {/* Right Column: Dynamic Tags & Gateway Info (1 col) */}
        <div className="space-y-4">
          <div className="bg-white border border-gray-200 rounded shadow-sm p-4 space-y-3">
            <h3 className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1.5 border-b border-gray-100 pb-2">
              <Sparkles className="w-4 h-4 text-amber-600" />
              ডায়নামিক ভেরিয়েবল ট্যাগসমূহ
            </h3>
            <p className="text-xs text-gray-600 leading-relaxed">
              মেসেজের ভেতর নিচের ট্যাগগুলো ব্যবহার করলে পাঠানোর সময় স্বয়ংক্রিয়ভাবে খামারি ও ইনভয়েসের আসল মান বসে যাবে:
            </p>
            <div className="space-y-2 text-xs font-sans">
              <div className="p-2 bg-slate-50 rounded border border-slate-200">
                <span className="font-mono font-bold text-blue-700">
                  {"{customer_name}"}
                </span>
                <p className="text-gray-500 text-[11px]">
                  প্রাপক খামারির নাম স্বয়ংক্রিয়ভাবে বসবে।
                </p>
              </div>
              <div className="p-2 bg-slate-50 rounded border border-slate-200">
                <span className="font-mono font-bold text-blue-700">
                  {"{total_due}"}
                </span>
                <p className="text-gray-500 text-[11px]">
                  গ্রাহকের বর্তমান লাইভ বকেয়া টাকার পরিমাণ বসবে।
                </p>
              </div>
              <div className="p-2 bg-slate-50 rounded border border-slate-200">
                <span className="font-mono font-bold text-blue-700">
                  {"{invoice_code}"}
                </span>
                <p className="text-gray-500 text-[11px]">
                  ইনভয়েস বা মেমো নম্বর (যেমন: SL0001)।
                </p>
              </div>
              <div className="p-2 bg-slate-50 rounded border border-slate-200">
                <span className="font-mono font-bold text-blue-700">
                  {"{shop_name}"}
                </span>
                <p className="text-gray-500 text-[11px]">
                  আপনার দোকানের নাম (Bismillah Poultry & Feed)।
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-gray-100 text-xs text-slate-600 flex items-center gap-1.5">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                সিমুলেশন মোড: পেইড API কি ছাড়াও নিরাপদভাবে লগ ও প্রিভিউ হবে।
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom: Recent Sent SMS History Table */}
      <ERPDataTable
        columns={logColumns}
        data={rawLogs}
        loading={smsLoading}
        title="প্রেরিত এসএমএস হিস্ট্রি ও লগ (Sent SMS Logs)"
        exportFileName="sms_logs"
        emptyMessage="এখনও কোনো এসএমএস প্রেরণ বা লগ করা হয়নি।"
        hideActions={true}
      />
    </div>
  );
}

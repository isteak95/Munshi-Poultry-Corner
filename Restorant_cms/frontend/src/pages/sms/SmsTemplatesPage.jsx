import React, { useEffect, useState, useRef } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  fetchSmsTemplates,
  createSmsTemplate,
  updateSmsTemplate,
  deleteSmsTemplate,
} from "../../store/slices/settingsSlice.js";
import { usePermissions } from "../../hooks/usePermissions.js";
import toast from "react-hot-toast";
import Swal from "sweetalert2";
import {
  FileText,
  Edit2,
  Trash2,
  Plus,
  Save,
  X,
  CheckCircle,
  XCircle,
  Tag,
  Sparkles,
} from "lucide-react";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import ERPDataTable from "../../components/common/ERPDataTable.jsx";

const AVAILABLE_VARIABLES = [
  { key: "customer_name", label: "{customer_name}", desc: "গ্রাহকের নাম" },
  { key: "total_due", label: "{total_due}", desc: "মোট বকেয়া ৳" },
  { key: "invoice_code", label: "{invoice_code}", desc: "ইনভয়েস কোড" },
  { key: "invoice_total", label: "{invoice_total}", desc: "মেমো মোট বিল ৳" },
  { key: "paid_amount", label: "{paid_amount}", desc: "নগদ জমা ৳" },
  { key: "shop_name", label: "{shop_name}", desc: "দোকানের নাম" },
];

export default function SmsTemplatesPage() {
  const dispatch = useDispatch();
  const { smsTemplates, smsLoading } = useSelector((state) => state.settings);
  const { can, hasPermission } = usePermissions();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState("create"); // 'create' | 'edit'
  const [currentId, setCurrentId] = useState(null);

  const [templateName, setTemplateName] = useState("");
  const [content, setContent] = useState("");
  const [status, setStatus] = useState("Active");
  const [saving, setSaving] = useState(false);

  const textareaRef = useRef(null);

  useEffect(() => {
    dispatch(fetchSmsTemplates());
  }, [dispatch]);

  const rawTemplates = Array.isArray(smsTemplates) ? smsTemplates : [];

  const handleOpenCreate = () => {
    setModalMode("create");
    setCurrentId(null);
    setTemplateName("");
    setContent("");
    setStatus("Active");
    setIsModalOpen(true);
  };

  const handleOpenEdit = (tpl) => {
    setModalMode("edit");
    setCurrentId(tpl._id);
    setTemplateName(tpl.templateName || "");
    setContent(tpl.content || "");
    setStatus(tpl.status || "Active");
    setIsModalOpen(true);
  };

  const handleInsertVariable = (varKey) => {
    const placeholder = `{${varKey}}`;
    const textarea = textareaRef.current;
    if (!textarea) {
      setContent((prev) => (prev ? `${prev} ${placeholder}` : placeholder));
      return;
    }

    const start = textarea.selectionStart ?? content.length;
    const end = textarea.selectionEnd ?? content.length;
    const newContent =
      content.substring(0, start) + placeholder + content.substring(end);
    setContent(newContent);

    // Reposition cursor right after inserted variable
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(
        start + placeholder.length,
        start + placeholder.length
      );
    }, 0);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!templateName.trim()) {
      toast.error("টেম্পলেটের নাম প্রদান করুন (Template Name is required)");
      return;
    }
    if (!content.trim()) {
      toast.error("এসএমএস বার্তা লিখুন (Message Content cannot be empty)");
      return;
    }

    setSaving(true);
    try {
      if (modalMode === "create") {
        await dispatch(
          createSmsTemplate({
            templateName: templateName.trim(),
            content: content.trim(),
            status,
            variables: AVAILABLE_VARIABLES.map((v) => v.key),
          })
        ).unwrap();
        toast.success("নতুন এসএমএস টেমপ্লেট সফলভাবে তৈরি হয়েছে!");
      } else {
        await dispatch(
          updateSmsTemplate({
            id: currentId,
            data: {
              templateName: templateName.trim(),
              content: content.trim(),
              status,
            },
          })
        ).unwrap();
        toast.success("এসএমএস টেমপ্লেট সফলভাবে আপডেট হয়েছে!");
      }
      setIsModalOpen(false);
      dispatch(fetchSmsTemplates());
    } catch (err) {
      toast.error(err || "টেমপ্লেট সংরক্ষণ করতে ব্যর্থ হয়েছে");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (tpl) => {
    Swal.fire({
      title: "আপনি কি নিশ্চিত?",
      text: `"${tpl.templateName}" টেমপ্লেটটি চিরতরে মুছে ফেলা হবে!`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "হ্যাঁ, মুছে ফেলুন!",
      cancelButtonText: "বাতিল",
    }).then(async (result) => {
      if (result.isConfirmed) {
        try {
          await dispatch(deleteSmsTemplate(tpl._id)).unwrap();
          toast.success("টেমপ্লেটটি মুছে ফেলা হয়েছে");
          dispatch(fetchSmsTemplates());
        } catch (err) {
          toast.error(err || "টেমপ্লেট মুছতে ব্যর্থ হয়েছে");
        }
      }
    });
  };

  // Character & Segment Counter
  const isUnicode = /[^\u0000-\u007f]/.test(content);
  const charLimitPerSms = isUnicode ? 70 : 160;
  const charCount = content.length;
  const smsSegments = Math.max(1, Math.ceil(charCount / charLimitPerSms));

  const columns = [
    {
      header: "#",
      accessor: "index",
      align: "center",
      render: (_, __, idx) => idx + 1,
    },
    {
      header: "টেমপ্লেটের নাম (Template Name)",
      accessor: "templateName",
      render: (row) => (
        <span className="font-bold text-gray-900 font-sans">{row.templateName}</span>
      ),
    },
    {
      header: "এসএমএস বার্তা (Message Body)",
      accessor: "content",
      render: (row) => (
        <p className="text-gray-700 leading-relaxed font-sans max-w-xl text-xs whitespace-pre-wrap">
          {row.content}
        </p>
      ),
    },
    {
      header: "স্ট্যাটাস (Status)",
      accessor: "status",
      align: "center",
      render: (row) =>
        row.status === "Active" ? (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
            <CheckCircle className="w-3 h-3" /> সক্রিয় (Active)
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-100 text-gray-600">
            <XCircle className="w-3 h-3" /> নিষ্ক্রিয় (Inactive)
          </span>
        ),
    },
    {
      header: "অ্যাকশন (Actions)",
      accessor: "actions",
      align: "center",
      render: (row) => {
        const canEdit = can("sms", "edit") || can("sms", "templates");
        const canDelete = hasPermission("sms.delete");

        if (!canEdit && !canDelete) {
          return <span className="text-gray-400 text-xs italic">—</span>;
        }

        return (
          <div className="flex items-center justify-center gap-1.5">
            {canEdit && (
              <button
                type="button"
                onClick={() => handleOpenEdit(row)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded transition"
                title="Edit Template"
              >
                <Edit2 className="w-3.5 h-3.5" /> এডিট
              </button>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => handleDelete(row)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded transition"
                title="Delete Template"
              >
                <Trash2 className="w-3.5 h-3.5" /> ডিলিট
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
        title="SMS Templates (এসএমএস টেমপ্লেট)"
        subtitle="বকেয়া তাগাদা, বিক্রয় মেমো ও পেমেন্ট রশিদের প্রফেশনাল বাংলা এসএমএস টেমপ্লেট কনফিগার করুন"
        icon={FileText}
        breadcrumbs={[
          { label: "Dashboard", href: "/" },
          { label: "Messaging / SMS", href: "/sms/send" },
          { label: "SMS Templates" },
        ]}
        actionButton={
          (can("sms", "add") || can("sms", "templates")) ? (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#00a2d3] hover:bg-[#008cb8] text-white text-xs font-semibold rounded shadow-sm transition"
            >
              <Plus className="w-4 h-4" />
              নতুন টেমপ্লেট তৈরি করুন (Add Template)
            </button>
          ) : null
        }
      />

      {/* Main Table Card */}
      <ERPDataTable
        columns={columns}
        data={rawTemplates}
        loading={smsLoading}
        title="সিস্টেম এসএমএস টেমপ্লেট তালিকা (Configured SMS Templates)"
        exportFileName="sms_templates"
        emptyMessage="কোনো এসএমএস টেমপ্লেট পাওয়া যায়নি।"
      />

      {/* Create / Edit Template Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-xl w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="px-5 py-3.5 border-b border-gray-200 bg-gray-50 flex items-center justify-between">
              <h3 className="text-sm font-bold text-gray-800 flex items-center gap-2">
                <FileText className="w-4 h-4 text-[#00a2d3]" />
                {modalMode === "create"
                  ? "নতুন এসএমএস টেমপ্লেট তৈরি করুন"
                  : `টেমপ্লেট এডিট: ${templateName}`}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <form onSubmit={handleSubmit} noValidate className="p-5 space-y-4">
              {/* Template Name */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  টেমপ্লেটের নাম (Template Name) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="যেমন: বকেয়া তাগাদা (Due Reminder)"
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
                  required
                />
              </div>

              {/* Clickable Variable Chips */}
              <div className="bg-slate-50 p-3 rounded border border-slate-200">
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                    ক্লিক করে ভেরিয়েবল কোড ইনসার্ট করুন (Insert Variables):
                  </label>
                  <span className="text-[11px] text-slate-500">
                    টাইপ না করে সরাসরি বাটন চাপুন
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {AVAILABLE_VARIABLES.map((v) => (
                    <button
                      key={v.key}
                      type="button"
                      onClick={() => handleInsertVariable(v.key)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono font-semibold bg-white hover:bg-blue-50 text-blue-700 border border-blue-300 hover:border-blue-400 rounded transition shadow-xs"
                      title={v.desc}
                    >
                      <Tag className="w-3 h-3 text-blue-500" />
                      +{v.label}
                      <span className="text-[10px] text-slate-500 font-sans">
                        ({v.desc})
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Message Content */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-gray-700">
                    এসএমএস বার্তা (Message Body) <span className="text-rose-500">*</span>
                  </label>
                  <span className="text-xs text-gray-500 font-mono">
                    {charCount} Characters | {smsSegments} SMS ({isUnicode ? "বাংলা/ইউনিকোড" : "GSM"})
                  </span>
                </div>
                <textarea
                  ref={textareaRef}
                  rows={4}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="প্রিয় {customer_name}, আমাদের দোকানে আপনার বর্তমান মোট বকেয়া ৳{total_due}। অনুগ্রহ করে দ্রুত পরিশোধ করার অনুরোধ করা হলো। - {shop_name}"
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 font-sans leading-relaxed"
                  required
                />
              </div>

              {/* Status */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  স্ট্যাটাস (Status)
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded focus:ring-1 focus:ring-blue-500 focus:border-blue-500 bg-white"
                >
                  <option value="Active">সক্রিয় (Active)</option>
                  <option value="Inactive">নিষ্ক্রিয় (Inactive)</option>
                </select>
              </div>

              {/* Modal Actions */}
              <div className="pt-3 border-t border-gray-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 rounded hover:bg-gray-50 transition"
                >
                  বাতিল (Cancel)
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#00a2d3] hover:bg-[#008cb8] rounded transition disabled:opacity-50 shadow-sm"
                >
                  <Save className="w-3.5 h-3.5" />
                  {saving ? "সংরক্ষণ হচ্ছে..." : "সংরক্ষণ করুন (Save Template)"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

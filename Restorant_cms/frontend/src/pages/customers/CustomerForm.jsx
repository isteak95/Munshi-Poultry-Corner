import React, { useState, useEffect } from "react";
import TableScroll from "../../components/common/TableScroll.jsx";
import { useNavigate, useParams, Link } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import {
  createCustomer,
  updateCustomer,
  fetchCustomerById,
  deletePartyPayment,
} from "../../store/slices/partySlice.js";
import { fetchPaymentTypes } from "../../store/slices/catalogSlice.js";
import toast from "react-hot-toast";
import useBusinessScope from "../../hooks/useBusinessScope.js";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import Swal from "sweetalert2";
import { Home, Save, X, User, ChevronRight, FileText, Trash2, Printer } from "lucide-react";
import ImageUploader from "../../components/common/ImageUploader.jsx";

export default function CustomerForm() {
  const bizScope = useBusinessScope();
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const { activeBusiness } = useSelector((state) => state.business);

  const [formData, setFormData] = useState({
    name: "",
    mobile: "",
    phone: "",
    email: "",
    city: "",
    address: "",
    openingBalance: 0,
    openingAdvance: 0,
    creditLimit: 0,
    businessType: bizScope.clamp(activeBusiness !== "all" ? activeBusiness : "poultry"),
    warehouseId: "",
    attachment: "",
  });

  const [loading, setLoading] = useState(false);
  const [openingPayments, setOpeningPayments] = useState([]);
  const [selectedReceipt, setSelectedReceipt] = useState(null);

  useEffect(() => {
    dispatch(fetchPaymentTypes());
    if (isEdit) {
      setLoading(true);
      dispatch(fetchCustomerById(id))
        .unwrap()
        .then((data) => {
          const cust = data.customer || data;
          setFormData({
            name: cust.name || cust.customerName || "",
            mobile: cust.mobile || "",
            phone: cust.phone || "",
            email: cust.email || "",
            city: cust.city || "",
            address: cust.address || "",
            openingBalance: cust.openingBalance || 0,
            openingAdvance: cust.openingAdvance || 0,
            creditLimit: cust.creditLimit || 0,
            businessType: bizScope.clamp(cust.businessType || "poultry"),
            warehouseId: String(cust.warehouseId?._id || cust.warehouseId || ""),
            attachment: cust.attachment || cust.image || "",
          });
          if (data.payments) {
            setOpeningPayments(data.payments);
          }
        })
        .catch((err) => {
          toast.error(err || "Failed to load customer details");
        })
        .finally(() => setLoading(false));
    }
  }, [dispatch, id, isEdit]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleDeleteOpeningPayment = async (paymentId) => {
    const result = await Swal.fire({
      title: "পেমেন্ট ডিলিট করবেন?",
      text: "এই পেমেন্ট ডিলিট করলে টাকার পরিমাণ গ্রাহকের সাবেক বকেয়ায় যোগ হবে!",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#d33",
      cancelButtonColor: "#3085d6",
      confirmButtonText: "হ্যাঁ, ডিলিট করুন",
      cancelButtonText: "বাতিল",
    });

    if (!result.isConfirmed) return;

    try {
      await dispatch(deletePartyPayment({ paymentId, partyType: "Customer" })).unwrap();
      toast.success("পেমেন্ট রেকর্ড সফলভাবে ডিলিট করা হয়েছে");
      setOpeningPayments((prev) => prev.filter((p) => p._id !== paymentId));
    } catch (err) {
      toast.error(err || "Failed to delete payment");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error("Customer Name (গ্রাহকের নাম) আবশ্যক");
      return;
    }
    if (!formData.warehouseId) {
      toast.error("গুদাম নির্বাচন করুন (Please select a warehouse)");
      return;
    }
    if (Number(formData.openingAdvance) < 0) {
      toast.error("Opening Balance (প্রারম্ভিক জমা) ঋণাত্মক হতে পারবে না");
      return;
    }

    try {
      setLoading(true);
      const payload = {
        ...formData,
        customerName: formData.name.trim(),
        name: formData.name.trim(),
        openingBalance: Number(formData.openingBalance) || 0,
        previousDue: Number(formData.openingBalance) || 0,
        openingAdvance: Number(formData.openingAdvance) || 0,
        creditLimit: Number(formData.creditLimit) || 0,
      };

      if (isEdit) {
        await dispatch(updateCustomer({ id, data: payload })).unwrap();
        toast.success("Customer information updated successfully");
      } else {
        await dispatch(createCustomer(payload)).unwrap();
        toast.success("Customer created successfully with opening balances");
      }
      navigate("/customers");
    } catch (err) {
      toast.error(err || "Failed to save customer");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Header & Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <span>Customers (গ্রাহক ব্যবস্থাপনা)</span>
            <span className="text-xs font-normal text-slate-400">
              {isEdit ? "Update Customer Profile" : "Add New Customer / Hal-khata Entry"}
            </span>
          </h1>
        </div>

        <div className="flex items-center space-x-1.5 text-xs text-slate-500">
          <Link to="/" className="flex items-center hover:text-[#3c8dbc]">
            <Home className="w-3.5 h-3.5 mr-1" />
            Home
          </Link>
          <ChevronRight className="w-3 h-3 text-slate-400" />
          <Link to="/customers" className="hover:text-[#3c8dbc]">
            Customers List
          </Link>
          <ChevronRight className="w-3 h-3 text-slate-400" />
          <span className="text-slate-700 font-semibold">{isEdit ? "Edit Customer" : "Customer Entry"}</span>
        </div>
      </div>

      {/* Main Form Card - AdminLTE Style */}
      <div className="bg-white rounded-md shadow-xs border border-[#d2d6de] border-t-[3px] border-t-[#00c0ef] overflow-hidden">
        <div className="border-b border-[#d2d6de] px-4 sm:px-6 py-3 bg-[#f9fafc] flex items-center justify-between">
          <div className="flex items-center space-x-2 text-[#3c8dbc] font-bold text-sm sm:text-base">
            <User className="w-4 h-4 text-cyan-600" />
            <span>{isEdit ? "গ্রাহকের তথ্য সংশোধন (Edit Customer)" : "নতুন গ্রাহক নিবন্ধন (Add New Customer)"}</span>
          </div>
          <span className="text-xs text-slate-500 font-medium">
            * চিহ্নিত ফিল্ডগুলো আবশ্যক
          </span>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 md:p-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
            {/* LEFT COLUMN: Identity & Contact */}
            <div className="space-y-4">
              {/* Customer Name */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700">
                  Customer Name (নাম) <span className="text-rose-500 font-bold">*</span>
                </label>
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    name="name"
                    required
                    value={formData.name}
                    onChange={handleChange}
                    placeholder="Enter customer / farm name"
                    className="w-full h-10 px-3 bg-white border border-[#d2d6de] rounded text-sm focus:border-[#3c8dbc] outline-none"
                  />
                </div>
              </div>

              {/* Mobile */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700">
                  Mobile (মোবাইল নম্বর)
                </label>
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    name="mobile"
                    value={formData.mobile}
                    onChange={handleChange}
                    placeholder="01XXXXXXXXX"
                    className="w-full h-10 px-3 bg-white border border-[#d2d6de] rounded text-sm focus:border-[#3c8dbc] outline-none tabular-nums"
                  />
                </div>
              </div>

              {/* Alternative Phone */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700">
                  Alternative Phone (বিকল্প ফোন)
                </label>
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    name="phone"
                    value={formData.phone}
                    onChange={handleChange}
                    placeholder="Alternative Phone / WhatsApp"
                    className="w-full h-10 px-3 bg-white border border-[#d2d6de] rounded text-sm focus:border-[#3c8dbc] outline-none"
                  />
                </div>
              </div>

              {/* Email (Optional) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700">
                  Email (ইমেইল - ঐচ্ছিক)
                </label>
                <div className="sm:col-span-2">
                  <input
                    type="email"
                    name="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="customer@example.com"
                    className="w-full h-10 px-3 bg-white border border-[#d2d6de] rounded text-sm focus:border-[#3c8dbc] outline-none"
                  />
                </div>
              </div>

              {/* Attachment / Customer Document */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700">
                  Document / Photo (ছবি বা ডকুমেন্ট)
                </label>
                <div className="sm:col-span-2">
                  <ImageUploader
                    label=""
                    compact={true}
                    value={formData.attachment}
                    onChange={(url) =>
                      setFormData((prev) => ({ ...prev, attachment: url }))
                    }
                    helperText="JPG, PNG, PDF (Max 5MB)"
                  />
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Accounts, Balances & Address */}
            <div className="space-y-4">
              {/* Previous Due (সাবেক বাকি ৳) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-bold text-rose-700">
                  Previous Due (সাবেক বাকি ৳)
                </label>
                <div className="sm:col-span-2">
                  <input
                    type="number"
                    step="any"
                    name="openingBalance"
                    value={formData.openingBalance}
                    onChange={handleChange}
                    placeholder="0.00"
                    className="w-full h-10 px-3 bg-white border border-rose-300 rounded text-sm focus:border-rose-500 outline-none tabular-nums font-bold text-rose-700"
                  />
                  <span className="text-xs text-slate-400 mt-1 block">
                    সফটওয়্যার চালুর পূর্বের বকেয়া বা হালখাতা বাকি
                  </span>
                </div>
              </div>

              {/* Opening Balance / Advance (প্রারম্ভিক জমা ৳) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-bold text-emerald-700">
                  Opening Balance (প্রারম্ভিক জমা ৳)
                </label>
                <div className="sm:col-span-2">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    name="openingAdvance"
                    value={formData.openingAdvance}
                    onChange={handleChange}
                    placeholder="0.00"
                    className="w-full h-10 px-3 bg-white border border-emerald-300 rounded text-sm focus:border-emerald-500 outline-none tabular-nums font-bold text-emerald-700"
                  />
                  <span className="text-xs text-slate-400 mt-1 block">

                  </span>
                </div>
              </div>

              {/* Credit Limit */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700">
                  Credit Limit (বাকি সীমা ৳)
                </label>
                <div className="sm:col-span-2">
                  <input
                    type="number"
                    step="any"
                    name="creditLimit"
                    value={formData.creditLimit}
                    onChange={handleChange}
                    placeholder="0.00 (অসীম বাকির ক্ষেত্রে 0 রাখুন)"
                    className="w-full h-10 px-3 bg-white border border-[#d2d6de] rounded text-sm focus:border-[#3c8dbc] outline-none tabular-nums"
                  />
                </div>
              </div>

              {/* City / Upazila */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700">
                  City / Upazila (শহর / থানা)
                </label>
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    name="city"
                    value={formData.city}
                    onChange={handleChange}
                    placeholder="যেমন: সাভার, কালিয়াকৈর, শ্রীপুর"
                    className="w-full h-10 px-3 bg-white border border-[#d2d6de] rounded text-sm focus:border-[#3c8dbc] outline-none"
                  />
                </div>
              </div>

              {/* Address */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-start gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700 pt-2">
                  Address (ঠিকানা)
                </label>
                <div className="sm:col-span-2">
                  <textarea
                    rows={2}
                    name="address"
                    value={formData.address}
                    onChange={handleChange}
                    placeholder="খামার, দোকান বা বাড়ির পূর্ণাঙ্গ ঠিকানা..."
                    className="w-full p-2.5 bg-white border border-[#d2d6de] rounded text-sm focus:border-[#3c8dbc] outline-none resize-none"
                  />
                </div>
              </div>

              {/* Warehouse (D2: every customer belongs to exactly ONE warehouse) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700">
                  Warehouse (গুদাম) <span className="text-rose-500">*</span>
                </label>
                <div className="sm:col-span-2">
                  <WarehouseSelect
                    value={formData.warehouseId}
                    onChange={(v) => setFormData((prev) => ({ ...prev, warehouseId: v }))}
                    className="w-full h-10 px-3 bg-white border border-[#d2d6de] rounded text-sm focus:border-[#3c8dbc] outline-none font-medium"
                  />
                  {isEdit && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      গুদাম শুধু তখনই বদলানো যাবে যখন এর সব মেমো / লেনদেন নতুন গুদামেই আছে।
                    </p>
                  )}
                </div>
              </div>

              {/* Business Scope */}
              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-2">
                <label className="sm:text-right text-sm font-semibold text-slate-700">
                  Business Scope (ব্যবসার ধরণ)
                </label>
                <div className="sm:col-span-2">
                  <select
                    name="businessType"
                    value={formData.businessType}
                    onChange={handleChange}
                    className="w-full h-10 px-3 bg-white border border-[#d2d6de] rounded text-sm focus:border-[#3c8dbc] outline-none font-medium"
                  >
                    {bizScope.isAllowed("poultry") && <option value="poultry">Poultry Feeds & Chicks (পোল্ট্রি)</option>}
                    {bizScope.isAllowed("medicine") && <option value="medicine">Veterinary Medicine (মেডিসিন)</option>}
                    {bizScope.isAllowed("both") && <option value="both">Both Businesses (উভয় ব্যবসা)</option>}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Form Action Buttons */}
          <div className="flex items-center justify-center space-x-4 pt-4 border-t border-[#d2d6de]">
            <button
              type="submit"
              disabled={loading}
              className="px-8 py-2.5 bg-[#00a65a] hover:bg-[#008d4c] text-white font-bold text-sm rounded shadow-xs transition inline-flex items-center space-x-1.5 disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{loading ? "সংরক্ষণ করা হচ্ছে..." : "Save (সংরক্ষণ করুন)"}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/customers")}
              className="px-8 py-2.5 bg-[#f39c12] hover:bg-[#e08e0b] text-white font-bold text-sm rounded shadow-xs transition inline-flex items-center space-x-1.5"
            >
              <X className="w-4 h-4" />
              <span>Close (বাতিল)</span>
            </button>
          </div>
        </form>
      </div>

      {/* Opening Balance Payments Table */}
      <div className="bg-white rounded-md shadow-xs border border-[#d2d6de] overflow-hidden">
        <div className="px-5 py-3 border-b border-[#d2d6de] bg-[#f9fafc] flex items-center justify-between">
          <h2 className="text-sm sm:text-base font-bold text-[#3c8dbc] flex items-center space-x-2">
            <FileText className="w-4 h-4" />
            <span>Opening Balance Payments (সাবেক বকেয়া আদায়ের ইতিহাস)</span>
          </h2>
          <span className="text-xs text-slate-500 font-medium">
            রেকর্ড সংখ্যা: {openingPayments.length}
          </span>
        </div>
        <div className="overflow-x-auto">
          <TableScroll><table className="w-full text-left text-sm border-collapse">
            <thead className="bg-[#e8ecf1] text-slate-700 font-semibold border-b border-[#d2d6de]">
              <tr>
                <th className="px-4 py-2.5 w-12 text-center">#</th>
                <th className="px-4 py-2.5">Payment Date</th>
                <th className="px-4 py-2.5">Payment Code</th>
                <th className="px-4 py-2.5">Amount (টাকা)</th>
                <th className="px-4 py-2.5">Payment Type</th>
                <th className="px-4 py-2.5">Payment Note</th>
                <th className="px-4 py-2.5 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#d2d6de]">
              {openingPayments.length > 0 ? (
                openingPayments.map((p, idx) => (
                  <tr key={p._id || idx} className="hover:bg-slate-50 transition">
                    <td className="px-4 py-2.5 text-center font-medium text-slate-500">{idx + 1}</td>
                    <td className="px-4 py-2.5 text-slate-700">
                      {p.paymentDate ? new Date(p.paymentDate).toLocaleDateString("en-GB") : "-"}
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold text-cyan-800">
                      {p.paymentCode || "-"}
                    </td>
                    <td className="px-4 py-2.5 font-bold text-emerald-700 tabular-nums">
                      ৳ {Number(p.amount || 0).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{p.paymentTypeName || "Cash"}</td>
                    <td className="px-4 py-2.5 text-slate-600">{p.note || "-"}</td>
                    <td className="px-4 py-2.5 text-center">
                      <div className="flex items-center justify-center space-x-2">
                        <button
                          type="button"
                          onClick={() => setSelectedReceipt(p)}
                          className="p-1 text-cyan-600 hover:text-cyan-800 hover:bg-cyan-50 rounded"
                          title="Print Receipt"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteOpeningPayment(p._id)}
                          className="p-1 text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded"
                          title="Delete Payment"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center font-medium text-slate-400"
                  >
                    কোনো পূর্ববর্তী বকেয়া পেমেন্ট রেকর্ড পাওয়া যায়নি (No Opening Balance Payment Recorded)
                  </td>
                </tr>
              )}
            </tbody>
          </table></TableScroll>
        </div>
      </div>

      {/* Printable Receipt Modal */}
      {selectedReceipt && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/70 p-4">
          <div className="bg-white rounded-lg shadow-2xl w-full max-w-md p-6 space-y-4 text-xs border border-gray-300 relative print:p-0">
            <div className="flex items-center justify-between pb-3 border-b border-gray-200 print:hidden">
              <span className="font-bold text-gray-700">Money Receipt Voucher</span>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1 bg-cyan-600 text-white rounded hover:bg-cyan-700 flex items-center space-x-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedReceipt(null)}
                  className="p-1 text-gray-400 hover:text-gray-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="space-y-3">
              <div className="text-center border-b pb-2">
                <h3 className="font-black text-base text-gray-900">BILLING BOOK ERP</h3>
                <p className="text-xs text-gray-500">বাকি আদায় মানি রসিদ</p>
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-gray-500">ভাউচার কোড:</span>
                  <span className="font-mono font-bold">{selectedReceipt.paymentCode}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">তারিখ:</span>
                  <span>{new Date(selectedReceipt.paymentDate).toLocaleDateString("en-GB")}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">গ্রাহকের নাম:</span>
                  <span className="font-bold">{formData.name}</span>
                </div>
                <div className="flex justify-between border-t pt-2 font-bold text-sm">
                  <span>পরিশোধিত টাকা:</span>
                  <span className="text-emerald-700">৳ {Number(selectedReceipt.amount || 0).toLocaleString()}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

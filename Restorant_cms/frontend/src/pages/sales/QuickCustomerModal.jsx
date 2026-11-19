import React, { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { createCustomer } from "../../store/slices/partySlice.js";
import toast from "react-hot-toast";
import useBusinessScope from "../../hooks/useBusinessScope.js";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import { X, Check, UserPlus } from "lucide-react";

export default function QuickCustomerModal({ isOpen, onClose, onCreated, warehouseId: fixedWarehouseId = "" }) {
  const bizScope = useBusinessScope();
  const dispatch = useDispatch();
  const { activeBusiness } = useSelector((state) => state.business);

  const [formData, setFormData] = useState({
    name: "",
    mobile: "",
    email: "",
    city: "",
    address: "",
    openingBalance: 0,
    openingAdvance: 0,
    businessType: bizScope.clamp(activeBusiness !== "all" ? activeBusiness : "poultry"),
  });

  const [loading, setLoading] = useState(false);

  // D2: every customer belongs to ONE warehouse - the memo's warehouse when opened from a memo form
  const [warehouseIdLocal, setWarehouseIdLocal] = useState("");
  const formWarehouseId = fixedWarehouseId || warehouseIdLocal;

  if (!isOpen) return null;

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error("Customer Name is required");
      return;
    }
    if (!formWarehouseId) {
      toast.error("গুদাম নির্বাচন করুন (Please select a warehouse)");
      return;
    }

    try {
      setLoading(true);
      const res = await dispatch(
        createCustomer({
          warehouseId: formWarehouseId,
          ...formData,
          customerName: formData.name.trim(),
          openingBalance: Number(formData.openingBalance) || 0,
          openingAdvance: Number(formData.openingAdvance) || 0,
        })
      ).unwrap();

      toast.success("Customer created successfully!");
      if (onCreated) onCreated(res);
      onClose();
    } catch (err) {
      toast.error(err || "Failed to create customer");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white rounded-md shadow-2xl w-[95vw] sm:w-full max-w-md max-h-[90vh] overflow-y-auto border border-[#d2d6de]">
        <div className="bg-[#3c8dbc] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <UserPlus className="w-5 h-5 text-white" />
            <h3 className="text-base font-semibold">Quick Add Customer</h3>
          </div>
          <button
            onClick={onClose}
            type="button"
            className="text-white/80 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4">
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Warehouse (গুদাম) <span className="text-rose-500 font-bold">*</span>
            </label>
            <WarehouseSelect
              value={formWarehouseId}
              onChange={(v) => setWarehouseIdLocal(v)}
              disabled={Boolean(fixedWarehouseId)}
              className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded bg-white focus:border-[#3c8dbc] outline-none"
            />
            <p className="text-[11px] text-slate-500 mt-1">The customer belongs to this warehouse only.</p>
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Customer Name <span className="text-rose-500 font-bold">*</span>
            </label>
            <input
              type="text"
              name="name"
              value={formData.name}
              onChange={handleChange}
              placeholder="e.g. Kashem Poultry Farm / Walk-in Customer"
              required
              className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded bg-white focus:border-[#3c8dbc] outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Mobile
              </label>
              <input
                type="text"
                name="mobile"
                value={formData.mobile}
                onChange={handleChange}
                placeholder="017XXXXXXXX"
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded bg-white focus:border-[#3c8dbc] outline-none tabular-nums"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                City / Upazila
              </label>
              <input
                type="text"
                name="city"
                value={formData.city}
                onChange={handleChange}
                placeholder="e.g. Gazipur"
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded bg-white focus:border-[#3c8dbc] outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Address
            </label>
            <input
              type="text"
              name="address"
              value={formData.address}
              onChange={handleChange}
              placeholder="Village, Road, Market details"
              className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded bg-white focus:border-[#3c8dbc] outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Previous Due (সাবেক বাকি ৳)
              </label>
              <input
                type="number"
                name="openingBalance"
                value={formData.openingBalance}
                onChange={handleChange}
                placeholder="0.00"
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded bg-white focus:border-[#3c8dbc] outline-none tabular-nums font-semibold"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-emerald-700 mb-1">
                Opening Balance (প্রারম্ভিক জমা ৳)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                name="openingAdvance"
                value={formData.openingAdvance}
                onChange={handleChange}
                placeholder="0.00"
                className="w-full h-10 px-3 text-sm border border-emerald-300 rounded bg-white focus:border-emerald-500 outline-none tabular-nums font-semibold text-emerald-700"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-sm font-semibold text-slate-700 mb-1">
                Business Type
              </label>
              <select
                name="businessType"
                value={formData.businessType}
                onChange={handleChange}
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded bg-white focus:border-[#3c8dbc] outline-none"
              >
                {bizScope.isAllowed("poultry") && <option value="poultry">Poultry</option>}
                {bizScope.isAllowed("medicine") && <option value="medicine">Medicine</option>}
                {bizScope.isAllowed("both") && <option value="both">Both</option>}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end space-x-2 pt-3 border-t border-[#d2d6de]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 text-sm font-semibold text-white bg-[#00a65a] hover:bg-[#008d4c] rounded transition flex items-center space-x-1.5 disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>{loading ? "Saving..." : "Save Customer"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

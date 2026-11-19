import React, { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { createSupplier } from "../../store/slices/partySlice.js";
import toast from "react-hot-toast";
import useBusinessScope from "../../hooks/useBusinessScope.js";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import { X, Check, UserPlus } from "lucide-react";

export default function QuickSupplierModal({ isOpen, onClose, onCreated, warehouseId: fixedWarehouseId = "" }) {
  const bizScope = useBusinessScope();
  const dispatch = useDispatch();
  const { activeBusiness } = useSelector((state) => state.business);

  const [formData, setFormData] = useState({
    name: "",
    mobile: "",
    email: "",
    city: "",
    openingBalance: 0,
    businessType: bizScope.clamp(activeBusiness !== "all" ? activeBusiness : "poultry"),
  });

  const [loading, setLoading] = useState(false);

  // D2: every supplier belongs to ONE warehouse - the memo's warehouse when opened from a memo form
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
      toast.error("Supplier Name is required");
      return;
    }
    if (!formWarehouseId) {
      toast.error("গুদাম নির্বাচন করুন (Please select a warehouse)");
      return;
    }

    try {
      setLoading(true);
      const res = await dispatch(
        createSupplier({
          warehouseId: formWarehouseId,
          ...formData,
          supplierName: formData.name.trim(),
          openingBalance: Number(formData.openingBalance) || 0,
        })
      ).unwrap();

      toast.success("Supplier created successfully!");
      if (onCreated) onCreated(res);
      onClose();
    } catch (err) {
      toast.error(err || "Failed to create supplier");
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
            <h3 className="text-base font-semibold">Quick Add Supplier</h3>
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
            <p className="text-[11px] text-slate-500 mt-1">The supplier belongs to this warehouse only.</p>
          </div>
          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1">
              Supplier Name <span className="text-rose-500 font-bold">*</span>
            </label>
            <input
              type="text"
              name="name"
              value={formData.name}
              onChange={handleChange}
              placeholder="e.g. Aftab Feed Mills Ltd"
              required
              className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded bg-white focus:border-[#3c8dbc] outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Mobile</label>
              <input
                type="text"
                name="mobile"
                value={formData.mobile}
                onChange={handleChange}
                placeholder="017xxxxxxxx"
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded bg-white focus:border-[#3c8dbc] outline-none tabular-nums"
              />
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">City / Bazar</label>
              <input
                type="text"
                name="city"
                value={formData.city}
                onChange={handleChange}
                placeholder="e.g. Gazipur / Bogura"
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded bg-white focus:border-[#3c8dbc] outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Business Division</label>
              <select
                name="businessType"
                value={formData.businessType}
                onChange={handleChange}
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded bg-white focus:border-[#3c8dbc] outline-none"
              >
                {bizScope.isAllowed("poultry") && <option value="poultry">Poultry (মুরগি)</option>}
                {bizScope.isAllowed("medicine") && <option value="medicine">Medicine (ওষুধ)</option>}
                {bizScope.isAllowed("both") && <option value="both">Both Divisions</option>}
              </select>
            </div>
            <div>
              <label className="block text-sm font-semibold text-slate-700 mb-1">Opening Balance (৳)</label>
              <input
                type="number"
                name="openingBalance"
                value={formData.openingBalance}
                onChange={handleChange}
                className="w-full h-10 px-3 text-sm border border-[#d2d6de] rounded bg-white focus:border-[#3c8dbc] outline-none tabular-nums font-semibold"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#d2d6de] flex items-center justify-end space-x-2">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 text-sm font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 bg-[#00a65a] hover:bg-[#008d4c] text-white font-semibold rounded shadow-xs flex items-center space-x-1.5 transition disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              <span>{loading ? "Saving..." : "Save Supplier"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

import React, { useState, useEffect } from "react";
import { getUserBusinessScope } from "../../hooks/useBusinessScope.js";
import { useNavigate, useParams, useSearchParams, Link } from "react-router-dom";
import { useSelector, useDispatch } from "react-redux";
import {
  Package,
  DollarSign,
  Layers,
  Tag,
  Warehouse,
  AlertTriangle,
  ArrowLeft,
  Save,
  Sparkles,
  CheckCircle2,
  Plus,
  X,
  Loader2,
} from "lucide-react";
import toast from "react-hot-toast";
import api from "../../services/api.js";
import ERPPageHeader from "../../components/common/ERPPageHeader.jsx";
import useWarehouseScope from "../../hooks/useWarehouseScope.js";
import WarehouseSelect from "../../components/common/WarehouseSelect.jsx";
import ImageUploader from "../../components/common/ImageUploader.jsx";
import {
  fetchCategories,
  fetchBrands,
  fetchUnits,
  fetchWarehouses,
} from "../../store/slices/catalogSlice.js";
import { isSuperAdminUser } from "../../utils/roles.js";

export default function ItemForm() {
  const { id: paramId } = useParams();
  const [searchParams] = useSearchParams();
  const queryId = searchParams.get("id");
  const id = paramId || queryId;
  const isEdit = Boolean(id);

  const navigate = useNavigate();
  const dispatch = useDispatch();

  const { activeBusiness } = useSelector((state) => state.business);
  const { user: currentUser } = useSelector((state) => state.auth);
  const { categories, brands, units } = useSelector(
    (state) => state.catalog
  );

  const isSuperAdmin = isSuperAdminUser(currentUser); // role name only
  const userBusiness = getUserBusinessScope(currentUser); // Managers inherit their Admin's business
  const defaultBusiness = !isSuperAdmin && userBusiness !== "both"
    ? userBusiness
    : (activeBusiness === "all" ? "poultry" : activeBusiness);

  const rawCategories = Array.isArray(categories) ? categories : [];
  const rawBrands = Array.isArray(brands) ? brands : [];
  const rawUnits = Array.isArray(units) ? units : [];
  // Manager: warehouse is pinned from the first render so submit never sends ""
  const { isLocked, lockedId, soleWarehouseId } = useWarehouseScope();

  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(isEdit);

  // Clean form state tailored for retail poultry & medicine
  const [formData, setFormData] = useState({
    name: "",
    itemCode: "",
    businessType: defaultBusiness,
    categoryId: "",
    brandId: "",
    unitId: "",
    warehouseId: lockedId || "",
    purchasePrice: "",
    salesPrice: "",
    mrp: "",
    openingStock: "0",
    alertQuantity: "5",
    expiryDate: "",
    expiryAlertDays: "30",
    description: "",
    image: "",
    status: "Active",
  });

  // Quick Add Modal State for Category / Brand / Unit
  const [quickAddModal, setQuickAddModal] = useState({
    isOpen: false,
    type: "", // "category" | "brand" | "unit"
    title: "",
    name: "",
    shortName: "",
    description: "",
    loading: false,
  });

  const openQuickAdd = (type) => {
    let title = "";
    if (type === "category") title = "নতুন ক্যাটাগরি যোগ করুন (Quick Add Category)";
    else if (type === "brand") title = "নতুন ব্র্যান্ড / কোম্পানি যোগ করুন (Quick Add Brand)";
    else if (type === "unit") title = "নতুন পরিমাপ একক যোগ করুন (Quick Add Unit)";

    setQuickAddModal({
      isOpen: true,
      type,
      title,
      name: "",
      shortName: "",
      description: "",
      loading: false,
    });
  };

  const closeQuickAdd = () => {
    setQuickAddModal({
      isOpen: false,
      type: "",
      title: "",
      name: "",
      shortName: "",
      description: "",
      loading: false,
    });
  };

  const handleQuickAddSubmit = async (e) => {
    e.preventDefault();
    if (!quickAddModal.name.trim()) {
      toast.error("নাম আবশ্যক (Name is required)");
      return;
    }

    try {
      setQuickAddModal((prev) => ({ ...prev, loading: true }));
      const scopeType = formData.businessType || (activeBusiness === "all" ? "both" : activeBusiness) || "both";
      // The item's warehouse tells the server which company the new Category / Brand / Unit belongs to
      // (needed for Super Admin; Admin / Manager are resolved from their own login).
      const ownerWarehouseId = (isLocked ? lockedId : formData.warehouseId) || undefined;

      if (quickAddModal.type === "category") {
        const res = await api.post("/categories", {
          name: quickAddModal.name.trim(),
          description: quickAddModal.description?.trim() || "",
          businessType: scopeType,
          warehouseId: ownerWarehouseId,
        });
        if (res.data?.success) {
          const newId = res.data.data?._id;
          await dispatch(fetchCategories());
          if (newId) {
            setFormData((prev) => ({ ...prev, categoryId: newId }));
          }
          toast.success("ক্যাটাগরি সফলভাবে যুক্ত হয়েছে!");
          closeQuickAdd();
        }
      } else if (quickAddModal.type === "brand") {
        const res = await api.post("/brands", {
          name: quickAddModal.name.trim(),
          description: quickAddModal.description?.trim() || "",
          businessType: scopeType,
          warehouseId: ownerWarehouseId,
        });
        if (res.data?.success) {
          const newId = res.data.data?._id;
          await dispatch(fetchBrands());
          if (newId) {
            setFormData((prev) => ({ ...prev, brandId: newId }));
          }
          toast.success("ব্র্যান্ড সফলভাবে যুক্ত হয়েছে!");
          closeQuickAdd();
        }
      } else if (quickAddModal.type === "unit") {
        const res = await api.post("/units", {
          name: quickAddModal.name.trim(),
          shortName: quickAddModal.shortName?.trim() || quickAddModal.name.trim(),
          description: quickAddModal.description?.trim() || "",
          businessType: scopeType,
          warehouseId: ownerWarehouseId,
        });
        if (res.data?.success) {
          const newId = res.data.data?._id;
          await dispatch(fetchUnits());
          if (newId) {
            setFormData((prev) => ({ ...prev, unitId: newId }));
          }
          toast.success("পরিমাপ একক সফলভাবে যুক্ত হয়েছে!");
          closeQuickAdd();
        }
      }
    } catch (err) {
      toast.error(err.response?.data?.message || "যোগ করতে ব্যর্থ হয়েছে");
    } finally {
      setQuickAddModal((prev) => ({ ...prev, loading: false }));
    }
  };

  // Manager: pinned to the assigned warehouse. Admin with exactly one warehouse: auto-select it.
  useEffect(() => {
    if (isLocked) {
      setFormData((prev) => (prev.warehouseId === lockedId ? prev : { ...prev, warehouseId: lockedId }));
    } else if (!isEdit && soleWarehouseId) {
      setFormData((prev) => (prev.warehouseId ? prev : { ...prev, warehouseId: soleWarehouseId }));
    }
  }, [isLocked, lockedId, isEdit, soleWarehouseId]);

  // Load catalog data
  useEffect(() => {
    dispatch(fetchCategories());
    dispatch(fetchBrands());
    dispatch(fetchUnits());
    dispatch(fetchWarehouses());
  }, [dispatch]);

  // Load existing item on edit
  useEffect(() => {
    if (isEdit) {
      const loadItem = async () => {
        try {
          setFetching(true);
          const res = await api.get(`/items/${id}`);
          const itm = res.data?.data;
          if (itm) {
            setFormData({
              name: itm.name || itm.itemName || "",
              itemCode: itm.itemCode || "",
              businessType: !isSuperAdmin && userBusiness !== "both" ? userBusiness : (itm.businessType || "poultry"),
              categoryId: itm.categoryId?._id || itm.categoryId || "",
              brandId: itm.brandId?._id || itm.brandId || "",
              unitId: itm.unitId?._id || itm.unitId || "",
              warehouseId: itm.warehouseId?._id || itm.warehouseId || "",
              purchasePrice: itm.purchasePrice ?? itm.priceWithoutTax ?? "",
              salesPrice: itm.salesPrice ?? "",
              mrp: itm.mrp ?? itm.salesPrice ?? "",
              openingStock: String(itm.openingStock ?? itm.currentStock ?? 0),
              alertQuantity: String(itm.alertQuantity ?? 5),
              expiryDate: itm.expiryDate ? itm.expiryDate.split("T")[0] : "",
              expiryAlertDays: String(itm.expiryAlertDays ?? 30),
              description: itm.description || "",
              image: itm.image || itm.itemImage || "",
              status: itm.status || "Active",
            });
          }
        } catch (err) {
          toast.error("Failed to load item details");
          navigate("/items");
        } finally {
          setFetching(false);
        }
      };
      loadItem();
    }
  }, [id, isEdit, navigate]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const next = { ...prev, [name]: value };
      // Auto-sync MRP if empty or equal to previous sales price
      if (name === "salesPrice" && (!next.mrp || next.mrp === prev.salesPrice)) {
        next.mrp = value;
      }
      return next;
    });
  };

  const handleAutoGenerateCode = () => {
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    setFormData((prev) => ({ ...prev, itemCode: `IT${randomSuffix}` }));
    toast.success("Generated Item Code");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      toast.error("Item Name (পণ্যের নাম) is required");
      return;
    }
    if (!formData.warehouseId && !isLocked) {
      toast.error("গুদাম নির্বাচন করুন (Please select a warehouse)");
      return;
    }
    if (!formData.categoryId) {
      toast.error("Please select a Category (ক্যাটাগরি)");
      return;
    }
    if (!formData.purchasePrice || Number(formData.purchasePrice) < 0) {
      toast.error("Valid Purchase Price (ক্রয় মূল্য ৳) is required");
      return;
    }
    if (!formData.salesPrice || Number(formData.salesPrice) < 0) {
      toast.error("Valid Sales Price (বিক্রয় মূল্য ৳) is required");
      return;
    }
    const openingStockNum = Number(formData.openingStock);
    if (!isEdit && (isNaN(openingStockNum) || openingStockNum < 0)) {
      toast.error("Opening Stock সঠিক সংখ্যা হতে হবে (০ বা তার বেশি)");
      return;
    }

    try {
      setLoading(true);
      const purchasePriceNum = Number(formData.purchasePrice) || 0;
      const salesPriceNum = Number(formData.salesPrice) || 0;
      const mrpNum = Number(formData.mrp) || salesPriceNum;
      const profitMarginNum =
        purchasePriceNum > 0
          ? Number((((salesPriceNum - purchasePriceNum) / purchasePriceNum) * 100).toFixed(2))
          : 0;

      const payload = {
        name: formData.name.trim(),
        itemName: formData.name.trim(),
        itemCode: formData.itemCode.trim() || undefined,
        businessType: formData.businessType,
        categoryId: formData.categoryId || null,
        brandId: formData.brandId || null,
        unitId: formData.unitId || null,
        warehouseId: formData.warehouseId || null,
        purchasePrice: purchasePriceNum,
        priceWithoutTax: purchasePriceNum,
        salesPrice: salesPriceNum,
        mrp: mrpNum,
        profitMargin: profitMarginNum,
        openingStock: Number(formData.openingStock) || 0,
        alertQuantity: Number(formData.alertQuantity) || 5,
        expiryDate: formData.expiryDate ? formData.expiryDate : null,
        expiryAlertDays: Number(formData.expiryAlertDays) || 30,
        description: formData.description.trim(),
        image: formData.image || "",
        itemImage: formData.image || "",
        status: formData.status,
      };

      if (isEdit) {
        await api.put(`/items/${id}`, payload);
        toast.success("Item updated successfully!");
      } else {
        await api.post("/items", payload);
        toast.success("Item created successfully!");
      }
      navigate("/items");
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to save item");
    } finally {
      setLoading(false);
    }
  };

  if (fetching) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  // Live profit calculation
  const pPrice = Number(formData.purchasePrice) || 0;
  const sPrice = Number(formData.salesPrice) || 0;
  const marginAmt = sPrice - pPrice;
  const marginPct = pPrice > 0 ? ((marginAmt / pPrice) * 100).toFixed(1) : "0";

  return (
    <div className="space-y-6">
      <ERPPageHeader
        title={isEdit ? "Edit Item (পণ্য সম্পাদনা)" : "New Item (নতুন পণ্য যুক্ত করুন)"}
        breadcrumbs={[
          { label: "Dashboard", link: "/dashboard" },
          { label: "Items List", link: "/items" },
          { label: isEdit ? "Edit Item" : "New Item" },
        ]}
        actionButton={
          <Link
            to="/items"
            className="inline-flex items-center space-x-2 px-3 py-1.5 bg-gray-200 hover:bg-gray-300 text-gray-700 text-xs font-semibold rounded shadow-xs transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Items</span>
          </Link>
        }
      />

      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        {/* Main Clean Card: Essential Information */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-gray-200 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Package className="w-5 h-5 text-emerald-600" />
              <h2 className="text-sm font-bold text-gray-800 uppercase tracking-wide">
                Product Details (পণ্যের তথ্য ও বিবরণ)
              </h2>
            </div>
            <div className="flex items-center space-x-2 text-xs">
              <span className="text-gray-500">Business Context:</span>
              <span
                className={`px-2.5 py-0.5 rounded-full font-bold text-xs ${formData.businessType === "poultry"
                    ? "bg-amber-100 text-amber-800 border border-amber-200"
                    : formData.businessType === "medicine"
                      ? "bg-blue-100 text-blue-800 border border-blue-200"
                      : "bg-purple-100 text-purple-800 border border-purple-200"
                  }`}
              >
                {formData.businessType.toUpperCase()}
              </span>
            </div>
          </div>

          <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* 1. Item Name */}
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Item Name (পণ্যের নাম) <span className="text-red-500 font-bold">*</span>
              </label>
              <input
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                placeholder="e.g. Broiler Finisher Feed 50KG or Renamycin 100ml"
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 outline-none font-medium"
                required
              />
            </div>

            {/* 2. Item Code */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-gray-700">
                  Item Code (কোড / বারকোড)
                </label>
                <button
                  type="button"
                  onClick={handleAutoGenerateCode}
                  className="text-xs text-emerald-600 hover:text-emerald-700 flex items-center space-x-0.5 font-medium"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Auto</span>
                </button>
              </div>
              <input
                type="text"
                name="itemCode"
                value={formData.itemCode}
                onChange={handleChange}
                placeholder="Auto-generated if left blank"
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 font-mono"
              />
            </div>

            {/* 3. Category */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Category (ক্যাটাগরি) <span className="text-red-500 font-bold">*</span>
              </label>
              <div className="flex gap-1.5">
                <select
                  name="categoryId"
                  value={formData.categoryId}
                  onChange={handleChange}
                  className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 bg-white font-medium"
                  required
                >
                  <option value="">-- Select Category --</option>
                  {rawCategories.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => openQuickAdd("category")}
                  title="নতুন ক্যাটাগরি যোগ করুন"
                  className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 rounded flex items-center justify-center font-bold text-xs shadow-xs transition-colors flex-shrink-0"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 4. Brand */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Brand / Company (ব্র্যান্ড / কোম্পানি)
              </label>
              <div className="flex gap-1.5">
                <select
                  name="brandId"
                  value={formData.brandId}
                  onChange={handleChange}
                  className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 bg-white font-medium"
                >
                  <option value="">-- Select Brand (ঐচ্ছিক) --</option>
                  {rawBrands.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => openQuickAdd("brand")}
                  title="নতুন ব্র্যান্ড যোগ করুন"
                  className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 rounded flex items-center justify-center font-bold text-xs shadow-xs transition-colors flex-shrink-0"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 5. Unit / Measurement */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Unit (পরিমাপ একক)
              </label>
              <div className="flex gap-1.5">
                <select
                  name="unitId"
                  value={formData.unitId}
                  onChange={handleChange}
                  className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 bg-white font-medium"
                >
                  <option value="">-- Select Unit (Default: Pcs) --</option>
                  {rawUnits.map((u) => (
                    <option key={u._id} value={u._id}>
                      {u.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => openQuickAdd("unit")}
                  title="নতুন পরিমাপ একক যোগ করুন"
                  className="px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 rounded flex items-center justify-center font-bold text-xs shadow-xs transition-colors flex-shrink-0"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 6. Business Scope */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Business Scope (ব্যবসায়িক স্কোপ)
              </label>
              <select
                name="businessType"
                value={formData.businessType}
                onChange={handleChange}
                disabled={!isSuperAdmin && userBusiness !== "both"}
                className={`w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 bg-white font-medium ${!isSuperAdmin && userBusiness !== "both" ? "opacity-75 cursor-not-allowed bg-gray-50" : ""
                  }`}
              >
                {(isSuperAdmin || userBusiness === "both" || userBusiness === "poultry") && (
                  <option value="poultry">🐔 Poultry Only (পোল্ট্রি ফার্ম ও ফিড)</option>
                )}
                {(isSuperAdmin || userBusiness === "both" || userBusiness === "medicine") && (
                  <option value="medicine">💊 Medicine Only (ফার্মাসিউটিক্যালস)</option>
                )}
                {(isSuperAdmin || userBusiness === "both") && (
                  <option value="both">🌐 Universal / Both (উভয় ক্ষেত্রে)</option>
                )}
              </select>
              {!isSuperAdmin && userBusiness !== "both" && (
                <p className="text-[11px] text-amber-600 mt-0.5">
                  🔒 আপনার কোম্পানি শুধুমাত্র {userBusiness === "poultry" ? "পোল্ট্রি" : "ওষুধ"} ব্যবসার জন্য অনুমোদিত।
                </p>
              )}
            </div>

            {/* 7. Warehouse Selection */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Warehouse (গুদাম / ডিপো) <span className="text-red-500">*</span>
              </label>
              <WarehouseSelect
                value={isLocked ? lockedId : formData.warehouseId}
                autoSelect={false}
                onChange={(v) => setFormData((prev) => ({ ...prev, warehouseId: v }))}
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 bg-white font-medium"
              />
            </div>

            {/* 8. Status */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Status (স্ট্যাটাস)
              </label>
              <select
                name="status"
                value={formData.status}
                onChange={handleChange}
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 bg-white font-medium"
              >
                <option value="Active">Active (সক্রিয়)</option>
                <option value="Inactive">Inactive (নিষ্ক্রিয়)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Pricing & Stock Card */}
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
          <div className="px-5 py-3.5 bg-slate-50 border-b border-gray-200 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <DollarSign className="w-5 h-5 text-emerald-600" />
              <h2 className="text-sm font-bold text-gray-800 uppercase tracking-wide">
                Pricing & Stock (মূল্য ও মজুদের হিসাব)
              </h2>
            </div>
            {pPrice > 0 && sPrice > 0 && (
              <div className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                লাভ: ৳ {marginAmt.toFixed(2)} ({marginPct}%)
              </div>
            )}
          </div>

          <div className="p-6 grid grid-cols-1 md:grid-cols-4 gap-5">
            {/* Purchase Price */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Purchase Price (ক্রয় মূল্য ৳) <span className="text-red-500 font-bold">*</span>
              </label>
              <input
                type="number"
                name="purchasePrice"
                value={formData.purchasePrice}
                onChange={handleChange}
                step="0.01"
                min="0"
                placeholder="0.00"
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 font-mono font-bold text-slate-800"
                required
              />
            </div>

            {/* Sales Price */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Sales Price (বিক্রয় মূল্য ৳) <span className="text-red-500 font-bold">*</span>
              </label>
              <input
                type="number"
                name="salesPrice"
                value={formData.salesPrice}
                onChange={handleChange}
                step="0.01"
                min="0"
                placeholder="0.00"
                className="w-full text-xs px-3 py-2 border border-emerald-300 bg-emerald-50/30 rounded focus:ring-1 focus:ring-emerald-500 font-mono font-bold text-emerald-900"
                required
              />
            </div>

            {/* Wholesale / MRP */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Wholesale / MRP (পাইকারি/MRP ৳)
              </label>
              <input
                type="number"
                name="mrp"
                value={formData.mrp}
                onChange={handleChange}
                step="0.01"
                min="0"
                placeholder="0.00"
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 font-mono font-semibold text-slate-700"
              />
            </div>

            {/* Alert Quantity */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Alert Quantity (স্টক অ্যালার্ট)
              </label>
              <input
                type="number"
                name="alertQuantity"
                value={formData.alertQuantity}
                onChange={handleChange}
                min="0"
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 font-mono font-semibold"
              />
            </div>

            {/* Opening / Current Stock */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                {isEdit ? "Stock Quantity (বর্তমান মজুদ)" : "Opening Stock (প্রারম্ভিক মজুদ)"}
                {!isEdit && <span className="text-gray-400 font-normal ml-1 text-[11px]">(০ দিলে Blank Product হবে)</span>}
              </label>
              <input
                type="number"
                name="openingStock"
                value={formData.openingStock}
                onChange={handleChange}
                min="0"
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 font-mono font-bold text-slate-900"
              />
              {isEdit ? (
                <span className="text-[11px] text-gray-400 mt-1 block">
                  সরাসরি স্টক সমন্বয় করতে Stock Adjustment ব্যবহার করুন।
                </span>
              ) : (
                <span className="text-[11px] text-emerald-600 mt-1 block font-medium">
                  স্টক ০ রাখলে Blank Product তৈরি হবে; পরে Purchase এর মাধ্যমে স্টক যুক্ত করুন।
                </span>
              )}
            </div>

            {/* Expiry Date (Optional) */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Expiry Date (মেয়াদ উত্তীর্ণের তারিখ)
                <span className="text-gray-400 font-normal ml-1 text-[11px]">(ঐচ্ছিক)</span>
              </label>
              <input
                type="date"
                name="expiryDate"
                value={formData.expiryDate}
                onChange={handleChange}
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 font-mono text-slate-800"
              />
              <span className="text-[11px] text-gray-400 mt-1 block">
                মেয়াদ না থাকলে খালি রাখুন
              </span>
            </div>

            {/* Expiry Alert Days */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Expiry Alert (কত দিন আগে অ্যালার্ট)
                <span className="text-gray-400 font-normal ml-1 text-[11px]">(দিন)</span>
              </label>
              <input
                type="number"
                name="expiryAlertDays"
                value={formData.expiryAlertDays}
                onChange={handleChange}
                min="1"
                placeholder="30"
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 font-mono font-semibold text-slate-800"
              />
              <span className="text-[11px] text-gray-400 mt-1 block">
                ডিফল্ট ৩০ দিন আগে সতর্কতা দেখাবে
              </span>
            </div>

            {/* Description / Note */}
            <div className="md:col-span-4">
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Description (পণ্যের বিবরণ)
              </label>
              <textarea
                rows={3}
                name="description"
                value={formData.description}
                onChange={handleChange}
                placeholder="যেমন: ফিডের ব্যাচ, বিশেষ নির্দেশনা"
                className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500"
              />
            </div>

            {/* Image Upload */}
            <div className="md:col-span-4">
              <ImageUploader
                label="পণ্যের ছবি (Product Image)"
                value={formData.image}
                onChange={(url) => setFormData((prev) => ({ ...prev, image: url }))}
                previewHeight="h-36"
                objectFit="contain"
                helperText="PNG, JPG, WEBP • Max 5MB (পণ্য বা ওষুধের প্যাকেটের ছবি নির্বাচন করুন)"
              />
            </div>
          </div>

          {/* Actions Footer */}
          <div className="px-6 py-4 bg-gray-50 border-t border-gray-200 flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={() => navigate("/items")}
              className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 text-xs font-semibold rounded transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center space-x-2 px-6 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded shadow-xs transition disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{loading ? "Saving..." : isEdit ? "Update Item" : "Save Item"}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Quick Add Modal for Category / Brand / Unit */}
      {quickAddModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-lg shadow-xl border border-gray-200 w-full max-w-md overflow-hidden animate-in fade-in duration-150">
            <div className="flex items-center justify-between px-4 py-3 bg-gray-50 border-b border-gray-200">
              <h3 className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-emerald-600" />
                {quickAddModal.title}
              </h3>
              <button
                type="button"
                onClick={closeQuickAdd}
                className="text-gray-400 hover:text-gray-600 p-1 rounded hover:bg-gray-100 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleQuickAddSubmit} className="p-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  নাম (Name) <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  autoFocus
                  required
                  value={quickAddModal.name}
                  onChange={(e) =>
                    setQuickAddModal((prev) => ({ ...prev, name: e.target.value }))
                  }
                  placeholder={
                    quickAddModal.type === "category"
                      ? "যেমন: ব্রয়লার ফিড, সোনালী ফিড, অ্যান্টিবায়োটিক..."
                      : quickAddModal.type === "brand"
                        ? "যেমন: ACI, Nourish, Square, Renata..."
                        : "যেমন: কেজি, পিস, লিটার, ব্যাগ..."
                  }
                  className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 outline-none"
                />
              </div>

              {quickAddModal.type === "unit" && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Short Name (ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    value={quickAddModal.shortName}
                    onChange={(e) =>
                      setQuickAddModal((prev) => ({ ...prev, shortName: e.target.value }))
                    }
                    placeholder="e.g. kg, pcs, ltr"
                    className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 outline-none"
                  />
                </div>
              )}

              {(quickAddModal.type === "category" || quickAddModal.type === "brand" || quickAddModal.type === "unit") && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    বিবরণ (Description) <span className="font-normal text-gray-400">(ঐচ্ছিক)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={quickAddModal.description}
                    onChange={(e) =>
                      setQuickAddModal((prev) => ({ ...prev, description: e.target.value }))
                    }
                    placeholder={quickAddModal.type === "unit" ? "যেমন: ৫০ কেজির বস্তা, ১ লিটারের বোতল..." : "সংক্ষিপ্ত বিবরণ..."}
                    className="w-full text-xs px-3 py-2 border border-gray-300 rounded focus:ring-1 focus:ring-emerald-500 outline-none"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={closeQuickAdd}
                  className="px-3 py-1.5 text-xs text-gray-600 hover:text-gray-800 bg-gray-100 hover:bg-gray-200 rounded font-medium transition-colors"
                >
                  বাতিল (Cancel)
                </button>
                <button
                  type="submit"
                  disabled={quickAddModal.loading}
                  className="px-4 py-1.5 text-xs text-white bg-emerald-600 hover:bg-emerald-700 rounded font-bold flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-50"
                >
                  {quickAddModal.loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>সংরক্ষণ করুন (Save)</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

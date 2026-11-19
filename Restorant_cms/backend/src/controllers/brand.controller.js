import { Brand } from "../models/brand.model.js";
import { Item } from "../models/item.model.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { scoped, resolveCompany, withCompany } from "../utils/access.js";

// Shared company master data: visible to the whole company (no warehouse condition)
const COMPANY = { scope: "company" };
import { logDeletion } from "../utils/trashHelper.js";
import { requestBusiness } from "../utils/businessFilterHelper.js";

export const getAllBrands = asyncHandler(async (req, res) => {
  const businessType = requestBusiness(req);
  let filter = {};

  if (businessType && businessType !== "all") {
    filter.businessType = { $in: [businessType, "both"] };
  }

  const finalFilter = scoped(req, filter, COMPANY);

  const brands = await Brand.find(finalFilter)
    .populate("createdBy", "name username email roleName")
    .populate("adminId", "name username email")
    .sort({ createdAt: -1 });

  return res
    .status(200)
    .json(new apiResponse(200, "Brands fetched successfully", brands));
});

export const getBrandById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id }, COMPANY);
  const brand = await Brand.findOne(query);

  if (!brand) {
    throw new apiError(404, "Brand not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Brand fetched successfully", brand));
});

export const createBrand = asyncHandler(async (req, res) => {
  const { name, description, businessType, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Brand Name is required");
  }

  const companyId = await resolveCompany(req, req.body);
  const existing = await Brand.findOne({
    name: name.trim(),
    businessType: businessType || (req.businessType === "all" ? "both" : req.businessType),
    adminId: companyId,
  });
  if (existing) {
    throw new apiError(409, "Brand with this name already exists for this business");
  }

  const brand = await Brand.create(withCompany(req, companyId, {
    name: name.trim(),
    description: description || "",
    businessType: businessType || (req.businessType === "all" ? "both" : req.businessType) || "both",
    status: status || "Active",
  }));

  return res
    .status(201)
    .json(new apiResponse(201, "Brand created successfully", brand));
});

export const updateBrand = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, description, businessType, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Brand Name is required");
  }

  const brand = await Brand.findOneAndUpdate(
    scoped(req, { _id: id }, COMPANY),
    {
      name: name.trim(),
      description: description || "",
      ...(businessType ? { businessType } : {}),
      ...(status ? { status } : {}),
    },
    { new: true, runValidators: true }
  );

  if (!brand) {
    throw new apiError(404, "Brand not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Brand updated successfully", brand));
});

export const toggleBrandStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const brand = await Brand.findOne(scoped(req, { _id: id }, COMPANY));

  if (!brand) {
    throw new apiError(404, "Brand not found");
  }

  brand.status = brand.status === "Active" ? "Inactive" : "Active";
  await brand.save();

  return res
    .status(200)
    .json(new apiResponse(200, `Brand status changed to ${brand.status}`, brand));
});

export const deleteBrand = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const brand = await Brand.findOne(scoped(req, { _id: id }, COMPANY));

  if (!brand) {
    throw new apiError(404, "Brand not found");
  }

  // Guard against deleting brand with linked items
  const linkedItemsCount = await Item.countDocuments({ brandId: id });
  if (linkedItemsCount > 0) {
    throw new apiError(
      400,
      `Cannot delete brand "${brand.name}". There are ${linkedItemsCount} item(s) linked to this brand. Please reassign or delete those items first. (ব্র্যান্ডটি ডিলিট করা সম্ভব নয় কারণ এতে ${linkedItemsCount}টি পণ্য সংযুক্ত রয়েছে।)`
    );
  }

  await logDeletion(req, "Brand", brand);
  await Brand.findOneAndDelete(scoped(req, { _id: id }, COMPANY));

  return res
    .status(200)
    .json(new apiResponse(200, "Brand deleted successfully", { _id: id }));
});

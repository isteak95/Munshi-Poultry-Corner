import { Variant } from "../models/variant.model.js";
import { Item } from "../models/item.model.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { scoped, resolveCompany, withCompany } from "../utils/access.js";

// Shared company master data: visible to the whole company (no warehouse condition)
const COMPANY = { scope: "company" };
import { logDeletion } from "../utils/trashHelper.js";
import { requestBusiness } from "../utils/businessFilterHelper.js";

export const getAllVariants = asyncHandler(async (req, res) => {
  const businessType = requestBusiness(req);
  let filter = {};

  if (businessType && businessType !== "all") {
    filter.businessType = { $in: [businessType, "both"] };
  }

  const finalFilter = scoped(req, filter, COMPANY);

  const variants = await Variant.find(finalFilter)
    .populate("createdBy", "name username email roleName")
    .populate("adminId", "name username email")
    .sort({ createdAt: -1 });

  return res
    .status(200)
    .json(new apiResponse(200, "Variants fetched successfully", variants));
});

export const getVariantById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id }, COMPANY);
  const variant = await Variant.findOne(query);

  if (!variant) {
    throw new apiError(404, "Variant not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Variant fetched successfully", variant));
});

export const createVariant = asyncHandler(async (req, res) => {
  const { name, description, businessType, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Variant Name is required");
  }

  const variant = await Variant.create(withCompany(req, await resolveCompany(req, req.body), {
    name: name.trim(),
    description: description || "",
    businessType: businessType || (req.businessType === "all" ? "both" : req.businessType) || "both",
    status: status || "Active",
  }));

  return res
    .status(201)
    .json(new apiResponse(201, "Variant created successfully", variant));
});

export const updateVariant = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, description, businessType, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Variant Name is required");
  }

  const variant = await Variant.findOneAndUpdate(
    scoped(req, { _id: id }, COMPANY),
    {
      name: name.trim(),
      description: description || "",
      ...(businessType ? { businessType } : {}),
      ...(status ? { status } : {}),
    },
    { new: true, runValidators: true }
  );

  if (!variant) {
    throw new apiError(404, "Variant not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Variant updated successfully", variant));
});

export const toggleVariantStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const variant = await Variant.findOne(scoped(req, { _id: id }, COMPANY));

  if (!variant) {
    throw new apiError(404, "Variant not found");
  }

  variant.status = variant.status === "Active" ? "Inactive" : "Active";
  await variant.save();

  return res
    .status(200)
    .json(new apiResponse(200, `Variant status changed to ${variant.status}`, variant));
});

export const deleteVariant = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const variant = await Variant.findOne(scoped(req, { _id: id }, COMPANY));

  if (!variant) {
    throw new apiError(404, "Variant not found");
  }

  // Guard against deleting variant/unit with linked items
  const linkedItemsCount = await Item.countDocuments({
    $or: [{ variantId: id }, { unitId: id }],
  });
  if (linkedItemsCount > 0) {
    throw new apiError(
      400,
      `Cannot delete variant/unit "${variant.name}". There are ${linkedItemsCount} item(s) linked to this variant/unit. Please reassign or delete those items first. (ভেরিয়েন্ট/ইউনিটটি ডিলিট করা সম্ভব নয় কারণ এতে ${linkedItemsCount}টি পণ্য সংযুক্ত রয়েছে।)`
    );
  }

  await logDeletion(req, "Variant", variant);
  await Variant.findOneAndDelete(scoped(req, { _id: id }, COMPANY));

  return res
    .status(200)
    .json(new apiResponse(200, "Variant deleted successfully", { _id: id }));
});

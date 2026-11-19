import { Category } from "../models/category.model.js";
import { Item } from "../models/item.model.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { scoped, resolveCompany, withCompany } from "../utils/access.js";

// Shared company master data: visible to the whole company (no warehouse condition)
const COMPANY = { scope: "company" };
import { logDeletion } from "../utils/trashHelper.js";
import { BUSINESS_TYPES, BUSINESS_CATEGORY_PATTERNS, requestBusiness } from "../utils/businessFilterHelper.js";

export const getAllCategories = asyncHandler(async (req, res) => {
  const businessType = requestBusiness(req);
  let filter = {};

  // A category belongs to a business by its NAME first (e.g. "Medicine" saved as poultry still shows
  // under Medicine), then by its saved businessType.
  const biz = String(businessType || "").toLowerCase();
  if (BUSINESS_TYPES.includes(biz)) {
    const other = biz === "medicine" ? "poultry" : "medicine";
    filter = {
      $or: [
        { name: BUSINESS_CATEGORY_PATTERNS[biz] },
        { businessType: { $in: [biz, "both"] }, name: { $not: BUSINESS_CATEGORY_PATTERNS[other] } },
      ],
    };
  }

  const finalFilter = scoped(req, filter, COMPANY);

  const categories = await Category.find(finalFilter)
    .populate("createdBy", "name username email roleName")
    .populate("adminId", "name username email")
    .sort({ createdAt: -1 });

  return res
    .status(200)
    .json(new apiResponse(200, "Categories fetched successfully", categories));
});

export const getCategoryById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id }, COMPANY);
  const category = await Category.findOne(query);

  if (!category) {
    throw new apiError(404, "Category not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Category fetched successfully", category));
});

export const createCategory = asyncHandler(async (req, res) => {
  const { name, description, businessType, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Category Name is required");
  }

  const companyId = await resolveCompany(req, req.body);
  const existing = await Category.findOne({
    name: name.trim(),
    businessType: businessType || (req.businessType === "all" ? "both" : req.businessType),
    adminId: companyId,
  });
  if (existing) {
    throw new apiError(409, "Category with this name already exists for this business");
  }

  const category = await Category.create(withCompany(req, companyId, {
    name: name.trim(),
    description: description || "",
    businessType: businessType || (req.businessType === "all" ? "both" : req.businessType) || "both",
    status: status || "Active",
  }));

  return res
    .status(201)
    .json(new apiResponse(201, "Category created successfully", category));
});

export const updateCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, description, businessType, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Category Name is required");
  }

  const category = await Category.findOneAndUpdate(
    scoped(req, { _id: id }, COMPANY),
    {
      name: name.trim(),
      description: description || "",
      ...(businessType ? { businessType } : {}),
      ...(status ? { status } : {}),
    },
    { new: true, runValidators: true }
  );

  if (!category) {
    throw new apiError(404, "Category not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Category updated successfully", category));
});

export const toggleCategoryStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const category = await Category.findOne(scoped(req, { _id: id }, COMPANY));

  if (!category) {
    throw new apiError(404, "Category not found");
  }

  category.status = category.status === "Active" ? "Inactive" : "Active";
  await category.save();

  return res
    .status(200)
    .json(new apiResponse(200, `Category status changed to ${category.status}`, category));
});

export const deleteCategory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const category = await Category.findOne(scoped(req, { _id: id }, COMPANY));

  if (!category) {
    throw new apiError(404, "Category not found");
  }

  // Guard against deleting category with linked items
  const linkedItemsCount = await Item.countDocuments({ categoryId: id });
  if (linkedItemsCount > 0) {
    throw new apiError(
      400,
      `Cannot delete category "${category.name}". There are ${linkedItemsCount} item(s) linked to this category. Please reassign or delete those items first. (ক্যাটাগরিটি ডিলিট করা সম্ভব নয় কারণ এতে ${linkedItemsCount}টি পণ্য সংযুক্ত রয়েছে।)`
    );
  }

  await logDeletion(req, "Category", category);
  await Category.findOneAndDelete(scoped(req, { _id: id }, COMPANY));

  return res
    .status(200)
    .json(new apiResponse(200, "Category deleted successfully", { _id: id }));
});

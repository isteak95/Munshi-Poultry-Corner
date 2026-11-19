import { Tax } from "../models/tax.model.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { scoped, resolveCompany, withCompany } from "../utils/access.js";

// Shared company master data: visible to the whole company (no warehouse condition)
const COMPANY = { scope: "company" };
import { logDeletion } from "../utils/trashHelper.js";

export const getAllTaxes = asyncHandler(async (req, res) => {
  const { isGroup } = req.query;
  let filter = {};

  if (isGroup !== undefined) {
    filter.isGroup = isGroup === "true";
  }

  const finalFilter = scoped(req, filter, COMPANY);

  const taxes = await Tax.find(finalFilter)
    .populate("subTaxes", "name taxPercentage")
    .sort({ createdAt: -1 });

  return res
    .status(200)
    .json(new apiResponse(200, "Taxes fetched successfully", taxes));
});

export const getTaxById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id }, COMPANY);
  const tax = await Tax.findOne(query).populate("subTaxes", "name taxPercentage");

  if (!tax) {
    throw new apiError(404, "Tax not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Tax fetched successfully", tax));
});

export const createTax = asyncHandler(async (req, res) => {
  const { name, taxPercentage, isGroup, subTaxes, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Tax Name is required");
  }

  let finalPercentage = Number(taxPercentage) || 0;

  // If creating a tax group with sub-taxes, sum up subTaxes percentages if not provided
  if (isGroup && Array.isArray(subTaxes) && subTaxes.length > 0) {
    const selectedSubTaxes = await Tax.find({ _id: { $in: subTaxes } });
    finalPercentage = selectedSubTaxes.reduce((sum, t) => sum + (Number(t.taxPercentage) || 0), 0);
  }

  const tax = await Tax.create(withCompany(req, await resolveCompany(req, req.body), {
    name: name.trim(),
    taxPercentage: finalPercentage,
    isGroup: !!isGroup,
    subTaxes: Array.isArray(subTaxes) ? subTaxes : [],
    status: status || "Active",
  }));

  const populatedTax = await Tax.findById(tax._id).populate("subTaxes", "name taxPercentage");

  return res
    .status(201)
    .json(new apiResponse(201, "Tax created successfully", populatedTax));
});

export const updateTax = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, taxPercentage, isGroup, subTaxes, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Tax Name is required");
  }

  let finalPercentage = Number(taxPercentage) || 0;

  if (isGroup && Array.isArray(subTaxes) && subTaxes.length > 0) {
    const selectedSubTaxes = await Tax.find({ _id: { $in: subTaxes } });
    finalPercentage = selectedSubTaxes.reduce((sum, t) => sum + (Number(t.taxPercentage) || 0), 0);
  }

  const tax = await Tax.findOneAndUpdate(
    scoped(req, { _id: id }, COMPANY),
    {
      name: name.trim(),
      taxPercentage: finalPercentage,
      ...(isGroup !== undefined ? { isGroup } : {}),
      ...(subTaxes ? { subTaxes } : {}),
      ...(status ? { status } : {}),
    },
    { new: true, runValidators: true }
  ).populate("subTaxes", "name taxPercentage");

  if (!tax) {
    throw new apiError(404, "Tax not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Tax updated successfully", tax));
});

export const toggleTaxStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const tax = await Tax.findOne(scoped(req, { _id: id }, COMPANY));

  if (!tax) {
    throw new apiError(404, "Tax not found");
  }

  tax.status = tax.status === "Active" ? "Inactive" : "Active";
  await tax.save();

  return res
    .status(200)
    .json(new apiResponse(200, `Tax status changed to ${tax.status}`, tax));
});

export const deleteTax = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const tax = await Tax.findOneAndDelete(scoped(req, { _id: id }, COMPANY));

  if (!tax) {
    throw new apiError(404, "Tax not found");
  }
  await logDeletion(req, "Tax", tax);

  return res
    .status(200)
    .json(new apiResponse(200, "Tax deleted successfully", { _id: id }));
});

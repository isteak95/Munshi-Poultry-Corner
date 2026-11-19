import { Unit } from "../models/unit.model.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { scoped, resolveCompany, withCompany } from "../utils/access.js";

// Shared company master data: visible to the whole company (no warehouse condition)
const COMPANY = { scope: "company" };
import { logDeletion } from "../utils/trashHelper.js";
import { requestBusiness } from "../utils/businessFilterHelper.js";

export const getAllUnits = asyncHandler(async (req, res) => {
  const businessType = requestBusiness(req);
  let filter = {};

  if (businessType && businessType !== "all") {
    filter.businessType = { $in: [businessType, "both"] };
  }

  const finalFilter = scoped(req, filter, COMPANY);

  const units = await Unit.find(finalFilter)
    .populate("createdBy", "name username email roleName")
    .populate("adminId", "name username email")
    .sort({ createdAt: -1 });

  return res
    .status(200)
    .json(new apiResponse(200, "Units fetched successfully", units));
});

export const getUnitById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id }, COMPANY);
  const unit = await Unit.findOne(query);

  if (!unit) {
    throw new apiError(404, "Unit not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Unit fetched successfully", unit));
});

export const createUnit = asyncHandler(async (req, res) => {
  const { name, shortName, description, businessType, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Unit Name is required");
  }

  const unit = await Unit.create(withCompany(req, await resolveCompany(req, req.body), {
    name: name.trim(),
    shortName: shortName ? shortName.trim() : name.trim(),
    description: description || "",
    businessType: businessType || (req.businessType === "all" ? "both" : req.businessType) || "both",
    status: status || "Active",
  }));

  return res
    .status(201)
    .json(new apiResponse(201, "Unit created successfully", unit));
});

export const updateUnit = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, shortName, description, businessType, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Unit Name is required");
  }

  const unit = await Unit.findOneAndUpdate(
    scoped(req, { _id: id }, COMPANY),
    {
      name: name.trim(),
      shortName: shortName ? shortName.trim() : name.trim(),
      description: description || "",
      ...(businessType ? { businessType } : {}),
      ...(status ? { status } : {}),
    },
    { new: true, runValidators: true }
  );

  if (!unit) {
    throw new apiError(404, "Unit not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Unit updated successfully", unit));
});

export const toggleUnitStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const unit = await Unit.findOne(scoped(req, { _id: id }, COMPANY));

  if (!unit) {
    throw new apiError(404, "Unit not found");
  }

  unit.status = unit.status === "Active" ? "Inactive" : "Active";
  await unit.save();

  return res
    .status(200)
    .json(new apiResponse(200, `Unit status changed to ${unit.status}`, unit));
});

export const deleteUnit = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const unit = await Unit.findOneAndDelete(scoped(req, { _id: id }, COMPANY));

  if (!unit) {
    throw new apiError(404, "Unit not found");
  }
  await logDeletion(req, "Unit", unit);

  return res
    .status(200)
    .json(new apiResponse(200, "Unit deleted successfully", { _id: id }));
});

import { Service } from "../models/service.model.js";
import { Category } from "../models/category.model.js";
import { Tax } from "../models/tax.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { scoped, resolveCompany, withCompany } from "../utils/access.js";

// Shared company master data: visible to the whole company (no warehouse condition)
const COMPANY = { scope: "company" };
import { logDeletion } from "../utils/trashHelper.js";
import { requestBusiness } from "../utils/businessFilterHelper.js";

// Helper to generate next Service Code SV0001+
const generateServiceCode = async () => {
  const lastService = await Service.findOne({ serviceCode: /^SV\d+$/i }).sort({ createdAt: -1 });
  if (!lastService || !lastService.serviceCode) return "SV0001";
  const match = lastService.serviceCode.match(/\d+$/);
  if (!match) return "SV0001";
  const nextNum = parseInt(match[0], 10) + 1;
  return `SV${String(nextNum).padStart(4, "0")}`;
};

// GET /api/v1/services
export const getAllServices = asyncHandler(async (req, res) => {
  const { businessType, categoryId, search, status } = req.query;
  const query = {};

  const effectiveBusiness = requestBusiness(req, businessType);
  if (effectiveBusiness && effectiveBusiness !== "all") {
    query.businessType = { $in: [effectiveBusiness, "both"] };
  }

  if (categoryId) query.categoryId = categoryId;
  if (status) query.status = new RegExp(`^${status}$`, "i");

  if (search) {
    const searchRegex = new RegExp(search.trim(), "i");
    query.$or = [
      { name: searchRegex },
      { serviceName: searchRegex },
      { serviceCode: searchRegex },
      { hsn: searchRegex },
      { sac: searchRegex },
    ];
  }

  const finalQuery = scoped(req, query, COMPANY);

  const services = await Service.find(finalQuery)
    .populate("categoryId", "name code")
    .populate("taxId", "name taxPercentage")
    .populate("createdBy", "name username email roleName")
    .populate("adminId", "name username email")
    .sort({ createdAt: -1 });

  return res.status(200).json(
    new apiResponse(200, "Services retrieved successfully", {
      services,
      total: services.length,
    })
  );
});

// GET /api/v1/services/:id
export const getServiceById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id }, COMPANY);
  const service = await Service.findOne(query)
    .populate("categoryId", "name code")
    .populate("taxId", "name taxPercentage");

  if (!service) {
    throw new apiError(404, "Service not found");
  }

  return res.status(200).json(new apiResponse(200, "Service retrieved successfully", service));
});

// POST /api/v1/services
export const createService = asyncHandler(async (req, res) => {
  const {
    name,
    serviceName,
    serviceCode,
    businessType,
    categoryId,
    priceWithoutTax = 0,
    taxId,
    taxType = "Exclusive",
    salesPrice = 0,
    hsn,
    sac,
    description,
    image,
    status = "Active",
  } = req.body;

  const resolvedName = name || serviceName;
  if (!resolvedName || !resolvedName.trim()) {
    throw new apiError(400, "Service name is required");
  }

  let finalCode = serviceCode && serviceCode.trim() ? serviceCode.trim() : await generateServiceCode();
  const existing = await Service.findOne({ serviceCode: finalCode });
  if (existing) {
    finalCode = await generateServiceCode();
  }

  let resolvedBusinessType = businessType;
  if (!resolvedBusinessType) {
    resolvedBusinessType = req.businessType && req.businessType !== "all" ? req.businessType : "both";
  }

  const newService = await Service.create(withCompany(req, await resolveCompany(req, req.body), {
    serviceCode: finalCode,
    name: resolvedName.trim(),
    serviceName: resolvedName.trim(),
    businessType: resolvedBusinessType,
    categoryId: categoryId || null,
    priceWithoutTax: Number(priceWithoutTax) || 0,
    taxId: taxId || null,
    taxType: taxType || "Exclusive",
    salesPrice: Number(salesPrice) || Number(priceWithoutTax) || 0,
    hsn: hsn ? hsn.trim() : "",
    sac: sac ? sac.trim() : "",
    description: description ? description.trim() : "",
    image: image || "",
    status: status || "Active",
  }));

  const populated = await Service.findById(newService._id)
    .populate("categoryId", "name code")
    .populate("taxId", "name taxPercentage");

  return res.status(201).json(new apiResponse(201, "Service created successfully", populated));
});

// PUT /api/v1/services/:id
export const updateService = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const updateData = { ...req.body };

  if (updateData.name && !updateData.serviceName) updateData.serviceName = updateData.name;
  if (updateData.serviceName && !updateData.name) updateData.name = updateData.serviceName;

  if (updateData.serviceCode) {
    const existing = await Service.findOne({ serviceCode: updateData.serviceCode, _id: { $ne: id } });
    if (existing) {
      throw new apiError(400, "Service code already in use");
    }
  }

  const updatedService = await Service.findOneAndUpdate(scoped(req, { _id: id }, COMPANY), updateData, { new: true, runValidators: true })
    .populate("categoryId", "name code")
    .populate("taxId", "name taxPercentage");

  if (!updatedService) {
    throw new apiError(404, "Service not found");
  }

  return res.status(200).json(new apiResponse(200, "Service updated successfully", updatedService));
});

// PATCH /api/v1/services/:id/status
export const toggleServiceStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const service = await Service.findOne(scoped(req, { _id: id }, COMPANY));
  if (!service) {
    throw new apiError(404, "Service not found");
  }

  const nextStatus = service.status && service.status.toLowerCase() === "active" ? "Inactive" : "Active";
  service.status = nextStatus;
  await service.save();

  return res.status(200).json(new apiResponse(200, `Service status updated to ${nextStatus}`, service));
});

// DELETE /api/v1/services/:id
export const deleteService = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const service = await Service.findOneAndDelete(scoped(req, { _id: id }, COMPANY));
  if (!service) {
    throw new apiError(404, "Service not found");
  }
  await logDeletion(req, "Service", service);

  return res.status(200).json(new apiResponse(200, "Service deleted successfully", null));
});

// POST /api/v1/services/import
export const importServices = asyncHandler(async (req, res) => {
  const { services } = req.body;
  if (!Array.isArray(services) || services.length === 0) {
    throw new apiError(400, "Services array is required for bulk import");
  }

  // Imported services belong to ONE company (Super Admin: the chosen company / warehouse)
  const companyId = await resolveCompany(req, req.body);
  const categories = await Category.find({ adminId: companyId });
  const categoryMap = new Map(categories.map((c) => [c.name.toLowerCase().trim(), c._id]));

  const importedList = [];
  const errors = [];

  for (let i = 0; i < services.length; i++) {
    const row = services[i];
    const name = row.name || row.serviceName || row["Service Name"];
    if (!name || !name.trim()) {
      errors.push(`Row ${i + 1}: Service Name is required`);
      continue;
    }

    let serviceCode = row.serviceCode || row["Service Code"];
    if (!serviceCode || !serviceCode.trim()) {
      serviceCode = await generateServiceCode();
    }

    const categoryName = (row.category || row.categoryName || row["Category"] || "").toLowerCase().trim();
    const categoryId = categoryMap.get(categoryName) || null;
    const priceWithoutTax = Number(row.priceWithoutTax || row["Price"] || row.salesPrice || 0);
    const salesPrice = Number(row.salesPrice || row["Sales Price"] || priceWithoutTax);

    try {
      const created = await Service.create(withCompany(req, companyId, {
        serviceCode: serviceCode.trim(),
        name: name.trim(),
        serviceName: name.trim(),
        businessType: req.businessLocked ? req.businessType : (row.businessType || "both"),
        categoryId,
        priceWithoutTax,
        salesPrice,
        hsn: row.hsn || row["HSN"] || "",
        sac: row.sac || row["SAC"] || "",
        description: row.description || row["Description"] || "",
        status: "Active",
      }));
      importedList.push(created);
    } catch (err) {
      errors.push(`Row ${i + 1}: ${err.message}`);
    }
  }

  return res.status(200).json(
    new apiResponse(200, `Successfully imported ${importedList.length} services`, {
      importedCount: importedList.length,
      failedCount: errors.length,
      errors,
    })
  );
});

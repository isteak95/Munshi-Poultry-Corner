import mongoose from "mongoose";
import { TrashLog } from "../models/trashLog.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { escapeRegex } from "../utils/searchHelper.js";
import { bdStartOfDay, bdEndOfDay } from "../utils/bdTime.js";
import { scoped } from "../utils/access.js";
import { requestBusiness, andConditions, businessFieldCondition } from "../utils/businessFilterHelper.js";

// Deleted History / Trash Box - gated by the trash_view / trash_delete permissions (trash.routes.js).
// There is deliberately NO restore: entries are read-only snapshots until permanently removed.

// ONE visibility rule (utils/access.js): Super Admin every company, Admin own company, Manager only
// entries of their own warehouse (never "who did it").
// Topbar business (Poultry / Medicine / All): records of that business, shared ("both") records and
// records that carry no business at all (users, roles ...). A locked user only ever sees their business.
const withScope = (req, query) =>
  scoped(req, andConditions(query, businessFieldCondition(requestBusiness(req), { includeUnset: true })));

// GET /api/v1/trash?module=&search=&startDate=&endDate=&page=&limit=
export const getTrashLogs = asyncHandler(async (req, res) => {
  const { module: moduleName, search, startDate, endDate } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 25));

  const query = {};
  if (moduleName && moduleName !== "all") query.module = moduleName;

  if (startDate || endDate) {
    query.deletedAt = {};
    if (startDate) query.deletedAt.$gte = bdStartOfDay(startDate);
    if (endDate) query.deletedAt.$lte = bdEndOfDay(endDate);
  }

  if (search && String(search).trim()) {
    const rx = new RegExp(escapeRegex(String(search).trim()), "i");
    query.$or = [
      { code: rx },
      { title: rx },
      { partyName: rx },
      { module: rx },
      { warehouseName: rx },
      { deletedByName: rx },
      { deletedByRole: rx },
    ];
  }

  const [logs, total, moduleCounts] = await Promise.all([
    TrashLog.find(withScope(req, query))
      .select("-snapshot")
      .sort({ deletedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    TrashLog.countDocuments(withScope(req, query)),
    // Module list for the filter dropdown (whole visible trash, not the current filter)
    TrashLog.aggregate([{ $match: withScope(req, {}) }, { $group: { _id: "$module", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
  ]);

  return res.status(200).json(
    new apiResponse(200, "Trash logs retrieved successfully", {
      logs,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      modules: moduleCounts.map((m) => ({ module: m._id, count: m.count })),
      grandTotal: moduleCounts.reduce((sum, m) => sum + m.count, 0),
    })
  );
});

// GET /api/v1/trash/:id   (full entry including the snapshot)
export const getTrashLogById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new apiError(404, "Trash entry not found");
  }
  const log = await TrashLog.findOne(withScope(req, { _id: id })).lean();
  if (!log) {
    throw new apiError(404, "Trash entry not found");
  }
  return res.status(200).json(new apiResponse(200, "Trash entry retrieved successfully", log));
});

// DELETE /api/v1/trash/:id   (permanent - cannot be undone)
export const deleteTrashLog = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new apiError(404, "Trash entry not found");
  }
  const log = await TrashLog.findOneAndDelete(withScope(req, { _id: id }));
  if (!log) {
    throw new apiError(404, "Trash entry not found");
  }
  return res.status(200).json(new apiResponse(200, "Trash entry permanently deleted", { _id: id }));
});

// DELETE /api/v1/trash   (Clear All - permanent)
export const clearTrashLogs = asyncHandler(async (req, res) => {
  // Clears only what the user can see (Super Admin: everything)
  const result = await TrashLog.deleteMany(withScope(req, {}));
  return res
    .status(200)
    .json(new apiResponse(200, "Trash Box cleared permanently", { deletedCount: result.deletedCount || 0 }));
});

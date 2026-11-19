import mongoose from "mongoose";
import { EditLog } from "../models/editLog.model.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { escapeRegex } from "../utils/searchHelper.js";
import { bdStartOfDay, bdEndOfDay } from "../utils/bdTime.js";
import { scoped } from "../utils/access.js";
import { requestBusiness, andConditions, businessFieldCondition } from "../utils/businessFilterHelper.js";

// Edit History Section - gated by the edit_history_view / edit_history_delete permissions
// (editHistory.routes.js). Entries are read-only before / after snapshots; nothing is ever restored.

// ONE visibility rule (utils/access.js): Super Admin every company, Admin own company, Manager only
// entries of their own warehouse (never "who did it").
// Topbar business (Poultry / Medicine / All): records of that business, shared ("both") records and
// records that carry no business at all (users, roles ...). A locked user only ever sees their business.
const withScope = (req, query) =>
  scoped(req, andConditions(query, businessFieldCondition(requestBusiness(req), { includeUnset: true })));

// GET /api/v1/edit-history?module=&search=&startDate=&endDate=&page=&limit=
export const getEditLogs = asyncHandler(async (req, res) => {
  const { module: moduleName, search, startDate, endDate } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 25));

  const query = {};
  if (moduleName && moduleName !== "all") query.module = moduleName;

  if (startDate || endDate) {
    query.editedAt = {};
    if (startDate) query.editedAt.$gte = bdStartOfDay(startDate);
    if (endDate) query.editedAt.$lte = bdEndOfDay(endDate);
  }

  if (search && String(search).trim()) {
    const rx = new RegExp(escapeRegex(String(search).trim()), "i");
    query.$or = [
      { code: rx },
      { title: rx },
      { partyName: rx },
      { module: rx },
      { warehouseName: rx },
      { editedByName: rx },
      { editedByRole: rx },
    ];
  }

  const [logs, total, moduleCounts] = await Promise.all([
    EditLog.find(withScope(req, query))
      .select("-before -after")
      .sort({ editedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    EditLog.countDocuments(withScope(req, query)),
    // Module list for the filter dropdown (whole visible history, not the current filter)
    EditLog.aggregate([
      { $match: withScope(req, {}) },
      { $group: { _id: "$module", count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
  ]);

  // The list only needs a short preview of what changed (the full list comes with GET /:id)
  const slim = logs.map(({ changes, ...rest }) => ({
    ...rest,
    changedFields: (changes || []).slice(0, 6).map((c) => c.field),
  }));

  return res.status(200).json(
    new apiResponse(200, "Edit history retrieved successfully", {
      logs: slim,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      modules: moduleCounts.map((m) => ({ module: m._id, count: m.count })),
      grandTotal: moduleCounts.reduce((sum, m) => sum + m.count, 0),
    })
  );
});

// GET /api/v1/edit-history/:id   (full entry: before / after snapshots + every change)
export const getEditLogById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new apiError(404, "Edit history entry not found");
  }
  const log = await EditLog.findOne(withScope(req, { _id: id })).lean();
  if (!log) {
    throw new apiError(404, "Edit history entry not found");
  }
  return res.status(200).json(new apiResponse(200, "Edit history entry retrieved successfully", log));
});

// DELETE /api/v1/edit-history/:id   (permanent - cannot be undone)
export const deleteEditLog = asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new apiError(404, "Edit history entry not found");
  }
  const log = await EditLog.findOneAndDelete(withScope(req, { _id: id }));
  if (!log) {
    throw new apiError(404, "Edit history entry not found");
  }
  return res.status(200).json(new apiResponse(200, "Edit history entry permanently deleted", { _id: id }));
});

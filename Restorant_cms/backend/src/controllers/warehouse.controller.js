import mongoose from "mongoose";
import { Warehouse } from "../models/warehouse.model.js";
import { User } from "../models/user.model.js";
import { Item } from "../models/item.model.js";
import { Sale } from "../models/sale.model.js";
import { Purchase } from "../models/purchase.model.js";
import { Account } from "../models/account.model.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { scoped, visibilityFilter, resolveCompany, withCompany, roleOf, companyOf } from "../utils/access.js";

// A warehouse document IS the warehouse: a Manager sees only their own (_id), Admin their company's
const WAREHOUSE_SCOPE = { fields: ["_id"] };
const ITEM_FIELDS = ["warehouseId", "warehouseStocks.warehouseId"];
import { logDeletion } from "../utils/trashHelper.js";
import { requestBusiness, andConditions, buildBusinessItemCondition } from "../utils/businessFilterHelper.js";

// Keeps Manager <-> Warehouse in sync on the User document.
// managerId: undefined = untouched, ""/null = unassign current managers, id = assign.
const syncWarehouseManager = async (req, warehouse, managerId) => {
  if (managerId === undefined) return;
  // Assigning / releasing a warehouse manager edits that user: Admin / Super Admin only.
  // A Manager editing their warehouse never moves any manager (field ignored, rest of the edit saved).
  if (roleOf(req.user) === "manager") return;
  const whId = warehouse._id;
  // The manager must belong to the warehouse's own company (Super Admin included)
  const companyAdminId = warehouse.adminId || companyOf(req);
  const validId = managerId && mongoose.Types.ObjectId.isValid(managerId);

  // Release any other manager currently bound to this warehouse
  const releaseFilter = { warehouseId: whId, roleName: { $nin: ["Super Admin", "Admin"] } };
  if (validId) releaseFilter._id = { $ne: managerId };
  await User.updateMany(releaseFilter, { $set: { warehouseId: null } });

  if (!validId) return;

  const manager = await User.findById(managerId);
  if (!manager) throw new apiError(404, "Manager not found");
  if (["Super Admin", "Admin"].includes(manager.roleName)) {
    throw new apiError(400, "Admin accounts cannot be assigned to a warehouse as manager");
  }
  if (String(manager.adminId) !== String(companyAdminId)) {
    throw new apiError(403, "You can only assign managers from your own company");
  }
  manager.warehouseId = whId;
  await manager.save();
};

// GET /api/v1/warehouses
export const getAllWarehouses = asyncHandler(async (req, res) => {
  const businessType = requestBusiness(req);
  const adminIdQuery = req.query.adminId;
  const isSuper = roleOf(req.user) === "super";

  const andConditions = [];

  if (businessType && businessType !== "all") {
    andConditions.push({ businessType: { $in: [businessType, "both"] } });
  }

  // Super Admin filtering by specific company / admin
  if (isSuper && adminIdQuery && adminIdQuery !== "all") {
    if (adminIdQuery === "unassigned") {
      andConditions.push({ $or: [{ adminId: null }, { adminId: { $exists: false } }] });
    } else if (mongoose.Types.ObjectId.isValid(adminIdQuery)) {
      andConditions.push({ adminId: new mongoose.Types.ObjectId(adminIdQuery) });
    }
  } else {
    // ?scope=company -> every warehouse of the user's company (e.g. stock-transfer DESTINATION picker).
    // Without it a Manager only sees their own warehouse.
    const scopeFilter =
      req.query.scope === "company" ? visibilityFilter(req, { scope: "company" }) : visibilityFilter(req, WAREHOUSE_SCOPE);
    if (Object.keys(scopeFilter).length > 0) {
      andConditions.push(scopeFilter);
    }
  }

  const finalFilter = andConditions.length > 0 ? { $and: andConditions } : {};

  const warehouses = await Warehouse.find(finalFilter)
    .populate("adminId", "name email username mobile")
    .populate("createdBy", "name email username roleName")
    .sort({ isDefault: -1, createdAt: 1 });

  // Compute live inventory statistics accurately for each warehouse
  const warehousesWithStats = await Promise.all(
    warehouses.map(async (wh) => {
      // Aggregate items stored in this warehouse
      const stats = await Item.aggregate([
        { $unwind: "$warehouseStocks" },
        {
          $match: {
            "warehouseStocks.warehouseId": wh._id,
            "warehouseStocks.quantity": { $gt: 0 },
          },
        },
        {
          $group: {
            _id: null,
            totalItems: { $sum: 1 },
            availableStock: { $sum: "$warehouseStocks.quantity" },
            worth: {
              $sum: {
                $multiply: [
                  "$warehouseStocks.quantity",
                  { $ifNull: ["$purchasePrice", 0] },
                ],
              },
            },
          },
        },
      ]);

      let s = stats[0] || { totalItems: 0, availableStock: 0, worth: 0 };

      // Fallback: If this is the default warehouse and no warehouseStocks records exist yet,
      // count currentStock from all active items
      if (s.availableStock === 0 && (wh.isDefault || /Main Warehouse|প্রধান গুদাম/i.test(wh.name))) {
        const fallbackStats = await Item.aggregate([
          { $match: { currentStock: { $gt: 0 } } },
          {
            $group: {
              _id: null,
              totalItems: { $sum: 1 },
              availableStock: { $sum: "$currentStock" },
              worth: {
                $sum: {
                  $multiply: ["$currentStock", { $ifNull: ["$purchasePrice", 0] }],
                },
              },
            },
          },
        ]);
        if (fallbackStats[0]) s = fallbackStats[0];
      }

      return {
        ...wh.toObject(),
        totalItems: s.totalItems || 0,
        availableStock: s.availableStock || 0,
        worth: s.worth || 0,
      };
    })
  );

  return res
    .status(200)
    .json(new apiResponse(200, "Warehouses fetched successfully", warehousesWithStats));
});

// GET /api/v1/warehouses/:id
export const getWarehouseById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id }, WAREHOUSE_SCOPE);
  const warehouse = await Warehouse.findOne(query)
    .populate("adminId", "name email username mobile")
    .populate("createdBy", "name email username");

  if (!warehouse) {
    throw new apiError(404, "Warehouse not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Warehouse fetched successfully", warehouse));
});

// GET /api/v1/warehouses/:id/stock
export const getWarehouseStock = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id }, WAREHOUSE_SCOPE);
  const warehouse = await Warehouse.findOne(query)
    .populate("adminId", "name email username mobile")
    .populate("createdBy", "name email username");
  if (!warehouse) {
    throw new apiError(404, "Warehouse not found");
  }

  // Find all items with stock in this warehouse
  const itemMatch = {
    $or: [
      { "warehouseStocks.warehouseId": warehouse._id, "warehouseStocks.quantity": { $gt: 0 } },
      // Fallback for default warehouse
      ...(warehouse.isDefault || /Main Warehouse|প্রধান গুদাম/i.test(warehouse.name)
        ? [{ currentStock: { $gt: 0 } }]
        : []),
    ],
  };
  // Items need their own scope (warehouse scope above is built for Warehouse docs)
  const itemScope = visibilityFilter(req, { fields: ITEM_FIELDS });
  // Godown stock follows the topbar business: products by category, same rule as the Items list
  const finalItemFilter = andConditions(itemMatch, await buildBusinessItemCondition(requestBusiness(req)), itemScope);

  const items = await Item.find(finalItemFilter)
    .populate("categoryId", "name")
    .populate("brandId", "name")
    .populate("unitId", "name");

  const stockList = items.map((item) => {
    const whStock = (item.warehouseStocks || []).find(
      (w) => String(w.warehouseId) === String(warehouse._id)
    );
    const quantity = whStock ? whStock.quantity : item.currentStock || 0;
    const purchasePrice = Number(item.purchasePrice) || 0;
    const salesPrice = Number(item.salesPrice) || 0;
    return {
      _id: item._id,
      itemCode: item.itemCode || item.code || "-",
      itemName: item.name || item.itemName || "-",
      categoryName: item.categoryId?.name || "-",
      brandName: item.brandId?.name || "-",
      unitName: item.unitId?.name || "Unit",
      quantity,
      purchasePrice,
      salesPrice,
      totalWorth: Math.round(quantity * purchasePrice * 100) / 100,
      businessType: item.businessType || "poultry",
    };
  });

  return res.status(200).json(
    new apiResponse(200, "Warehouse stock fetched successfully", {
      warehouse,
      totalItems: stockList.length,
      totalQuantity: stockList.reduce((acc, i) => acc + i.quantity, 0),
      totalWorth: stockList.reduce((acc, i) => acc + i.totalWorth, 0),
      items: stockList,
    })
  );
});

// POST /api/v1/warehouses
export const createWarehouse = asyncHandler(async (req, res) => {
  const { name, warehouseName, mobile, email, address, businessType, status, managerId } = req.body;
  const finalName = name || warehouseName;

  if (req.user?.roleName === "Super Admin") {
    throw new apiError(403, "সুপার এডমিন সরাসরি গোডাউন তৈরি করেন না। ক্লায়েন্ট এডমিনরা তাদের নিজস্ব কোম্পানি ড্যাশবোর্ড থেকে গোডাউন তৈরি করবেন।");
  }

  if (!finalName || !finalName.trim()) {
    throw new apiError(400, "Warehouse Name is required");
  }

  const userAssigned = (req.user?.assignedBusiness || req.user?.businessType || "").toLowerCase().trim();
  const effectiveBusiness = req.user?.roleName !== "Super Admin" && userAssigned && userAssigned !== "both"
    ? userAssigned
    : (businessType || (req.businessType === "all" ? "both" : req.businessType) || "both");

  const warehousePayload = withCompany(req, await resolveCompany(req, req.body), {
    name: finalName.trim(),
    warehouseName: finalName.trim(),
    mobile: mobile || "",
    email: email || "",
    address: address || "",
    businessType: effectiveBusiness,
    status: status || "Active",
  });

  const warehouse = await Warehouse.create(warehousePayload);
  try {
    await syncWarehouseManager(req, warehouse, managerId);
  } catch (err) {
    await Warehouse.deleteOne({ _id: warehouse._id }); // roll back so both sides stay consistent
    throw err;
  }

  return res
    .status(201)
    .json(new apiResponse(201, "Warehouse created successfully", warehouse));
});

// PUT /api/v1/warehouses/:id
export const updateWarehouse = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, warehouseName, mobile, email, address, businessType, status, managerId } = req.body;
  const finalName = name || warehouseName;

  if (finalName && !finalName.trim()) {
    throw new apiError(400, "Warehouse Name cannot be empty");
  }

  const query = scoped(req, { _id: id }, WAREHOUSE_SCOPE);

  const warehouse = await Warehouse.findOneAndUpdate(
    query,
    {
      ...(finalName ? { name: finalName.trim(), warehouseName: finalName.trim() } : {}),
      mobile: mobile !== undefined ? mobile : "",
      email: email !== undefined ? email : "",
      address: address !== undefined ? address : "",
      ...(businessType ? { businessType } : {}),
      ...(status ? { status } : {}),
    },
    { new: true, runValidators: true }
  );

  if (!warehouse) {
    throw new apiError(404, "Warehouse not found");
  }

  // Cashboxes keep a copy of their warehouse name: keep it in step with a rename
  if (finalName) {
    await Account.updateMany(
      { warehouseId: warehouse._id, warehouseName: { $ne: warehouse.name } },
      { $set: { warehouseName: warehouse.name } }
    );
  }

  await syncWarehouseManager(req, warehouse, managerId);

  return res
    .status(200)
    .json(new apiResponse(200, "Warehouse updated successfully", warehouse));
});

// PATCH /api/v1/warehouses/:id/status
export const toggleWarehouseStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id }, WAREHOUSE_SCOPE);
  const warehouse = await Warehouse.findOne(query)
    .populate("adminId", "name email username mobile")
    .populate("createdBy", "name email username");

  if (!warehouse) {
    throw new apiError(404, "Warehouse not found");
  }

  warehouse.status = warehouse.status === "Active" ? "Inactive" : "Active";
  await warehouse.save();

  return res
    .status(200)
    .json(new apiResponse(200, `Warehouse status changed to ${warehouse.status}`, warehouse));
});

// DELETE /api/v1/warehouses/:id
export const deleteWarehouse = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const query = scoped(req, { _id: id }, WAREHOUSE_SCOPE);
  const warehouse = await Warehouse.findOne(query)
    .populate("adminId", "name email username mobile")
    .populate("createdBy", "name email username");

  if (!warehouse) {
    throw new apiError(404, "Warehouse not found");
  }

  // Guard 1: Protect Main Warehouse / Default Warehouse
  if (warehouse.isDefault || /Main Warehouse|প্রধান গুদাম/i.test(warehouse.name)) {
    throw new apiError(
      400,
      "প্রধান গুদাম (Main Warehouse) ডিলিট করা যাবে না। এটি সিস্টেমের ডিফল্ট গুদাম।"
    );
  }

  // Guard 2: Protect warehouse holding active stock
  const stockCount = await Item.countDocuments({
    "warehouseStocks.warehouseId": warehouse._id,
    "warehouseStocks.quantity": { $gt: 0 },
  });
  if (stockCount > 0) {
    throw new apiError(
      400,
      "এই গুদামে এখনো পণ্য মজুত রয়েছে (Stock > 0)। স্টক ট্রান্সফার বা খালি না করে গুদাম ডিলিট করা সম্ভব নয়।"
    );
  }

  // Guard 3: Protect warehouse linked to Sales or Purchases
  const [saleCount, purchaseCount] = await Promise.all([
    Sale.countDocuments({ warehouseId: id }),
    Purchase.countDocuments({ warehouseId: id }),
  ]);
  if (saleCount > 0 || purchaseCount > 0) {
    throw new apiError(
      400,
      `এই গুদামের সাথে ${saleCount}টি বিক্রয় ও ${purchaseCount}টি ক্রয় ভাউচার সংযুক্ত রয়েছে। তাই এটি ডিলিট করা যাবে না।`
    );
  }

  await logDeletion(req, "Warehouse", warehouse);
  await Warehouse.deleteOne({ _id: warehouse._id });

  return res
    .status(200)
    .json(new apiResponse(200, "Warehouse deleted successfully", { _id: id }));
});

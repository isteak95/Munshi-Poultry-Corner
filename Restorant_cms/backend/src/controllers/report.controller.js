import { Sale } from "../models/sale.model.js";
import { SalesReturn } from "../models/salesReturn.model.js";
import { Purchase } from "../models/purchase.model.js";
import { PurchaseReturn } from "../models/purchaseReturn.model.js";
import { Expense } from "../models/expense.model.js";
import { Customer } from "../models/customer.model.js";
import { Supplier } from "../models/supplier.model.js";
import { Item } from "../models/item.model.js";
import { StockAdjustment } from "../models/stockAdjustment.model.js";
import { PartyPayment } from "../models/partyPayment.model.js";
import { BigChick } from "../models/bigChick.model.js";
import { voucherRateProfit } from "../utils/bigChickRates.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiResponse } from "../utils/apiResponse.js";
import { Warehouse } from "../models/warehouse.model.js";
import { visibilityFilter, warehouseOf } from "../utils/access.js";

// Products are visible through their warehouse stock (Manager: own warehouse; Admin: company)
const ITEM_FIELDS = ["warehouseId", "warehouseStocks.warehouseId"];
import { getWarehouseQty } from "../utils/stockHelper.js";
import { bdStartOfDay, bdEndOfDay, bdDayString } from "../utils/bdTime.js";
import mongoose from "mongoose";
import {
  requestBusiness,
  businessFieldCondition,
  buildBusinessDocCondition,
  buildBusinessItemCondition,
  bigChickBusinessCondition,
} from "../utils/businessFilterHelper.js";

// GET /api/v1/reports/summary
export const getBusinessSummaryReport = asyncHandler(async (req, res) => {
  const { businessType, startDate, endDate, warehouseId } = req.query;
  // ONE visibility rule (utils/access.js) - the same one every list uses, so Reports = lists
  const txScope = visibilityFilter(req, { warehouseId });
  const catalogScope = visibilityFilter(req, { warehouseId, fields: ITEM_FIELDS });

  const merge = (base, scope) => {
    const hasBase = base && Object.keys(base).length > 0;
    const hasScope = scope && Object.keys(scope).length > 0;
    if (hasBase && hasScope) return { $and: [base, scope] };
    if (hasScope) return scope;
    return base || {};
  };

  const dateFilter = (dateField) => {
    const f = {};
    if (startDate || endDate) {
      f[dateField] = {};
      if (startDate) f[dateField].$gte = bdStartOfDay(startDate);
      if (endDate) f[dateField].$lte = bdEndOfDay(endDate);
    }
    return f;
  };

  // ONE business rule for the whole app (utils/businessFilterHelper.js), identical to the Sales /
  // Purchase / Returns lists, the Items list and the Dashboard:
  //   memos (sales, purchases, returns)  -> by their product lines
  //   products                           -> by category
  //   everything else                    -> saved businessType (or "both" = shared by both)
  const biz = requestBusiness(req, businessType);
  const docBiz = (await buildBusinessDocCondition(biz)) || {};
  const itemBiz = (await buildBusinessItemCondition(biz)) || {};
  const fieldBiz = businessFieldCondition(biz) || {};

  // 1. Sales
  const salesQuery = merge({
    ...docBiz,
    ...dateFilter("salesDate"),
    salesStatus: "Final",
  }, txScope);
  const sales = await Sale.find(salesQuery);
  const totalSalesAmount = sales.reduce((acc, s) => acc + (s.grandTotal || 0), 0);
  const totalSalesPaid = sales.reduce((acc, s) => acc + (s.paidAmount || 0), 0);
  const totalSalesDue = sales.reduce((acc, s) => acc + (s.dueAmount || 0), 0);

  // 2. Sales Returns
  const salesReturnsQuery = merge({
    ...docBiz,
    ...dateFilter("returnDate"),
    returnStatus: "Return",
  }, txScope);
  const salesReturns = await SalesReturn.find(salesReturnsQuery);
  const totalSalesReturnAmount = salesReturns.reduce((acc, sr) => acc + (sr.grandTotal || 0), 0);
  const totalSalesReturnPaid = salesReturns.reduce((acc, sr) => acc + (sr.paidAmount || 0), 0);

  // 3. Purchases
  const purchasesQuery = merge({
    ...docBiz,
    ...dateFilter("purchaseDate"),
    purchaseStatus: "Received",
  }, txScope);
  const purchases = await Purchase.find(purchasesQuery);
  const totalPurchaseAmount = purchases.reduce((acc, p) => acc + (p.grandTotal || 0), 0);
  const totalPurchasePaid = purchases.reduce((acc, p) => acc + (p.paidAmount || 0), 0);
  const totalPurchaseDue = purchases.reduce((acc, p) => acc + (p.dueAmount || 0), 0);

  // 4. Purchase Returns
  const purchaseReturnsQuery = merge({
    ...docBiz,
    ...dateFilter("returnDate"),
    returnStatus: "Return",
  }, txScope);
  const purchaseReturns = await PurchaseReturn.find(purchaseReturnsQuery);
  const totalPurchaseReturnAmount = purchaseReturns.reduce((acc, pr) => acc + (pr.grandTotal || 0), 0);
  const totalPurchaseReturnPaid = purchaseReturns.reduce((acc, pr) => acc + (pr.paidAmount || 0), 0);

  // 5. Expenses
  const expensesQuery = merge({
    ...fieldBiz,
    ...dateFilter("expenseDate"),
  }, txScope);
  const expenses = await Expense.find(expensesQuery);
  const totalExpenseAmount = expenses.reduce((acc, e) => acc + (e.amount || 0), 0);

  // 6. PROFIT & LOSS  (rebuilt)
  //
  //   Net Revenue  = Sales memos (grand total: line + invoice discounts already deducted)
  //                  − Sales Returns − Overall Discounts given to customers afterwards
  //   Net COGS     = TRUE purchase cost of the goods sold − cost of the goods customers returned
  //   Gross Profit = Net Revenue − Net COGS
  //   Net Profit   = Gross Profit − Operating Expenses − Stock written off (damage / expiry / mortality)
  //
  // The old code used `item.unitCost`, which on a sales line is the net SELLING price per unit, so
  // "cost" equalled sales and the profit was meaningless. Cost now comes from `costPrice` (purchase
  // price of the FEFO batches that actually left the warehouse, stored on the memo); memos saved
  // before that field existed fall back to the product's current purchase price.
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const netPurchases = Math.max(0, totalPurchaseAmount - totalPurchaseReturnAmount);

  // 9 (moved up: needed for the loss figure). Stock adjustments of the period
  const adjQuery = merge({
    ...fieldBiz,
    ...dateFilter("adjustmentDate"),
  }, txScope);
  const adjustments = await StockAdjustment.find(adjQuery);

  // Sales memos that returns of this period point at (their lines carry the cost that was booked)
  const linkedSaleIds = [...new Set(salesReturns.map((r) => String(r.saleId || "")).filter((v) => mongoose.Types.ObjectId.isValid(v)))];
  const loadedSales = new Map(sales.map((s) => [String(s._id), s]));
  const missingSaleIds = linkedSaleIds.filter((sid) => !loadedSales.has(sid));
  if (missingSaleIds.length > 0) {
    const extra = await Sale.find({ _id: { $in: missingSaleIds } }).select("items");
    extra.forEach((s) => loadedSales.set(String(s._id), s));
  }

  // Current purchase price of every product involved (fallback cost)
  const costItemIds = new Set();
  sales.forEach((s) => (s.items || []).forEach((l) => l.itemId && costItemIds.add(String(l.itemId))));
  salesReturns.forEach((r) => (r.items || []).forEach((l) => l.itemId && costItemIds.add(String(l.itemId))));
  adjustments.forEach((a) => (a.items || []).forEach((l) => l.itemId && costItemIds.add(String(l.itemId))));
  const costDocs = costItemIds.size
    ? await Item.find({ _id: { $in: [...costItemIds] } }).select("purchasePrice priceWithoutTax").lean()
    : [];
  const fallbackCost = new Map(
    costDocs.map((d) => [String(d._id), Number(d.purchasePrice) || Number(d.priceWithoutTax) || 0])
  );
  const lineCost = (line) =>
    line.costCaptured || Number(line.costPrice) > 0
      ? Number(line.costPrice) || 0
      : fallbackCost.get(String(line.itemId || "")) || 0;

  // 6a. Cost of goods sold + discounts already inside the memo totals (shown for information)
  let grossCOGS = 0;
  let lineDiscountTotal = 0;
  let invoiceDiscountTotal = 0;
  let estimatedCostLines = 0; // legacy lines costed at the product's CURRENT purchase price
  let uncostedSalesAmount = 0;
  let smallChickSalesAmount = 0;
  // NEW: Total Small Chick selling amount


  sales.forEach((s) => { // lines with no known cost at all (e.g. non-stock baby chicks)
    invoiceDiscountTotal += Number(s.discountOnAllAmount) || 0;
    (s.items || []).forEach((line) => {

      // Small Chick full selling price
      if (line.isBabyChick === true) {
        smallChickSalesAmount += Number(line.totalAmount) || 0;
      }

      const qty = Number(line.quantity) || 0;
      const price = Number(line.unitPrice) || 0;
      const disc = Number(line.discount) || 0;
      const perQty = Number(line.discountPerQty) || 0;
      const lineDisc = perQty > 0 ? perQty * qty : line.discountType === "Percentage" ? (price * qty * disc) / 100 : disc;
      lineDiscountTotal += Math.min(Math.max(0, lineDisc), price * qty);

      const cost = lineCost(line);
      if (!line.costCaptured && !(Number(line.costPrice) > 0)) {
        if (cost > 0) estimatedCostLines += 1;
        else uncostedSalesAmount += Number(line.totalAmount) || 0;
      }
      grossCOGS += qty * cost;
    });
  });

  // 6b. Goods that came back: their cost returns to stock, so it leaves COGS again
  let returnedCOGS = 0;
  salesReturns.forEach((ret) => {
    const origin = ret.saleId ? loadedSales.get(String(ret.saleId)) : null;
    (ret.items || []).forEach((line) => {
      const qty = Number(line.quantity) || 0;
      const soldLine = origin
        ? (origin.items || []).find((l) => l.itemId && String(l.itemId) === String(line.itemId))
        : null;
      const cost = soldLine ? lineCost(soldLine) : fallbackCost.get(String(line.itemId || "")) || 0;
      returnedCOGS += qty * cost;
    });
  });

  // 6c. Overall Discounts (সার্বিক ছাড়) granted to customers after the memo: revenue given away
  const overallDiscountRows = await PartyPayment.find(
    merge(
      {
        partyType: "Customer",
        paymentCategory: "Discount",
        ...dateFilter("paymentDate"),
        ...fieldBiz,
      },
      txScope
    )
  ).select("amount");
  const overallDiscountTotal = overallDiscountRows.reduce((acc, d) => acc + (Number(d.amount) || 0), 0);

  // Net Sales Calculation
const netSales = r2(
  totalSalesAmount -
  totalSalesReturnAmount -
  overallDiscountTotal
);

  // 6d. Stock written off (every "Subtraction" line of a stock adjustment) valued at purchase cost
  let totalAdjustmentLossAmount = 0;
  let mortalityQty = 0;
  adjustments.forEach((adj) => {
    const isMortality = /mortality/i.test(adj.reasonType || "");
    (adj.items || []).forEach((line) => {
      if (line.type !== "Subtraction") return;
      const qty = Number(line.quantity) || 0;
      const cost = Number(line.unitCost) > 0 ? Number(line.unitCost) : fallbackCost.get(String(line.itemId || "")) || 0;
      totalAdjustmentLossAmount += qty * cost;
      if (isMortality) mortalityQty += qty;
    });
  });

  // 6e. Big Chick "আলাদা রেট" profit (POULTRY only): (buyer rate − customer rate) × KG / pieces of
  //     every row with a separate rate, by voucher date, same warehouse scope. Can be negative.
  //     bigChickBusinessCondition() matches nothing for "medicine", so Medicine never shows it.
  const bigChickRateDocs = await BigChick.find(
    merge(
      {
        ...dateFilter("bigChickDate"),
        "rows.separateRate": true,
        ...(bigChickBusinessCondition(biz) || {}),
      },
      txScope
    )
  )
    .select("rows")
    .lean();
  const bigChickRateProfit = r2(bigChickRateDocs.reduce((acc, d) => acc + voucherRateProfit(d), 0));


const netCOGS = r2(Math.max(0, grossCOGS - returnedCOGS));
const stockLoss = r2(totalAdjustmentLossAmount);

smallChickSalesAmount = r2(smallChickSalesAmount);

// Gross Profit after Small Chick deduction
const grossProfit = r2(
  netSales -
  netCOGS +
  bigChickRateProfit -
  smallChickSalesAmount
);

// Net Profit after expenses and stock loss
const netProfit = r2(
  grossProfit -
  totalExpenseAmount -
  stockLoss
);

const calculatedCOGS = netCOGS;


  // 7. Customer & Supplier Dues (including openingBalance / সাবেক বাকি for 100% parity)
  const custQuery = merge(fieldBiz, txScope);
  const customers = await Customer.find(custQuery).select("salesDue openingBalance");
  const totalCustomerReceivable = customers.reduce(
    (acc, c) => acc + ((Number(c.salesDue) || 0) + (Number(c.openingBalance) || 0)),
    0
  );

  const suppQuery = merge(fieldBiz, txScope);
  const suppliers = await Supplier.find(suppQuery).select("purchaseDue openingBalance");
  const totalSupplierPayable = suppliers.reduce(
    (acc, s) => acc + ((Number(s.purchaseDue) || 0) + (Number(s.openingBalance) || 0)),
    0
  );

  // 8. Inventory Valuation
  const itemQuery = merge(itemBiz, catalogScope);
  const items = await Item.find(itemQuery);
  let totalStockQuantity = 0;
  let totalStockValuationCost = 0;
  let totalStockValuationSales = 0;
  let lowStockCount = 0;

  items.forEach((item) => {
    const qty = item.currentStock || 0;
    const cost = item.purchasePrice || item.costPrice || 0;
    const price = item.salesPrice || item.price || 0;
    totalStockQuantity += qty;
    totalStockValuationCost += qty * cost;
    totalStockValuationSales += qty * price;
    if (qty <= (item.alertQuantity || item.minStockLevel || 5)) {
      lowStockCount++;
    }
  });

  return res.status(200).json(
    new apiResponse(200, "Executive Business Summary Report generated successfully", {
      period: {
        startDate: startDate || "All Time",
        endDate: endDate || "Current Date",
        businessType: biz === "all" ? "All Businesses" : biz,
      },
      salesSummary: {
        count: sales.length,
        totalSales: totalSalesAmount,
        totalReceived: totalSalesPaid,
        totalSalesDue: totalSalesDue,
        totalReturns: totalSalesReturnAmount,
        overallDiscounts: r2(overallDiscountTotal),
        lineDiscounts: r2(lineDiscountTotal),
        invoiceDiscounts: r2(invoiceDiscountTotal),
        netSales,
      },
      purchaseSummary: {
        count: purchases.length,
        totalPurchases: totalPurchaseAmount,
        totalPaid: totalPurchasePaid,
        totalPurchaseDue: totalPurchaseDue,
        totalReturns: totalPurchaseReturnAmount,
        netPurchases,
        cogs: calculatedCOGS,
      },
      expenseSummary: {
        count: expenses.length,
        totalExpenses: totalExpenseAmount,
      },
      profitAndLoss: {
        grossSales: r2(totalSalesAmount),
        salesReturns: r2(totalSalesReturnAmount),
        overallDiscounts: r2(overallDiscountTotal),
        netRevenue: netSales,
        costOfGoodsSold: r2(grossCOGS),
        costOfGoodsReturned: r2(returnedCOGS),
        netCostOfGoodsSold: netCOGS,
        smallChickSalesAmount: r2(smallChickSalesAmount),
        bigChickRateProfit,
        bigChickRateProfitApplies: biz !== "medicine",
        grossProfit,
        grossMarginPercentage: netSales > 0 ? Number(((grossProfit / netSales) * 100).toFixed(2)) : 0,
        operatingExpenses: r2(totalExpenseAmount),
        stockLoss,
        netProfit,
        netMarginPercentage: netSales > 0 ? Number(((netProfit / netSales) * 100).toFixed(2)) : 0,
        // Data-quality notes for the reader
        estimatedCostLines,
        uncostedSalesAmount: r2(uncostedSalesAmount),
      },
      ledgerBalances: {
        customerReceivableBaki: totalCustomerReceivable,
        supplierPayableDue: totalSupplierPayable,
      },
      inventoryOverview: {
        totalItemsCount: items.length,
        totalStockQuantity,
        stockValuationAtCost: totalStockValuationCost,
        stockValuationAtSales: totalStockValuationSales,
        lowStockItemsCount: lowStockCount,
        mortalityLossAmount: totalAdjustmentLossAmount,
        mortalityQty,
      },
    })
  );
});

// GET /api/v1/reports/parties-due
export const getPartiesDueReport = asyncHandler(async (req, res) => {
  const { businessType } = req.query;
  // Parties by their saved business ("both" = trades in both) - same rule as the Customer / Supplier lists
  const filter = businessFieldCondition(requestBusiness(req, businessType)) || {};

  const txScope = visibilityFilter(req, { warehouseId: req.query.warehouseId });
  const custQuery = Object.keys(txScope).length > 0
    ? { $and: [filter, { $or: [{ salesDue: { $gt: 0 } }, { openingBalance: { $gt: 0 } }] }, txScope] }
    : { ...filter, $or: [{ salesDue: { $gt: 0 } }, { openingBalance: { $gt: 0 } }] };

  const rawCustomers = await Customer.find(custQuery)
    .select("customerCode customerName name mobile email address salesDue openingBalance businessType");

  const customers = rawCustomers
    .map((c) => {
      const sDue = Number(c.salesDue) || 0;
      const opBal = Number(c.openingBalance) || 0;
      const advBal = Number(c.advanceBalance) || 0;
      const totalDue = Math.max(0, Math.round(((sDue + opBal) - advBal) * 100) / 100);
      return {
        _id: c._id,
        customerCode: c.customerCode || "-",
        customerName: c.customerName || c.name || "-",
        mobile: c.mobile || "-",
        email: c.email || "-",
        address: c.address || "-",
        salesDue: sDue,
        openingBalance: opBal,
        advanceBalance: advBal,
        totalDue,
        businessType: c.businessType || "both",
      };
    })
    .filter((c) => c.totalDue > 0);

  const suppQuery = Object.keys(txScope).length > 0
    ? { $and: [filter, { $or: [{ purchaseDue: { $gt: 0 } }, { openingBalance: { $gt: 0 } }] }, txScope] }
    : { ...filter, $or: [{ purchaseDue: { $gt: 0 } }, { openingBalance: { $gt: 0 } }] };

  const rawSuppliers = await Supplier.find(suppQuery)
    .select("supplierCode supplierName name mobile email address purchaseDue openingBalance advanceBalance businessType");

  const suppliers = rawSuppliers
    .map((s) => {
      const pDue = Number(s.purchaseDue) || 0;
      const opBal = Number(s.openingBalance) || 0;
      const advBal = Number(s.advanceBalance) || 0;
      const totalDue = Math.max(0, Math.round(((pDue + opBal) - advBal) * 100) / 100);
      return {
        _id: s._id,
        supplierCode: s.supplierCode || "-",
        supplierName: s.supplierName || s.name || "-",
        mobile: s.mobile || "-",
        email: s.email || "-",
        address: s.address || "-",
        purchaseDue: pDue,
        openingBalance: opBal,
        advanceBalance: advBal,
        totalDue,
        businessType: s.businessType || "both",
      };
    })
    .filter((s) => s.totalDue > 0);

  const totalReceivable = customers.reduce((a, c) => a + c.totalDue, 0);
  const totalPayable = suppliers.reduce((a, s) => a + s.totalDue, 0);

  return res.status(200).json(
    new apiResponse(200, "Parties Due ledger report fetched", {
      receivableCustomers: customers,
      payableSuppliers: suppliers,
      totalReceivable,
      totalPayable,
    })
  );
});

// GET /api/v1/reports/stock-health   (?warehouseId=  optional for Admin / Super Admin)
// Low-stock list + BATCH-level expiry report, both per warehouse.
export const getStockHealthReport = asyncHandler(async (req, res) => {
  const { businessType, warehouseId, days, expiryFilter = "default" } = req.query;
  // Products by category - same rule as the Items list / Godown stock
  const filter = (await buildBusinessItemCondition(requestBusiness(req, businessType))) || {};

  // Manager: locked to the assigned warehouse. Admin / Super Admin: optional ?warehouseId=
  const whFilter =
    warehouseOf(req) || (warehouseId && mongoose.Types.ObjectId.isValid(warehouseId) ? warehouseId : null);
  const windowDays = Math.max(1, Number(days) || 60);

  const catalogScope = visibilityFilter(req, { warehouseId: whFilter, fields: ITEM_FIELDS });
  const itemQuery = Object.keys(catalogScope).length > 0 ? { $and: [filter, catalogScope] } : filter;

  const [items, whDocs] = await Promise.all([
    Item.find(itemQuery).populate("categoryId", "name").populate("brandId", "name").populate("unitId", "name"),
    Warehouse.find({}, "name warehouseName"),
  ]);
  const whNames = new Map(whDocs.map((w) => [String(w._id), w.name || w.warehouseName]));

  const stockIn = (i) => (whFilter ? getWarehouseQty(i, whFilter) : i.currentStock || 0);
  const lowStock = items
    .filter((i) => stockIn(i) <= (i.alertQuantity || i.minStockLevel || 5))
    .map((i) => ({ ...i.toObject(), currentStock: stockIn(i), unitName: i.unitId?.name || "" }));

  // Batch-level expiry rows (one per purchase receipt that still has stock)
  const todayStr = bdDayString(new Date());
  const dayMs = 24 * 60 * 60 * 1000;
  const expiryBatches = [];
  for (const i of items) {
    for (const b of i.batches || []) {
      if ((Number(b.remainingQuantity) || 0) <= 0) continue;
      if (whFilter && String(b.warehouseId) !== String(whFilter)) continue;
      // "none" = batches without any expiry; every other filter needs an expiry date
      if (expiryFilter === "none" ? !!b.expiryDate : !b.expiryDate) continue;
      const daysLeft = b.expiryDate
        ? Math.round(
          (new Date(`${bdDayString(b.expiryDate)}T00:00:00Z`) - new Date(`${todayStr}T00:00:00Z`)) / dayMs
        )
        : null;
      if (expiryFilter === "default" && daysLeft > windowDays) continue;
      if (expiryFilter === "soon7" && !(daysLeft >= 0 && daysLeft <= 7)) continue;
      if (expiryFilter === "soon30" && !(daysLeft >= 0 && daysLeft <= 30)) continue;
      if (expiryFilter === "expired" && !(daysLeft < 0)) continue;
      expiryBatches.push({
        itemId: i._id,
        itemName: i.name || i.itemName,
        itemCode: i.itemCode,
        unitName: i.unitId?.name || "",
        warehouseId: b.warehouseId,
        warehouseName: whNames.get(String(b.warehouseId)) || "",
        purchaseCode: b.purchaseCode || "",
        lotNumber: b.lotNumber || "",
        createdDate: b.createdDate,
        expiryDate: b.expiryDate,
        remainingQuantity: b.remainingQuantity,
        daysLeft,
        status: daysLeft === null ? "No Expiry" : daysLeft < 0 ? "Expired" : "Expiring",
      });
    }
  }
  // Nearest expiry first; non-expiry batches (only in the "none" view) last
  expiryBatches.sort(
    (x, y) => (x.expiryDate ? new Date(x.expiryDate).getTime() : Infinity) - (y.expiryDate ? new Date(y.expiryDate).getTime() : Infinity)
  );

  // Backward-compatible item-level list (items that own at least one listed batch)
  const expiringIds = new Set(expiryBatches.map((b) => String(b.itemId)));
  const expiringSoon = items
    .filter((i) => expiringIds.has(String(i._id)))
    .map((i) => {
      const first = expiryBatches.find((b) => String(b.itemId) === String(i._id));
      return { ...i.toObject(), expiryDate: first.expiryDate, lotNumber: first.lotNumber || i.lotNumber, currentStock: stockIn(i) };
    });

  return res.status(200).json(
    new apiResponse(200, "Stock Health report fetched", {
      warehouseId: whFilter ? String(whFilter) : null,
      warehouseName: whFilter ? whNames.get(String(whFilter)) || "" : "All Warehouses",
      windowDays,
      totalItems: items.length,
      lowStockItems: lowStock,
      expiringItems: expiringSoon,
      expiryBatches,
    })
  );
});

import { Supplier } from "../models/supplier.model.js";
import { Customer } from "../models/customer.model.js";
import { Purchase } from "../models/purchase.model.js";
import { Sale } from "../models/sale.model.js";
import { Expense } from "../models/expense.model.js";
import { Item } from "../models/item.model.js";
import { Warehouse } from "../models/warehouse.model.js";
import { Account } from "../models/account.model.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { userHasPermission } from "../utils/permissionHelper.js";
import { visibilityFilter } from "../utils/access.js";
import { bdStartOfDay, bdDayString } from "../utils/bdTime.js";
import {
  requestBusiness,
  businessFieldCondition,
  buildBusinessDocCondition,
  buildBusinessItemCondition,
} from "../utils/businessFilterHelper.js";

export const getDashboardStats = asyncHandler(async (req, res) => {
  const requestedBusiness = requestBusiness(req);
  const period = req.query.period || "all"; // 'today', 'weekly', 'monthly', 'yearly', 'all'

  // RBAC Permission checks based on logged-in user
  const user = req.user;
  const canViewSales = user ? userHasPermission(user, "sales", "view") : true;
  const canViewPurchases = user ? userHasPermission(user, "purchases", "view") : true;
  const canViewExpenses = user ? userHasPermission(user, "expenses", "view") : true;
  const canViewCustomers = user ? userHasPermission(user, "customers", "view") : true;
  const canViewSuppliers = user ? userHasPermission(user, "suppliers", "view") : true;
  const canViewItems = user ? userHasPermission(user, "items", "view") : true;
  const canViewWarehouses = user ? userHasPermission(user, "warehouses", "view") : true;
  const canViewAccounts = user ? userHasPermission(user, "accounts", "view") : true;

  // Build business filter
  // Same rule as the list pages and Reports (utils/businessFilterHelper.js): memos by their product
  // lines, products by category, everything else by its saved business ("both" = shared)
  const baseFilter = businessFieldCondition(requestedBusiness) || {};
  const saleBiz = (await buildBusinessDocCondition(requestedBusiness)) || {};
  const purchaseBiz = saleBiz; // same line rule for purchase memos
  const itemBiz = (await buildBusinessItemCondition(requestedBusiness)) || {};

  // Today start date
  const now = new Date();
  // All period boundaries follow Bangladesh calendar (UTC+6), not the server clock
  const bdToday = bdDayString(now); // YYYY-MM-DD
  const [bdY, bdM] = bdToday.split("-").map(Number);
  const todayStart = bdStartOfDay(bdToday);

  // Date filter for period
  let periodFilter = {};
  if (period === "today") {
    periodFilter = { createdAt: { $gte: todayStart } };
  } else if (period === "weekly") {
    const lastWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    periodFilter = { createdAt: { $gte: lastWeek } };
  } else if (period === "monthly") {
    const lastMonth = bdStartOfDay(`${bdY}-${String(bdM).padStart(2, "0")}-01`);
    periodFilter = { createdAt: { $gte: lastMonth } };
  } else if (period === "yearly") {
    const lastYear = bdStartOfDay(`${bdY}-01-01`);
    periodFilter = { createdAt: { $gte: lastYear } };
  }

  // ONE visibility rule (utils/access.js): company + warehouse (Manager: own warehouse; Admin / Super
  // Admin: optional ?warehouseId=). Products: their warehouse stock; cashboxes: + company-wide ones.
  const whFilter = req.query.warehouseId;
  const txScope = visibilityFilter(req, { warehouseId: whFilter });
  const contactScope = txScope;
  const catalogScope = visibilityFilter(req, { warehouseId: whFilter, fields: ["warehouseId", "warehouseStocks.warehouseId"] });
  const warehouseScope = visibilityFilter(req, { warehouseId: whFilter, fields: ["_id"] });
  const accountScope = visibilityFilter(req, { warehouseId: whFilter, companyWide: true });

  const merge = (base, scope) => {
    const hasBase = base && Object.keys(base).length > 0;
    const hasScope = scope && Object.keys(scope).length > 0;
    if (hasBase && hasScope) return { $and: [base, scope] };
    if (hasScope) return scope;
    return base || {};
  };

  const querySales = merge({ ...saleBiz, ...periodFilter }, txScope);
  const queryPurchases = merge({ ...purchaseBiz, ...periodFilter }, txScope);
  const queryExpenses = merge({ ...baseFilter, ...periodFilter }, txScope);

  // 1. Basic Counts (Filtered by permissions & scope)
  let totalSuppliers = 0;
  let totalCustomers = 0;
  let totalPurchasesCount = 0;
  let totalSalesCount = 0;

  const countTasks = [];
  if (canViewSuppliers) {
    countTasks.push(Supplier.countDocuments(merge(baseFilter, contactScope)).then((c) => (totalSuppliers = c)));
  }
  if (canViewCustomers) {
    countTasks.push(Customer.countDocuments(merge(baseFilter, contactScope)).then((c) => (totalCustomers = c)));
  }
  if (canViewPurchases) {
    countTasks.push(Purchase.countDocuments(queryPurchases).then((c) => (totalPurchasesCount = c)));
  }
  if (canViewSales) {
    countTasks.push(Sale.countDocuments(querySales).then((c) => (totalSalesCount = c)));
  }
  await Promise.all(countTasks);

  // 2. Financial Aggregations (Only calculate if authorized)
  let totalSalesAmount = 0;
  let totalPurchaseAmount = 0;
  let totalExpenseAmount = 0;
  let totalSalesDue = 0;
  let totalPurchaseDue = 0;
  let todaySales = 0;
  let todayPurchases = 0;
  let todayDueCollection = 0;

  const aggTasks = [];

  if (canViewSales) {
    aggTasks.push(
      Sale.aggregate([
        { $match: querySales },
        { $group: { _id: null, total: { $sum: "$grandTotal" }, paid: { $sum: "$paidAmount" }, due: { $sum: "$dueAmount" } } },
      ]).then((r) => {
        totalSalesAmount = r[0]?.total || 0;
      }),
      Sale.aggregate([
        { $match: merge({ ...saleBiz, salesDate: { $gte: todayStart } }, txScope) },
        { $group: { _id: null, total: { $sum: "$grandTotal" }, paid: { $sum: "$paidAmount" }, due: { $sum: "$dueAmount" } } },
      ]).then((r) => {
        todaySales = r[0]?.total || 0;
        todayDueCollection = r[0]?.paid || 0;
      }),
      Customer.aggregate([
        { $match: merge(baseFilter, contactScope) },
        { $group: { _id: null, totalDue: { $sum: { $ifNull: ["$salesDue", 0] } } } },
      ]).then((r) => {
        totalSalesDue = r[0]?.totalDue || 0;
      })
    );
  }

  if (canViewPurchases) {
    aggTasks.push(
      Purchase.aggregate([
        { $match: queryPurchases },
        { $group: { _id: null, total: { $sum: "$grandTotal" }, paid: { $sum: "$paidAmount" }, due: { $sum: "$dueAmount" } } },
      ]).then((r) => {
        totalPurchaseAmount = r[0]?.total || 0;
      }),
      Purchase.aggregate([
        { $match: merge({ ...purchaseBiz, purchaseDate: { $gte: todayStart } }, txScope) },
        { $group: { _id: null, total: { $sum: "$grandTotal" }, paid: { $sum: "$paidAmount" }, due: { $sum: "$dueAmount" } } },
      ]).then((r) => {
        todayPurchases = r[0]?.total || 0;
      }),
      Supplier.aggregate([
        { $match: merge(baseFilter, contactScope) },
        { $group: { _id: null, totalDue: { $sum: { $ifNull: ["$purchaseDue", 0] } } } },
      ]).then((r) => {
        totalPurchaseDue = r[0]?.totalDue || 0;
      })
    );
  }

  if (canViewExpenses) {
    aggTasks.push(
      Expense.aggregate([
        { $match: queryExpenses },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]).then((r) => {
        totalExpenseAmount = r[0]?.total || 0;
      })
    );
  }

  await Promise.all(aggTasks);

  // 3. Monthly Purchases vs Sales vs Expense (last 6 months, only for permitted modules)
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const barChartCategories = [];
  const monthlyPurchasesMap = {};
  const monthlySalesMap = {};
  const monthlyExpensesMap = {};

  for (let i = 5; i >= 0; i--) {
    const d = new Date(bdY, bdM - 1 - i, 1);
    const key = `${monthNames[d.getMonth()]},${d.getFullYear()}`;
    barChartCategories.push(key);
    monthlyPurchasesMap[key] = 0;
    monthlySalesMap[key] = 0;
    monthlyExpensesMap[key] = 0;
  }

  const sixMonthsAgo = (() => {
    const m0 = bdM - 5;
    const y = m0 > 0 ? bdY : bdY - 1;
    const m = m0 > 0 ? m0 : m0 + 12;
    return bdStartOfDay(`${y}-${String(m).padStart(2, "0")}-01`);
  })();
  const chartTasks = [];

  if (canViewPurchases) {
    chartTasks.push(
      Purchase.aggregate([
        { $match: merge({ ...purchaseBiz, purchaseDate: { $gte: sixMonthsAgo } }, txScope) },
        {
          $group: {
            _id: {
              year: { $year: { date: "$purchaseDate", timezone: "+06:00" } },
              month: { $month: { date: "$purchaseDate", timezone: "+06:00" } },
            },
            total: { $sum: "$grandTotal" },
          },
        },
      ]).then((res) => {
        res.forEach((p) => {
          const key = `${monthNames[p._id.month - 1]},${p._id.year}`;
          if (monthlyPurchasesMap[key] !== undefined) monthlyPurchasesMap[key] = p.total;
        });
      })
    );
  }

  if (canViewSales) {
    chartTasks.push(
      Sale.aggregate([
        { $match: merge({ ...saleBiz, salesDate: { $gte: sixMonthsAgo } }, txScope) },
        {
          $group: {
            _id: {
              year: { $year: { date: "$salesDate", timezone: "+06:00" } },
              month: { $month: { date: "$salesDate", timezone: "+06:00" } },
            },
            total: { $sum: "$grandTotal" },
          },
        },
      ]).then((res) => {
        res.forEach((s) => {
          const key = `${monthNames[s._id.month - 1]},${s._id.year}`;
          if (monthlySalesMap[key] !== undefined) monthlySalesMap[key] = s.total;
        });
      })
    );
  }

  if (canViewExpenses) {
    chartTasks.push(
      Expense.aggregate([
        { $match: merge({ ...baseFilter, expenseDate: { $gte: sixMonthsAgo } }, txScope) },
        {
          $group: {
            _id: {
              year: { $year: { date: "$expenseDate", timezone: "+06:00" } },
              month: { $month: { date: "$expenseDate", timezone: "+06:00" } },
            },
            total: { $sum: "$amount" },
          },
        },
      ]).then((res) => {
        res.forEach((e) => {
          const key = `${monthNames[e._id.month - 1]},${e._id.year}`;
          if (monthlyExpensesMap[key] !== undefined) monthlyExpensesMap[key] = e.total;
        });
      })
    );
  }

  await Promise.all(chartTasks);

  const barChartSeries = [];
  if (canViewPurchases) {
    barChartSeries.push({
      name: "Purchase",
      data: barChartCategories.map((c) => monthlyPurchasesMap[c] || 0),
    });
  }
  if (canViewSales) {
    barChartSeries.push({
      name: "Sales",
      data: barChartCategories.map((c) => monthlySalesMap[c] || 0),
    });
  }
  if (canViewExpenses) {
    barChartSeries.push({
      name: "Expense",
      data: barChartCategories.map((c) => monthlyExpensesMap[c] || 0),
    });
  }

  // 4. Top Trending Items / Donut Chart
  let pieChartLabels = [];
  let pieChartSeries = [];

  if (canViewSales) {
    const trendingAgg = await Sale.aggregate([
      { $match: merge(saleBiz, txScope) },
      { $unwind: "$items" },
      {
        $group: {
          _id: "$items.itemName",
          totalQuantity: { $sum: "$items.quantity" },
          totalSales: { $sum: "$items.totalCost" },
        },
      },
      { $sort: { totalSales: -1 } },
      { $limit: 6 },
    ]);

    pieChartLabels = trendingAgg.map((item) => item._id);
    pieChartSeries = trendingAgg.map((item) => item.totalSales);
  } else if (canViewItems) {
    const sampleItems = await Item.find(merge(itemBiz, catalogScope)).limit(5);
    pieChartLabels = sampleItems.map((i) => i.itemName);
    pieChartSeries = sampleItems.map((i) => (i.salesPrice || 0) * (i.currentStock || 1));
  }

  // 5. Recently Added Items & Alerts
  let recentItems = [];
  let stockAlerts = [];
  let expiryAlerts = [];

  if (canViewItems) {
    recentItems = await Item.find(merge(itemBiz, catalogScope))
      .sort({ createdAt: -1 })
      .limit(10)
      .select("itemName salesPrice currentStock unit category itemCode alertQuantity expiryDate");

    stockAlerts = await Item.find(merge({
      ...itemBiz,
      $expr: { $lte: ["$currentStock", "$alertQuantity"] },
    }, catalogScope)).limit(8);

    const sixtyDaysAhead = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
    expiryAlerts = await Item.find(merge({
      ...itemBiz,
      expiryDate: { $exists: true, $ne: null, $lte: sixtyDaysAhead },
    }, catalogScope))
      .sort({ expiryDate: 1 })
      .limit(8);
  }

  // 6. Recent Sales Invoices
  let recentSales = [];
  if (canViewSales) {
    recentSales = await Sale.find(merge(saleBiz, txScope))
      .sort({ salesDate: -1 })
      .limit(8)
      .select("salesCode salesDate customerName grandTotal paymentStatus createdByName paymentType");
  }

  // 7. Warehouses
  let warehouses = [];
  if (canViewWarehouses) {
    warehouses = await Warehouse.find(merge(baseFilter, warehouseScope)).limit(10);
  }

  // 8. Accounts & Cashbox
  let accountSummary = {
    totalBalance: 0,
    accountCount: 0,
    accounts: [],
  };

  if (canViewAccounts) {
    // Cashboxes are not separated by business (Poultry / Medicine): no business filter here
    const accounts = await Account.find(merge({ status: "Active" }, accountScope)).limit(10);
    const totalBalance = accounts.reduce((acc, a) => acc + (Number(a.currentBalance) || 0), 0);
    accountSummary = {
      totalBalance,
      accountCount: accounts.length,
      accounts: accounts.map((a) => ({
        _id: a._id,
        accountName: a.accountName,
        accountNumber: a.accountNumber,
        accountType: a.accountType,
        currentBalance: a.currentBalance,
        businessType: a.businessType,
      })),
    };
  }

  return res.status(200).json(
    new apiResponse(200, "Dashboard statistics retrieved successfully", {
      businessType: requestedBusiness,
      period,
      summaryCards: {
        purchaseDue: totalPurchaseDue,
        salesDue: totalSalesDue,
        totalSales: totalSalesAmount,
        totalExpenses: totalExpenseAmount,
        totalCustomers,
        totalSuppliers,
        totalPurchases: totalPurchasesCount,
        totalInvoices: totalSalesCount,
        totalWarehouses: warehouses.length,
        totalAccounts: accountSummary.accountCount,
        totalAccountBalance: accountSummary.totalBalance,
      },
      financialStats: {
        totalPurchase: totalPurchaseAmount,
        totalSales: totalSalesAmount,
        totalExpenses: totalExpenseAmount,
        salesDue: totalSalesDue,
        purchaseDue: totalPurchaseDue,
        todaySales,
        todayPurchases,
        todayDueCollection,
      },
      charts: {
        barChart: {
          categories: barChartCategories,
          series: barChartSeries,
        },
        pieChart: {
          labels: pieChartLabels,
          series: pieChartSeries,
        },
      },
      recentItems,
      recentSales,
      alerts: {
        stockAlerts,
        expiryAlerts,
      },
      warehouses,
      accountSummary,
    })
  );
});

import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import path from "path";
import { fileURLToPath } from "url";
import { errorMiddleware } from "./middlewares/error.middleware.js";

// Routes import
import authRouter from "./routes/auth.routes.js";
import dashboardRouter from "./routes/dashboard.routes.js";
import categoryRouter from "./routes/category.routes.js";
import brandRouter from "./routes/brand.routes.js";
import variantRouter from "./routes/variant.routes.js";
import warehouseRouter from "./routes/warehouse.routes.js";
import unitRouter from "./routes/unit.routes.js";
import taxRouter from "./routes/tax.routes.js";
import paymentTypeRouter from "./routes/paymentType.routes.js";
import currencyRouter from "./routes/currency.routes.js";
import placeRouter from "./routes/place.routes.js";
import itemRouter from "./routes/item.routes.js";
import serviceRouter from "./routes/service.routes.js";
import stockTransferRouter from "./routes/stockTransfer.routes.js";
import stockAdjustmentRouter from "./routes/stockAdjustment.routes.js";
import supplierRouter from "./routes/supplier.routes.js";
import customerRouter from "./routes/customer.routes.js";
import purchaseRouter from "./routes/purchase.routes.js";
import purchaseReturnRouter from "./routes/purchaseReturn.routes.js";
import saleRouter from "./routes/sale.routes.js";
import salesReturnRouter from "./routes/salesReturn.routes.js";
import quotationRouter from "./routes/quotation.routes.js";
import expenseRouter from "./routes/expense.routes.js";
import userRouter from "./routes/user.routes.js";
import smsRouter from "./routes/sms.routes.js";
import settingsRouter from "./routes/settings.routes.js";
import reportRouter from "./routes/report.routes.js";
import accountRouter from "./routes/account.routes.js";
import advanceRouter from "./routes/advance.routes.js";
import uploadRouter from "./routes/upload.routes.js";
import bigChickRouter from "./routes/bigChick.routes.js";
import trashRouter from "./routes/trash.routes.js";
import editHistoryRouter from "./routes/editHistory.routes.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.resolve(__dirname, "../public/uploads");

const app = express();

// Middlewares
const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://localhost:5175",
  "http://localhost:3000",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
  "http://127.0.0.1:5175",
  "https://poultry-erp-frontend.vercel.app"
];

app.use(
  cors({
    origin: (origin, callback) => {
      // allow requests with no origin (like mobile apps, curl, Postman)
      if (!origin) return callback(null, true);

      // Check configured origins in environment variable (supports comma-separated list or *)
      const envOrigins = (process.env.CORS_ORIGIN || "")
        .split(",")
        .map((s) => s.trim().replace(/\/+$/, ""))
        .filter(Boolean);

      if (
        allowedOrigins.includes(origin) ||
        /^http:\/\/localhost:\d+$/.test(origin) ||
        /^http:\/\/127\.0\.0\.1:\d+$/.test(origin) ||
        /\.vercel\.app$/.test(origin) ||
        envOrigins.includes("*") ||
        envOrigins.includes(origin)
      ) {
        return callback(null, true);
      }
      return callback(new Error(`Not allowed by CORS: ${origin}`));
    },
    credentials: true,
  })
);

// Big Chick vouchers can carry many rows -> allow a larger JSON body on this route only
app.use("/api/v1/big-chick", express.json({ limit: "2mb" }));
// Bulk imports post up to 500 rows in one request. Under the global 16kb limit any file with more
// than a few dozen rows was rejected with "request entity too large" (the "intermittent" bulk-add
// error: small files worked, bigger ones failed).
app.use(
  ["/api/v1/items/import", "/api/v1/customers/import", "/api/v1/suppliers/import", "/api/v1/services/import"],
  express.json({ limit: "5mb" })
);
// Memo / app logos are sent as resized data-URLs (~150KB max) -> larger body on these routes only
app.use(["/api/v1/settings/branding", "/api/v1/settings/memo-brand"], express.json({ limit: "400kb" }));
app.use(express.json({ limit: "16kb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));
app.use(cookieParser());
app.use("/uploads", express.static(uploadsDir));

// Root route for Vercel deployment status
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "🚀 Poultry ERP Backend API is live and operational",
    healthCheck: "/api/v1/health",
    timestamp: new Date().toISOString(),
  });
});

// Base health check
app.get("/api/v1/health", (req, res) => {
  res.status(200).json({ status: "OK", timestamp: new Date().toISOString() });
});

// Routes declaration
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/dashboard", dashboardRouter);
app.use("/api/v1/categories", categoryRouter);
app.use("/api/v1/brands", brandRouter);
app.use("/api/v1/variants", variantRouter);
app.use("/api/v1/warehouses", warehouseRouter);
app.use("/api/v1/units", unitRouter);
app.use("/api/v1/taxes", taxRouter);
app.use("/api/v1/payment-types", paymentTypeRouter);
app.use("/api/v1/currencies", currencyRouter);
app.use("/api/v1/places", placeRouter);
app.use("/api/v1/items", itemRouter);
app.use("/api/v1/services", serviceRouter);
app.use("/api/v1/stock-transfers", stockTransferRouter);
app.use("/api/v1/stock/transfer", stockTransferRouter);
app.use("/api/v1/stock-adjustments", stockAdjustmentRouter);
app.use("/api/v1/stock/adjustment", stockAdjustmentRouter);
app.use("/api/v1/suppliers", supplierRouter);
app.use("/api/v1/customers", customerRouter);
app.use("/api/v1/purchases", purchaseRouter);
app.use("/api/v1/purchase-returns", purchaseReturnRouter);
app.use("/api/v1/sales", saleRouter);
app.use("/api/v1/sales-returns", salesReturnRouter);
app.use("/api/v1/quotations", quotationRouter);
app.use("/api/v1/expenses", expenseRouter);
app.use("/api/v1/users", userRouter);
app.use("/api/v1/sms", smsRouter);
app.use("/api/v1/settings", settingsRouter);
app.use("/api/v1/reports", reportRouter);
app.use("/api/v1/accounts", accountRouter);
app.use("/api/v1/advances", advanceRouter);
app.use("/api/v1/big-chick", bigChickRouter);
app.use("/api/v1/upload", uploadRouter);
app.use("/api/v1/trash", trashRouter);
app.use("/api/v1/edit-history", editHistoryRouter);

// Global Error Handler
app.use(errorMiddleware);

export { app };

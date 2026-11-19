import dotenv from "dotenv";
dotenv.config();

import connectDB from "./src/config/db.js";
import { app } from "./src/app.js";

const PORT = process.env.PORT || 5000;

// Connect to MongoDB and start server
connectDB()
  .then(async () => {
    // Startup data mutation (runStartupReconciliation) intentionally disabled.
    app.listen(PORT, () => {
      console.log(`🚀 Server running on port ${PORT}`);
      console.log(`📡 Health Check: http://localhost:${PORT}/api/v1/health`);
    });
  })
  .catch((err) => {
    console.error("MongoDB connection failed:", err);
  });

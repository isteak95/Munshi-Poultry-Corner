import connectDB from "../src/config/db.js";
import { app } from "../src/app.js";

export default async function handler(req, res) {
  try {
    await connectDB();
    return app(req, res);
  } catch (error) {
    console.error("Vercel Serverless Function Handler Error:", error);
    return res.status(500).json({
      success: false,
      message: "Server initialization or database connection failed",
      error: error.message,
    });
  }
}

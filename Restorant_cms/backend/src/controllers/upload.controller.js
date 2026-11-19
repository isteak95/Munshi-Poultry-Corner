import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { v2 as cloudinary } from "cloudinary";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const uploadsDir = path.resolve(__dirname, "../../public/uploads");

// Safely ensure local uploads folder exists (ignoring in serverless environments)
try {
  if (!fs.existsSync(uploadsDir) && !process.env.VERCEL) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
} catch (e) {
  // Ignored in read-only environments
}

export const uploadImage = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new apiError(400, "No image file provided for upload");
  }

  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } =
    process.env;

  const isCloudinaryReady = Boolean(
    CLOUDINARY_CLOUD_NAME && CLOUDINARY_API_KEY && CLOUDINARY_API_SECRET
  );

  // If Cloudinary credentials are present, upload to Cloudinary
  if (isCloudinaryReady) {
    try {
      cloudinary.config({
        cloud_name: CLOUDINARY_CLOUD_NAME,
        api_key: CLOUDINARY_API_KEY,
        api_secret: CLOUDINARY_API_SECRET,
      });

      const result = await cloudinary.uploader.upload(req.file.path, {
        folder: "billing_book_erp",
        resource_type: "auto",
      });

      // Remove temporary local file after successful cloud upload
      try {
        if (fs.existsSync(req.file.path)) {
          fs.unlinkSync(req.file.path);
        }
      } catch (cleanupErr) {
        console.warn("Failed to delete temp file:", cleanupErr);
      }

      return res
        .status(200)
        .json(
          new apiResponse(200, "Image uploaded successfully", {
            url: result.secure_url,
          })
        );
    } catch (cloudErr) {
      console.error("Cloudinary upload failed, using local fallback:", cloudErr);
      // Fall through to local storage if cloud upload fails
    }
  }

  // Local fallback: return accessible static URL
  const host = req.get("host") || "localhost:5000";
  const protocol = req.protocol || "http";
  const fileUrl = `${protocol}://${host}/uploads/${req.file.filename}`;

  return res
    .status(200)
    .json(
      new apiResponse(200, "Image uploaded successfully", { url: fileUrl })
    );
});


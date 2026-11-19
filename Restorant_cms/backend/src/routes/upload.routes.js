import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import os from "os";
import { fileURLToPath } from "url";
import { nanoid } from "nanoid";
import { uploadImage } from "../controllers/upload.controller.js";
import { verifyJWT } from "../middlewares/auth.middleware.js";
import { apiError } from "../utils/apiError.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Safe upload destination: use os.tmpdir() on Vercel/serverless, local uploads folder in dev
const getUploadDir = () => {
  if (process.env.VERCEL) {
    return os.tmpdir();
  }
  const localDir = path.resolve(__dirname, "../../public/uploads");
  try {
    if (!fs.existsSync(localDir)) {
      fs.mkdirSync(localDir, { recursive: true });
    }
    return localDir;
  } catch {
    return os.tmpdir();
  }
};

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, getUploadDir());
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname).toLowerCase();
    const cleanBase = path
      .basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .slice(0, 20);
    const uniqueName = `${Date.now()}-${cleanBase || "img"}-${nanoid(6)}${ext}`;
    cb(null, uniqueName);
  },
});

const fileFilter = (req, file, cb) => {
  const allowedExtensions = [".jpg", ".jpeg", ".png", ".webp", ".svg", ".pdf"];
  const ext = path.extname(file.originalname).toLowerCase();
  if (
    allowedExtensions.includes(ext) ||
    file.mimetype?.startsWith("image/") ||
    file.mimetype === "application/pdf"
  ) {
    cb(null, true);
  } else {
    cb(
      new apiError(
        400,
        "Only image files (.jpg, .jpeg, .png, .webp, .svg, .pdf) are allowed"
      ),
      false
    );
  }
};

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter,
});

const router = Router();

// Middleware to accept either "image" or "file" form field
const uploadMiddleware = (req, res, next) => {
  const uploadSingle = upload.fields([
    { name: "image", maxCount: 1 },
    { name: "file", maxCount: 1 },
  ]);

  uploadSingle(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res
          .status(400)
          .json({ success: false, message: "File exceeds 5MB size limit" });
      }
      return res.status(400).json({ success: false, message: err.message });
    } else if (err) {
      return res
        .status(err.statusCode || 400)
        .json({ success: false, message: err.message || "Upload error" });
    }

    if (req.files) {
      if (req.files.image && req.files.image[0]) {
        req.file = req.files.image[0];
      } else if (req.files.file && req.files.file[0]) {
        req.file = req.files.file[0];
      }
    }

    next();
  });
};

router.post("/", verifyJWT, uploadMiddleware, uploadImage);

export default router;


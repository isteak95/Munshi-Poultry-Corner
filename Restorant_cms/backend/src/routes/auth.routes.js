import { Router } from "express";
import {
  adminLogin,
  getCurrentUser,
  logout,
} from "../controllers/auth.controller.js";
import { verifyJWT } from "../middlewares/auth.middleware.js";

const router = Router();

router.post("/login", adminLogin);
router.post("/admin/login", adminLogin);
router.get("/me", verifyJWT, getCurrentUser);
router.post("/logout", verifyJWT, logout);

export default router;

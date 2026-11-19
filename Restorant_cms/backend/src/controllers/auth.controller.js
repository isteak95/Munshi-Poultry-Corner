import jwt from "jsonwebtoken";
import { User } from "../models/user.model.js";
import { Role } from "../models/role.model.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { loadPermissionCeiling, resolveEffectiveBusiness } from "../utils/permissionCeiling.js";

// User payload for the frontend: the populated user plus the runtime permission ceiling
// (company Admin's permissions; null = no cap) so the UI hides exactly what the API refuses.
const withPermissionCeiling = async (userDoc) => {
  if (!userDoc) return userDoc;
  const plain = userDoc.toObject ? userDoc.toObject() : { ...userDoc };
  plain.permissionCeiling = await loadPermissionCeiling(userDoc);
  // Business the user may work in ("all" = Super Admin; Managers inherit their Admin's)
  plain.effectiveBusiness = await resolveEffectiveBusiness(userDoc);
  return plain;
};

export const adminLogin = asyncHandler(async (req, res) => {
  const { email, username, password } = req.body;
  const identifier = (email || username || "").toLowerCase().trim();

  if (!identifier || !password) {
    throw new apiError(400, "Email or Username and password are required");
  }

  const user = await User.findOne({
    $or: [{ email: identifier }, { username: identifier }],
  });

  if (!user) {
    throw new apiError(404, "User does not exist with this email or username");
  }

  const isPasswordValid = await user.isCorrectPassword(password);
  if (!isPasswordValid) {
    throw new apiError(401, "Invalid user credentials");
  }

  // Re-sign the standard token with the assigned warehouse embedded in the payload
  const baseToken = user.generateAccessToken();
  const decoded = jwt.decode(baseToken) || {};
  const { iat, exp, ...claims } = decoded;
  const ttl = exp && iat ? exp - iat : 30 * 24 * 60 * 60;
  const token = jwt.sign(
    {
      ...claims,
      roleName: user.roleName,
      warehouseId: user.warehouseId ? user.warehouseId.toString() : null,
    },
    process.env.ACCESS_TOKEN_SECRET || "supersecretkey123",
    { expiresIn: ttl }
  );

  const loggedInUser = await User.findById(user._id)
    .select("-password")
    .populate("role");

  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 30 * 24 * 60 * 60 * 1000,
  };

  return res
    .status(200)
    .cookie("accessToken", token, options)
    .json(
      new apiResponse(200, "Login successful", {
        user: await withPermissionCeiling(loggedInUser),
        token,
      })
    );
});

export const getCurrentUser = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id)
    .select("-password")
    .populate("role");
  return res
    .status(200)
    .json(new apiResponse(200, "User fetched successfully", await withPermissionCeiling(user)));
});

export const logout = asyncHandler(async (req, res) => {
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
  };

  return res
    .status(200)
    .clearCookie("accessToken", options)
    .json(new apiResponse(200, "Logged out successfully", {}));
});

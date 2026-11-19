import { Currency } from "../models/currency.model.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { logDeletion } from "../utils/trashHelper.js";

export const getAllCurrencies = asyncHandler(async (req, res) => {
  const currencies = await Currency.find().sort({ createdAt: -1 });

  return res
    .status(200)
    .json(new apiResponse(200, "Currencies fetched successfully", currencies));
});

export const getCurrencyById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const currency = await Currency.findById(id);

  if (!currency) {
    throw new apiError(404, "Currency not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Currency fetched successfully", currency));
});

export const createCurrency = asyncHandler(async (req, res) => {
  const { name, code, symbol, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Currency Name is required");
  }
  if (!code || !code.trim()) {
    throw new apiError(400, "Currency Code is required (e.g. BDT, USD)");
  }
  if (!symbol || !symbol.trim()) {
    throw new apiError(400, "Currency Symbol is required (e.g. ৳, $)");
  }

  const existing = await Currency.findOne({ code: code.trim().toUpperCase() });
  if (existing) {
    throw new apiError(409, "Currency with this code already exists");
  }

  const currency = await Currency.create({
    name: name.trim(),
    code: code.trim().toUpperCase(),
    symbol: symbol.trim(),
    status: status || "Active",
  });

  return res
    .status(201)
    .json(new apiResponse(201, "Currency created successfully", currency));
});

export const updateCurrency = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, code, symbol, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Currency Name is required");
  }

  const currency = await Currency.findByIdAndUpdate(
    id,
    {
      name: name.trim(),
      ...(code ? { code: code.trim().toUpperCase() } : {}),
      ...(symbol ? { symbol: symbol.trim() } : {}),
      ...(status ? { status } : {}),
    },
    { new: true, runValidators: true }
  );

  if (!currency) {
    throw new apiError(404, "Currency not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Currency updated successfully", currency));
});

export const toggleCurrencyStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const currency = await Currency.findById(id);

  if (!currency) {
    throw new apiError(404, "Currency not found");
  }

  currency.status = currency.status === "Active" ? "Inactive" : "Active";
  await currency.save();

  return res
    .status(200)
    .json(new apiResponse(200, `Currency status changed to ${currency.status}`, currency));
});

export const deleteCurrency = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const currency = await Currency.findByIdAndDelete(id);

  if (!currency) {
    throw new apiError(404, "Currency not found");
  }
  await logDeletion(req, "Currency", currency);

  return res
    .status(200)
    .json(new apiResponse(200, "Currency deleted successfully", { _id: id }));
});

import { PaymentType } from "../models/paymentType.model.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { logDeletion } from "../utils/trashHelper.js";

export const getAllPaymentTypes = asyncHandler(async (req, res) => {
  const paymentTypes = await PaymentType.find().sort({ createdAt: -1 });

  return res
    .status(200)
    .json(new apiResponse(200, "Payment types fetched successfully", paymentTypes));
});

export const getPaymentTypeById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const paymentType = await PaymentType.findById(id);

  if (!paymentType) {
    throw new apiError(404, "Payment type not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Payment type fetched successfully", paymentType));
});

export const createPaymentType = asyncHandler(async (req, res) => {
  const { name, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Payment Type Name is required");
  }

  const existing = await PaymentType.findOne({ name: name.trim() });
  if (existing) {
    throw new apiError(409, "Payment type with this name already exists");
  }

  const paymentType = await PaymentType.create({
    name: name.trim(),
    status: status || "Active",
  });

  return res
    .status(201)
    .json(new apiResponse(201, "Payment type created successfully", paymentType));
});

export const updatePaymentType = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Payment Type Name is required");
  }

  const paymentType = await PaymentType.findByIdAndUpdate(
    id,
    {
      name: name.trim(),
      ...(status ? { status } : {}),
    },
    { new: true, runValidators: true }
  );

  if (!paymentType) {
    throw new apiError(404, "Payment type not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Payment type updated successfully", paymentType));
});

export const togglePaymentTypeStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const paymentType = await PaymentType.findById(id);

  if (!paymentType) {
    throw new apiError(404, "Payment type not found");
  }

  paymentType.status = paymentType.status === "Active" ? "Inactive" : "Active";
  await paymentType.save();

  return res
    .status(200)
    .json(new apiResponse(200, `Payment type status changed to ${paymentType.status}`, paymentType));
});

export const deletePaymentType = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const paymentType = await PaymentType.findById(id);

  if (!paymentType) {
    throw new apiError(404, "Payment type not found");
  }

  if (/^(cash|নগদ)$/i.test(paymentType.name.trim())) {
    throw new apiError(400, "নগদ (Cash) হলো সিস্টেমের ডিফল্ট পেমেন্ট মাধ্যম। এটি ডিলিট করা যাবে না।");
  }

  await logDeletion(req, "Payment Type", paymentType);
  await PaymentType.findByIdAndDelete(id);

  return res
    .status(200)
    .json(new apiResponse(200, "Payment type deleted successfully", { _id: id }));
});

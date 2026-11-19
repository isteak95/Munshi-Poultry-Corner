import { Country } from "../models/country.model.js";
import { State } from "../models/state.model.js";
import { apiError } from "../utils/apiError.js";
import { apiResponse } from "../utils/apiResponse.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { logDeletion } from "../utils/trashHelper.js";

// COUNTRY CONTROLLERS
export const getAllCountries = asyncHandler(async (req, res) => {
  const countries = await Country.find().sort({ name: 1 });

  return res
    .status(200)
    .json(new apiResponse(200, "Countries fetched successfully", countries));
});

export const getCountryById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const country = await Country.findById(id);

  if (!country) {
    throw new apiError(404, "Country not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Country fetched successfully", country));
});

export const createCountry = asyncHandler(async (req, res) => {
  const { name, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Country Name is required");
  }

  const existing = await Country.findOne({ name: name.trim() });
  if (existing) {
    throw new apiError(409, "Country with this name already exists");
  }

  const country = await Country.create({
    name: name.trim(),
    status: status || "Active",
  });

  return res
    .status(201)
    .json(new apiResponse(201, "Country created successfully", country));
});

export const updateCountry = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "Country Name is required");
  }

  const country = await Country.findByIdAndUpdate(
    id,
    {
      name: name.trim(),
      ...(status ? { status } : {}),
    },
    { new: true, runValidators: true }
  );

  if (!country) {
    throw new apiError(404, "Country not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "Country updated successfully", country));
});

export const toggleCountryStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const country = await Country.findById(id);

  if (!country) {
    throw new apiError(404, "Country not found");
  }

  country.status = country.status === "Active" ? "Inactive" : "Active";
  await country.save();

  return res
    .status(200)
    .json(new apiResponse(200, `Country status changed to ${country.status}`, country));
});

export const deleteCountry = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const country = await Country.findByIdAndDelete(id);

  if (!country) {
    throw new apiError(404, "Country not found");
  }
  await logDeletion(req, "Country", country);

  // Also delete associated states
  await State.deleteMany({ country: id });

  return res
    .status(200)
    .json(new apiResponse(200, "Country and related states deleted successfully", { _id: id }));
});

// STATE CONTROLLERS
export const getAllStates = asyncHandler(async (req, res) => {
  const { countryId } = req.query;
  let filter = {};

  if (countryId) {
    filter.country = countryId;
  }

  const states = await State.find(filter).sort({ name: 1 });

  return res
    .status(200)
    .json(new apiResponse(200, "States fetched successfully", states));
});

export const getStateById = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const state = await State.findById(id).populate("country", "name");

  if (!state) {
    throw new apiError(404, "State not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "State fetched successfully", state));
});

export const createState = asyncHandler(async (req, res) => {
  const { name, country, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "State Name is required");
  }
  if (!country) {
    throw new apiError(400, "Country selection is required");
  }

  const countryDoc = await Country.findById(country);
  if (!countryDoc) {
    throw new apiError(404, "Selected country does not exist");
  }

  const state = await State.create({
    name: name.trim(),
    country: countryDoc._id,
    countryName: countryDoc.name,
    status: status || "Active",
  });

  return res
    .status(201)
    .json(new apiResponse(201, "State created successfully", state));
});

export const updateState = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, country, status } = req.body;

  if (!name || !name.trim()) {
    throw new apiError(400, "State Name is required");
  }

  let countryUpdate = {};
  if (country) {
    const countryDoc = await Country.findById(country);
    if (!countryDoc) {
      throw new apiError(404, "Selected country does not exist");
    }
    countryUpdate = { country: countryDoc._id, countryName: countryDoc.name };
  }

  const state = await State.findByIdAndUpdate(
    id,
    {
      name: name.trim(),
      ...countryUpdate,
      ...(status ? { status } : {}),
    },
    { new: true, runValidators: true }
  );

  if (!state) {
    throw new apiError(404, "State not found");
  }

  return res
    .status(200)
    .json(new apiResponse(200, "State updated successfully", state));
});

export const toggleStateStatus = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const state = await State.findById(id);

  if (!state) {
    throw new apiError(404, "State not found");
  }

  state.status = state.status === "Active" ? "Inactive" : "Active";
  await state.save();

  return res
    .status(200)
    .json(new apiResponse(200, `State status changed to ${state.status}`, state));
});

export const deleteState = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const state = await State.findByIdAndDelete(id);

  if (!state) {
    throw new apiError(404, "State not found");
  }
  await logDeletion(req, "State", state);

  return res
    .status(200)
    .json(new apiResponse(200, "State deleted successfully", { _id: id }));
});

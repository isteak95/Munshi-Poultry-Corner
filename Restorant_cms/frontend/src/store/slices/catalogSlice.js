import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import axiosInstance from "../../api/axiosInstance.js";

// Fetch Categories
export const fetchCategories = createAsyncThunk(
  "catalog/fetchCategories",
  async (params = {}, { rejectWithValue }) => {
    try {
      const res = await axiosInstance.get("/categories", { params });
      return res.data?.data || [];
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || "Failed to fetch categories");
    }
  }
);

// Fetch Brands
export const fetchBrands = createAsyncThunk(
  "catalog/fetchBrands",
  async (params = {}, { rejectWithValue }) => {
    try {
      const res = await axiosInstance.get("/brands", { params });
      return res.data?.data || [];
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || "Failed to fetch brands");
    }
  }
);

// Fetch Warehouses
export const fetchWarehouses = createAsyncThunk(
  "catalog/fetchWarehouses",
  async (params = {}, { rejectWithValue }) => {
    try {
      const res = await axiosInstance.get("/warehouses", { params });
      return res.data?.data || [];
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || "Failed to fetch warehouses");
    }
  }
);

// Fetch Units
export const fetchUnits = createAsyncThunk(
  "catalog/fetchUnits",
  async (params = {}, { rejectWithValue }) => {
    try {
      const res = await axiosInstance.get("/units", { params });
      return res.data?.data || [];
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || "Failed to fetch units");
    }
  }
);

// Fetch Taxes
export const fetchTaxes = createAsyncThunk(
  "catalog/fetchTaxes",
  async (params = {}, { rejectWithValue }) => {
    try {
      const res = await axiosInstance.get("/taxes", { params });
      return res.data?.data?.taxes || res.data?.data || [];
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || "Failed to fetch taxes");
    }
  }
);

// Fetch Variants
export const fetchVariants = createAsyncThunk(
  "catalog/fetchVariants",
  async (params = {}, { rejectWithValue }) => {
    try {
      const res = await axiosInstance.get("/variants", { params });
      return res.data?.data || [];
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || "Failed to fetch variants");
    }
  }
);

// Fetch Payment Types
export const fetchPaymentTypes = createAsyncThunk(
  "catalog/fetchPaymentTypes",
  async (params = {}, { rejectWithValue }) => {
    try {
      const res = await axiosInstance.get("/payment-types", { params });
      return res.data?.data?.paymentTypes || res.data?.data || [];
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || "Failed to fetch payment types");
    }
  }
);

// Async thunk to fetch catalog overview
export const fetchCatalogSummary = createAsyncThunk(
  "catalog/fetchSummary",
  async (businessType, { rejectWithValue }) => {
    try {
      const [categories, brands, warehouses, units, taxes] = await Promise.all([
        axiosInstance.get("/categories", { params: { businessType } }),
        axiosInstance.get("/brands", { params: { businessType } }),
        axiosInstance.get("/warehouses", { params: { businessType } }),
        axiosInstance.get("/units", { params: { businessType } }),
        axiosInstance.get("/taxes"),
      ]);

      return {
        categories: categories.data?.data || [],
        brands: brands.data?.data || [],
        warehouses: warehouses.data?.data || [],
        units: units.data?.data || [],
        taxes: taxes.data?.data?.taxes || taxes.data?.data || [],
      };
    } catch (err) {
      return rejectWithValue(err.response?.data?.message || "Failed to fetch catalog");
    }
  }
);

const catalogSlice = createSlice({
  name: "catalog",
  initialState: {
    categories: [],
    brands: [],
    warehouses: [],
    units: [],
    taxes: [],
    variants: [],
    paymentTypes: [],
    loading: false,
    error: null,
  },
  reducers: {
    clearCatalog: (state) => {
      state.categories = [];
      state.brands = [];
      state.warehouses = [];
      state.units = [];
      state.taxes = [];
      state.variants = [];
      state.paymentTypes = [];
    },
  },
  extraReducers: (builder) => {
    builder
      // Summary
      .addCase(fetchCatalogSummary.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchCatalogSummary.fulfilled, (state, action) => {
        state.loading = false;
        state.categories = action.payload.categories;
        state.brands = action.payload.brands;
        state.warehouses = action.payload.warehouses;
        state.units = action.payload.units;
        state.taxes = action.payload.taxes;
      })
      .addCase(fetchCatalogSummary.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      // Individual
      .addCase(fetchCategories.fulfilled, (state, action) => {
        state.categories = action.payload;
      })
      .addCase(fetchBrands.fulfilled, (state, action) => {
        state.brands = action.payload;
      })
      .addCase(fetchWarehouses.fulfilled, (state, action) => {
        state.warehouses = action.payload;
      })
      .addCase(fetchUnits.fulfilled, (state, action) => {
        state.units = action.payload;
      })
      .addCase(fetchTaxes.fulfilled, (state, action) => {
        state.taxes = action.payload;
      })
      .addCase(fetchVariants.fulfilled, (state, action) => {
        state.variants = action.payload;
      })
      .addCase(fetchPaymentTypes.fulfilled, (state, action) => {
        state.paymentTypes = action.payload;
      });
  },
});

export const { clearCatalog } = catalogSlice.actions;
export default catalogSlice.reducer;

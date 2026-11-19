import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import api from "../../services/api.js";

// Fetch Items
export const fetchItems = createAsyncThunk(
  "inventory/fetchItems",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/items", { params });
      return response.data?.data?.items || response.data?.data || [];
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch items");
    }
  }
);

// Toggle Item Status
export const toggleItemStatus = createAsyncThunk(
  "inventory/toggleItemStatus",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.patch(`/items/${id}/status`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update item status");
    }
  }
);

// Delete Item
export const deleteItem = createAsyncThunk(
  "inventory/deleteItem",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/items/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete item");
    }
  }
);

// Fetch Services
export const fetchServices = createAsyncThunk(
  "inventory/fetchServices",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/services", { params });
      return response.data?.data?.services || response.data?.data || [];
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch services");
    }
  }
);

// Delete Service
export const deleteService = createAsyncThunk(
  "inventory/deleteService",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/services/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete service");
    }
  }
);

// Fetch Stock Transfers
export const fetchStockTransfers = createAsyncThunk(
  "inventory/fetchStockTransfers",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/stock-transfers", { params });
      return response.data?.data?.transfers || response.data?.data || [];
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch stock transfers");
    }
  }
);

// Delete Stock Transfer
export const deleteStockTransfer = createAsyncThunk(
  "inventory/deleteStockTransfer",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/stock-transfers/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete stock transfer");
    }
  }
);

// Fetch Stock Adjustments
export const fetchStockAdjustments = createAsyncThunk(
  "inventory/fetchStockAdjustments",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/stock-adjustments", { params });
      return response.data?.data?.adjustments || response.data?.data || [];
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch stock adjustments");
    }
  }
);

// Delete Stock Adjustment
export const deleteStockAdjustment = createAsyncThunk(
  "inventory/deleteStockAdjustment",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/stock-adjustments/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete stock adjustment");
    }
  }
);

const inventorySlice = createSlice({
  name: "inventory",
  initialState: {
    items: [],
    services: [],
    transfers: [],
    adjustments: [],
    loading: false,
    error: null,
  },
  reducers: {},
  extraReducers: (builder) => {
    builder
      // Items
      .addCase(fetchItems.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchItems.fulfilled, (state, action) => {
        state.loading = false;
        state.items = action.payload;
      })
      .addCase(fetchItems.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(toggleItemStatus.fulfilled, (state, action) => {
        const updated = action.payload;
        if (!updated) return;
        const index = state.items.findIndex((item) => item._id === updated._id);
        if (index !== -1) {
          state.items[index].status = updated.status;
        }
      })
      .addCase(deleteItem.fulfilled, (state, action) => {
        state.items = state.items.filter((item) => item._id !== action.payload);
      })
      // Services
      .addCase(fetchServices.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchServices.fulfilled, (state, action) => {
        state.loading = false;
        state.services = action.payload;
      })
      .addCase(fetchServices.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(deleteService.fulfilled, (state, action) => {
        state.services = state.services.filter((item) => item._id !== action.payload);
      })
      // Stock Transfers
      .addCase(fetchStockTransfers.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchStockTransfers.fulfilled, (state, action) => {
        state.loading = false;
        state.transfers = action.payload;
      })
      .addCase(fetchStockTransfers.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(deleteStockTransfer.fulfilled, (state, action) => {
        state.transfers = state.transfers.filter((item) => item._id !== action.payload);
      })
      // Stock Adjustments
      .addCase(fetchStockAdjustments.pending, (state) => {
        state.loading = true;
      })
      .addCase(fetchStockAdjustments.fulfilled, (state, action) => {
        state.loading = false;
        state.adjustments = action.payload;
      })
      .addCase(fetchStockAdjustments.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(deleteStockAdjustment.fulfilled, (state, action) => {
        state.adjustments = state.adjustments.filter((item) => item._id !== action.payload);
      });
  },
});

export default inventorySlice.reducer;

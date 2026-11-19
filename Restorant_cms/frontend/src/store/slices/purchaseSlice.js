import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import api from "../../services/api.js";

// ==========================================
// PURCHASES ASYNC THUNKS
// ==========================================

export const fetchPurchases = createAsyncThunk(
  "purchase/fetchPurchases",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/purchases", { params });
      return response.data?.data || { purchases: [], summary: {} };
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch purchases");
    }
  }
);

export const fetchPurchaseById = createAsyncThunk(
  "purchase/fetchPurchaseById",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.get(`/purchases/${id}`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch purchase details");
    }
  }
);

export const createPurchase = createAsyncThunk(
  "purchase/createPurchase",
  async (purchaseData, { rejectWithValue }) => {
    try {
      const response = await api.post("/purchases", purchaseData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to create purchase");
    }
  }
);

export const updatePurchase = createAsyncThunk(
  "purchase/updatePurchase",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.put(`/purchases/${id}`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update purchase");
    }
  }
);

export const deletePurchase = createAsyncThunk(
  "purchase/deletePurchase",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/purchases/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete purchase");
    }
  }
);

export const addPurchasePayment = createAsyncThunk(
  "purchase/addPurchasePayment",
  async ({ id, paymentData }, { rejectWithValue }) => {
    try {
      const response = await api.post(`/purchases/${id}/payments`, paymentData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to record payment");
    }
  }
);

export const deletePurchasePayment = createAsyncThunk(
  "purchase/deletePurchasePayment",
  async ({ id, paymentId }, { rejectWithValue }) => {
    try {
      const response = await api.delete(`/purchases/${id}/payments/${paymentId}`);
      return { id, paymentId, updatedPurchase: response.data?.data };
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete payment");
    }
  }
);

// ==========================================
// PURCHASE RETURNS ASYNC THUNKS
// ==========================================

export const fetchPurchaseReturns = createAsyncThunk(
  "purchase/fetchPurchaseReturns",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/purchase-returns", { params });
      return response.data?.data || { returns: [], summary: {} };
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch purchase returns");
    }
  }
);

export const fetchPurchaseReturnById = createAsyncThunk(
  "purchase/fetchPurchaseReturnById",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.get(`/purchase-returns/${id}`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch purchase return details");
    }
  }
);

export const createPurchaseReturn = createAsyncThunk(
  "purchase/createPurchaseReturn",
  async (returnData, { rejectWithValue }) => {
    try {
      const response = await api.post("/purchase-returns", returnData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to create purchase return");
    }
  }
);

export const updatePurchaseReturn = createAsyncThunk(
  "purchase/updatePurchaseReturn",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.put(`/purchase-returns/${id}`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update purchase return");
    }
  }
);

export const deletePurchaseReturn = createAsyncThunk(
  "purchase/deletePurchaseReturn",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/purchase-returns/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete purchase return");
    }
  }
);

export const addPurchaseReturnPayment = createAsyncThunk(
  "purchase/addPurchaseReturnPayment",
  async ({ id, paymentData }, { rejectWithValue }) => {
    try {
      const response = await api.post(`/purchase-returns/${id}/payments`, paymentData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to record refund settlement");
    }
  }
);

export const deletePurchaseReturnPayment = createAsyncThunk(
  "purchase/deletePurchaseReturnPayment",
  async ({ id, paymentId }, { rejectWithValue }) => {
    try {
      const response = await api.delete(`/purchase-returns/${id}/payments/${paymentId}`);
      return { id, paymentId, updatedReturn: response.data?.data };
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete refund payment");
    }
  }
);

// ==========================================
// INITIAL STATE & SLICE
// ==========================================

const initialState = {
  purchases: [],
  purchaseSummary: {
    totalPurchaseInvoices: 0,
    totalPurchaseAmount: 0,
    totalPaidAmount: 0,
    totalPurchaseDue: 0,
  },
  purchaseTotal: 0,
  currentPurchase: null,

  purchaseReturns: [],
  purchaseReturnSummary: {
    totalReturnInvoices: 0,
    totalReturnAmount: 0,
    totalPaidAmount: 0,
    totalReturnDue: 0,
  },
  purchaseReturnTotal: 0,
  currentPurchaseReturn: null,

  loading: false,
  error: null,
};

const purchaseSlice = createSlice({
  name: "purchase",
  initialState,
  reducers: {
    clearCurrentPurchase: (state) => {
      state.currentPurchase = null;
    },
    clearCurrentPurchaseReturn: (state) => {
      state.currentPurchaseReturn = null;
    },
  },
  extraReducers: (builder) => {
    builder
      // Purchases List
      .addCase(fetchPurchases.pending, (state, action) => {
        state.purchasesRequestId = action.meta.requestId; // only the latest request may fill the list
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchPurchases.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.purchasesRequestId) return; // stale response (an older request finished late)
        state.loading = false;
        state.purchases = action.payload?.purchases || [];
        state.purchaseSummary = action.payload?.summary || initialState.purchaseSummary;
        state.purchaseTotal = action.payload?.total || 0;
      })
      .addCase(fetchPurchases.rejected, (state, action) => {
        if (action.meta.requestId !== state.purchasesRequestId) return;
        state.loading = false;
        state.error = action.payload;
      })

      // Purchase By Id
      .addCase(fetchPurchaseById.pending, (state) => {
        state.currentPurchase = null;
      })
      .addCase(fetchPurchaseById.rejected, (state) => {
        state.currentPurchase = null;
      })
      .addCase(fetchPurchaseById.fulfilled, (state, action) => {
        state.currentPurchase = action.payload;
      })

      // Delete Purchase
      .addCase(deletePurchase.fulfilled, () => {
        // Rows are NOT removed locally: the page refetches, so table and summary cards change together
      })

      // Add Payment to Purchase
      .addCase(addPurchasePayment.fulfilled, (state, action) => {
        if (action.payload?.purchase) {
          const idx = state.purchases.findIndex((p) => p._id === action.payload.purchase._id);
          if (idx !== -1) {
            state.purchases[idx] = action.payload.purchase;
          }
          if (state.currentPurchase?._id === action.payload.purchase._id) {
            state.currentPurchase = action.payload.purchase;
          }
        }
      })

      // Delete Purchase Payment
      .addCase(deletePurchasePayment.fulfilled, (state, action) => {
        if (action.payload?.updatedPurchase) {
          const idx = state.purchases.findIndex((p) => p._id === action.payload.updatedPurchase._id);
          if (idx !== -1) {
            state.purchases[idx] = action.payload.updatedPurchase;
          }
          if (state.currentPurchase?._id === action.payload.updatedPurchase._id) {
            state.currentPurchase = action.payload.updatedPurchase;
          }
        }
      })

      // Purchase Returns List
      .addCase(fetchPurchaseReturns.pending, (state, action) => {
        state.purchaseReturnsRequestId = action.meta.requestId; // only the latest request may fill the list
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchPurchaseReturns.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.purchaseReturnsRequestId) return; // stale response (an older request finished late)
        state.loading = false;
        state.purchaseReturns = action.payload?.returns || [];
        state.purchaseReturnSummary = action.payload?.summary || initialState.purchaseReturnSummary;
        state.purchaseReturnTotal = action.payload?.total || 0;
      })
      .addCase(fetchPurchaseReturns.rejected, (state, action) => {
        if (action.meta.requestId !== state.purchaseReturnsRequestId) return;
        state.loading = false;
        state.error = action.payload;
      })

      // Purchase Return By Id
      .addCase(fetchPurchaseReturnById.pending, (state) => {
        state.currentPurchaseReturn = null;
      })
      .addCase(fetchPurchaseReturnById.rejected, (state) => {
        state.currentPurchaseReturn = null;
      })
      .addCase(fetchPurchaseReturnById.fulfilled, (state, action) => {
        state.currentPurchaseReturn = action.payload;
      })

      // Delete Purchase Return
      .addCase(deletePurchaseReturn.fulfilled, () => {
        // Rows are NOT removed locally: the page refetches, so table and summary cards change together
      })

      // Add Return Payment / Refund
      .addCase(addPurchaseReturnPayment.fulfilled, (state, action) => {
        if (action.payload?.returnDoc) {
          const idx = state.purchaseReturns.findIndex((r) => r._id === action.payload.returnDoc._id);
          if (idx !== -1) {
            state.purchaseReturns[idx] = action.payload.returnDoc;
          }
          if (state.currentPurchaseReturn?._id === action.payload.returnDoc._id) {
            state.currentPurchaseReturn = action.payload.returnDoc;
          }
        }
      })

      // Delete Return Payment
      .addCase(deletePurchaseReturnPayment.fulfilled, (state, action) => {
        if (action.payload?.updatedReturn) {
          const idx = state.purchaseReturns.findIndex((r) => r._id === action.payload.updatedReturn._id);
          if (idx !== -1) {
            state.purchaseReturns[idx] = action.payload.updatedReturn;
          }
          if (state.currentPurchaseReturn?._id === action.payload.updatedReturn._id) {
            state.currentPurchaseReturn = action.payload.updatedReturn;
          }
        }
      });
  },
});

export const { clearCurrentPurchase, clearCurrentPurchaseReturn } = purchaseSlice.actions;
export default purchaseSlice.reducer;

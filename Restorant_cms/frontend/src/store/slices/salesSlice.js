import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import api from "../../services/api.js";

// ==========================================
// SALES ASYNC THUNKS
// ==========================================

export const fetchSales = createAsyncThunk(
  "sales/fetchSales",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/sales", { params });
      return response.data?.data || { sales: [], summary: {} };
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch sales");
    }
  }
);

export const fetchSaleById = createAsyncThunk(
  "sales/fetchSaleById",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.get(`/sales/${id}`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch sale details");
    }
  }
);

export const createSale = createAsyncThunk(
  "sales/createSale",
  async (saleData, { rejectWithValue }) => {
    try {
      const response = await api.post("/sales", saleData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to create sales invoice");
    }
  }
);

export const updateSale = createAsyncThunk(
  "sales/updateSale",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.put(`/sales/${id}`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update sales invoice");
    }
  }
);

export const deleteSale = createAsyncThunk(
  "sales/deleteSale",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/sales/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete sales invoice");
    }
  }
);

export const addSalePayment = createAsyncThunk(
  "sales/addSalePayment",
  async ({ id, paymentData }, { rejectWithValue }) => {
    try {
      const response = await api.post(`/sales/${id}/payments`, paymentData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to record payment");
    }
  }
);

export const deleteSalePayment = createAsyncThunk(
  "sales/deleteSalePayment",
  async ({ id, paymentId }, { rejectWithValue }) => {
    try {
      const response = await api.delete(`/sales/${id}/payments/${paymentId}`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete payment");
    }
  }
);

// ==========================================
// SALES RETURNS ASYNC THUNKS
// ==========================================

export const fetchSalesReturns = createAsyncThunk(
  "sales/fetchSalesReturns",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/sales-returns", { params });
      return response.data?.data || { salesReturns: [], summary: {} };
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch sales returns");
    }
  }
);

export const fetchSalesReturnById = createAsyncThunk(
  "sales/fetchSalesReturnById",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.get(`/sales-returns/${id}`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch return details");
    }
  }
);

export const createSalesReturn = createAsyncThunk(
  "sales/createSalesReturn",
  async (returnData, { rejectWithValue }) => {
    try {
      const response = await api.post("/sales-returns", returnData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to create sales return");
    }
  }
);

export const updateSalesReturn = createAsyncThunk(
  "sales/updateSalesReturn",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.put(`/sales-returns/${id}`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update sales return");
    }
  }
);

export const deleteSalesReturn = createAsyncThunk(
  "sales/deleteSalesReturn",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/sales-returns/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete sales return");
    }
  }
);

export const addSalesReturnPayment = createAsyncThunk(
  "sales/addSalesReturnPayment",
  async ({ id, paymentData }, { rejectWithValue }) => {
    try {
      const response = await api.post(`/sales-returns/${id}/payments`, paymentData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to record refund payment");
    }
  }
);

export const deleteSalesReturnPayment = createAsyncThunk(
  "sales/deleteSalesReturnPayment",
  async ({ id, paymentId }, { rejectWithValue }) => {
    try {
      const response = await api.delete(`/sales-returns/${id}/payments/${paymentId}`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete refund payment");
    }
  }
);

// ==========================================
// QUOTATIONS ASYNC THUNKS
// ==========================================

export const fetchQuotations = createAsyncThunk(
  "sales/fetchQuotations",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/quotations", { params });
      return response.data?.data || { quotations: [], summary: {} };
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch quotations");
    }
  }
);

export const fetchQuotationById = createAsyncThunk(
  "sales/fetchQuotationById",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.get(`/quotations/${id}`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch quotation details");
    }
  }
);

export const createQuotation = createAsyncThunk(
  "sales/createQuotation",
  async (quotationData, { rejectWithValue }) => {
    try {
      const response = await api.post("/quotations", quotationData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to create quotation");
    }
  }
);

export const updateQuotation = createAsyncThunk(
  "sales/updateQuotation",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.put(`/quotations/${id}`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update quotation");
    }
  }
);

export const deleteQuotation = createAsyncThunk(
  "sales/deleteQuotation",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/quotations/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete quotation");
    }
  }
);

// ==========================================
// INITIAL STATE & SLICE
// ==========================================

const initialState = {
  // Sales
  sales: [],
  salesSummary: {
    totalInvoices: 0,
    totalSalesAmount: 0,
    totalInvoicesAmount: 0,
    totalReceivedAmount: 0,
    totalPaidAmount: 0,
    totalSalesDue: 0,
  },
  totalSales: 0,
  selectedSale: null,
  salesLoading: false,
  salesError: null,

  // Sales Returns
  salesReturns: [],
  salesReturnSummary: {
    totalInvoices: 0,
    totalInvoicesAmount: 0,
    totalReturnedAmount: 0,
    totalPaidAmount: 0,
    totalSalesReturnDue: 0,
  },
  totalSalesReturns: 0,
  selectedSalesReturn: null,
  returnsLoading: false,
  returnsError: null,

  // Quotations
  quotations: [],
  quotationsSummary: {
    totalQuotations: 0,
    totalAmount: 0,
  },
  totalQuotations: 0,
  selectedQuotation: null,
  quotationsLoading: false,
  quotationsError: null,
};

const salesSlice = createSlice({
  name: "sales",
  initialState,
  reducers: {
    clearSelectedSale: (state) => {
      state.selectedSale = null;
    },
    clearSelectedSalesReturn: (state) => {
      state.selectedSalesReturn = null;
    },
    clearSelectedQuotation: (state) => {
      state.selectedQuotation = null;
    },
  },
  extraReducers: (builder) => {
    // Sales
    builder
      .addCase(fetchSales.pending, (state, action) => {
        state.salesRequestId = action.meta.requestId; // only the latest request may fill the list
        state.salesLoading = true;
        state.salesError = null;
      })
      .addCase(fetchSales.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.salesRequestId) return; // stale response (an older request finished late)
        state.salesLoading = false;
        state.sales = action.payload.sales || [];
        state.salesSummary = action.payload.summary || initialState.salesSummary;
        state.totalSales = action.payload.total || (action.payload.sales ? action.payload.sales.length : 0);
      })
      .addCase(fetchSales.rejected, (state, action) => {
        if (action.meta.requestId !== state.salesRequestId) return;
        state.salesLoading = false;
        state.salesError = action.payload;
      })
      .addCase(fetchSaleById.pending, (state) => {
        state.selectedSale = null;
        state.salesLoading = true;
        state.salesError = null;
      })
      .addCase(fetchSaleById.fulfilled, (state, action) => {
        state.salesLoading = false;
        state.selectedSale = action.payload;
      })
      .addCase(fetchSaleById.rejected, (state, action) => {
        state.selectedSale = null;
        state.salesLoading = false;
        state.salesError = action.payload;
      })
      .addCase(createSale.fulfilled, (state, action) => {
        state.sales.unshift(action.payload);
        state.totalSales += 1;
      })
      .addCase(updateSale.fulfilled, (state, action) => {
        const index = state.sales.findIndex((s) => s._id === action.payload._id);
        if (index !== -1) {
          state.sales[index] = action.payload;
        }
        if (state.selectedSale?._id === action.payload._id) {
          state.selectedSale = action.payload;
        }
      })
      .addCase(deleteSale.fulfilled, (state, action) => {
        // Rows are NOT removed locally: the page refetches, so table and summary cards change together
        if (state.selectedSale?._id === action.payload) {
          state.selectedSale = null;
        }
      })
      .addCase(addSalePayment.fulfilled, (state, action) => {
        const updatedSale = action.payload?.sale;
        if (updatedSale) {
          const index = state.sales.findIndex((s) => s._id === updatedSale._id);
          if (index !== -1) {
            state.sales[index] = updatedSale;
          }
          if (state.selectedSale?._id === updatedSale._id) {
            state.selectedSale = updatedSale;
          }
        }
      })
      .addCase(deleteSalePayment.fulfilled, (state, action) => {
        const updatedSale = action.payload;
        if (updatedSale) {
          const index = state.sales.findIndex((s) => s._id === updatedSale._id);
          if (index !== -1) {
            state.sales[index] = updatedSale;
          }
          if (state.selectedSale?._id === updatedSale._id) {
            state.selectedSale = updatedSale;
          }
        }
      });

    // Sales Returns
    builder
      .addCase(fetchSalesReturns.pending, (state, action) => {
        state.salesReturnsRequestId = action.meta.requestId; // only the latest request may fill the list
        state.returnsLoading = true;
        state.returnsError = null;
      })
      .addCase(fetchSalesReturns.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.salesReturnsRequestId) return; // stale response (an older request finished late)
        state.returnsLoading = false;
        state.salesReturns = action.payload.salesReturns || [];
        state.salesReturnSummary = action.payload.summary || initialState.salesReturnSummary;
        state.totalSalesReturns = action.payload.total || (action.payload.salesReturns ? action.payload.salesReturns.length : 0);
      })
      .addCase(fetchSalesReturns.rejected, (state, action) => {
        if (action.meta.requestId !== state.salesReturnsRequestId) return;
        state.returnsLoading = false;
        state.returnsError = action.payload;
      })
      .addCase(fetchSalesReturnById.pending, (state) => {
        state.selectedSalesReturn = null;
        state.returnsLoading = true;
        state.returnsError = null;
      })
      .addCase(fetchSalesReturnById.fulfilled, (state, action) => {
        state.returnsLoading = false;
        state.selectedSalesReturn = action.payload;
      })
      .addCase(fetchSalesReturnById.rejected, (state, action) => {
        state.selectedSalesReturn = null;
        state.returnsLoading = false;
        state.returnsError = action.payload;
      })
      .addCase(createSalesReturn.fulfilled, (state, action) => {
        state.salesReturns.unshift(action.payload);
        state.totalSalesReturns += 1;
      })
      .addCase(updateSalesReturn.fulfilled, (state, action) => {
        const index = state.salesReturns.findIndex((r) => r._id === action.payload._id);
        if (index !== -1) {
          state.salesReturns[index] = action.payload;
        }
        if (state.selectedSalesReturn?._id === action.payload._id) {
          state.selectedSalesReturn = action.payload;
        }
      })
      .addCase(deleteSalesReturn.fulfilled, (state, action) => {
        // Rows are NOT removed locally: the page refetches, so table and summary cards change together
        if (state.selectedSalesReturn?._id === action.payload) {
          state.selectedSalesReturn = null;
        }
      })
      .addCase(addSalesReturnPayment.fulfilled, (state, action) => {
        const updatedReturn = action.payload?.salesReturn;
        if (updatedReturn) {
          const index = state.salesReturns.findIndex((r) => r._id === updatedReturn._id);
          if (index !== -1) {
            state.salesReturns[index] = updatedReturn;
          }
          if (state.selectedSalesReturn?._id === updatedReturn._id) {
            state.selectedSalesReturn = updatedReturn;
          }
        }
      })
      .addCase(deleteSalesReturnPayment.fulfilled, (state, action) => {
        const updatedReturn = action.payload;
        if (updatedReturn) {
          const index = state.salesReturns.findIndex((r) => r._id === updatedReturn._id);
          if (index !== -1) {
            state.salesReturns[index] = updatedReturn;
          }
          if (state.selectedSalesReturn?._id === updatedReturn._id) {
            state.selectedSalesReturn = updatedReturn;
          }
        }
      });

    // Quotations
    builder
      .addCase(fetchQuotations.pending, (state, action) => {
        state.quotationsRequestId = action.meta.requestId; // only the latest request may fill the list
        state.quotationsLoading = true;
        state.quotationsError = null;
      })
      .addCase(fetchQuotations.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.quotationsRequestId) return; // stale response (an older request finished late)
        state.quotationsLoading = false;
        state.quotations = action.payload.quotations || [];
        state.quotationsSummary = action.payload.summary || initialState.quotationsSummary;
        state.totalQuotations = action.payload.total || (action.payload.quotations ? action.payload.quotations.length : 0);
      })
      .addCase(fetchQuotations.rejected, (state, action) => {
        if (action.meta.requestId !== state.quotationsRequestId) return;
        state.quotationsLoading = false;
        state.quotationsError = action.payload;
      })
      .addCase(fetchQuotationById.pending, (state) => {
        state.selectedQuotation = null;
        state.quotationsLoading = true;
        state.quotationsError = null;
      })
      .addCase(fetchQuotationById.fulfilled, (state, action) => {
        state.quotationsLoading = false;
        state.selectedQuotation = action.payload;
      })
      .addCase(fetchQuotationById.rejected, (state, action) => {
        state.selectedQuotation = null;
        state.quotationsLoading = false;
        state.quotationsError = action.payload;
      })
      .addCase(createQuotation.fulfilled, (state, action) => {
        state.quotations.unshift(action.payload);
        state.totalQuotations += 1;
      })
      .addCase(updateQuotation.fulfilled, (state, action) => {
        const index = state.quotations.findIndex((q) => q._id === action.payload._id);
        if (index !== -1) {
          state.quotations[index] = action.payload;
        }
        if (state.selectedQuotation?._id === action.payload._id) {
          state.selectedQuotation = action.payload;
        }
      })
      .addCase(deleteQuotation.fulfilled, (state, action) => {
        // Rows are NOT removed locally: the page refetches, so table and summary cards change together
        if (state.selectedQuotation?._id === action.payload) {
          state.selectedQuotation = null;
        }
      });
  },
});

export const { clearSelectedSale, clearSelectedSalesReturn, clearSelectedQuotation } = salesSlice.actions;
export default salesSlice.reducer;

import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import api from "../../services/api.js";

// ==========================================
// SUPPLIERS ASYNC THUNKS
// ==========================================

export const fetchSuppliers = createAsyncThunk(
  "party/fetchSuppliers",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/suppliers", { params });
      return response.data?.data || { suppliers: [], summary: {} };
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch suppliers");
    }
  }
);

export const fetchSupplierById = createAsyncThunk(
  "party/fetchSupplierById",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.get(`/suppliers/${id}`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch supplier");
    }
  }
);

export const createSupplier = createAsyncThunk(
  "party/createSupplier",
  async (supplierData, { rejectWithValue }) => {
    try {
      const response = await api.post("/suppliers", supplierData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to create supplier");
    }
  }
);

export const updateSupplier = createAsyncThunk(
  "party/updateSupplier",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.put(`/suppliers/${id}`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update supplier");
    }
  }
);

export const toggleSupplierStatus = createAsyncThunk(
  "party/toggleSupplierStatus",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.patch(`/suppliers/${id}/status`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to toggle supplier status");
    }
  }
);

export const deleteSupplier = createAsyncThunk(
  "party/deleteSupplier",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/suppliers/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete supplier");
    }
  }
);

export const paySupplierDue = createAsyncThunk(
  "party/paySupplierDue",
  async ({ id, paymentData }, { rejectWithValue }) => {
    try {
      const response = await api.post(`/suppliers/${id}/pay-due`, paymentData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to process supplier due payment");
    }
  }
);

export const paySupplierReturnDue = createAsyncThunk(
  "party/paySupplierReturnDue",
  async ({ id, paymentData }, { rejectWithValue }) => {
    try {
      const response = await api.post(`/suppliers/${id}/pay-return-due`, paymentData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to process return settlement");
    }
  }
);

export const fetchSupplierPayments = createAsyncThunk(
  "party/fetchSupplierPayments",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.get(`/suppliers/${id}/payments`);
      return response.data?.data || [];
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch payments");
    }
  }
);

export const fetchSupplierLedger = createAsyncThunk(
  "party/fetchSupplierLedger",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.get(`/suppliers/${id}/ledger`);
      return response.data?.data || null;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch supplier ledger");
    }
  }
);

// Delete payment (reverses ledger balance, cashbox and memo statuses).
// arg: { paymentId, partyType: "Customer" | "Supplier" }  (a bare id is treated as a supplier entry)
export const deletePartyPayment = createAsyncThunk(
  "party/deletePartyPayment",
  async (arg, { rejectWithValue }) => {
    const paymentId = typeof arg === "object" && arg ? arg.paymentId : arg;
    const base = typeof arg === "object" && arg?.partyType === "Customer" ? "customers" : "suppliers";
    try {
      await api.delete(`/${base}/payments/${paymentId}`);
      return paymentId;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete payment");
    }
  }
);

// ==========================================
// CUSTOMERS ASYNC THUNKS
// ==========================================

export const fetchCustomers = createAsyncThunk(
  "party/fetchCustomers",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/customers", { params });
      return response.data?.data || { customers: [], summary: {} };
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch customers");
    }
  }
);

export const fetchCustomerById = createAsyncThunk(
  "party/fetchCustomerById",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.get(`/customers/${id}`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch customer");
    }
  }
);

export const createCustomer = createAsyncThunk(
  "party/createCustomer",
  async (customerData, { rejectWithValue }) => {
    try {
      const response = await api.post("/customers", customerData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to create customer");
    }
  }
);

export const updateCustomer = createAsyncThunk(
  "party/updateCustomer",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.put(`/customers/${id}`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to update customer");
    }
  }
);

export const toggleCustomerStatus = createAsyncThunk(
  "party/toggleCustomerStatus",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.patch(`/customers/${id}/status`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to toggle customer status");
    }
  }
);

export const deleteCustomer = createAsyncThunk(
  "party/deleteCustomer",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/customers/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to delete customer");
    }
  }
);

export const receiveCustomerDue = createAsyncThunk(
  "party/receiveCustomerDue",
  async ({ id, paymentData }, { rejectWithValue }) => {
    try {
      const response = await api.post(`/customers/${id}/receive-due`, paymentData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to collect customer due");
    }
  }
);

export const payCustomerReturnDue = createAsyncThunk(
  "party/payCustomerReturnDue",
  async ({ id, paymentData }, { rejectWithValue }) => {
    try {
      const response = await api.post(`/customers/${id}/pay-return-due`, paymentData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to pay customer return due");
    }
  }
);

export const fetchCustomerPayments = createAsyncThunk(
  "party/fetchCustomerPayments",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.get(`/customers/${id}/payments`);
      return response.data?.data || [];
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch customer payments");
    }
  }
);

export const fetchCustomerLedger = createAsyncThunk(
  "party/fetchCustomerLedger",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.get(`/customers/${id}/ledger`);
      return response.data?.data || null;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch customer ledger");
    }
  }
);

export const addCustomerBalance = createAsyncThunk(
  "party/addCustomerBalance",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.post(`/customers/${id}/add-balance`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to add customer balance");
    }
  }
);

// Overall Discount (সার্বিক ছাড়): credits the customer, never touches the Cash Box
export const applyCustomerDiscount = createAsyncThunk(
  "party/applyCustomerDiscount",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.post(`/customers/${id}/discount`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to apply discount");
    }
  }
);

export const withdrawCustomerBalance = createAsyncThunk(
  "party/withdrawCustomerBalance",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.post(`/customers/${id}/withdraw`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to withdraw customer balance");
    }
  }
);

export const transferCustomerBalance = createAsyncThunk(
  "party/transferCustomerBalance",
  async (data, { rejectWithValue }) => {
    try {
      const response = await api.post("/customers/transfer", data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to transfer customer balance");
    }
  }
);

export const fetchAllCustomerHistory = createAsyncThunk(
  "party/fetchAllCustomerHistory",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/customers/all-history", { params });
      return response.data?.data || { stats: {}, history: [] };
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch customer history");
    }
  }
);

export const addSupplierBalance = createAsyncThunk(
  "party/addSupplierBalance",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.post(`/suppliers/${id}/add-balance`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to add supplier balance");
    }
  }
);

export const withdrawSupplierBalance = createAsyncThunk(
  "party/withdrawSupplierBalance",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.post(`/suppliers/${id}/withdraw`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to withdraw supplier balance");
    }
  }
);

export const fetchAllSupplierHistory = createAsyncThunk(
  "party/fetchAllSupplierHistory",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/suppliers/all-history", { params });
      return response.data?.data || { stats: {}, history: [] };
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Failed to fetch supplier history");
    }
  }
);

// ==========================================
// INITIAL STATE & SLICE
// ==========================================

const initialState = {
  suppliers: [],
  supplierSummary: {
    totalOpeningBalance: 0,
    totalPurchaseDue: 0,
    totalPurchaseReturnDue: 0,
    totalDue: 0,
  },
  supplierTotal: 0,

  customers: [],
  customerSummary: {
    totalOpeningBalance: 0,
    totalSalesDue: 0,
    totalSalesReturnDue: 0,
    totalDue: 0,
  },
  customerTotal: 0,

  selectedParty: null,
  partyPayments: [],
  activeLedger: null,
  ledgerLoading: false,

  loading: false,
  error: null,
};

const partySlice = createSlice({
  name: "party",
  initialState,
  reducers: {
    clearPartyPayments: (state) => {
      state.partyPayments = [];
    },
    clearActiveLedger: (state) => {
      state.activeLedger = null;
    },
    setSelectedParty: (state, action) => {
      state.selectedParty = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      // Suppliers
      .addCase(fetchSuppliers.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchSuppliers.fulfilled, (state, action) => {
        state.loading = false;
        state.suppliers = action.payload?.suppliers || [];
        state.supplierSummary = action.payload?.summary || initialState.supplierSummary;
        state.supplierTotal = action.payload?.total || 0;
      })
      .addCase(fetchSuppliers.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(toggleSupplierStatus.fulfilled, (state, action) => {
        if (action.payload) {
          const idx = state.suppliers.findIndex((s) => s._id === action.payload._id);
          if (idx !== -1) state.suppliers[idx] = action.payload;
        }
      })
      .addCase(deleteSupplier.fulfilled, (state, action) => {
        state.suppliers = state.suppliers.filter((s) => s._id !== action.payload);
      })
      .addCase(paySupplierDue.fulfilled, (state, action) => {
        if (action.payload?.supplier) {
          const idx = state.suppliers.findIndex((s) => s._id === action.payload.supplier._id);
          if (idx !== -1) state.suppliers[idx] = action.payload.supplier;
        }
        if (action.payload?.payment) {
          state.partyPayments.unshift(action.payload.payment);
        }
      })
      .addCase(paySupplierReturnDue.fulfilled, (state, action) => {
        if (action.payload?.supplier) {
          const idx = state.suppliers.findIndex((s) => s._id === action.payload.supplier._id);
          if (idx !== -1) state.suppliers[idx] = action.payload.supplier;
        }
        if (action.payload?.payment) {
          state.partyPayments.unshift(action.payload.payment);
        }
      })
      .addCase(fetchSupplierPayments.fulfilled, (state, action) => {
        state.partyPayments = action.payload;
      })
      .addCase(fetchSupplierLedger.pending, (state) => {
        state.ledgerLoading = true;
        state.activeLedger = null;
      })
      .addCase(fetchSupplierLedger.fulfilled, (state, action) => {
        state.ledgerLoading = false;
        state.activeLedger = action.payload;
      })
      .addCase(fetchSupplierLedger.rejected, (state) => {
        state.ledgerLoading = false;
        state.activeLedger = null;
      })

      // Customers
      .addCase(fetchCustomers.pending, (state) => {
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchCustomers.fulfilled, (state, action) => {
        state.loading = false;
        state.customers = action.payload?.customers || [];
        state.customerSummary = action.payload?.summary || initialState.customerSummary;
        state.customerTotal = action.payload?.total || 0;
      })
      .addCase(fetchCustomers.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(toggleCustomerStatus.fulfilled, (state, action) => {
        if (action.payload) {
          const idx = state.customers.findIndex((c) => c._id === action.payload._id);
          if (idx !== -1) state.customers[idx] = action.payload;
        }
      })
      .addCase(deleteCustomer.fulfilled, (state, action) => {
        state.customers = state.customers.filter((c) => c._id !== action.payload);
      })
      .addCase(receiveCustomerDue.fulfilled, (state, action) => {
        if (action.payload?.customer) {
          const idx = state.customers.findIndex((c) => c._id === action.payload.customer._id);
          if (idx !== -1) state.customers[idx] = action.payload.customer;
        }
        if (action.payload?.payment) {
          state.partyPayments.unshift(action.payload.payment);
        }
      })
      .addCase(payCustomerReturnDue.fulfilled, (state, action) => {
        if (action.payload?.customer) {
          const idx = state.customers.findIndex((c) => c._id === action.payload.customer._id);
          if (idx !== -1) state.customers[idx] = action.payload.customer;
        }
        if (action.payload?.payment) {
          state.partyPayments.unshift(action.payload.payment);
        }
      })
      .addCase(fetchCustomerPayments.fulfilled, (state, action) => {
        state.partyPayments = action.payload;
      })
      .addCase(fetchCustomerLedger.pending, (state) => {
        state.ledgerLoading = true;
        state.activeLedger = null;
      })
      .addCase(fetchCustomerLedger.fulfilled, (state, action) => {
        state.ledgerLoading = false;
        state.activeLedger = action.payload;
      })
      .addCase(fetchCustomerLedger.rejected, (state) => {
        state.ledgerLoading = false;
        state.activeLedger = null;
      })

      // Payment Deletion
      .addCase(deletePartyPayment.fulfilled, (state, action) => {
        state.partyPayments = state.partyPayments.filter((p) => p._id !== action.payload);
      });
  },
});

export const { clearPartyPayments, clearActiveLedger, setSelectedParty } = partySlice.actions;
export default partySlice.reducer;

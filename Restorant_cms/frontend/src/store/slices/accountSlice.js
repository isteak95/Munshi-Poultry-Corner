import { createSlice, createAsyncThunk } from "@reduxjs/toolkit";
import api from "../../services/api.js";

// ==========================================
// ACCOUNTS THUNKS
// ==========================================

export const fetchAccounts = createAsyncThunk(
  "account/fetchAccounts",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/accounts", { params });
      return response.data?.data || [];
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch accounts"
      );
    }
  }
);

export const fetchNextAccountNumber = createAsyncThunk(
  "account/fetchNextAccountNumber",
  async (_, { rejectWithValue }) => {
    try {
      const response = await api.get("/accounts/next-number");
      return response.data?.data?.accountNumber || "AC0001";
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch next account number"
      );
    }
  }
);

export const fetchAccountById = createAsyncThunk(
  "account/fetchAccountById",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.get(`/accounts/${id}`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch account"
      );
    }
  }
);

export const createAccount = createAsyncThunk(
  "account/createAccount",
  async (accountData, { rejectWithValue }) => {
    try {
      const response = await api.post("/accounts", accountData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to create account"
      );
    }
  }
);

export const updateAccount = createAsyncThunk(
  "account/updateAccount",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.put(`/accounts/${id}`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to update account"
      );
    }
  }
);

export const deleteAccount = createAsyncThunk(
  "account/deleteAccount",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/accounts/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to delete account"
      );
    }
  }
);

export const fetchAccountBook = createAsyncThunk(
  "account/fetchAccountBook",
  async (id, { rejectWithValue }) => {
    try {
      const response = await api.get(`/accounts/${id}/book`);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch account book"
      );
    }
  }
);

// ==========================================
// MONEY TRANSFERS THUNKS
// ==========================================

export const fetchTransfers = createAsyncThunk(
  "account/fetchTransfers",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/accounts/transfers", { params });
      return response.data?.data || [];
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch transfers"
      );
    }
  }
);

export const fetchNextTransferCode = createAsyncThunk(
  "account/fetchNextTransferCode",
  async (_, { rejectWithValue }) => {
    try {
      const response = await api.get("/accounts/transfers/next-code");
      return response.data?.data?.transferCode || "MT0001";
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch next transfer code"
      );
    }
  }
);

export const createTransfer = createAsyncThunk(
  "account/createTransfer",
  async (transferData, { rejectWithValue }) => {
    try {
      const response = await api.post("/accounts/transfers", transferData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to create transfer"
      );
    }
  }
);

export const updateTransfer = createAsyncThunk(
  "account/updateTransfer",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.put(`/accounts/transfers/${id}`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to update transfer"
      );
    }
  }
);

export const deleteTransfer = createAsyncThunk(
  "account/deleteTransfer",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/accounts/transfers/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to delete transfer"
      );
    }
  }
);

// ==========================================
// MONEY DEPOSITS THUNKS
// ==========================================

export const fetchDeposits = createAsyncThunk(
  "account/fetchDeposits",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/accounts/deposits", { params });
      return response.data?.data || [];
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch deposits"
      );
    }
  }
);

export const fetchNextDepositCode = createAsyncThunk(
  "account/fetchNextDepositCode",
  async (_, { rejectWithValue }) => {
    try {
      const response = await api.get("/accounts/deposits/next-code");
      return response.data?.data?.depositCode || "DP0001";
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch next deposit code"
      );
    }
  }
);

export const createDeposit = createAsyncThunk(
  "account/createDeposit",
  async (depositData, { rejectWithValue }) => {
    try {
      const response = await api.post("/accounts/deposits", depositData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to create deposit"
      );
    }
  }
);

export const updateDeposit = createAsyncThunk(
  "account/updateDeposit",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.put(`/accounts/deposits/${id}`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to update deposit"
      );
    }
  }
);

export const deleteDeposit = createAsyncThunk(
  "account/deleteDeposit",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/accounts/deposits/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to delete deposit"
      );
    }
  }
);

// ==========================================
// MONEY WITHDRAWALS THUNKS (OWNER DRAWINGS)
// ==========================================

export const fetchWithdrawals = createAsyncThunk(
  "account/fetchWithdrawals",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/accounts/withdrawals", { params });
      return response.data?.data || [];
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch withdrawals"
      );
    }
  }
);

export const fetchNextWithdrawalCode = createAsyncThunk(
  "account/fetchNextWithdrawalCode",
  async (_, { rejectWithValue }) => {
    try {
      const response = await api.get("/accounts/withdrawals/next-code");
      return response.data?.data?.withdrawalCode || "WD0001";
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch next withdrawal code"
      );
    }
  }
);

export const createWithdrawal = createAsyncThunk(
  "account/createWithdrawal",
  async (withdrawalData, { rejectWithValue }) => {
    try {
      const response = await api.post("/accounts/withdrawals", withdrawalData);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to create withdrawal"
      );
    }
  }
);

export const updateWithdrawal = createAsyncThunk(
  "account/updateWithdrawal",
  async ({ id, data }, { rejectWithValue }) => {
    try {
      const response = await api.put(`/accounts/withdrawals/${id}`, data);
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to update withdrawal"
      );
    }
  }
);

export const deleteWithdrawal = createAsyncThunk(
  "account/deleteWithdrawal",
  async (id, { rejectWithValue }) => {
    try {
      await api.delete(`/accounts/withdrawals/${id}`);
      return id;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to delete withdrawal"
      );
    }
  }
);

// ==========================================
// CASH TRANSACTIONS THUNKS
// ==========================================

export const fetchCashTransactions = createAsyncThunk(
  "account/fetchCashTransactions",
  async (params = {}, { rejectWithValue }) => {
    try {
      const response = await api.get("/accounts/cash-transactions", { params });
      return response.data?.data || [];
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to fetch cash transactions"
      );
    }
  }
);

export const linkAccountTransaction = createAsyncThunk(
  "account/linkAccountTransaction",
  async (linkData, { rejectWithValue }) => {
    try {
      const response = await api.patch(
        "/accounts/cash-transactions/link-account",
        linkData
      );
      return response.data?.data;
    } catch (error) {
      return rejectWithValue(
        error.response?.data?.message || "Failed to link account"
      );
    }
  }
);

export const linkAccountToTransaction = linkAccountTransaction;

// ==========================================
// SLICE
// ==========================================

const accountSlice = createSlice({
  name: "account",
  initialState: {
    accounts: [],
    accountsRequestId: null,
    // Latest requestId per list thunk: a late (stale) response of an older request is ignored
    latestRequest: {},
    transfers: [],
    deposits: [],
    withdrawals: [],
    cashTransactions: [],
    selectedAccount: null,
    accountBookData: null,
    nextAccountNumber: "AC0001",
    nextTransferCode: "MT0001",
    nextDepositCode: "DP0001",
    nextWithdrawalCode: "WD0001",
    loading: false,
    error: null,
  },
  reducers: {
    clearAccountBook: (state) => {
      state.accountBookData = null;
    },
    clearSelectedAccount: (state) => {
      state.selectedAccount = null;
    },
  },
  extraReducers: (builder) => {
    builder
      // Accounts
      // Only the LATEST fetchAccounts request may write the list: an older (stale) response that
      // arrives late - e.g. after a filter / page change - is ignored.
      .addCase(fetchAccounts.pending, (state, action) => {
        state.accountsRequestId = action.meta.requestId;
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchAccounts.fulfilled, (state, action) => {
        if (action.meta.requestId !== state.accountsRequestId) return;
        state.loading = false;
        state.accounts = action.payload;
      })
      .addCase(fetchAccounts.rejected, (state, action) => {
        if (action.meta.requestId !== state.accountsRequestId) return;
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(fetchNextAccountNumber.fulfilled, (state, action) => {
        state.nextAccountNumber = action.payload;
      })
      .addCase(fetchAccountById.fulfilled, (state, action) => {
        state.selectedAccount = action.payload;
      })
      .addCase(fetchAccountBook.pending, (state, action) => {
        state.latestRequest = { ...(state.latestRequest || {}), fetchAccountBook: action.meta.requestId };
        state.loading = true;
      })
      .addCase(fetchAccountBook.fulfilled, (state, action) => {
        if (state.latestRequest?.fetchAccountBook !== action.meta.requestId) return; // stale response
        state.loading = false;
        state.accountBook = action.payload;
        state.accountBookData = action.payload;
      })
      .addCase(fetchAccountBook.rejected, (state, action) => {
        if (state.latestRequest?.fetchAccountBook !== action.meta.requestId) return; // stale response
        state.loading = false;
        state.error = action.payload;
      })

      // Transfers
      .addCase(fetchTransfers.pending, (state, action) => {
        state.latestRequest = { ...(state.latestRequest || {}), fetchTransfers: action.meta.requestId };
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchTransfers.fulfilled, (state, action) => {
        if (state.latestRequest?.fetchTransfers !== action.meta.requestId) return; // stale response
        state.loading = false;
        state.transfers = action.payload;
      })
      .addCase(fetchTransfers.rejected, (state, action) => {
        if (state.latestRequest?.fetchTransfers !== action.meta.requestId) return; // stale response
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(fetchNextTransferCode.fulfilled, (state, action) => {
        state.nextTransferCode = action.payload;
      })

      // Deposits
      .addCase(fetchDeposits.pending, (state, action) => {
        state.latestRequest = { ...(state.latestRequest || {}), fetchDeposits: action.meta.requestId };
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchDeposits.fulfilled, (state, action) => {
        if (state.latestRequest?.fetchDeposits !== action.meta.requestId) return; // stale response
        state.loading = false;
        state.deposits = action.payload;
      })
      .addCase(fetchDeposits.rejected, (state, action) => {
        if (state.latestRequest?.fetchDeposits !== action.meta.requestId) return; // stale response
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(fetchNextDepositCode.fulfilled, (state, action) => {
        state.nextDepositCode = action.payload;
      })

      // Withdrawals
      .addCase(fetchWithdrawals.pending, (state, action) => {
        state.latestRequest = { ...(state.latestRequest || {}), fetchWithdrawals: action.meta.requestId };
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchWithdrawals.fulfilled, (state, action) => {
        if (state.latestRequest?.fetchWithdrawals !== action.meta.requestId) return; // stale response
        state.loading = false;
        state.withdrawals = action.payload;
      })
      .addCase(fetchWithdrawals.rejected, (state, action) => {
        if (state.latestRequest?.fetchWithdrawals !== action.meta.requestId) return; // stale response
        state.loading = false;
        state.error = action.payload;
      })
      .addCase(fetchNextWithdrawalCode.fulfilled, (state, action) => {
        state.nextWithdrawalCode = action.payload;
      })

      // Cash Transactions
      .addCase(fetchCashTransactions.pending, (state, action) => {
        state.latestRequest = { ...(state.latestRequest || {}), fetchCashTransactions: action.meta.requestId };
        state.loading = true;
        state.error = null;
      })
      .addCase(fetchCashTransactions.fulfilled, (state, action) => {
        if (state.latestRequest?.fetchCashTransactions !== action.meta.requestId) return; // stale response
        state.loading = false;
        state.cashTransactions = action.payload;
      })
      .addCase(fetchCashTransactions.rejected, (state, action) => {
        if (state.latestRequest?.fetchCashTransactions !== action.meta.requestId) return; // stale response
        state.loading = false;
        state.error = action.payload;
      });
  },
});

export const { clearAccountBook, clearSelectedAccount } = accountSlice.actions;
export const clearCurrentAccount = clearSelectedAccount;
export default accountSlice.reducer;
